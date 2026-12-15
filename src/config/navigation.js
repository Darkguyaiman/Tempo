// staff: Super Admin, Management and Admin. manager: Super Admin and Management. lecturer: lecturer accounts.
export const navigation = [
  { group: 'WORKSPACE', items: [
    { href: '/', label: 'Overview', icon: 'layout-dashboard' },
    { href: '/timetable', label: 'Timetable', icon: 'calendar-days' },
  ] },
  { group: 'LOADING', items: [
    { href: '/loading', label: 'Load check', icon: 'gauge', staff: true },
    { href: '/classes', label: 'Classes', icon: 'presentation', staff: true },
    { href: '/my/classes', label: 'My classes', icon: 'presentation', lecturer: true },
    { href: '/my/balance', label: 'My credit balance', icon: 'sigma', lecturer: true },
  ] },
  { group: 'ACADEMIC SETUP', staff: true, items: [
    { href: '/lecturers', label: 'Lecturers', icon: 'graduation-cap', staff: true },
    { href: '/subjects', label: 'Subjects', icon: 'book-open', staff: true },
    { href: '/semesters', label: 'Semesters', icon: 'calendar-range', staff: true },
  ] },
  { group: 'ADMINISTRATION', staff: true, items: [
    { href: '/settings', label: 'Settings', icon: 'settings', staff: true },
    { href: '/audit', label: 'Audit log', icon: 'history', manager: true },
  ] },
];
export function visibleNavigation(user) {
  const allowed = item => (!item.staff || user.isStaff) && (!item.manager || user.isManager) && (!item.lecturer || user.role === 'lecturer');
  return navigation.filter(allowed).map(section => ({ ...section, items: section.items.filter(allowed) })).filter(section => section.items.length);
}

export const settingsSections = Object.freeze({
  schools: { label: 'Schools', description: 'Schools own lecturers and offer subjects. Admins are scoped to schools.', add: 'Add school', group: 'Organisation', manager: true },
  rooms: { label: 'Rooms', description: 'Classrooms, labs, halls and online rooms with capacity for timetabling.', add: 'Add room', group: 'Organisation', manager: true },
  users: { label: 'User accounts', description: 'Sign-in access for Management, Admins and Lecturers, and admin school assignments.', add: 'Create account', group: 'People & access' },
  policy: { label: 'Load policy', description: 'Required credits per semester and how balances are judged.', add: null, group: 'Credit rules', manager: true },
});
