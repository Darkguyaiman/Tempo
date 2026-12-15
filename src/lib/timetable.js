import { minutes } from './format.js';

export const DAY_START = 8 * 60;
export const DAY_END = 22 * 60;
const SLOT = 15;
export const hours = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => DAY_START / 60 + i);

/** Places classes on a 15-minute grid. Overlapping classes in one room get extra lanes. */
export function timetableRows(classes, rooms, day, { showEmptyRooms = true } = {}) {
  const todays = classes.filter(c => c.day_of_week === day).sort((a, b) => minutes(a.start_time) - minutes(b.start_time));
  const groups = new Map();
  const keyFor = c => c.room_id ? 'room-' + c.room_id : 'none';
  for (const room of rooms) if (showEmptyRooms && !room.online) groups.set('room-' + room.id, { room, items: [] });
  for (const c of todays) {
    const key = keyFor(c);
    if (!groups.has(key)) groups.set(key, { room: c.room_id ? rooms.find(r => r.id === c.room_id) || { code: c.room_code, room_type: c.room_type, capacity: c.room_capacity } : null, items: [] });
    groups.get(key).items.push(c);
  }
  const rows = [];
  for (const { room, items } of groups.values()) {
    const lanes = [];
    for (const item of items) {
      const start = Math.max(DAY_START, minutes(item.start_time));
      const end = Math.min(DAY_END, Math.max(start + SLOT, minutes(item.end_time)));
      const placed = { ...item, col: 2 + Math.round((start - DAY_START) / SLOT), span: Math.max(1, Math.round((end - start) / SLOT)), end };
      let lane = lanes.find(l => l.at(-1).end <= start);
      if (!lane) lanes.push(lane = []);
      lane.push(placed);
    }
    if (!lanes.length) lanes.push([]);
    lanes.forEach((items, index) => rows.push({ room, first: index === 0, lanes: lanes.length, items }));
  }
  return rows;
}
