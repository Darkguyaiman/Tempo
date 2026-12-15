import { AppError } from '../lib/errors.js';
import { ZodError } from 'zod';
export function errors(error, req, res, next) {
  if (res.headersSent) return next(error);
  let message = error.message; let status = error.status || 500;
  if (error instanceof ZodError) { status = 422; message = error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(' '); }
  if (error.name === 'MulterError') { status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400; message = error.code === 'LIMIT_FILE_SIZE' ? 'Choose a profile picture up to 5 MB.' : 'Upload one JPG, PNG or WebP picture.'; }
  if (error.code === 'ER_DUP_ENTRY') { status = 409; message = 'A record with this code, email or combination already exists.'; }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') { status = 422; message = 'A selected record is no longer available. Reload the form and select it again.'; }
  if (error.code === 'ER_ROW_IS_REFERENCED_2') { status = 409; message = 'Other records still depend on this one. Remove or move them first.'; }
  if (status >= 500) { console.error(`[${new Date().toISOString()}]`, error.code || error.name, error.message); message = 'The request could not be completed. Please try again. If it continues, contact your administrator.'; }
  if (req.get('x-form-submit') === '1') return res.status(status).json({ message, errors: error instanceof ZodError ? error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })) : error instanceof AppError ? error.fieldErrors : [] });
  res.status(status).render('pages/system/error', { title: status === 404 ? 'Page not found' : status === 403 ? 'Access restricted' : 'Request could not be completed', status, message });
}
