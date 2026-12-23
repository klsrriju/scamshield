import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export function writeAuditLog(entry: {
  actorUserId: number | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  outcome: 'allowed' | 'denied' | 'error';
  details?: string;
}): void {
  try {
    db.insert(auditLogs)
      .values({
        actorUserId: entry.actorUserId,
        actorEmail: entry.actorEmail ?? null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId !== undefined && entry.resourceId !== null ? String(entry.resourceId) : null,
        outcome: entry.outcome,
        details: (entry.details ?? '').slice(0, 500),
        createdAt: new Date().toISOString(),
      })
      .run();
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}
