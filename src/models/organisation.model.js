import { query, transaction } from '../config/database.js';
import { audit } from './audit.model.js';

// Schools ---------------------------------------------------------------
export function listSchools({ activeOnly = false } = {}) {
  return query(`SELECT s.*,
      (SELECT COUNT(*) FROM lecturers l WHERE l.school_id=s.id AND l.active) lecturer_count,
      (SELECT COUNT(*) FROM subject_schools ss WHERE ss.school_id=s.id) subject_count,
      (SELECT COUNT(*) FROM admin_schools a WHERE a.school_id=s.id) admin_count
    FROM schools s ${activeOnly ? 'WHERE s.active' : ''} ORDER BY s.name`);
}
export const getSchool = async id => (await query('SELECT * FROM schools WHERE id=?', [id]))[0];
export async function saveSchool(actor, id, data) {
  return transaction(async c => {
    if (id) await query('UPDATE schools SET code=?,name=?,active=? WHERE id=?', [data.code, data.name, data.active, id], c);
    else id = (await query('INSERT INTO schools(code,name,active) VALUES (?,?,?)', [data.code, data.name, data.active], c)).insertId;
    await audit(c, actor.id, 'school_saved', 'school', id, data);
    return id;
  });
}

// Rooms -----------------------------------------------------------------
export function listRooms({ activeOnly = false } = {}) {
  return query(`SELECT r.*,(SELECT COUNT(*) FROM classes c JOIN semesters s ON s.id=c.semester_id WHERE c.room_id=r.id AND s.status<>'closed') class_count
    FROM rooms r ${activeOnly ? 'WHERE r.active' : ''} ORDER BY r.online, r.code`);
}
export const getRoom = async id => (await query('SELECT * FROM rooms WHERE id=?', [id]))[0];
export async function saveRoom(actor, id, data) {
  return transaction(async c => {
    const values = [data.code, data.room_type, data.capacity, data.online, data.active];
    if (id) await query('UPDATE rooms SET code=?,room_type=?,capacity=?,online=?,active=? WHERE id=?', [...values, id], c);
    else id = (await query('INSERT INTO rooms(code,room_type,capacity,online,active) VALUES (?,?,?,?,?)', values, c)).insertId;
    await audit(c, actor.id, 'room_saved', 'room', id, data);
    return id;
  });
}

// Settings --------------------------------------------------------------
export const DEFAULT_SETTINGS = Object.freeze({ required_credits: 20, part_time_required_credits: 0, balance_tolerance: 0 });
export async function getSettings() {
  const rows = await query('SELECT name,value FROM settings');
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) if (row.name in settings) settings[row.name] = Number(row.value);
  return settings;
}
export async function saveSettings(actor, data, { applyToOpen = false } = {}) {
  return transaction(async c => {
    for (const [name, value] of Object.entries(data)) {
      await query('INSERT INTO settings(name,value,updated_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value),updated_by=VALUES(updated_by)', [name, String(value), actor.id], c);
    }
    let updated = 0;
    if (applyToOpen) updated = (await query("UPDATE semesters SET required_credits=?,part_time_required_credits=? WHERE status<>'closed'", [data.required_credits, data.part_time_required_credits], c)).affectedRows;
    await audit(c, actor.id, 'load_policy_updated', 'setting', null, { ...data, applied_to_open_semesters: applyToOpen ? updated : 0 });
    return updated;
  });
}
