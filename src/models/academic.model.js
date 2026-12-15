import { query, transaction } from '../config/database.js';
import { audit } from './audit.model.js';
import { AppError } from '../lib/errors.js';
import { scopeClause } from './lecturer.model.js';

// Semesters ---------------------------------------------------------------
export function listSemesters() {
  return query(`SELECT s.*,
      (SELECT COUNT(*) FROM classes c WHERE c.semester_id=s.id AND c.status='open') class_count,
      (SELECT COALESCE(SUM(cl.credit_hours),0) FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id WHERE c.semester_id=s.id AND c.status='open') loaded_credits,
      (SELECT COUNT(DISTINCT cl.lecturer_id) FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id WHERE c.semester_id=s.id AND c.status='open') lecturer_count
    FROM semesters s ORDER BY s.start_date DESC`);
}
export const getSemester = async id => (await query('SELECT * FROM semesters WHERE id=?', [id]))[0];
export async function defaultSemester() {
  return (await query("SELECT * FROM semesters ORDER BY status='active' DESC, status='planning' DESC, start_date DESC LIMIT 1"))[0] || null;
}
export async function saveSemester(actor, id, data) {
  return transaction(async c => {
    const values = [data.code, data.name, data.start_date, data.end_date, data.required_credits, data.part_time_required_credits];
    if (id) {
      const current = (await query('SELECT status FROM semesters WHERE id=? FOR UPDATE', [id], c))[0];
      if (current?.status === 'closed') throw new AppError('Reopen this semester before changing it.', 409);
      await query('UPDATE semesters SET code=?,name=?,start_date=?,end_date=?,required_credits=?,part_time_required_credits=?,status=? WHERE id=?', [...values, data.status, id], c);
      await audit(c, actor.id, 'semester_updated', 'semester', id, data);
    } else {
      id = (await query('INSERT INTO semesters(code,name,start_date,end_date,required_credits,part_time_required_credits,status,created_by) VALUES (?,?,?,?,?,?,?,?)', [...values, data.status, actor.id], c)).insertId;
      await audit(c, actor.id, 'semester_created', 'semester', id, data);
    }
    return id;
  });
}

// Subjects ----------------------------------------------------------------
export async function listSubjects(scope = null, { activeOnly = false } = {}) {
  const s = scopeClause(scope, 'ss2.school_id');
  const rows = await query(`SELECT sub.*,
      GROUP_CONCAT(DISTINCT sc.code ORDER BY sc.code SEPARATOR ', ') school_codes,
      GROUP_CONCAT(DISTINCT sc.id) school_ids_csv
    FROM subjects sub LEFT JOIN subject_schools ss ON ss.subject_id=sub.id LEFT JOIN schools sc ON sc.id=ss.school_id
    WHERE ${activeOnly ? 'sub.active' : 'TRUE'} ${scope === null ? '' : `AND EXISTS (SELECT 1 FROM subject_schools ss2 WHERE ss2.subject_id=sub.id ${s.sql})`}
    GROUP BY sub.id ORDER BY sub.code`, s.params);
  return rows.map(withSchoolIds);
}
const withSchoolIds = row => row && ({ ...row, schoolIds: String(row.school_ids_csv || '').split(',').filter(Boolean).map(Number) });
export async function getSubject(id) {
  return withSchoolIds((await query(`SELECT sub.*,GROUP_CONCAT(DISTINCT sc.code ORDER BY sc.code SEPARATOR ', ') school_codes,GROUP_CONCAT(DISTINCT sc.id) school_ids_csv
    FROM subjects sub LEFT JOIN subject_schools ss ON ss.subject_id=sub.id LEFT JOIN schools sc ON sc.id=ss.school_id WHERE sub.id=? GROUP BY sub.id`, [id]))[0]);
}
export async function saveSubject(actor, id, data) {
  return transaction(async c => {
    const values = [data.code, data.name, data.credit_hours, data.level, data.active];
    if (id) await query('UPDATE subjects SET code=?,name=?,credit_hours=?,level=?,active=? WHERE id=?', [...values, id], c);
    else id = (await query('INSERT INTO subjects(code,name,credit_hours,level,active,created_by) VALUES (?,?,?,?,?,?)', [...values, actor.id], c)).insertId;
    await query('DELETE FROM subject_schools WHERE subject_id=?', [id], c);
    for (const schoolId of data.school_ids) await query('INSERT INTO subject_schools(subject_id,school_id) VALUES (?,?)', [id, schoolId], c);
    await audit(c, actor.id, 'subject_saved', 'subject', id, data);
    return id;
  });
}

