import { z } from 'zod';
import * as lecturers from '../models/lecturer.model.js';
import { listClasses, lecturerClasses, getSemester } from '../models/academic.model.js';
import { listSchools } from '../models/organisation.model.js';
import { lecturerLedger, semesterLoad } from '../services/ledger.service.js';
import { canManageLecturer, inScope, schoolScope, canManageClass } from '../lib/permissions.js';
import { checkbox, creditValue, date, id, optionalCredits, optionalEmail, optionalText, text, today } from '../lib/validation.js';
import { AppError } from '../lib/errors.js';
import { flash, forbidden, notFound, paramId, selectSemester } from './helpers.js';

export async function lecturersPage(req, res) {
  const semester = await selectSemester(req, res);
  const scope = schoolScope(req.user);
  const schoolId = Number(req.query.school) || null;
  const list = await lecturers.listLecturers(scope, { schoolId });
  const load = semester ? new Map((await semesterLoad(semester.id, scope, { schoolId })).map(row => [row.lecturer.id, row])) : new Map();
  res.render('pages/lecturers/lecturers', {
    title: 'Lecturers', description: scope === null ? 'All lecturers across schools. Each lecturer belongs to one school.' : 'Lecturers in the schools assigned to you.',
    lecturers: list.map(l => ({ ...l, load: load.get(l.id) })), schools: (await listSchools({ activeOnly: true })).filter(s => scope === null || scope.includes(s.id)), schoolId,
  });
}

export async function lecturerForm(req, res) {
  const record = req.params.id ? await lecturers.getLecturer(paramId(req)) : null;
  if (req.params.id && !record) throw notFound('lecturer');
  if (record && !canManageLecturer(req.user, record)) throw forbidden('This lecturer belongs to a school you do not manage.');
  const scope = schoolScope(req.user);
  res.render('pages/lecturers/lecturer-form', {
    title: record ? 'Edit lecturer' : 'New lecturer', description: record ? record.name : 'Lecturers belong to exactly one school.',
    record, schools: (await listSchools({ activeOnly: true })).filter(s => scope === null || scope.includes(s.id)), defaultActiveFrom: today(),
  });
}

const lecturerSchema = z.object({
  school_id: id, staff_no: optionalText(40), title: optionalText(40), name: text(140), email: optionalEmail,
  employment_type: z.enum(['full_time', 'part_time']), required_credits_override: optionalCredits,
  opening_balance: creditValue(-500, 500), active_from: date, active: checkbox, notes: optionalText(500),
});
export async function saveLecturer(req, res) {
  const recordId = req.params.id ? paramId(req) : null;
  const data = lecturerSchema.parse(req.body);
  if (!inScope(req.user, data.school_id)) throw forbidden('Choose one of your schools.');
  if (recordId) {
    const existing = await lecturers.getLecturer(recordId);
    if (!existing) throw notFound('lecturer');
    if (!canManageLecturer(req.user, existing)) throw forbidden();
    // Only Management may rewrite the balance a lecturer started with.
    if (!req.user.isManager) data.opening_balance = Number(existing.opening_balance);
  } else if (!req.user.isManager) data.opening_balance = 0;
  const savedId = await lecturers.saveLecturer(req.user, recordId, data);
  flash(req, recordId ? 'Lecturer updated.' : 'Lecturer added.');
  res.redirect('/lecturers/' + savedId);
}

export async function toggleLecturer(req, res) {
  const record = await lecturers.getLecturer(paramId(req));
  if (!record) throw notFound('lecturer');
  if (!canManageLecturer(req.user, record)) throw forbidden();
  await lecturers.setLecturerActive(req.user, record.id, !record.active);
  flash(req, record.active ? 'Lecturer deactivated. They no longer accrue credit requirements in open semesters.' : 'Lecturer reactivated.');
  res.redirect('/lecturers/' + record.id);
}

/** Lecturer profile with the selected semester's loading and full balance history. */
export async function lecturerDetail(req, res) {
  const lecturerId = req.params.id ? paramId(req) : req.user.lecturer_id;
  if (!lecturerId) throw new AppError('Your account is not linked to a lecturer profile yet. Ask an administrator to link it.', 404);
  const record = await lecturers.getLecturer(lecturerId);
  if (!record) throw notFound('lecturer');
  const own = Number(req.user.lecturer_id) === Number(record.id);
  if (!own && !(req.user.isStaff && inScope(req.user, record.school_id))) throw forbidden('You can only view lecturers in your schools.');
  const semester = await selectSemester(req, res);
  const ledger = await lecturerLedger(record);
  const current = semester ? ledger.find(row => row.semester_id === semester.id) : null;
  const classes = semester ? await lecturerClasses(record.id, semester.id) : [];
  const editable = req.user.isStaff && canManageLecturer(req.user, record) && semester && semester.status !== 'closed';
  let available = [];
  if (editable && record.active) {
    const loaded = new Set(classes.map(c => c.id));
    available = (await listClasses(semester.id)).filter(c => c.status === 'open' && !loaded.has(c.id) && canManageClass(req.user, c.schoolIds));
  }
  res.render('pages/lecturers/lecturer-detail', {
    title: record.name, description: `${record.school_name} · ${record.employment_type === 'part_time' ? 'Part-time' : 'Full-time'}${record.staff_no ? ' · ' + record.staff_no : ''}`,
    record, ledger, current, classes, editable, available, adjustments: await lecturers.listAdjustments(record.id), own,
  });
}

const adjustmentSchema = z.object({ semester_id: id, credits: creditValue(-100, 100).refine(v => v !== 0, 'Enter a non-zero amount.'), reason: text(300) });
export async function addAdjustment(req, res) {
  const record = await lecturers.getLecturer(paramId(req));
  if (!record) throw notFound('lecturer');
  if (!canManageLecturer(req.user, record)) throw forbidden();
  const data = adjustmentSchema.parse(req.body);
  const semester = await getSemester(data.semester_id);
  if (!semester) throw notFound('semester');
  if (semester.status === 'closed') throw new AppError('This semester is closed. Reopen it before adjusting credits.', 409);
  await lecturers.addAdjustment(req.user, { ...data, lecturer_id: record.id });
  flash(req, `Credit adjustment of ${data.credits > 0 ? '+' : ''}${data.credits} recorded.`);
  res.redirect(`/lecturers/${record.id}?semester=${data.semester_id}`);
}
