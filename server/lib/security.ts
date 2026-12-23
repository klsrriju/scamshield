import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../../src/shared/types.ts';

// Ephemeral fallback secret avoids hardcoding credentials in source code.
// Set JWT_SECRET in production environment variables for persistence across restarts.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || EPHEMERAL_SECRET;
}

export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
  displayName: string;
}

export interface AuthedRequest extends Request {
  user?: JwtPayload;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

export function verifyToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('Invalid token payload');
  }
  const obj = decoded as Record<string, unknown>;
  const sub = Number(obj.sub);
  if (!Number.isInteger(sub) || sub <= 0) {
    throw new Error('Invalid token subject');
  }
  return {
    sub,
    email: String(obj.email ?? ''),
    role: (obj.role as UserRole) || 'user',
    displayName: String(obj.displayName ?? ''),
  };
}

export function isAdminEmail(email: string): boolean {
  const raw = process.env.ADMIN_EMAIL || 'krijutom3@gmail.com';
  const allowed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

/**
 * Simple in-memory sliding-window rate limiter for sensitive API routes.
 */
export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const buckets = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const authed = (req as AuthedRequest).user;
    const identity = authed ? `user:${authed.sub}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const key = `${options.keyPrefix}:${identity}`;
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const hits = (buckets.get(key) || []).filter((t) => t > windowStart);

    if (hits.length >= options.max) {
      res.status(429).json({
        error: 'Too many requests. Please pause briefly and try again.',
        retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      });
      return;
    }

    hits.push(now);
    buckets.set(key, hits);
    next();
  };
}

/**
 * SSRF validation for outbound URL threat-intelligence checks.
 * Allows only public http:/https: URLs; blocks loopback, private, link-local,
 * metadata endpoints, and raw non-public IP addresses.
 */
export function validatePublicUrlForExternalCheck(rawUrl: string): {
  ok: true;
  parsed: URL;
} | {
  ok: false;
  reason: string;
} {
  let candidate = rawUrl.trim();
  if (!candidate) return { ok: false, reason: 'URL cannot be empty.' };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs may be checked externally.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URLs containing embedded credentials are blocked for privacy.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0'
  ) {
    return { ok: false, reason: 'Local, internal, or metadata destinations are blocked.' };
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const octets = host.split('.').map(Number);
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return { ok: false, reason: 'Private, loopback, link-local, or reserved IPv4 addresses are blocked.' };
    }
  } else if (ipVersion === 6) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.')
    ) {
      return { ok: false, reason: 'Private, loopback, or link-local IPv6 addresses are blocked.' };
    }
  }

  return { ok: true, parsed };
}

/**
 * Ensures resolved file paths stay strictly inside the allowed base directory.
 */
export function resolveSafeStoragePath(baseDir: string, storageKey: string): string {
  const safeBase = path.resolve(baseDir);
  const resolved = path.resolve(safeBase, path.basename(storageKey));
  if (!resolved.startsWith(safeBase + path.sep)) {
    throw new Error('Blocked unsafe file path.');
  }
  return resolved;
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeText(raw: string, maxLength: number): string {
  return raw
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLength);
}
