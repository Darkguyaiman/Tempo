// Pure credit-balance arithmetic. A positive balance is a surplus (the lecturer
// taught more than required and may take fewer credits later); a negative
// balance is a debt that raises the next semester's target. Balances compound
// from one semester to the next indefinitely.

export const round2 = value => Math.round((Number(value) || 0) * 100) / 100;

/** The credits a lecturer must carry in a semester before any balance is applied. */
export function requiredFor(semester, lecturer) {
  if (lecturer.required_credits_override !== null && lecturer.required_credits_override !== undefined && lecturer.required_credits_override !== '') {
    return round2(lecturer.required_credits_override);
  }
  return round2(lecturer.employment_type === 'part_time' ? semester.part_time_required_credits : semester.required_credits);
}

/** Whether a semester counts towards a lecturer's ledger. */
export function applies(semester, lecturer, { loaded = 0, adjustment = 0, snapshot = null } = {}) {
  if (snapshot) return true;
  if (String(semester.end_date) < String(lecturer.active_from)) return false;
  if (!lecturer.active && semester.status !== 'closed') return loaded > 0 || adjustment !== 0;
  return true;
}

export function balanceStatus(closing, tolerance = 0) {
  if (closing < -Math.abs(tolerance)) return 'debt';
  if (closing > Math.abs(tolerance)) return 'surplus';
  return 'balanced';
}

/**
 * Builds a lecturer's ledger across semesters (sorted oldest first).
 * loads, adjustments and snapshots are Maps keyed by semester id.
 */
export function buildLedger({ lecturer, semesters, loads = new Map(), adjustments = new Map(), snapshots = new Map(), tolerance = 0 }) {
  const ordered = [...semesters].sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)) || a.id - b.id);
  let balance = round2(lecturer.opening_balance);
  const rows = [];
  for (const semester of ordered) {
    const snapshot = snapshots.get(semester.id) || null;
    const loaded = round2(snapshot ? snapshot.loaded_credits : loads.get(semester.id) || 0);
    const adjustment = round2(snapshot ? snapshot.adjustment_credits : adjustments.get(semester.id) || 0);
    if (!applies(semester, lecturer, { loaded, adjustment, snapshot })) continue;
    const required = round2(snapshot ? snapshot.required_credits : requiredFor(semester, lecturer));
    const opening = balance;
    const target = round2(Math.max(0, required - opening));
    const closing = round2(opening + loaded + adjustment - required);
    balance = closing;
    rows.push({
      semester_id: semester.id, semester_code: semester.code, semester_name: semester.name, semester_status: semester.status,
      required, opening, target, loaded, adjustment, variance: round2(loaded + adjustment - required), closing,
      remaining: round2(Math.max(0, target - loaded - adjustment)), frozen: Boolean(snapshot),
      status: balanceStatus(closing, tolerance),
    });
  }
  return rows;
}

/** Formats a signed credit balance for display, e.g. "+4", "−2.5", "0". */
export function signedCredits(value) {
  const number = round2(value);
  if (number === 0) return '0';
  const text = Math.abs(number).toLocaleString('en-MY', { maximumFractionDigits: 2 });
  return (number > 0 ? '+' : '−') + text;
}

export function credits(value) {
  return round2(value).toLocaleString('en-MY', { maximumFractionDigits: 2 });
}
