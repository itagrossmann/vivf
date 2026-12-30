import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';
import {
  resolveUserPermissions,
  type PermissionId,
  type RoleId,
} from './permissions.js';

const JWT_SECRET =
  process.env.JWT_SECRET || 'styrelserum-dev-secret-change-in-production-2026';
const COOKIE_NAME = 'styrelserum_token';

export interface AuthUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: RoleId;
  isSystemAdmin: boolean;
  title: string | null;
  phone: string | null;
  permissions: PermissionId[];
  orgName: string;
  orgSlug: string;
  orgType: string;
  orgNumber: string | null;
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

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
}

export function createSessionToken(userId: string, orgId: string): string {
  return jwt.sign({ sub: userId, orgId }, JWT_SECRET, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

interface UserRow {
  id: string;
  org_id: string;
  name: string;
  email: string;
  role: RoleId;
  is_system_admin: number;
  title: string | null;
  phone: string | null;
  custom_permissions_json: string | null;
  is_active: number;
  can_login: number;
  org_name: string;
  org_slug: string | null;
  org_type: string;
  org_number: string | null;
  role_permissions_json: string | null;
}

export async function loadAuthUserById(userId: string): Promise<AuthUser | null> {
  const row = await db.get<UserRow>(
    `SELECT u.id, u.org_id, u.name, u.email, u.role, u.is_system_admin, u.title, u.phone,
            u.custom_permissions_json, u.is_active, u.can_login,
            o.name AS org_name, o.slug AS org_slug, o.org_type, o.org_number, o.role_permissions_json
     FROM users u
     JOIN organizations o ON o.id = u.org_id
     WHERE u.id = ?`,
    userId
  );

  if (!row || !row.is_active || !row.can_login) return null;

  const isSystemAdmin = Boolean(row.is_system_admin) || row.role === 'admin';
  const permissions = resolveUserPermissions(
    row.role,
    row.role_permissions_json,
    row.custom_permissions_json,
    isSystemAdmin
  );

  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    email: row.email,
    role: row.role,
    isSystemAdmin,
    title: row.title,
    phone: row.phone,
    permissions,
    orgName: row.org_name,
    orgSlug: row.org_slug || row.org_id,
    orgType: row.org_type,
    orgNumber: row.org_number,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cookieToken = req.cookies?.[COOKIE_NAME];
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = cookieToken || bearerToken;

  if (!token) {
    res.status(401).json({ error: 'Ej inloggad. Vänligen logga in för att fortsätta.' });
    return;
  }

  let payload: { sub: string; orgId: string };
  try {
    payload = jwt.verify(token, JWT_SECRET) as { sub: string; orgId: string };
  } catch {
    clearAuthCookie(res);
    res.status(401).json({ error: 'Sessionen har löpt ut. Vänligen logga in igen.' });
    return;
  }

  const user = await loadAuthUserById(payload.sub);
  if (!user) {
    clearAuthCookie(res);
    res.status(401).json({ error: 'Sessionen är ogiltig eller kontot är inaktiverat.' });
    return;
  }
  req.user = user;
  next();
}

export function requirePermission(...required: PermissionId[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Ej inloggad.' });
      return;
    }
    const missing = required.filter((perm) => !req.user!.permissions.includes(perm));
    if (missing.length > 0) {
      res.status(403).json({
        error: 'Du saknar behörighet för denna åtgärd.',
        missingPermissions: missing,
      });
      return;
    }
    next();
  };
}