// Classes -----------------------------------------------------------------
const CLASS_SELECT = `SELECT c.*,sub.code subject_code,sub.name subject_name,sub.credit_hours,r.code room_code,r.capacity room_capacity,r.online room_online,r.room_type,
    sem.code semester_code,sem.status semester_status,
    (SELECT GROUP_CONCAT(DISTINCT ss.school_id) FROM subject_schools ss WHERE ss.subject_id=c.subject_id) school_ids_csv,
    (SELECT GROUP_CONCAT(DISTINCT sc.code ORDER BY sc.code SEPARATOR ', ') FROM subject_schools ss JOIN schools sc ON sc.id=ss.school_id WHERE ss.subject_id=c.subject_id) school_codes,
    (SELECT GROUP_CONCAT(l.name ORDER BY cl.role,l.name SEPARATOR ', ') FROM class_lecturers cl JOIN lecturers l ON l.id=cl.lecturer_id WHERE cl.class_id=c.id) lecturer_names,
    (SELECT COUNT(*) FROM class_lecturers cl WHERE cl.class_id=c.id) lecturer_count
  FROM classes c JOIN subjects sub ON sub.id=c.subject_id JOIN semesters sem ON sem.id=c.semester_id LEFT JOIN rooms r ON r.id=c.room_id`;

export async function listClasses(semesterId, { schoolId = null, lecturerId = null } = {}) {
  const params = [semesterId];
  let where = ' WHERE c.semester_id=?';
  if (schoolId) { where += ' AND EXISTS (SELECT 1 FROM subject_schools ss WHERE ss.subject_id=c.subject_id AND ss.school_id=?)'; params.push(schoolId); }
  if (lecturerId) { where += ' AND EXISTS (SELECT 1 FROM class_lecturers cl WHERE cl.class_id=c.id AND cl.lecturer_id=?)'; params.push(lecturerId); }
  return (await query(CLASS_SELECT + where + ' ORDER BY sub.code,c.section,c.mode', params)).map(withSchoolIds);
}
export async function getClass(id) { return withSchoolIds((await query(CLASS_SELECT + ' WHERE c.id=?', [id]))[0]); }

async function assertRoomFree(c, data, id) {
  if (!data.room_id || !data.day_of_week || !data.start_time) return;
  const clash = (await query(`SELECT c.id,sub.code FROM classes c JOIN subjects sub ON sub.id=c.subject_id JOIN rooms r ON r.id=c.room_id
    WHERE c.semester_id=? AND c.room_id=? AND c.day_of_week=? AND c.status='open' AND c.id<>? AND r.online=FALSE
      AND c.start_time<? AND c.end_time>? LIMIT 1`, [data.semester_id, data.room_id, data.day_of_week, id || 0, data.end_time, data.start_time], c))[0];
  if (clash) throw new AppError(`That room is already booked for ${clash.code} at an overlapping time.`, 409, [{ field: 'room_id', message: `Clashes with ${clash.code}.` }]);
}

const CLASS_FIELDS = ['semester_id', 'subject_id', 'section', 'mode', 'programmes', 'student_count', 'room_id', 'day_of_week', 'start_time', 'end_time', 'notes'];
export async function saveClass(actor, id, data) {
  return transaction(async c => {
    const semester = (await query('SELECT status FROM semesters WHERE id=? FOR UPDATE', [data.semester_id], c))[0];
    if (!semester) throw new AppError('Choose a semester.', 422);
    if (semester.status === 'closed') throw new AppError('This semester is closed. Reopen it before changing classes.', 409);
    await assertRoomFree(c, data, id);
    const values = CLASS_FIELDS.map(f => data[f] ?? null);
    if (id) {
      await query(`UPDATE classes SET ${CLASS_FIELDS.map(f => f + '=?').join(',')} WHERE id=?`, [...values, id], c);
      await audit(c, actor.id, 'class_updated', 'class', id, data);
    } else {
      id = (await query(`INSERT INTO classes(${CLASS_FIELDS.join(',')},created_by) VALUES (${CLASS_FIELDS.map(() => '?').join(',')},?)`, [...values, actor.id], c)).insertId;
      await audit(c, actor.id, 'class_created', 'class', id, data);
    }
    return id;
  });
}
export async function setClassStatus(actor, id, status) {
  return transaction(async c => {
    const row = (await query('SELECT s.status FROM classes c JOIN semesters s ON s.id=c.semester_id WHERE c.id=? FOR UPDATE', [id], c))[0];
    if (row?.status === 'closed') throw new AppError('This semester is closed.', 409);
    await query('UPDATE classes SET status=? WHERE id=?', [status, id], c);
    await audit(c, actor.id, status === 'cancelled' ? 'class_cancelled' : 'class_restored', 'class', id, {});
  });
}

