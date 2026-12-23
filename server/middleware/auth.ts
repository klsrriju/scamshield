import type { NextFunction, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { verifyToken, type AuthedRequest } from '../lib/security.ts';
import type { UserRole } from '../../src/shared/types.ts';

export function extractBearerToken(req: AuthedRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const payload = verifyToken(token);
    const dbUser = db
      .select({ id: users.id, email: users.email, role: users.role, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, payload.sub))
      .get();
    if (dbUser) {
      req.user = {
        sub: dbUser.id,
        email: dbUser.email,
        role: dbUser.role as UserRole,
        displayName: dbUser.displayName,
      };
    }
  } catch {
    // Optional auth treats invalid tokens as anonymous without failing public routes
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  try {
    const payload = verifyToken(token);
    const dbUser = db
      .select({ id: users.id, email: users.email, role: users.role, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, payload.sub))
      .get();
    if (!dbUser) {
      res.status(401).json({ error: 'Account not found. Please sign in again.' });
      return;
    }
    req.user = {
      sub: dbUser.id,
      email: dbUser.email,
      role: dbUser.role as UserRole,
      displayName: dbUser.displayName,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      writeAuditLog({
        actorUserId: req.user.sub,
        actorEmail: req.user.email,
        action: 'rbac_denied',
        resourceType: 'route',
        resourceId: req.path,
        outcome: 'denied',
        details: `Required role: ${allowedRoles.join(', ')}; user role: ${req.user.role}`,
      });
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
