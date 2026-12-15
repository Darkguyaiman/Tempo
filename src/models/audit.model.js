import { query } from '../config/database.js';

export function audit(connection, actorId, action, entityType, entityId, details = {}) {
  return query('INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)',
    [actorId ?? null, action, entityType, entityId ?? null, JSON.stringify(details)], connection || undefined);
}

export function listAudit({ limit = 500, entityType = null } = {}) {
  const where = entityType ? 'WHERE a.entity_type=?' : '';
  return query(`SELECT a.id,a.action,a.entity_type,a.entity_id,a.details,a.created_at,u.name actor_name,u.role actor_role
    FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ${where} ORDER BY a.id DESC LIMIT ${Number(limit)}`, entityType ? [entityType] : []);
}

export function recentAudit(limit = 8) { return listAudit({ limit }); }
