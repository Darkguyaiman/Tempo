import { z } from 'zod';
import { query, transaction } from '../config/database.js';
import { audit } from '../models/audit.model.js';
import { AppError } from '../lib/errors.js';
import { flash, notFound, paramId } from './helpers.js';

// Permanent deletion is reserved for Super Admins. Each type lists what goes with it.
const TYPES = {
  semester: { table: 'semesters', label: r => `${r.code} · ${r.name}`, back: '/semesters', deps: [
    ['Classes', 'SELECT COUNT(*) n FROM classes WHERE semester_id=?'],
    ['Lecturer loadings', 'SELECT COUNT(*) n FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id WHERE c.semester_id=?'],
    ['Credit adjustments', 'SELECT COUNT(*) n FROM credit_adjustments WHERE semester_id=?'],
    ['Frozen balances', 'SELECT COUNT(*) n FROM load_snapshots WHERE semester_id=?']] },
  class: { table: 'classes', label: r => `Class #${r.id}`, back: '/classes', deps: [['Lecturer loadings', 'SELECT COUNT(*) n FROM class_lecturers WHERE class_id=?']], closedCheck: 'SELECT s.status FROM classes c JOIN semesters s ON s.id=c.semester_id WHERE c.id=?' },
  subject: { table: 'subjects', label: r => `${r.code} · ${r.name}`, back: '/subjects', deps: [
    ['Classes in all semesters', 'SELECT COUNT(*) n FROM classes WHERE subject_id=?'],
    ['Lecturer loadings', 'SELECT COUNT(*) n FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id WHERE c.subject_id=?']] },
  lecturer: { table: 'lecturers', label: r => r.name, back: '/lecturers', deps: [
    ['Class loadings', 'SELECT COUNT(*) n FROM class_lecturers WHERE lecturer_id=?'],
    ['Credit adjustments', 'SELECT COUNT(*) n FROM credit_adjustments WHERE lecturer_id=?'],
    ['Frozen balances', 'SELECT COUNT(*) n FROM load_snapshots WHERE lecturer_id=?'],
    ['Linked sign-in account (unlinked, not deleted)', 'SELECT COUNT(*) n FROM users WHERE lecturer_id=?']] },
  school: { table: 'schools', label: r => `${r.code} · ${r.name}`, back: '/settings/schools', deps: [
    ['Subject offerings', 'SELECT COUNT(*) n FROM subject_schools WHERE school_id=?'],
    ['Admin assignments', 'SELECT COUNT(*) n FROM admin_schools WHERE school_id=?']],
    blockers: [['Lecturers (move or delete them first)', 'SELECT COUNT(*) n FROM lecturers WHERE school_id=?']] },
  room: { table: 'rooms', label: r => r.code, back: '/settings/rooms', deps: [['Classes using it (room cleared)', 'SELECT COUNT(*) n FROM classes WHERE room_id=?']] },
  user: { table: 'users', label: r => `${r.name} · ${r.email}`, back: '/settings/users', deps: [['School assignments', 'SELECT COUNT(*) n FROM admin_schools WHERE user_id=?']] },
  adjustment: { table: 'credit_adjustments', label: r => `${Number(r.credits) > 0 ? '+' : ''}${r.credits} credits · ${r.reason}`, back: '/lecturers', deps: [], closedCheck: 'SELECT s.status FROM credit_adjustments a JOIN semesters s ON s.id=a.semester_id WHERE a.id=?' },
};

async function review(type, id) {
  const config = TYPES[type];
  if (!config) throw notFound('record type');
  const record = (await query(`SELECT * FROM ${config.table} WHERE id=?`, [id]))[0];
  if (!record) throw notFound('record');
  const count = async ([label, sql]) => ({ label, count: Number((await query(sql, [id]))[0].n) });
  const deps = await Promise.all(config.deps.map(count));
  const blockers = (await Promise.all((config.blockers || []).map(count))).filter(b => b.count);
  if (config.closedCheck && (await query(config.closedCheck, [id]))[0]?.status === 'closed') blockers.push({ label: 'Its semester is closed (reopen it first)', count: 1 });
  if (type === 'user' && record.role === 'super_admin' && Number((await query("SELECT COUNT(*) n FROM users WHERE role='super_admin' AND active")) [0].n) <= 1) blockers.push({ label: 'This is the last active Super Admin', count: 1 });
  if (type === 'semester' && record.status === 'closed' && (await query("SELECT 1 FROM semesters WHERE start_date>? AND status='closed' LIMIT 1", [record.start_date])).length) blockers.push({ label: 'A later closed semester depends on its balances', count: 1 });
  return { config, record, deps, blockers, fingerprint: JSON.stringify(deps.map(d => d.count)) };
}

export async function confirmPage(req, res) {
  const type = req.params.type; const id = paramId(req);
  if (type === 'user' && id === req.user.id) throw new AppError('You cannot delete your own account.', 409);
  const data = await review(type, id);
  res.render('pages/settings/delete-confirm', { title: 'Permanently delete', description: 'This cannot be undone.', type, id, label: data.config.label(data.record), ...data });
}

export async function destroy(req, res) {
  const type = req.params.type; const id = paramId(req);
  if (type === 'user' && id === req.user.id) throw new AppError('You cannot delete your own account.', 409);
  const body = z.object({ confirmation: z.string(), fingerprint: z.string() }).parse(req.body);
  if (body.confirmation.trim() !== 'DELETE') throw new AppError('Type DELETE to confirm.', 422, [{ field: 'confirmation', message: 'Type DELETE in capitals.' }]);
  const data = await review(type, id);
  if (data.blockers.length) throw new AppError('Resolve the listed blockers before deleting.', 409);
  if (data.fingerprint !== body.fingerprint) throw new AppError('Related records changed since you reviewed this. Review the counts again.', 409);
  const label = data.config.label(data.record);
  await transaction(async c => {
    await query(`DELETE FROM ${data.config.table} WHERE id=?`, [id], c);
    await audit(c, req.user.id, 'permanently_deleted', type, id, { label, removed: Object.fromEntries(data.deps.map(d => [d.label, d.count])) });
  });
  flash(req, `${label} was permanently deleted.`);
  res.redirect(type === 'adjustment' ? `/lecturers/${data.record.lecturer_id}` : data.config.back);
}
