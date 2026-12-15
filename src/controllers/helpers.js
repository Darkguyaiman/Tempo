import { AppError } from '../lib/errors.js';
import { id } from '../lib/validation.js';
import { defaultSemester, getSemester, listSemesters } from '../models/academic.model.js';

export const flash = (req, message, type = 'success') => { req.session.flash = { type, message }; };
export const notFound = (what = 'record') => new AppError(`This ${what} does not exist or was removed.`, 404);
export const forbidden = (message = 'You do not have permission to change this record.') => new AppError(message, 403);
export const paramId = req => id.parse(req.params.id);

/** Resolves ?semester=, then the remembered choice, then the active semester. */
export async function selectSemester(req, res) {
  const requested = Number(req.query.semester) || Number(req.session.semesterId) || null;
  let semester = requested ? await getSemester(requested) : null;
  if (!semester) semester = await defaultSemester();
  if (semester) req.session.semesterId = semester.id;
  res.locals.semesters = await listSemesters();
  res.locals.semester = semester;
  return semester;
}

/** Converts multi-value form fields to arrays. */
export const many = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
