import { query, transaction } from '../config/database.js';
import { audit } from './audit.model.js';

const scopeClause = (scope, column = 'l.school_id') => scope === null ? { sql: '', params: [] } : scope.length ? { sql: ` AND ${column} IN (${scope.map(() => '?').join(',')})`, params: scope } : { sql: ' AND FALSE', params: [] };

export function listLecturers(scope, { activeOnly = false, schoolId = null } = {}) {
  const s = scopeClause(scope);
  const params = [...s.params];
  let where = 'WHERE TRUE' + s.sql;
  if (activeOnly) where += ' AND l.active';
  if (schoolId) { where += ' AND l.school_id=?'; params.push(schoolId); }
  return query(`SELECT l.*,sc.code school_code,sc.name school_name,u.id user_id,u.active user_active
    FROM lecturers l JOIN schools sc ON sc.id=l.school_id LEFT JOIN users u ON u.lecturer_id=l.id ${where} ORDER BY sc.name,l.name`, params);
}

export async function getLecturer(id) {
  return (await query(`SELECT l.*,sc.code school_code,sc.name school_name,u.id user_id,u.email user_email,u.active user_active
    FROM lecturers l JOIN schools sc ON sc.id=l.school_id LEFT JOIN users u ON u.lecturer_id=l.id WHERE l.id=?`, [id]))[0];
}

const FIELDS = ['school_id', 'staff_no', 'title', 'name', 'email', 'employment_type', 'required_credits_override', 'opening_balance', 'active_from', 'active', 'notes'];
export async function saveLecturer(actor, id, data) {
  return transaction(async c => {
    const values = FIELDS.map(field => data[field] ?? null);
    if (id) {
      const before = (await query('SELECT * FROM lecturers WHERE id=? FOR UPDATE', [id], c))[0];
      await query(`UPDATE lecturers SET ${FIELDS.map(f => f + '=?').join(',')} WHERE id=?`, [...values, id], c);
      const changed = Object.fromEntries(FIELDS.filter(f => String(before[f] ?? '') !== String(data[f] ?? '')).map(f => [f, { from: before[f], to: data[f] ?? null }]));
      await audit(c, actor.id, 'lecturer_updated', 'lecturer', id, changed);
    } else {
      id = (await query(`INSERT INTO lecturers(${FIELDS.join(',')}) VALUES (${FIELDS.map(() => '?').join(',')})`, values, c)).insertId;
      await audit(c, actor.id, 'lecturer_created', 'lecturer', id, { name: data.name, school_id: data.school_id });
    }
    return id;
  });
}

export async function setLecturerActive(actor, id, active) {
  return transaction(async c => {
    await query('UPDATE lecturers SET active=? WHERE id=?', [active, id], c);
    await audit(c, actor.id, active ? 'lecturer_activated' : 'lecturer_deactivated', 'lecturer', id, {});
  });
}

/** Lecturers without a sign-in account, for the account form. */
export function lecturersWithoutAccounts(scope, includeId = null) {
  const s = scopeClause(scope);
  return query(`SELECT l.id,l.name,l.email,sc.code school_code FROM lecturers l JOIN schools sc ON sc.id=l.school_id
    LEFT JOIN users u ON u.lecturer_id=l.id WHERE (u.id IS NULL OR l.id=?) AND l.active ${s.sql} ORDER BY l.name`, [includeId ?? 0, ...s.params]);
}

// Credit adjustments ------------------------------------------------------
export function listAdjustments(lecturerId) {
  return query(`SELECT a.*,s.code semester_code,s.name semester_name,s.status semester_status,u.name created_by_name
    FROM credit_adjustments a JOIN semesters s ON s.id=a.semester_id LEFT JOIN users u ON u.id=a.created_by
    WHERE a.lecturer_id=? ORDER BY s.start_date DESC,a.id DESC`, [lecturerId]);
}
export async function addAdjustment(actor, data) {
  return transaction(async c => {
    const id = (await query('INSERT INTO credit_adjustments(lecturer_id,semester_id,credits,reason,created_by) VALUES (?,?,?,?,?)',
      [data.lecturer_id, data.semester_id, data.credits, data.reason, actor.id], c)).insertId;
    await audit(c, actor.id, 'credit_adjusted', 'lecturer', data.lecturer_id, { semester_id: data.semester_id, credits: data.credits, reason: data.reason });
    return id;
  });
}
export const getAdjustment = async id => (await query('SELECT a.*,s.status semester_status FROM credit_adjustments a JOIN semesters s ON s.id=a.semester_id WHERE a.id=?', [id]))[0];

export { scopeClause };
