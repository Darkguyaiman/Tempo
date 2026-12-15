import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger, requiredFor, balanceStatus, signedCredits } from '../src/lib/ledger.js';
import { assignableRoles, canDelete, canManageAccount, canManageClass, canManageLecturer, schoolScope } from '../src/lib/permissions.js';

const semesters = [
  { id: 1, code: 'AUG2025', start_date: '2025-08-01', end_date: '2025-12-31', status: 'closed', required_credits: 20, part_time_required_credits: 0 },
  { id: 2, code: 'JAN2026', start_date: '2026-01-05', end_date: '2026-05-31', status: 'active', required_credits: 20, part_time_required_credits: 0 },
  { id: 3, code: 'AUG2026', start_date: '2026-08-01', end_date: '2026-12-31', status: 'planning', required_credits: 22, part_time_required_credits: 0 },
];
const lecturer = { opening_balance: 0, employment_type: 'full_time', required_credits_override: null, active_from: '2025-08-01', active: true };

test('a shortfall becomes debt and raises the next target', () => {
  const rows = buildLedger({ lecturer, semesters, loads: new Map([[1, 16], [2, 20]]) });
  assert.deepEqual(rows.map(r => r.closing), [-4, -4, -26]);
  assert.equal(rows[1].opening, -4);
  assert.equal(rows[1].target, 24);
  assert.equal(rows[1].remaining, 4);
  assert.equal(rows[0].status, 'debt');
});

test('balances compound and surplus lowers later targets', () => {
  const rows = buildLedger({ lecturer, semesters, loads: new Map([[1, 26], [2, 18], [3, 20]]) });
  assert.deepEqual(rows.map(r => r.closing), [6, 4, 2]);
  assert.equal(rows[1].target, 14);
  assert.equal(rows[2].target, 18);
  assert.equal(rows[2].status, 'surplus');
});

test('adjustments, opening balances and snapshots feed the ledger', () => {
  const rows = buildLedger({
    lecturer: { ...lecturer, opening_balance: -2 },
    semesters,
    loads: new Map([[1, 99], [2, 20]]),
    adjustments: new Map([[2, 3]]),
    snapshots: new Map([[1, { required_credits: 20, loaded_credits: 20, adjustment_credits: 0 }]]),
  });
  assert.equal(rows[0].loaded, 20, 'a closed semester uses its frozen snapshot');
  assert.equal(rows[0].closing, -2);
  assert.equal(rows[1].closing, 1);
});

test('lecturers who start later skip earlier semesters', () => {
  const rows = buildLedger({ lecturer: { ...lecturer, active_from: '2026-01-05' }, semesters });
  assert.deepEqual(rows.map(r => r.semester_code), ['JAN2026', 'AUG2026']);
});

test('required credits honour part-time policy and personal overrides', () => {
  assert.equal(requiredFor(semesters[0], lecturer), 20);
  assert.equal(requiredFor(semesters[0], { ...lecturer, employment_type: 'part_time' }), 0);
  assert.equal(requiredFor(semesters[0], { ...lecturer, required_credits_override: 12 }), 12);
});

test('tolerance and signed formatting', () => {
  assert.equal(balanceStatus(-0.5, 1), 'balanced');
  assert.equal(balanceStatus(-1.5, 1), 'debt');
  assert.equal(signedCredits(4), '+4');
  assert.equal(signedCredits(-2.5), '−2.5');
  assert.equal(signedCredits(0), '0');
});

test('role permissions', () => {
  const superAdmin = { id: 1, role: 'super_admin' };
  const management = { id: 2, role: 'management' };
  const admin = { id: 3, role: 'admin', schoolIds: [10, 11] };
  const lecturerUser = { id: 4, role: 'lecturer' };
  assert.equal(canDelete(superAdmin), true);
  assert.equal(canDelete(management), false);
  assert.equal(schoolScope(management), null);
  assert.deepEqual(schoolScope(admin), [10, 11]);
  assert.equal(canManageLecturer(admin, { school_id: 11 }), true);
  assert.equal(canManageLecturer(admin, { school_id: 12 }), false);
  assert.equal(canManageLecturer(lecturerUser, { school_id: 10 }), false);
  assert.equal(canManageClass(admin, [12, 10]), true, 'a subject shared with one of the admin schools is in scope');
  assert.deepEqual(assignableRoles(superAdmin), ['management', 'admin', 'lecturer']);
  assert.deepEqual(assignableRoles(management), ['admin', 'lecturer']);
  assert.equal(assignableRoles(management).includes('super_admin'), false);
  assert.equal(canManageAccount(management, { id: 9, role: 'super_admin' }), false);
  assert.equal(canManageAccount(admin, { id: 9, role: 'lecturer', lecturer_school_id: 12 }), false);
  assert.equal(canManageAccount(admin, { id: 9, role: 'lecturer', lecturer_school_id: 10 }), true);
});
