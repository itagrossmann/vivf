import crypto from 'node:crypto';
import { Router } from 'express';
import { db, logActivity } from '../db.js';
import {
  clearAuthCookie,
  createSessionToken,
  hashPassword,
  loadAuthUserById,
  requireAuth,
  setAuthCookie,
  verifyPassword,
} from '../auth.js';
import { ALL_PERMISSIONS, ROLES } from '../permissions.js';
import { VIVF_DEMO_EMAIL, VIVF_ORG_ID } from '../seedWebsite.js';

export const authRouter = Router();

// Single-tenant VIVF portal: public registration of new associations is disabled
authRouter.post('/register', (_req, res) => {
  res.status(403).json({
    error:
      'Registrering av nya föreningar är avstängd. Denna portal är enbart för Västra Ingarö Vägförening — kontakta styrelsen för en personlig inbjudningslänk.',
  });
});

// Login
authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email?.trim() || !password) {
    res.status(400).json({ error: 'Ange e-postadress och lösenord.' });
    return;
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const row = await db.get<{
    id: string;
    org_id: string;
    password_hash: string;
    is_active: number;
    can_login: number;
  }>(
    'SELECT id, org_id, password_hash, is_active, can_login FROM users WHERE email = ?',
    normalizedEmail
  );

  if (!row || !verifyPassword(String(password), row.password_hash)) {
    res.status(401).json({ error: 'Felaktig e-postadress eller lösenord.' });
    return;
  }

  if (!row.is_active) {
    res.status(403).json({
      error: 'Ditt konto är inaktiverat. Kontakta föreningens administratör.',
    });
    return;
  }

  if (!row.can_login) {
    res.status(403).json({
      error: 'Inloggning är avstängd för detta konto. Kontakta föreningens administratör.',
    });
    return;
  }

  await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', new Date().toISOString(), row.id);

  const token = createSessionToken(row.id, row.org_id);
  setAuthCookie(res, token);
  const authUser = await loadAuthUserById(row.id);
  res.json({ user: authUser, token });
});

// Quick VIVF login helper (disabled in production)
authRouter.post('/demo-login', async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: 'Snabbinloggning är avstängd i produktion.' });
    return;
  }
  const { email } = req.body ?? {};
  const targetEmail = email ? String(email).trim().toLowerCase() : VIVF_DEMO_EMAIL;

  const row = await db.get<{ id: string; org_id: string; is_active: number; can_login: number }>(
    `SELECT id, org_id, is_active, can_login FROM users
     WHERE email = ? AND org_id = ?`,
    targetEmail,
    VIVF_ORG_ID
  );

  if (!row || !row.is_active || !row.can_login) {
    res.status(404).json({ error: 'VIVF-kontot hittades inte, är inaktiverat eller har inloggning avstängd.' });
    return;
  }

  await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', new Date().toISOString(), row.id);

  const token = createSessionToken(row.id, row.org_id);
  setAuthCookie(res, token);
  const authUser = await loadAuthUserById(row.id);
  res.json({ user: authUser, token });
});

// Inspect an invitation token
authRouter.get('/invite/:token', async (req, res) => {
  const tokenParam = String(req.params.token);
  const invite = await db.get<{
    id: string;
    email: string;
    name: string | null;
    role: string;
    title: string | null;
    accepted_at: string | null;
    expires_at: string;
    org_name: string;
    org_type: string;
  }>(
    `SELECT i.id, i.email, i.name, i.role, i.title, i.accepted_at, i.expires_at,
            o.name AS org_name, o.org_type
     FROM invitations i
     JOIN organizations o ON o.id = i.org_id
     WHERE i.token = ?`,
    tokenParam
  );

  if (!invite) {
    res.status(404).json({ error: 'Inbjudningslänken är ogiltig.' });
    return;
  }
  if (invite.accepted_at) {
    res.status(400).json({ error: 'Denna inbjudan har redan använts.' });
    return;
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Inbjudningslänken har löpt ut.' });
    return;
  }

  res.json({
    email: invite.email,
    name: invite.name,
    role: invite.role,
    title: invite.title,
    orgName: invite.org_name,
    orgType: invite.org_type,
  });
});

