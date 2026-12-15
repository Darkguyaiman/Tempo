import { query, transaction } from '../config/database.js';
import { audit } from './audit.model.js';

export const findByEmail = async email => (await query('SELECT * FROM users WHERE email=? AND active=TRUE', [email]))[0];

export async function findUser(id) {
  const user = (await query(`SELECT u.id,u.name,u.email,u.role,u.lecturer_id,l.school_id lecturer_school_id
    FROM users u LEFT JOIN lecturers l ON l.id=u.lecturer_id WHERE u.id=? AND u.active=TRUE`, [id]))[0];
  if (!user) return null;
  user.schoolIds = user.role === 'admin' ? (await query('SELECT school_id FROM admin_schools WHERE user_id=?', [id])).map(row => row.school_id) : [];
  return user;
}

export async function getAccount(id) {
  const account = (await query(`SELECT u.id,u.name,u.email,u.role,u.lecturer_id,u.active,l.school_id lecturer_school_id
    FROM users u LEFT JOIN lecturers l ON l.id=u.lecturer_id WHERE u.id=?`, [id]))[0];
  if (account) account.schoolIds = (await query('SELECT school_id FROM admin_schools WHERE user_id=?', [id])).map(row => row.school_id);
  return account;
}

/** Super Admin accounts are only listed to other Super Admins. */
export async function listAccounts({ includeSuperAdmins = false } = {}) {
  const rows = await query(`SELECT u.id,u.name,u.email,u.role,u.active,u.lecturer_id,u.created_at,l.name lecturer_name,l.school_id lecturer_school_id,
      ls.code lecturer_school_code,
      (SELECT GROUP_CONCAT(s.code ORDER BY s.code SEPARATOR ', ') FROM admin_schools a JOIN schools s ON s.id=a.school_id WHERE a.user_id=u.id) admin_schools,
      (SELECT GROUP_CONCAT(a.school_id) FROM admin_schools a WHERE a.user_id=u.id) admin_school_ids
    FROM users u LEFT JOIN lecturers l ON l.id=u.lecturer_id LEFT JOIN schools ls ON ls.id=l.school_id
    ${includeSuperAdmins ? '' : "WHERE u.role<>'super_admin'"}
    ORDER BY FIELD(u.role,'super_admin','management','admin','lecturer'),u.name`);
  return rows.map(row => ({ ...row, schoolIds: String(row.admin_school_ids || '').split(',').filter(Boolean).map(Number) }));
}

export async function createAccount(actor, data, hash) {
  return transaction(async c => {
    const result = await query('INSERT INTO users(name,email,password_hash,role,lecturer_id,created_by) VALUES (?,?,?,?,?,?)',
      [data.name, data.email, hash, data.role, data.role === 'lecturer' ? data.lecturer_id : null, actor.id], c);
    if (data.role === 'admin') for (const schoolId of data.school_ids) await query('INSERT INTO admin_schools(user_id,school_id,assigned_by) VALUES (?,?,?)', [result.insertId, schoolId, actor.id], c);
    await audit(c, actor.id, 'account_created', 'user', result.insertId, { role: data.role, email: data.email, schools: data.school_ids });
    return result.insertId;
  });
}

export async function updateAccount(actor, id, data, hash) {
  return transaction(async c => {
    await query('UPDATE users SET name=?,email=?,role=?,lecturer_id=? WHERE id=?', [data.name, data.email, data.role, data.role === 'lecturer' ? data.lecturer_id : null, id], c);
    if (hash) {
      await query('UPDATE users SET password_hash=? WHERE id=?', [hash, id], c);
      await query("DELETE FROM sessions WHERE JSON_EXTRACT(data,'$.userId')=?", [id], c);
    }
    await query('DELETE FROM admin_schools WHERE user_id=?', [id], c);
    if (data.role === 'admin') for (const schoolId of data.school_ids) await query('INSERT INTO admin_schools(user_id,school_id,assigned_by) VALUES (?,?,?)', [id, schoolId, actor.id], c);
    await audit(c, actor.id, 'account_updated', 'user', id, { role: data.role, email: data.email, schools: data.school_ids, password_reset: Boolean(hash) });
  });
}

export async function setAccountActive(actor, id, active) {
  return transaction(async c => {
    await query('UPDATE users SET active=? WHERE id=?', [active, id], c);
    if (!active) await query("DELETE FROM sessions WHERE JSON_EXTRACT(data,'$.userId')=?", [id], c);
    await audit(c, actor.id, active ? 'account_activated' : 'account_deactivated', 'user', id, {});
  });
}

export async function changePassword(id, hash) {
  return transaction(async c => {
    await query('UPDATE users SET password_hash=? WHERE id=?', [hash, id], c);
    await query("DELETE FROM sessions WHERE JSON_EXTRACT(data,'$.userId')=?", [id], c);
    await audit(c, id, 'password_changed', 'user', id, {});
  });
}

export const passwordHash = async id => (await query('SELECT password_hash FROM users WHERE id=?', [id]))[0]?.password_hash;
