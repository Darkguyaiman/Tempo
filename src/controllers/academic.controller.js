import { z } from 'zod';
import * as academic from '../models/academic.model.js';
import { getLecturer, listLecturers } from '../models/lecturer.model.js';
import { getSettings, listRooms, listSchools } from '../models/organisation.model.js';
import { closeSemester, reopenSemester, semesterLoad, summarise } from '../services/ledger.service.js';
import { canManageClass, canManageLecturer, canManageSubject, isManager, schoolScope, inScope } from '../lib/permissions.js';
import { creditValue, date, id, optionalId, optionalText, text, time, checkbox, idList } from '../lib/validation.js';
import { AppError } from '../lib/errors.js';
import { minutes } from '../lib/format.js';
import { timetableRows, hours } from '../lib/timetable.js';
import { flash, forbidden, notFound, paramId, selectSemester } from './helpers.js';

// Semesters -----------------------------------------------------------------
export async function semestersPage(req, res) {
  res.render('pages/semesters/semesters', { title: 'Semesters', description: 'Plan semesters, set their credit requirement and close them to freeze balances.', semesters: await academic.listSemesters() });
}
export async function semesterForm(req, res) {
  const semester = req.params.id ? await academic.getSemester(paramId(req)) : null;
  if (req.params.id && !semester) throw notFound('semester');
  const settings = await getSettings();
  res.render('pages/semesters/semester-form', { title: semester ? 'Edit semester' : 'New semester', description: semester ? semester.name : 'Credit requirements start from the current load policy.', record: semester, settings });
}
const semesterSchema = z.object({
  code: text(30).transform(v => v.toUpperCase()), name: text(120), start_date: date, end_date: date,
  status: z.enum(['planning', 'active']), required_credits: creditValue(0, 200), part_time_required_credits: creditValue(0, 200),
}).refine(v => v.end_date > v.start_date, { path: ['end_date'], message: 'End date must be after the start date.' });
export async function saveSemester(req, res) {
  const recordId = req.params.id ? paramId(req) : null;
  const data = semesterSchema.parse(req.body);
  const savedId = await academic.saveSemester(req.user, recordId, data);
  flash(req, recordId ? 'Semester updated.' : 'Semester created.');
  res.redirect('/semesters/' + savedId);
}
export async function semesterDetail(req, res) {
  const semester = await academic.getSemester(paramId(req));
  if (!semester) throw notFound('semester');
  const rows = await semesterLoad(semester.id, schoolScope(req.user));
  res.render('pages/semesters/semester-detail', { title: semester.name, description: `${semester.code} · semester overview`, record: semester, summary: summarise(rows), classes: await academic.listClasses(semester.id) });
}
export async function close(req, res) {
  const count = await closeSemester(req.user, paramId(req));
  flash(req, `Semester closed. Balances for ${count} lecturers are frozen and carried forward.`);
  res.redirect('/semesters/' + req.params.id);
}
export async function reopen(req, res) {
  await reopenSemester(req.user, paramId(req));
  flash(req, 'Semester reopened. Balances are live again.');
  res.redirect('/semesters/' + req.params.id);
}

// Subjects ------------------------------------------------------------------
export async function subjectsPage(req, res) {
  res.render('pages/subjects/subjects', { title: 'Subjects', description: 'Subjects can be offered to more than one school.', subjects: await academic.listSubjects(), schools: await listSchools() });
}
export async function subjectForm(req, res) {
  const subject = req.params.id ? await academic.getSubject(paramId(req)) : null;
  if (req.params.id && !subject) throw notFound('subject');
  if (subject && !canManageSubject(req.user, subject.schoolIds)) throw forbidden('This subject is not offered by a school you manage.');
  const scope = schoolScope(req.user);
  const schools = (await listSchools({ activeOnly: true })).map(s => ({ ...s, locked: scope !== null && !scope.includes(s.id) }));
  res.render('pages/subjects/subject-form', { title: subject ? 'Edit subject' : 'New subject', description: subject ? `${subject.code} · ${subject.name}` : 'Add a subject and choose the schools that offer it.', record: subject, schools });
}
const subjectSchema = z.object({
  code: text(60).transform(v => v.toUpperCase().replace(/\s+/g, '')), name: text(200), credit_hours: creditValue(0, 40),
  level: optionalText(40), active: checkbox, school_ids: idList.refine(v => v.length > 0, 'Choose at least one school.'),
});
export async function saveSubject(req, res) {
  const recordId = req.params.id ? paramId(req) : null;
  const data = subjectSchema.parse(req.body);
  const scope = schoolScope(req.user);
  if (recordId) {
    const existing = await academic.getSubject(recordId);
    if (!existing) throw notFound('subject');
    if (!canManageSubject(req.user, existing.schoolIds)) throw forbidden('This subject is not offered by a school you manage.');
    // Admins keep other schools' offerings exactly as they were.
    if (scope !== null) data.school_ids = [...new Set([...existing.schoolIds.filter(s => !scope.includes(s)), ...data.school_ids.filter(s => scope.includes(s))])];
  } else if (scope !== null) data.school_ids = data.school_ids.filter(s => scope.includes(s));
  if (!data.school_ids.length || (scope !== null && !data.school_ids.some(s => scope.includes(s)))) throw new AppError('Choose at least one school you manage.', 422, [{ field: 'school_ids', message: 'Choose one of your schools.' }]);
  await academic.saveSubject(req.user, recordId, data);
  flash(req, recordId ? 'Subject updated.' : 'Subject created.');
  res.redirect('/subjects');
}

