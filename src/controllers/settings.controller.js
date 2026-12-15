import { z } from 'zod';
import { settingsSections } from '../config/navigation.js';
import * as org from '../models/organisation.model.js';
import * as users from '../models/user.model.js';
import { getLecturer, lecturersWithoutAccounts } from '../models/lecturer.model.js';
import { listAudit } from '../models/audit.model.js';
import { assignableRoles, canManageAccount, isManager, schoolScope, inScope, ROLE_LABELS } from '../lib/permissions.js';
import { hashPassword } from '../lib/password.js';
import { checkbox, creditValue, email, idList, optionalId, text } from '../lib/validation.js';
import { AppError } from '../lib/errors.js';
import { flash, forbidden, notFound, paramId } from './helpers.js';

const visibleSections = user => Object.fromEntries(Object.entries(settingsSections).filter(([, s]) => !s.manager || isManager(user)));
function section(req) {
  const sections = visibleSections(req.user);
  const key = req.params.section;
  if (!sections[key]) throw new AppError(settingsSections[key] ? 'Only Management can change this setting.' : 'This settings page does not exist.', settingsSections[key] ? 403 : 404);
  return { key, config: sections[key], sections };
}

export async function index(req, res) {
  const [schools, rooms, accounts, settings] = await Promise.all([org.listSchools(), org.listRooms(), users.listAccounts({ includeSuperAdmins: req.user.isSuperAdmin }), org.getSettings()]);
  res.render('pages/settings/settings', {
    title: 'Settings', description: 'Organisation, people and credit rules.', sections: visibleSections(req.user),
    counts: { schools: schools.length, rooms: rooms.length, accounts: accounts.filter(a => a.active).length, required: settings.required_credits },
  });
}

async function listData(req, key) {
  if (key === 'schools') return { schools: await org.listSchools() };
  if (key === 'rooms') return { rooms: await org.listRooms() };
  if (key === 'policy') return { settings: await org.getSettings() };
  // Admins see Management (always visible), themselves and lecturer accounts in their schools. Super Admins stay hidden.
  const accounts = (await users.listAccounts({ includeSuperAdmins: req.user.isSuperAdmin }))
    .filter(a => req.user.role !== 'admin' || a.role === 'management' || (a.role === 'lecturer' && inScope(req.user, a.lecturer_school_id)) || a.id === req.user.id);
  return { accounts: accounts.map(a => ({ ...a, manageable: canManageAccount(req.user, a) })), roleLabels: ROLE_LABELS };
}

export async function sectionPage(req, res) {
  const { key, config, sections } = section(req);
  res.render('pages/settings/settings-list', { title: config.label, description: config.description, section: key, config, sections, canAdd: Boolean(config.add) && (key !== 'users' || assignableRoles(req.user).length), ...await listData(req, key) });
}

export async function form(req, res) {
  const { key, config, sections } = section(req);
  if (!config.add) throw notFound('form');
  let record = null;
  if (req.params.id) {
    record = key === 'schools' ? await org.getSchool(paramId(req)) : key === 'rooms' ? await org.getRoom(paramId(req)) : await users.getAccount(paramId(req));
    if (!record) throw notFound('record');
    if (key === 'users' && !canManageAccount(req.user, record)) throw forbidden('You cannot edit this account.');
  }
  const extra = key === 'users' ? {
    roles: assignableRoles(req.user).map(value => ({ value, label: ROLE_LABELS[value] })),
    schools: await org.listSchools({ activeOnly: true }),
    lecturers: await lecturersWithoutAccounts(schoolScope(req.user), record?.lecturer_id),
    presetLecturer: Number(req.query.lecturer) || null,
  } : {};
  res.render('pages/settings/settings-form', { title: record ? `Edit ${config.label.toLowerCase().replace(/s$/, '')}` : config.add, description: config.description, section: key, config, sections, record, ...extra });
}

const schoolSchema = z.object({ code: text(20).transform(v => v.toUpperCase()), name: text(160), active: checkbox });
const roomSchema = z.object({ code: text(40), room_type: text(60), capacity: z.coerce.number().int().min(1).max(5000), online: checkbox, active: checkbox });
const accountSchema = z.object({
  name: text(140), email, role: z.enum(['management', 'admin', 'lecturer']),
  lecturer_id: optionalId, school_ids: idList, password: z.string().max(200).optional().default(''),
});

export async function save(req, res) {
  const { key } = section(req);
  const recordId = req.params.id ? paramId(req) : null;
  if (key === 'schools') { await org.saveSchool(req.user, recordId, schoolSchema.parse(req.body)); flash(req, 'School saved.'); return res.redirect('/settings/schools'); }
  if (key === 'rooms') { await org.saveRoom(req.user, recordId, roomSchema.parse(req.body)); flash(req, 'Room saved.'); return res.redirect('/settings/rooms'); }
  if (key === 'policy') return savePolicy(req, res);
  const data = accountSchema.parse(req.body);
  if (!assignableRoles(req.user).includes(data.role)) throw forbidden('You cannot assign this role.');
  const fieldError = (field, message) => new AppError(message, 422, [{ field, message }]);
  if (data.role === 'lecturer') {
    if (!data.lecturer_id) throw fieldError('lecturer_id', 'Choose the lecturer profile this account signs in as.');
    const lecturer = await getLecturer(data.lecturer_id);
    if (!lecturer || !inScope(req.user, lecturer.school_id)) throw fieldError('lecturer_id', 'Choose a lecturer from your schools.');
  }
  if (data.role === 'admin' && !data.school_ids.length) throw fieldError('school_ids', 'Assign at least one school to this admin.');
  if (!recordId && data.password.length < 12) throw fieldError('password', 'Use at least 12 characters.');
  if (recordId && data.password && data.password.length < 12) throw fieldError('password', 'Use at least 12 characters, or leave blank to keep the current password.');
  const hash = data.password ? await hashPassword(data.password) : null;
  if (recordId) {
    const account = await users.getAccount(recordId);
    if (!account || !canManageAccount(req.user, account)) throw forbidden('You cannot edit this account.');
    await users.updateAccount(req.user, recordId, data, hash);
    flash(req, 'Account updated.' + (hash ? ' The new password signs out existing sessions.' : ''));
  } else {
    await users.createAccount(req.user, data, hash);
    flash(req, `${ROLE_LABELS[data.role]} account created.`);
  }
  res.redirect('/settings/users');
}

export async function toggleAccount(req, res) {
  const account = await users.getAccount(paramId(req));
  if (!account || !canManageAccount(req.user, account)) throw forbidden('You cannot change this account.');
  await users.setAccountActive(req.user, account.id, !account.active);
  flash(req, account.active ? 'Account deactivated. It can no longer sign in.' : 'Account reactivated.');
  res.redirect('/settings/users');
}

const policySchema = z.object({
  required_credits: creditValue(0, 200), part_time_required_credits: creditValue(0, 200), balance_tolerance: creditValue(0, 20), apply_to_open: checkbox,
});
async function savePolicy(req, res) {
  const { apply_to_open: applyToOpen, ...data } = policySchema.parse(req.body);
  const updated = await org.saveSettings(req.user, data, { applyToOpen });
  flash(req, applyToOpen ? `Load policy saved and applied to ${updated} open semester(s).` : 'Load policy saved. New semesters will use it.');
  res.redirect('/settings/policy');
}

export async function auditPage(req, res) {
  res.render('pages/settings/audit', { title: 'Audit log', description: 'Every change, who made it and when. Latest 500 events.', events: await listAudit({ limit: 500 }) });
}
