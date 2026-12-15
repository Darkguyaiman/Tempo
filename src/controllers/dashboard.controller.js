import { listClasses, lecturerClasses } from '../models/academic.model.js';
import { getLecturer } from '../models/lecturer.model.js';
import { listSchools } from '../models/organisation.model.js';
import { recentAudit } from '../models/audit.model.js';
import { lecturerLedger, semesterLoad, summarise } from '../services/ledger.service.js';
import { schoolScope } from '../lib/permissions.js';
import { round2 } from '../lib/ledger.js';
import { selectSemester } from './helpers.js';

export async function dashboard(req, res) {
  const semester = await selectSemester(req, res);
  if (req.user.role === 'lecturer') return lecturerDashboard(req, res, semester);
  const scope = schoolScope(req.user);
  const rows = semester ? await semesterLoad(semester.id, scope) : [];
  const classes = semester ? (await listClasses(semester.id)).filter(c => c.status === 'open' && (scope === null || c.schoolIds.some(id => scope.includes(id)))) : [];
  const schools = (await listSchools({ activeOnly: true })).filter(s => scope === null || scope.includes(s.id));
  const bySchool = schools.map(school => {
    const own = rows.filter(r => r.lecturer.school_id === school.id);
    return { ...school, lecturers: own.length, loaded: round2(own.reduce((t, r) => t + r.loaded, 0)), target: round2(own.reduce((t, r) => t + r.target, 0)), debt: own.filter(r => r.status === 'debt').length };
  }).filter(s => s.lecturers);
  res.render('pages/workspace/dashboard', {
    title: 'Overview', description: semester ? `${semester.name} · ${req.user.role === 'admin' ? 'your schools' : 'all schools'}` : 'Create a semester to begin loading.',
    summary: summarise(rows), bySchool,
    attention: rows.filter(r => r.status === 'debt').sort((a, b) => a.closing - b.closing).slice(0, 6),
    surplus: rows.filter(r => r.status === 'surplus').sort((a, b) => b.closing - a.closing).slice(0, 4),
    classStats: { total: classes.length, unloaded: classes.filter(c => !c.lecturer_count).length, unscheduled: classes.filter(c => !c.day_of_week).length, students: classes.reduce((t, c) => t + c.student_count, 0) },
    unloadedClasses: classes.filter(c => !c.lecturer_count).slice(0, 6),
    activity: req.user.isManager ? await recentAudit(8) : [],
  });
}

async function lecturerDashboard(req, res, semester) {
  const lecturer = req.user.lecturer_id ? await getLecturer(req.user.lecturer_id) : null;
  const ledger = lecturer ? await lecturerLedger(lecturer) : [];
  res.render('pages/workspace/lecturer-dashboard', {
    title: 'Overview', description: semester ? semester.name : 'No semester has been set up yet.',
    lecturer, ledger, current: semester ? ledger.find(r => r.semester_id === semester.id) : null,
    classes: lecturer && semester ? (await lecturerClasses(lecturer.id, semester.id)).filter(c => c.status === 'open') : [],
  });
}
