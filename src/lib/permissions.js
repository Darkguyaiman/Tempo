// Role model
// super_admin  hidden; created only from the command line or database; may permanently delete.
// management   everything except permanent deletion; visible to everyone.
// admin        creates and edits within the schools assigned to them.
// lecturer     read-only access to their own classes, timetable and balance.

export const ROLE_LABELS = Object.freeze({ super_admin: 'Super Admin', management: 'Management', admin: 'Admin', lecturer: 'Lecturer' });

export const isSuperAdmin = user => user?.role === 'super_admin';
export const isManager = user => ['super_admin', 'management'].includes(user?.role);
export const isStaff = user => ['super_admin', 'management', 'admin'].includes(user?.role);
export const isLecturer = user => user?.role === 'lecturer';
export const canDelete = isSuperAdmin;

/** null means every school; otherwise the list of school ids in scope. */
export function schoolScope(user) {
  if (isManager(user)) return null;
  if (user?.role === 'admin') return (user.schoolIds || []).map(Number);
  return [];
}
export function inScope(user, schoolId) {
  const scope = schoolScope(user);
  return scope === null || scope.includes(Number(schoolId));
}
export function anyInScope(user, schoolIds = []) {
  const scope = schoolScope(user);
  return scope === null || schoolIds.some(id => scope.includes(Number(id)));
}

export const canManageOrganisation = isManager; // schools, rooms, semesters, load policy
export const canManageLecturer = (user, lecturer) => isStaff(user) && inScope(user, lecturer.school_id);
export const canManageSubject = (user, schoolIds) => isStaff(user) && anyInScope(user, schoolIds);
export const canManageClass = (user, subjectSchoolIds) => isStaff(user) && anyInScope(user, subjectSchoolIds);
export const canAdjustCredits = (user, lecturer) => canManageLecturer(user, lecturer);

/** Account roles the signed-in user may assign. Super Admin is never assignable in the app. */
export function assignableRoles(user) {
  if (isSuperAdmin(user)) return ['management', 'admin', 'lecturer'];
  if (user?.role === 'management') return ['admin', 'lecturer'];
  if (user?.role === 'admin') return ['lecturer'];
  return [];
}

export function canManageAccount(user, account, lecturerSchoolId = account?.lecturer_school_id) {
  if (!account || account.role === 'super_admin') return false;
  if (Number(account.id) === Number(user?.id)) return false;
  if (isSuperAdmin(user)) return true;
  if (user?.role === 'management') return ['admin', 'lecturer'].includes(account.role);
  if (user?.role === 'admin') return account.role === 'lecturer' && lecturerSchoolId != null && inScope(user, lecturerSchoolId);
  return false;
}
