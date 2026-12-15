import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const databaseDirectory = fileURLToPath(
  new URL("../database/", import.meta.url),
);

export async function runDatabase(
  options,
  {
    schema = false,
    migrationsDirectory = join(databaseDirectory, "migrations"),
    log = console.log,
  } = {},
) {
  if (typeof options.database !== "string" || !options.database.trim()) {
    throw new Error("Set DB_NAME before running database setup or migrations.");
  }
  // Only this dedicated connection accepts multi-statement local SQL files.
  const connection = await mysql
    .createConnection({
      ...options,
      ...(schema ? { database: undefined } : {}),
      multipleStatements: true,
    })
    .catch((error) => {
      if (error.code === "ER_BAD_DB_ERROR") {
        throw new Error(
          "Initialize this database with npm run db:schema before running migrations.",
          { cause: error },
        );
      }
      throw error;
    });
  const lockName =
    "ll-schema:" +
    createHash("sha256").update(options.database).digest("hex").slice(0, 48);
  let locked = false;
  try {
    const [[result]] = await connection.execute(
      "SELECT GET_LOCK(?, 0) AS acquired",
      [lockName],
    );
    if (Number(result.acquired) !== 1)
      throw new Error(
        "Another database setup or migration is running. Try again later.",
      );
    locked = true;
    if (schema) {
      const databaseIdentifier = mysql.escapeId(options.database, true);
      await connection.query(
        `CREATE DATABASE IF NOT EXISTS ${databaseIdentifier} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
      );
      await connection.query(`USE ${databaseIdentifier}`);
      log(`Database ${options.database} is ready.`);
      await connection.query(
        await readFile(join(databaseDirectory, "schema.sql"), "utf8"),
      );
      log("Base schema is ready.");
    } else {
      const [tables] = await connection.execute(
        "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'",
      );
      if (!tables.length)
        throw new Error(
          "Initialize this database with npm run db:schema before running migrations.",
        );
    }
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    const [rows] = await connection.query(
      "SELECT filename, checksum FROM schema_migrations",
    );
    const applied = new Map(rows.map((row) => [row.filename, row.checksum]));
    const files = (await readdir(migrationsDirectory, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
      .map((entry) => entry.name)
      .sort();
    const migrations = await Promise.all(
      files.map(async (filename) => {
        const sql = await readFile(join(migrationsDirectory, filename), "utf8");
        const checksum = createHash("sha256")
          .update(sql.replaceAll("\r\n", "\n"))
          .digest("hex");
        if (applied.has(filename) && applied.get(filename) !== checksum) {
          throw new Error(
            `Applied migration ${filename} has changed. Restore it and create a new migration instead.`,
          );
        }
        return { filename, sql, checksum };
      }),
    );
    let count = 0;
    for (const { filename, sql, checksum } of migrations) {
      if (applied.has(filename)) continue;
      log(`Applying ${filename}...`);
      try {
        await connection.query(sql);
        await connection.execute(
          "INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)",
          [filename, checksum],
        );
      } catch (error) {
        throw new Error(
          `Migration ${filename} failed: ${error.message}. MySQL schema changes may already be committed; inspect the database before retrying.`,
          { cause: error },
        );
      }
      count++;
    }
    log(count ? `Applied ${count} migration(s).` : "No pending migrations.");
    if (schema) log("LoadLedger schema is up to date.");
  } finally {
    try {
      if (locked)
        await connection.execute("SELECT RELEASE_LOCK(?)", [lockName]);
    } finally {
      await connection.end();
    }
  }
}

