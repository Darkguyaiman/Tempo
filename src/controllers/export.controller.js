import ExcelJS from 'exceljs';
import { z } from 'zod';
import { exportFilename } from '../lib/export-filename.js';
import { today } from '../lib/validation.js';
import { ensure } from '../lib/errors.js';
import { schoolScope } from '../lib/permissions.js';
import { MODES, BALANCE_LABELS } from '../lib/format.js';
import { lecturerClasses } from '../models/academic.model.js';
import { semesterLoad } from '../services/ledger.service.js';
import { notFound, selectSemester } from './helpers.js';

const HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF875042' } };
const SCHOOL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5CC95' } };
const LECTURER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6ECE5' } };
const STRIPE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF8F3' } };

/** Generic table export used by every searchable table. */
export async function table(req, res) {
  const data = z.object({ title: z.string().max(120), headers: z.array(z.string().max(300)).min(1).max(40), rows: z.array(z.array(z.union([z.string().max(10000), z.number(), z.null()])).max(40)).max(20000), context: z.object({ status: z.string().max(40).optional(), filtered: z.boolean().optional() }).passthrough().optional() }).parse(req.body);
  const columns = data.headers.map((header, index) => ({ header, index })).filter(({ header }) => !/^actions$/i.test(header.trim()));
  ensure(columns.length, 'No data columns to export.');
  const book = new ExcelJS.Workbook(); book.creator = 'Tempo';
  const sheet = book.addWorksheet('Records', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(({ header }, i) => ({ header, key: String(i), width: Math.min(48, Math.max(14, header.length + 4)) }));
  for (const row of data.rows) sheet.addRow(columns.map(({ index }) => { const v = row[index] ?? ''; return /^[+−-]?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(String(v).replace('−', '-')) : v; }));
  styleHeader(sheet.getRow(1));
  sheet.eachRow((row, n) => { row.alignment = { vertical: 'top', wrapText: true }; if (n > 1 && n % 2 === 0) row.fill = STRIPE; });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, data.rows.length + 1), column: columns.length } };
  await send(res, book, exportFilename({ title: data.title, exportedOn: today(), status: data.context?.status, filtered: data.context?.filtered }));
}

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }; row.fill = HEADER; row.height = 26; row.alignment = { vertical: 'middle', wrapText: true };
}
async function send(res, book, filename) {
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.attachment(filename);
  res.send(Buffer.from(await book.xlsx.writeBuffer()));
}

/** Lecturer loading workbook in the familiar school → lecturer → courses layout, plus a balance sheet. */
export async function loadingWorkbook(req, res) {
  const semester = await selectSemester(req, res);
  if (!semester) throw notFound('semester');
  const rows = await semesterLoad(semester.id, schoolScope(req.user));
  const book = new ExcelJS.Workbook(); book.creator = 'Tempo';
  const sheet = book.addWorksheet(semester.code, { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.mergeCells('A1:K1'); sheet.getCell('A1').value = `LECTURER LOADING · ${semester.name.toUpperCase()}`; sheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF361915' } };
  sheet.addRow([]);
  const headers = ['Course code', 'Course name', 'Section', 'Credit hours', 'Credited', 'Mode', 'Programme', 'Students', 'Schedule', 'Room', 'Notes'];
  sheet.addRow(headers); styleHeader(sheet.getRow(3));
  [14, 44, 14, 12, 10, 16, 22, 10, 26, 10, 40].forEach((w, i) => { sheet.getColumn(i + 1).width = w; });
  const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let school = null;
  for (const row of rows) {
    if (row.lecturer.school_name !== school) {
      school = row.lecturer.school_name;
      const r = sheet.addRow([school.toUpperCase()]); sheet.mergeCells(r.number, 1, r.number, headers.length); r.font = { bold: true }; r.fill = SCHOOL;
    }
    const head = sheet.addRow([row.lecturer.name.toUpperCase(), `Target ${row.target} · Loaded ${row.loaded} · Balance ${row.closing > 0 ? '+' : ''}${row.closing}`]);
    head.font = { bold: true }; head.fill = LECTURER;
    for (const cls of (await lecturerClasses(row.lecturer.id, semester.id)).filter(c => c.status === 'open')) {
      sheet.addRow([cls.subject_code, cls.subject_name, cls.section, cls.credit_hours, cls.credited, MODES[cls.mode], cls.programmes || '', cls.student_count,
        cls.day_of_week ? `${days[cls.day_of_week]} ${String(cls.start_time).slice(0, 5)}–${String(cls.end_time).slice(0, 5)}` : '', cls.room_code || '', cls.notes || '']);
    }
  }
  const summary = book.addWorksheet('Credit balances', { views: [{ state: 'frozen', ySplit: 1 }] });
  summary.columns = [['School', 22], ['Lecturer', 30], ['Employment', 12], ['Required', 10], ['Opening balance', 14], ['Adjusted target', 14], ['Loaded', 10], ['Adjustments', 12], ['Closing balance', 14], ['Status', 16]].map(([header, width]) => ({ header, width }));
  styleHeader(summary.getRow(1));
  for (const row of rows) summary.addRow([row.lecturer.school_code, row.lecturer.name, row.lecturer.employment_type === 'part_time' ? 'Part-time' : 'Full-time', row.required, row.opening, row.target, row.loaded, row.adjustment, row.closing, BALANCE_LABELS[row.status]]);
  summary.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: 10 } };
  await send(res, book, `tempo-loading-${semester.code.toLowerCase()}-${today()}.xlsx`);
}