// Classes -------------------------------------------------------------------
export async function classesPage(req, res) {
  const semester = await selectSemester(req, res);
  const schoolId = Number(req.query.school) || null;
  const classes = semester ? await academic.listClasses(semester.id, { schoolId }) : [];
  const decorate = row => ({ ...row, editable: canManageClass(req.user, row.schoolIds) });
  res.render('pages/classes/classes', { title: 'Classes', description: 'Every taught section in the semester, with its schedule and loaded lecturers.', classes: classes.map(decorate), schools: await listSchools({ activeOnly: true }), schoolId });
}
export async function myClassesPage(req, res) {
  const semester = await selectSemester(req, res);
  const classes = semester && req.user.lecturer_id ? await academic.lecturerClasses(req.user.lecturer_id, semester.id) : [];
  res.render('pages/classes/my-classes', { title: 'My classes', description: 'Classes you are loaded into for the selected semester.', classes });
}
export async function classForm(req, res) {
  const record = req.params.id ? await academic.getClass(paramId(req)) : null;
  if (req.params.id && !record) throw notFound('class');
  if (record && !canManageClass(req.user, record.schoolIds)) throw forbidden('This class belongs to a subject outside your schools.');
  const semester = record ? await academic.getSemester(record.semester_id) : await selectSemester(req, res);
  if (!semester) throw new AppError('Create a semester before adding classes.', 409);
  if (semester.status === 'closed') throw new AppError('This semester is closed. Reopen it before changing classes.', 409);
  const subjects = (await academic.listSubjects(schoolScope(req.user), { activeOnly: true }));
  res.render('pages/classes/class-form', { title: record ? 'Edit class' : 'New class', description: `${semester.code} · ${semester.name}`, record, semester, subjects, rooms: await listRooms({ activeOnly: true }), semesters: (await academic.listSemesters()).filter(s => s.status !== 'closed'), presetSubject: Number(req.query.subject) || null });
}
const classSchema = z.object({
  semester_id: id, subject_id: id, section: z.string().trim().max(60).default(''),
  mode: z.enum(['weekday', 'weekend', 'weekday_weekend', 'odl']), programmes: optionalText(160),
  student_count: z.coerce.number().int().min(0).max(5000), room_id: optionalId,
  day_of_week: z.preprocess(v => (v === '' || v == null ? null : v), z.coerce.number().int().min(1).max(7).nullable()),
  start_time: time, end_time: time, notes: optionalText(500),
}).superRefine((v, ctx) => {
  const scheduled = [v.day_of_week, v.start_time, v.end_time].filter(x => x != null).length;
  if (scheduled && scheduled < 3) ctx.addIssue({ code: 'custom', path: [v.day_of_week == null ? 'day_of_week' : v.start_time == null ? 'start_time' : 'end_time'], message: 'Give a day, start and end time, or leave all three empty.' });
  if (v.start_time && v.end_time && minutes(v.end_time) <= minutes(v.start_time)) ctx.addIssue({ code: 'custom', path: ['end_time'], message: 'End time must be after the start time.' });
});
export async function saveClass(req, res) {
  const recordId = req.params.id ? paramId(req) : null;
  const data = classSchema.parse(req.body);
  const subject = await academic.getSubject(data.subject_id);
  if (!subject) throw notFound('subject');
  if (!canManageClass(req.user, subject.schoolIds)) throw forbidden('You can only create classes for subjects your schools offer.');
  if (recordId) {
    const existing = await academic.getClass(recordId);
    if (!existing) throw notFound('class');
    if (!canManageClass(req.user, existing.schoolIds)) throw forbidden();
    if (existing.semester_id !== data.semester_id && existing.lecturer_count) throw new AppError('Remove loaded lecturers before moving this class to another semester.', 409, [{ field: 'semester_id', message: 'Class has loaded lecturers.' }]);
  }
  const savedId = await academic.saveClass(req.user, recordId, data);
  flash(req, recordId ? 'Class updated.' : 'Class created. Load a lecturer next.');
  res.redirect('/classes/' + savedId);
}
export async function classDetail(req, res) {
  const record = await academic.getClass(paramId(req));
  if (!record) throw notFound('class');
  const assignments = await academic.classLecturers(record.id);
  const editable = canManageClass(req.user, record.schoolIds) && record.semester_status !== 'closed';
  const assigned = new Set(assignments.map(a => a.lecturer_id));
  const candidates = editable ? (await listLecturers(schoolScope(req.user), { activeOnly: true })).filter(l => !assigned.has(l.id)) : [];
  res.render('pages/classes/class-detail', {
    title: `${record.subject_code}${record.section ? ' · ' + record.section : ''}`, description: record.subject_name, record, assignments, editable, candidates,
    canRemove: assignment => editable && inScope(req.user, assignment.school_id),
  });
}
export async function setClassStatus(req, res) {
  const record = await academic.getClass(paramId(req));
  if (!record) throw notFound('class');
  if (!canManageClass(req.user, record.schoolIds)) throw forbidden();
  const status = req.path.endsWith('/cancel') ? 'cancelled' : 'open';
  await academic.setClassStatus(req.user, record.id, status);
  flash(req, status === 'cancelled' ? 'Class cancelled. Its credits no longer count towards loading.' : 'Class restored.');
  res.redirect('/classes/' + record.id);
}

