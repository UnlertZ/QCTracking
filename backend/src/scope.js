import { RANK } from './permissions.js';

// Can this user record issues in the given area? (area: {id, department_id})
export function canReportInArea(user, area) {
  if (!area) return false;
  switch (user.role) {
    case 'developer':
    case 'admin':
      return true;
    case 'supervisor':
      return user.departmentId === area.department_id || user.areaIds.includes(area.id);
    case 'staff':
      return user.areaIds.includes(area.id);
    default:
      return false;
  }
}

// Can this user edit / upload photos / change status of the issue?
export function canModifyIssue(user, issue) {
  if (RANK[user.role] >= RANK.admin) return true;
  if (issue.status === 'closed') return false;
  if (user.role === 'supervisor') {
    return user.departmentId === issue.department_id || user.areaIds.includes(issue.area_id);
  }
  if (user.role === 'staff') {
    return issue.reported_by === user.id || issue.assigned_to === user.id;
  }
  return false;
}

export function canDeleteIssue(user, issue) {
  if (RANK[user.role] >= RANK.admin) return true;
  return user.role === 'supervisor' && user.departmentId === issue.department_id;
}