// Accept an invitation
authRouter.post('/invite/:token/accept', async (req, res) => {
  const { name, password, phone } = req.body ?? {};
  if (!name?.trim() || !password || String(password).length < 5) {
    res.status(400).json({ error: 'Ange namn och lösenord (minst 5 tecken).' });
    return;
  }

  const tokenParam = String(req.params.token);
  const invite = await db.get<{
    id: string;
    org_id: string;
    email: string;
    role: string;
    is_system_admin: number;
    title: string | null;
    accepted_at: string | null;
    expires_at: string;
  }>(
    `SELECT id, org_id, email, role, is_system_admin, title, accepted_at, expires_at
     FROM invitations WHERE token = ?`,
    tokenParam
  );

  if (!invite || invite.accepted_at || new Date(invite.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Inbjudningslänken är ogiltig eller har löpt ut.' });
    return;
  }

  const existing = await db.get<{ id: string; org_id: string }>(
    'SELECT id, org_id FROM users WHERE email = ?',
    invite.email
  );
  if (existing && existing.org_id !== invite.org_id) {
    res.status(409).json({ error: 'Ett konto med denna e-postadress finns redan i en annan förening.' });
    return;
  }

  const now = new Date().toISOString();
  let userId: string;

  if (existing) {
    userId = existing.id;
    await db.run(
      `UPDATE users
       SET name = ?,
           password_hash = ?,
           phone = COALESCE(?, phone),
           is_active = 1,
           can_login = 1,
           last_login_at = ?
       WHERE id = ?`,
      String(name).trim(),
      hashPassword(String(password)),
      phone ? String(phone).trim() : null,
      now,
      userId
    );
  } else {
    userId = crypto.randomUUID();
    await db.run(
      `INSERT INTO users (id, org_id, name, email, password_hash, role, is_system_admin, title, phone, is_active, last_login_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      userId,
      invite.org_id,
      String(name).trim(),
      invite.email,
      hashPassword(String(password)),
      invite.role === 'admin' ? 'member' : invite.role,
      invite.is_system_admin || invite.role === 'admin' ? 1 : 0,
      invite.title,
      phone ? String(phone).trim() : null,
      now,
      now
    );
  }

  await db.run('UPDATE invitations SET accepted_at = ? WHERE id = ?', now, invite.id);

  await logActivity({
    orgId: invite.org_id,
    userId,
    userName: String(name).trim(),
    action: 'Accepterade inbjudan och anslöt till styrelsen',
    entityType: 'user',
    entityId: userId,
  });

  const token = createSessionToken(userId, invite.org_id);
  setAuthCookie(res, token);
  const authUser = await loadAuthUserById(userId);
  res.status(201).json({ user: authUser, token });
});

// Change own password
authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { newPassword } = req.body ?? {};
  if (!newPassword || String(newPassword).length < 5) {
    res.status(400).json({ error: 'Det nya lösenordet måste vara minst 5 tecken.' });
    return;
  }

  await db.run(
    'UPDATE users SET password_hash = ? WHERE id = ? AND org_id = ?',
    hashPassword(String(newPassword)),
    req.user!.id,
    req.user!.orgId
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: 'Ändrade sitt lösenord',
    entityType: 'user',
    entityId: req.user!.id,
  });

  res.json({ ok: true });
});

// Logout
authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

// Current user + metadata
authRouter.get('/me', requireAuth, async (req, res) => {
  await db.run(
    'UPDATE users SET last_login_at = COALESCE(last_login_at, ?) WHERE id = ?',
    new Date().toISOString(),
    req.user!.id
  );
  res.json({
    user: req.user,
    roles: ROLES,
    permissionsCatalog: ALL_PERMISSIONS,
  });
});
