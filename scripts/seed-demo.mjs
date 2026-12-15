// Demo data for the isolated preview. Built from database/seed/aug2025.json, which was converted
// from the August 2025 lecturer loading workbook. Runs once: if AUG2025 exists the seed is skipped.
import { readFile } from 'node:fs/promises';
import { pool, transaction } from '../src/config/database.js';
import { hashPassword } from '../src/lib/password.js';

export const DEMO_PASSWORD = 'LoadLedger-Demo-2026!';

// Rooms from the August 2025 class timetable. MS Teams rooms are online and never clash.
const ROOMS = [
  ['1A3', 'Standard', 30], ['1C1', 'Standard', 60], ['2A1', 'Digital Boardroom', 25], ['2A2', 'Digital Boardroom', 20],
  ['2A3', 'Standard', 28], ['2C1', 'Computer Lab', 29], ['2C2', 'Computer Lab', 24], ['3A1', 'Standard', 70],
  ['3A2', 'Standard', 71], ['3B1', 'Standard', 50], ['3B2', 'Computer Lab', 60], ['3C1', 'Standard', 63],
  ['3C2', 'Standard', 80], ['4A1', 'Hall', 105], ['4B1', 'Hall', 120], ['4C1', 'Standard', 48],
  ['4C2', 'Standard', 40], ['4C3', 'Standard', 38]
];

export async function seedDemo() {
  const data = JSON.parse(await readFile(new URL('../database/seed/aug2025.json', import.meta.url), 'utf8'));
  const [[existing]] = await pool.query("SELECT id FROM semesters WHERE code = 'AUG2025'");
  if (existing) { console.log('Demo data already present.'); return; }
  const password = await hashPassword(DEMO_PASSWORD);

  await transaction(async connection => {
    const run = (sql, params = []) => connection.query(sql, params).then(([result]) => result);
    const schoolIds = {};
    for (const school of data.schools) {
      await run('INSERT INTO schools(code,name) VALUES (?,?) ON DUPLICATE KEY UPDATE name = VALUES(name)', [school.code, school.name]);
      const [row] = await run('SELECT id FROM schools WHERE code = ?', [school.code]);
      schoolIds[school.code] = row.id;
    }
    for (const [code, type, capacity] of ROOMS) await run('INSERT IGNORE INTO rooms(code,room_type,capacity,online) VALUES (?,?,?,FALSE)', [code, type, capacity]);
    for (let n = 1; n <= 15; n++) await run('INSERT IGNORE INTO rooms(code,room_type,capacity,online) VALUES (?,?,?,TRUE)', [`MS Team ${n}`, 'Online', 100]);

    const superAdmin = await run("INSERT INTO users(name,email,password_hash,role) VALUES ('Registry Super Admin','super@loadledger.test',?,'super_admin')", [password]);
    const actor = superAdmin.insertId;
    const management = await run("INSERT INTO users(name,email,password_hash,role,created_by) VALUES ('Academic Management','management@loadledger.test',?,'management',?)", [password, actor]);
    const stlAdmin = await run("INSERT INTO users(name,email,password_hash,role,created_by) VALUES ('STL & SOB Programme Admin','admin.stl@loadledger.test',?,'admin',?)", [password, management.insertId]);
    const sitAdmin = await run("INSERT INTO users(name,email,password_hash,role,created_by) VALUES ('SIT Programme Admin','admin.sit@loadledger.test',?,'admin',?)", [password, management.insertId]);
    for (const [user, code] of [[stlAdmin.insertId, 'STL'], [stlAdmin.insertId, 'SOB'], [sitAdmin.insertId, 'SIT']]) {
      await run('INSERT INTO admin_schools(user_id,school_id,assigned_by) VALUES (?,?,?)', [user, schoolIds[code], management.insertId]);
    }

    const august = await run(`INSERT INTO semesters(code,name,start_date,end_date,status,required_credits,part_time_required_credits,created_by)
      VALUES ('AUG2025','August – December 2025','2025-08-01','2025-12-31','active',20,0,?)`, [actor]);
    await run(`INSERT INTO semesters(code,name,start_date,end_date,status,required_credits,part_time_required_credits,created_by)
      VALUES ('JAN2026','January – May 2026','2026-01-05','2026-05-31','planning',20,0,?)`, [actor]);

    const lecturerIds = {};
    for (const lecturer of data.lecturers) {
      const result = await run(`INSERT INTO lecturers(school_id,name,employment_type,opening_balance,active_from,notes)
        VALUES (?,?,?,0,'2025-08-01',?)`, [schoolIds[lecturer.school], lecturer.name, lecturer.employment_type, lecturer.notes]);
      lecturerIds[lecturer.key] = result.insertId;
    }

    const subjects = {};
    for (const subject of data.subjects) {
      const result = await run('INSERT INTO subjects(code,name,credit_hours,created_by) VALUES (?,?,?,?)', [subject.code, subject.name.slice(0, 200), subject.credit_hours, actor]);
      subjects[subject.code] = { id: result.insertId, credits: subject.credit_hours };
      for (const code of subject.schools) await run('INSERT IGNORE INTO subject_schools(subject_id,school_id) VALUES (?,?)', [result.insertId, schoolIds[code]]);
    }

    for (const entry of data.classes) {
      const subject = subjects[entry.code];
      const result = await run(`INSERT INTO classes(semester_id,subject_id,section,mode,programmes,student_count,notes,created_by)
        VALUES (?,?,?,?,?,?,?,?)`, [august.insertId, subject.id, entry.section, entry.mode, entry.programmes?.slice(0, 160) ?? null, Math.min(entry.student_count, 65535), entry.notes?.slice(0, 500) ?? null, actor]);
      for (const teacher of entry.lecturers) {
        await run('INSERT INTO class_lecturers(class_id,lecturer_id,credit_hours,role,assigned_by) VALUES (?,?,?,?,?)', [result.insertId, lecturerIds[teacher.key], subject.credits, teacher.role, actor]);
      }
    }

    const amru = lecturerIds.DRAMRU;
    if (amru) await run("INSERT INTO users(name,email,password_hash,role,lecturer_id,created_by) VALUES ('Dr Amru','amru@loadledger.test',?,'lecturer',?,?)", [password, amru, sitAdmin.insertId]);
    await run("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details) VALUES (?,'seeded','semester',?,?)", [actor, august.insertId, JSON.stringify({ source: data.source, classes: data.classes.length, lecturers: data.lecturers.length })]);
  });
  console.log(`Seeded ${data.lecturers.length} lecturers, ${data.subjects.length} subjects and ${data.classes.length} classes.`);
}
