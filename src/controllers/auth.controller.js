import { hasPhoto } from '../services/profile-photo.service.js';
import { z } from 'zod';
import { findByEmail, changePassword, passwordHash } from '../models/user.model.js';
import { verifyPassword, hashPassword } from '../lib/password.js';
import { audit } from '../models/audit.model.js';
import { AppError } from '../lib/errors.js';
import { flash } from './helpers.js';

let dummyHash;
export function loginPage(req, res) { if (req.user) return res.redirect('/'); res.render('pages/account/login', { title: 'Sign in', error: null }); }
export async function login(req, res) {
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 190);
  const password = String(req.body.password || '').slice(0, 200);
  const user = await findByEmail(email); dummyHash ||= await hashPassword('LoadLedger-constant-time-unknown-user');
  const valid = await verifyPassword(password, user?.password_hash || dummyHash);
  if (!user || !valid) return res.status(401).render('pages/account/login', { title: 'Sign in', error: 'Email or password is incorrect.' });
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.userId = user.id;
  await audit(null, user.id, 'signed_in', 'user', user.id, {});
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.redirect('/');
}
export async function logout(req, res) {
  await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
  res.clearCookie('loadledger.sid'); res.redirect('/login');
}

export async function accountPage(req, res) { res.render('pages/account/profile', { title: 'Your account', description: 'Your profile picture, sign-in details and password.', hasPhoto: await hasPhoto(req.user.id) }); }
export async function updatePassword(req, res) {
  const data = z.object({ current_password: z.string().min(1).max(200), password: z.string().min(12, 'Use at least 12 characters.').max(200), confirm_password: z.string().max(200) })
    .refine(v => v.password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match.' }).parse(req.body);
  if (!await verifyPassword(data.current_password, await passwordHash(req.user.id))) throw new AppError('Your current password is incorrect.', 422, [{ field: 'current_password', message: 'Incorrect password.' }]);
  await changePassword(req.user.id, await hashPassword(data.password));
  await new Promise(resolve => req.session.regenerate(() => resolve()));
  req.session.userId = req.user.id;
  flash(req, 'Password changed. Other devices have been signed out.');
  res.redirect('/account');
}