// Loading -----------------------------------------------------------------
export function classLecturers(classId) {
  return query(`SELECT cl.*,l.name lecturer_name,l.title,l.school_id,sc.code school_code,l.employment_type,u.name assigned_by_name
    FROM class_lecturers cl JOIN lecturers l ON l.id=cl.lecturer_id JOIN schools sc ON sc.id=l.school_id LEFT JOIN users u ON u.id=cl.assigned_by
    WHERE cl.class_id=? ORDER BY cl.role,l.name`, [classId]);
}
export function lecturerClasses(lecturerId, semesterId) {
  return query(`SELECT cl.id assignment_id,cl.credit_hours credited,cl.role,c.*,sub.code subject_code,sub.name subject_name,sub.credit_hours,r.code room_code,
      (SELECT GROUP_CONCAT(l2.name SEPARATOR ', ') FROM class_lecturers cl2 JOIN lecturers l2 ON l2.id=cl2.lecturer_id WHERE cl2.class_id=c.id AND cl2.lecturer_id<>cl.lecturer_id) co_teachers
    FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id JOIN subjects sub ON sub.id=c.subject_id LEFT JOIN rooms r ON r.id=c.room_id
    WHERE cl.lecturer_id=? AND c.semester_id=? ORDER BY c.status, c.day_of_week IS NULL, c.day_of_week, c.start_time, sub.code`, [lecturerId, semesterId]);
}
export const getAssignment = async id => (await query(`SELECT cl.*,c.semester_id,s.status semester_status,l.school_id FROM class_lecturers cl
  JOIN classes c ON c.id=cl.class_id JOIN semesters s ON s.id=c.semester_id JOIN lecturers l ON l.id=cl.lecturer_id WHERE cl.id=?`, [id]))[0];

export async function assignLecturer(actor, data) {
  return transaction(async c => {
    const cls = (await query(`SELECT c.*,s.status semester_status FROM classes c JOIN semesters s ON s.id=c.semester_id WHERE c.id=? FOR UPDATE`, [data.class_id], c))[0];
    if (!cls) throw new AppError('This class no longer exists.', 404);
    if (cls.semester_status === 'closed') throw new AppError('This semester is closed. Reopen it before changing loading.', 409);
    if (cls.status === 'cancelled') throw new AppError('Restore this class before loading lecturers into it.', 409);
    if (cls.day_of_week && cls.start_time) {
      const clash = (await query(`SELECT sub.code FROM class_lecturers cl JOIN classes c ON c.id=cl.class_id JOIN subjects sub ON sub.id=c.subject_id
        WHERE cl.lecturer_id=? AND c.semester_id=? AND c.id<>? AND c.status='open' AND c.day_of_week=? AND c.start_time<? AND c.end_time>? LIMIT 1`,
        [data.lecturer_id, cls.semester_id, cls.id, cls.day_of_week, cls.end_time, cls.start_time], c))[0];
      if (clash) throw new AppError(`This lecturer already teaches ${clash.code} at an overlapping time.`, 409, [{ field: 'lecturer_id', message: `Timetable clash with ${clash.code}.` }]);
    }
    const result = await query(`INSERT INTO class_lecturers(class_id,lecturer_id,credit_hours,role,assigned_by) VALUES (?,?,?,?,?)
      ON DUPLICATE KEY UPDATE credit_hours=VALUES(credit_hours),role=VALUES(role),assigned_by=VALUES(assigned_by)`,
      [data.class_id, data.lecturer_id, data.credit_hours, data.role, actor.id], c);
    await audit(c, actor.id, 'lecturer_loaded', 'class', data.class_id, { lecturer_id: data.lecturer_id, credit_hours: data.credit_hours, role: data.role });
    return result.insertId;
  });
}
export async function unassign(actor, assignment) {
  return transaction(async c => {
    await query('DELETE FROM class_lecturers WHERE id=?', [assignment.id], c);
    await audit(c, actor.id, 'lecturer_unloaded', 'class', assignment.class_id, { lecturer_id: assignment.lecturer_id, credit_hours: assignment.credit_hours });
  });
}