// Loading -------------------------------------------------------------------
const assignSchema = z.object({ lecturer_id: id, credit_hours: creditValue(0, 40), role: z.enum(['lead', 'co_teacher']).default('lead') });
/** Loads a lecturer from the lecturer page, where the class is chosen in the form. */
export async function assignFromLecturer(req, res) {
  req.body.lecturer_id = req.params.id;
  req.params.id = String(req.body.class_id ?? '');
  req.body.return_to = 'lecturer';
  return assign(req, res);
}
export async function assign(req, res) {
  const record = await academic.getClass(paramId(req));
  if (!record) throw notFound('class');
  const data = assignSchema.parse(req.body);
  const lecturer = await getLecturer(data.lecturer_id);
  if (!lecturer) throw notFound('lecturer');
  if (!canManageLecturer(req.user, lecturer)) throw forbidden('You can only load lecturers from your schools.');
  if (!lecturer.active) throw new AppError('Reactivate this lecturer before loading classes.', 409);
  await academic.assignLecturer(req.user, { ...data, class_id: record.id });
  flash(req, `${lecturer.name} loaded with ${data.credit_hours} credits.`);
  res.redirect(req.body.return_to === 'lecturer' ? `/lecturers/${lecturer.id}?semester=${record.semester_id}` : '/classes/' + record.id);
}
export async function unassign(req, res) {
  const assignment = await academic.getAssignment(paramId(req));
  if (!assignment) throw notFound('loading');
  if (!canManageLecturer(req.user, { school_id: assignment.school_id })) throw forbidden('You can only change loading for lecturers in your schools.');
  if (assignment.semester_status === 'closed') throw new AppError('This semester is closed.', 409);
  await academic.unassign(req.user, assignment);
  flash(req, 'Lecturer removed from the class.');
  res.redirect(req.body.return_to === 'lecturer' ? `/lecturers/${assignment.lecturer_id}?semester=${assignment.semester_id}` : '/classes/' + assignment.class_id);
}

export async function loadCheck(req, res) {
  const semester = await selectSemester(req, res);
  const schoolId = Number(req.query.school) || null;
  const rows = semester ? await semesterLoad(semester.id, schoolScope(req.user), { schoolId }) : [];
  const status = ['debt', 'surplus', 'balanced'].includes(req.query.status) ? req.query.status : '';
  const scope = schoolScope(req.user);
  const schools = (await listSchools({ activeOnly: true })).filter(s => scope === null || scope.includes(s.id));
  res.render('pages/loading/loading', { title: 'Load check', description: 'Every lecturer’s target, loaded credits and carried balance for the semester.', rows: status ? rows.filter(r => r.status === status) : rows, summary: summarise(rows), settings: await getSettings(), schools, schoolId, status });
}

// Timetable -----------------------------------------------------------------
export async function timetable(req, res) {
  const semester = await selectSemester(req, res);
  let classes = [];
  const lecturerId = req.user.role === 'lecturer' ? req.user.lecturer_id : Number(req.query.lecturer) || null;
  if (semester && (req.user.role !== 'lecturer' || lecturerId)) classes = await academic.listClasses(semester.id, { schoolId: Number(req.query.school) || null, lecturerId });
  classes = classes.filter(c => c.status === 'open');
  const scheduled = classes.filter(c => c.day_of_week && c.start_time);
  const day = Number(req.query.day) || (scheduled.length ? Math.min(...scheduled.map(c => c.day_of_week)) : 1);
  const rooms = await listRooms({ activeOnly: true });
  res.render('pages/timetable/timetable', {
    title: 'Timetable', description: req.user.role === 'lecturer' ? 'Your weekly teaching schedule.' : 'Weekly room schedule for the semester. Rooms run down the side, hours across.',
    day, scheduled, unscheduled: classes.filter(c => !c.day_of_week || !c.start_time), hours,
    grid: timetableRows(scheduled, rooms, day, { showEmptyRooms: req.user.isStaff && !lecturerId }),
    dayCounts: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(d => [d, scheduled.filter(c => c.day_of_week === d).length])),
    schools: req.user.isStaff ? await listSchools({ activeOnly: true }) : [], lecturers: req.user.isStaff ? await listLecturers(null, { activeOnly: true }) : [],
    schoolId: Number(req.query.school) || null, lecturerId, isManager: isManager(req.user),
  });
}
