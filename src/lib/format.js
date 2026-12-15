export const DAYS = Object.freeze({ 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' });
export const MODES = Object.freeze({ weekday: 'Weekday', weekend: 'Weekend', weekday_weekend: 'Weekday + weekend', odl: 'ODL' });
export const EMPLOYMENT = Object.freeze({ full_time: 'Full-time', part_time: 'Part-time' });
export const SEMESTER_STATUS = Object.freeze({ planning: 'Planning', active: 'Active', closed: 'Closed' });
export const BALANCE_LABELS = Object.freeze({ debt: 'Credit debt', surplus: 'Credit surplus', balanced: 'Balanced' });

/** "14:30:00" → "2:30 PM" */
export function formatTime(value) {
  const match = String(value ?? '').match(/^(\d{2}):(\d{2})/);
  if (!match) return '';
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
}
export function timeRange(start, end) {
  return start && end ? `${formatTime(start)} – ${formatTime(end)}` : '';
}
export function schedule(row) {
  if (!row.day_of_week) return 'Not scheduled';
  return [DAYS[row.day_of_week], timeRange(row.start_time, row.end_time)].filter(Boolean).join(' · ');
}
export function minutes(value) {
  const match = String(value ?? '').match(/^(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
export function classLabel(row) {
  return [row.subject_code, row.section ? `(${row.section})` : ''].filter(Boolean).join(' ');
}
