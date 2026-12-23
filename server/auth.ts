import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const QR_SECRET =
  process.env.QR_SECRET && process.env.QR_SECRET.length >= 16
    ? process.env.QR_SECRET
    : crypto.randomBytes(32).toString('hex');

export type UserRole = 'student' | 'faculty' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  isDemo: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isDemo: user.isDemo,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expected = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(data)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.id !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return {
      id: parsed.id,
      email: String(parsed.email),
      name: String(parsed.name),
      role: parsed.role as UserRole,
      isDemo: Boolean(parsed.isDemo),
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

/**
 * Generates a rotating 30-second HMAC attendance QR token for a given session.
 */
export function generateRotatingQrToken(sessionId: number, windowOffset = 0): {
  token: string;
  slot: number;
  expiresAt: number;
  secondsRemaining: number;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const slot = Math.floor(nowSec / 30) + windowOffset;
  const sig = crypto
    .createHmac('sha256', QR_SECRET)
    .update(`att:${sessionId}:${slot}`)
    .digest('hex')
    .slice(0, 18);
  const expiresAt = (Math.floor(nowSec / 30) + 1) * 30 * 1000;
  const secondsRemaining = Math.max(1, 30 - (nowSec % 30));
  return {
    token: `SAI-${sessionId}-${slot}-${sig}`,
    slot,
    expiresAt,
    secondsRemaining,
  };
}

export function verifyRotatingQrToken(sessionId: number, submittedToken: string): boolean {
  const clean = submittedToken.trim();
  const current = generateRotatingQrToken(sessionId, 0).token;
  // Allow a tiny 1-slot grace window only for just-expired scans while clock ticks across boundary
  const prev = generateRotatingQrToken(sessionId, -1).token;
  const nowSec = Math.floor(Date.now() / 1000);
  const secInWindow = nowSec % 30;
  const match = (a: string, b: string) => {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  };
  if (match(clean, current)) return true;
  if (secInWindow <= 6 && match(clean, prev)) return true;
  return false;
}

export function generateDigitalIdHash(userId: number, rollNumber: string): string {
  return crypto
    .createHmac('sha256', QR_SECRET)
    .update(`id:${userId}:${rollNumber}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}
