import { randomBytes, timingSafeEqual } from 'node:crypto';
import { findUser } from '../models/user.model.js';
import { AppError } from '../lib/errors.js';
import { isManager, isStaff, isSuperAdmin } from '../lib/permissions.js';

export async function authentication(req, res, next) {
  try {
    req.user = req.session.userId ? await findUser(req.session.userId) : null;
    if (req.session.userId && !req.user) req.session.userId = null;
    if (req.user) Object.assign(req.user, { isSuperAdmin: isSuperAdmin(req.user), isManager: isManager(req.user), isStaff: isStaff(req.user) });
    res.locals.user = req.user;
    next();
  } catch (error) { next(error); }
}
export function requireAuth(req, res, next) { if (!req.user) return res.redirect('/login'); next(); }
const guard = (test, message) => (req, res, next) => test(req.user) ? next() : next(new AppError(message, 403));
export const requireStaff = guard(isStaff, 'Lecturer accounts can only view their own loading.');
export const requireManager = guard(isManager, 'Only Management can change this.');
export const requireSuperAdmin = guard(isSuperAdmin, 'Only a Super Admin can permanently delete records.');

export function csrf(req, res, next) {
  req.session.csrf ||= randomBytes(32).toString('hex'); res.locals.csrf = req.session.csrf;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const expected = Buffer.from(req.session.csrf); const received = Buffer.from(String(req.get('x-csrf-token') || req.body?._csrf || ''));
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return next(new AppError('Your form expired. Reload this page and submit again.', 403));
    const origin = req.get('origin');
    const sameOrigin = `${req.protocol}://${req.get('host')}`;
    if ((origin && origin !== 'null' && origin !== sameOrigin) || (origin === 'null' && req.get('sec-fetch-site') !== 'same-origin')) return next(new AppError('Cross-site requests are not permitted.', 403));
  }
  next();
}
