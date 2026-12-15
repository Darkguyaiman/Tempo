import mysql from 'mysql2/promise';
import { databaseOptions } from './env.js';
export const pool = mysql.createPool({ ...databaseOptions, connectionLimit: 10, enableKeepAlive: true });
pool.on('connection', connection => connection.query("SET time_zone = '+08:00'", error => { if (error) connection.destroy(); }));
export async function query(sql, params = [], connection = pool) {
  const [rows] = await connection.execute(sql, params);
  return rows;
}
export async function transaction(work, existingConnection) {
  const connection = existingConnection || await pool.getConnection();
  try { if (!existingConnection) await connection.beginTransaction(); const result = await work(connection); if (!existingConnection) await connection.commit(); return result; }
  catch (error) { if (!existingConnection) await connection.rollback(); throw error; }
  finally { if (!existingConnection) connection.release(); }
}
