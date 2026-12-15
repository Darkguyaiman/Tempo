import { query, transaction } from '../config/database.js';
import { buildLedger, round2 } from '../lib/ledger.js';
import { AppError } from '../lib/errors.js';
import { audit } from '../models/audit.model.js';
import { getSettings } from '../models/organisation.model.js';
import { scopeClause } from '../models/lecturer.model.js';

const keyed = rows => {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.lecturer_id)) map.set(row.lecturer_id, new Map());
    map.get(row.lecturer_id).set(row.semester_id, row.value ?? row);
  }
  return map;
};

/** Loads everything needed to compute ledgers for the given lecturers. */
async function ledgerInputs(lecturerIds, connection) {
  const run = (sql, params = []) => query(sql, params, connection || undefined);
  const semesters = await run('SELECT * FROM semesters ORDER BY start_date, id');
  if (!lecturerIds.length) return { semesters, loads: new Map(), adjustments: new Map(), snapshots: new Map() };
  const marks = lecturerIds.map(() => '?').join(',');
  const [loads, adjustments, snapshots] = await Promise.all([
    run(`SELECT cl.lecturer_id,c.semester_id,SUM(cl.credit_hours) value FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id
      WHERE c.status='open' AND cl.lecturer_id IN (${marks}) GROUP BY cl.lecturer_id,c.semester_id`, lecturerIds),
    run(`SELECT lecturer_id,semester_id,SUM(credits) value FROM credit_adjustments WHERE lecturer_id IN (${marks}) GROUP BY lecturer_id,semester_id`, lecturerIds),
    run(`SELECT * FROM load_snapshots WHERE lecturer_id IN (${marks})`, lecturerIds),
  ]);
  return { semesters, loads: keyed(loads), adjustments: keyed(adjustments), snapshots: keyed(snapshots) };
}

function ledgerFor(lecturer, inputs, tolerance) {
  return buildLedger({
    lecturer, semesters: inputs.semesters, tolerance,
    loads: inputs.loads.get(lecturer.id) || new Map(),
    adjustments: inputs.adjustments.get(lecturer.id) || new Map(),
    snapshots: inputs.snapshots.get(lecturer.id) || new Map(),
  });
}

/** Full balance history for one lecturer, oldest first. */
export async function lecturerLedger(lecturer) {
  const [inputs, settings] = await Promise.all([ledgerInputs([lecturer.id]), getSettings()]);
  return ledgerFor(lecturer, inputs, settings.balance_tolerance);
}

/** The load check for one semester: one row per lecturer in scope. */
export async function semesterLoad(semesterId, scope, { schoolId = null } = {}) {
  const s = scopeClause(scope);
  const params = [...s.params];
  let where = 'WHERE TRUE' + s.sql;
  if (schoolId) { where += ' AND l.school_id=?'; params.push(schoolId); }
  const lecturers = await query(`SELECT l.*,sc.code school_code,sc.name school_name,
      (SELECT COUNT(*) FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id WHERE cl.lecturer_id=l.id AND c.semester_id=? AND c.status='open') class_count
    FROM lecturers l JOIN schools sc ON sc.id=l.school_id ${where} ORDER BY sc.name,l.name`, [semesterId, ...params]);
  const [inputs, settings] = await Promise.all([ledgerInputs(lecturers.map(l => l.id)), getSettings()]);
  const rows = [];
  for (const lecturer of lecturers) {
    const entry = ledgerFor(lecturer, inputs, settings.balance_tolerance).find(row => row.semester_id === Number(semesterId));
    if (entry) rows.push({ ...entry, lecturer });
  }
  return rows;
}

export function summarise(rows) {
  const sum = key => round2(rows.reduce((total, row) => total + row[key], 0));
  return {
    lecturers: rows.length,
    loaded: sum('loaded'),
    required: sum('required'),
    target: sum('target'),
    debt: rows.filter(r => r.status === 'debt').length,
    surplus: rows.filter(r => r.status === 'surplus').length,
    balanced: rows.filter(r => r.status === 'balanced').length,
    totalDebt: round2(rows.filter(r => r.closing < 0).reduce((t, r) => t + r.closing, 0)),
    totalSurplus: round2(rows.filter(r => r.closing > 0).reduce((t, r) => t + r.closing, 0)),
    unloaded: rows.filter(r => r.loaded === 0 && r.required > 0).length,
  };
}

/** Freezes every applicable lecturer's figures so later edits cannot change history. */
export async function closeSemester(actor, semesterId) {
  return transaction(async c => {
    const semester = (await query('SELECT * FROM semesters WHERE id=? FOR UPDATE', [semesterId], c))[0];
    if (!semester) throw new AppError('Semester not found.', 404);
    if (semester.status === 'closed') throw new AppError('This semester is already closed.', 409);
    const earlier = (await query("SELECT code FROM semesters WHERE start_date<? AND status<>'closed' ORDER BY start_date LIMIT 1", [semester.start_date], c))[0];
    if (earlier) throw new AppError(`Close ${earlier.code} first. Balances carry forward in semester order.`, 409);
    const lecturers = await query('SELECT * FROM lecturers', [], c);
    const inputs = await ledgerInputs(lecturers.map(l => l.id), c);
    const settings = await getSettings();
    let count = 0;
    for (const lecturer of lecturers) {
      const row = ledgerFor(lecturer, inputs, settings.balance_tolerance).find(entry => entry.semester_id === semester.id);
      if (!row) continue;
      await query(`INSERT INTO load_snapshots(semester_id,lecturer_id,required_credits,loaded_credits,adjustment_credits,opening_balance,closing_balance)
        VALUES (?,?,?,?,?,?,?)`, [semester.id, lecturer.id, row.required, row.loaded, row.adjustment, row.opening, row.closing], c);
      count++;
    }
    await query("UPDATE semesters SET status='closed',closed_at=NOW(),closed_by=? WHERE id=?", [actor.id, semester.id], c);
    await audit(c, actor.id, 'semester_closed', 'semester', semester.id, { lecturers_snapshotted: count });
    return count;
  });
}

export async function reopenSemester(actor, semesterId) {
  return transaction(async c => {
    const semester = (await query('SELECT * FROM semesters WHERE id=? FOR UPDATE', [semesterId], c))[0];
    if (!semester || semester.status !== 'closed') throw new AppError('Only a closed semester can be reopened.', 409);
    const later = (await query("SELECT code FROM semesters WHERE start_date>? AND status='closed' ORDER BY start_date DESC LIMIT 1", [semester.start_date], c))[0];
    if (later) throw new AppError(`Reopen ${later.code} first. Later closed semesters depend on this balance.`, 409);
    await query('DELETE FROM load_snapshots WHERE semester_id=?', [semester.id], c);
    await query("UPDATE semesters SET status='active',closed_at=NULL,closed_by=NULL WHERE id=?", [semester.id], c);
    await audit(c, actor.id, 'semester_reopened', 'semester', semester.id, {});
  });
}
