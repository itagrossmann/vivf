import crypto from 'node:crypto';
import { Router } from 'express';
import { db, logActivity } from '../db.js';
import { hashPassword, requireAuth, requirePermission } from '../auth.js';
import {
  ALL_PERMISSIONS,
  ROLES,
  resolveRoleMatrix,
  resolveUserPermissions,
  type PermissionId,
  type RoleId,
} from '../permissions.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);

const VALID_ROLE_IDS = new Set<string>(ROLES.map((r) => r.id));

// List all users, pending invitations, and role permission matrix for org
usersRouter.get('/', requirePermission('users:view'), async (req, res) => {
  const orgId = req.user!.orgId;
  const org = await db.get<{ role_permissions_json: string | null }>(
    'SELECT role_permissions_json FROM organizations WHERE id = ?',
    orgId
  );

  const matrix = resolveRoleMatrix(org?.role_permissions_json);

  const rawUsers = await db.all<{
    id: string;
    name: string;
    email: string;
    role: RoleId;
    is_system_admin: number;
    title: string | null;
    phone: string | null;
    address: string | null;
    custom_permissions_json: string | null;
    is_active: number;
    can_login: number;
    show_email_public: number;
    show_title_public: number;
    show_phone_public: number;
    show_address_public: number;
    last_login_at: string | null;
    created_at: string;
  }>(
    `SELECT id, name, email, role, is_system_admin, title, phone, address, custom_permissions_json,
            is_active, can_login, show_email_public, show_title_public, show_phone_public, show_address_public,
            last_login_at, created_at
     FROM users
     WHERE org_id = ?
     ORDER BY LOWER(name) ASC`,
    orgId
  );

  const users = rawUsers
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'))
    .map((u) => {
      let customPermissions = { grant: [] as PermissionId[], revoke: [] as PermissionId[] };
      if (u.custom_permissions_json) {
        try {
          const parsed = JSON.parse(u.custom_permissions_json);
          customPermissions = {
            grant: Array.isArray(parsed.grant) ? parsed.grant : [],
            revoke: Array.isArray(parsed.revoke) ? parsed.revoke : [],
          };
        } catch {
          // ignore
        }
      }
      const isSystemAdmin = Boolean(u.is_system_admin) || u.role === 'admin';
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        isSystemAdmin,
        title: u.title,
        phone: u.phone,
        address: u.address,
        isActive: Boolean(u.is_active),
        canLogin: Boolean(u.can_login),
        showEmailPublic: Boolean(u.show_email_public),
        showTitlePublic: Boolean(u.show_title_public),
        showPhonePublic: Boolean(u.show_phone_public),
        showAddressPublic: Boolean(u.show_address_public),
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
        customPermissions,
        effectivePermissions: resolveUserPermissions(
          u.role,
          org?.role_permissions_json,
          u.custom_permissions_json,
          isSystemAdmin
        ),
      };
    });

  const invitations = req.user!.permissions.includes('users:manage')
    ? await db.all(
        `SELECT i.id, i.email, i.name, i.role, i.is_system_admin, i.title, i.token, i.accepted_at, i.expires_at, i.created_at,
                u.name AS invited_by_name
         FROM invitations i
         LEFT JOIN users u ON u.id = i.invited_by
         WHERE i.org_id = ? AND i.accepted_at IS NULL
         ORDER BY i.created_at DESC`,
        orgId
      )
    : [];

  const activity = await db.all(
    `SELECT * FROM activity_log
     WHERE org_id = ?
     ORDER BY created_at DESC
     LIMIT 30`,
    orgId
  );

  res.json({
    users,
    invitations,
    roleMatrix: matrix,
    roles: ROLES,
    permissionsCatalog: ALL_PERMISSIONS,
    activity,
  });
});

// Create an invite link OR create user directly with password
usersRouter.post('/invite', requirePermission('users:manage'), async (req, res) => {
  const { mode, name, email, role, isSystemAdmin, title, phone, password } = req.body ?? {};
  if (!email?.trim()) {
    res.status(400).json({ error: 'E-postadress krävs.' });
    return;
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const safeRole = VALID_ROLE_IDS.has(role) && role !== 'admin' ? (role as RoleId) : 'member';
  const sysAdminFlag = isSystemAdmin || role === 'admin' ? 1 : 0;

  const existing = await db.get('SELECT id FROM users WHERE email = ?', normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'En användare med denna e-postadress finns redan.' });
    return;
  }

  const now = new Date().toISOString();

  if (mode === 'direct') {
    if (!name?.trim() || !password || String(password).length < 5) {
      res.status(400).json({ error: 'Ange namn och lösenord (minst 5 tecken).' });
      return;
    }

    const userId = crypto.randomUUID();
    await db.run(
      `INSERT INTO users (id, org_id, name, email, password_hash, role, is_system_admin, title, phone, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      userId,
      req.user!.orgId,
      String(name).trim(),
      normalizedEmail,
      hashPassword(String(password)),
      safeRole,
      sysAdminFlag,
      title ? String(title).trim() : null,
      phone ? String(phone).trim() : null,
      now
    );

    await logActivity({
      orgId: req.user!.orgId,
      userId: req.user!.id,
      userName: req.user!.name,
      action: `Lade till användaren ${String(name).trim()} (${safeRole}${sysAdminFlag ? ' · Systemadmin' : ''})`,
      entityType: 'user',
      entityId: userId,
    });

    res.status(201).json({ mode: 'direct', userId });
    return;
  }

  // Default: create invite link
  const token = crypto.randomBytes(20).toString('hex');
  const inviteId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

  await db.run(
    `INSERT INTO invitations (id, org_id, email, name, role, is_system_admin, title, token, invited_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    inviteId,
    req.user!.orgId,
    normalizedEmail,
    name ? String(name).trim() : null,
    safeRole,
    sysAdminFlag,
    title ? String(title).trim() : null,
    token,
    req.user!.id,
    expiresAt,
    now
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Skapade inbjudan till ${normalizedEmail}`,
    entityType: 'invitation',
    entityId: inviteId,
    details: `Roll: ${safeRole}${sysAdminFlag ? ' · Systemadmin' : ''}`,
  });

  res.status(201).json({
    mode: 'invite',
    id: inviteId,
    token,
    invitePath: `/invite/${token}`,
  });
});

// Generate or refresh an invite/activation link for an existing user
usersRouter.post('/:id/invite-link', requirePermission('users:manage'), async (req, res) => {
  const target = await db.get<{
    id: string;
    name: string;
    email: string;
    role: RoleId;
    is_system_admin: number;
    title: string | null;
  }>(
    'SELECT id, name, email, role, is_system_admin, title FROM users WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );

  if (!target) {
    res.status(404).json({ error: 'Användaren hittades inte.' });
    return;
  }

  await db.run(
    'DELETE FROM invitations WHERE org_id = ? AND email = ? AND accepted_at IS NULL',
    req.user!.orgId,
    target.email
  );

  const token = crypto.randomBytes(20).toString('hex');
  const inviteId = crypto.randomUUID();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

  await db.run(
    `INSERT INTO invitations (id, org_id, email, name, role, is_system_admin, title, token, invited_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    inviteId,
    req.user!.orgId,
    target.email,
    target.name,
    target.role,
    target.is_system_admin ? 1 : 0,
    target.title,
    token,
    req.user!.id,
    expiresAt,
    now
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Skapade inbjudningslänk till ${target.name}`,
    entityType: 'invitation',
    entityId: inviteId,
    details: target.email,
  });

  res.status(201).json({
    id: inviteId,
    token,
    invitePath: `/invite/${token}`,
    email: target.email,
    name: target.name,
    expiresAt,
  });
});

// Delete a pending invitation
usersRouter.delete('/invitations/:id', requirePermission('users:manage'), async (req, res) => {
  await db.run(
    'DELETE FROM invitations WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

// Update user role, system admin status, title, status, and custom permission overrides
usersRouter.put('/:id', requirePermission('users:manage'), async (req, res) => {
  const target = await db.get<{
    id: string;
    name: string;
    email: string;
    role: RoleId;
    is_system_admin: number;
    is_active: number;
    can_login: number;
    show_email_public: number;
    show_title_public: number;
    show_phone_public: number;
    show_address_public: number;
  }>(
    `SELECT id, name, email, role, is_system_admin, is_active, can_login,
            show_email_public, show_title_public, show_phone_public, show_address_public
     FROM users WHERE id = ? AND org_id = ?`,
    String(req.params.id),
    req.user!.orgId
  );

  if (!target) {
    res.status(404).json({ error: 'Användaren hittades inte.' });
    return;
  }

  const {
    name,
    email,
    role,
    isSystemAdmin,
    title,
    phone,
    address,
    isActive,
    canLogin,
    showEmailPublic,
    showTitlePublic,
    showPhonePublic,
    showAddressPublic,
    customPermissions,
    newPassword,
  } = req.body ?? {};

  let nextEmail: string | null = null;
  if (email !== undefined) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Ange en giltig e-postadress.' });
      return;
    }
    if (normalizedEmail !== target.email.toLowerCase()) {
      const duplicate = await db.get<{ id: string }>(
        'SELECT id FROM users WHERE LOWER(email) = ? AND id != ?',
        normalizedEmail,
        target.id
      );
      if (duplicate) {
        res.status(409).json({ error: 'En annan användare använder redan denna e-postadress.' });
        return;
      }
    }
    nextEmail = normalizedEmail;
  }
  if (
    newPassword !== undefined &&
    String(newPassword).trim() !== '' &&
    String(newPassword).length < 5
  ) {
    res.status(400).json({ error: 'Det nya lösenordet måste vara minst 5 tecken.' });
    return;
  }
  const nextPasswordHash =
    newPassword !== undefined && String(newPassword).trim() !== ''
      ? hashPassword(String(newPassword))
      : null;
  const nextRole =
    role && VALID_ROLE_IDS.has(role) && role !== 'admin'
      ? (role as RoleId)
      : target.role === 'admin'
        ? 'member'
        : target.role;
  const currentSysAdmin = target.is_system_admin === 1 || target.role === 'admin';
  const nextSysAdmin =
    isSystemAdmin !== undefined ? (isSystemAdmin ? 1 : 0) : currentSysAdmin ? 1 : 0;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : target.is_active;
  const nextCanLogin = canLogin !== undefined ? (canLogin ? 1 : 0) : target.can_login;

  // Prevent removing, deactivating, or disabling login for the last active system admin
  if (currentSysAdmin && (nextSysAdmin === 0 || nextActive === 0 || nextCanLogin === 0)) {
    const adminCount =
      (
        await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND (is_system_admin = 1 OR role = 'admin') AND is_active = 1 AND can_login = 1",
          req.user!.orgId
        )
      )?.c ?? 0;
    if (adminCount <= 1) {
      res.status(400).json({
        error: 'Föreningen måste ha minst en aktiv Systemadmin med inloggning aktiverad.',
      });
      return;
    }
  }

  // Prevent removing or deactivating the last active Ordförande (chair)
  if (
    target.role === 'chair' &&
    target.is_active === 1 &&
    (nextRole !== 'chair' || nextActive === 0)
  ) {
    const chairCount =
      (
        await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND role = 'chair' AND is_active = 1",
          req.user!.orgId
        )
      )?.c ?? 0;
    if (chairCount <= 1) {
      res.status(400).json({
        error: 'Föreningen måste alltid ha minst en aktiv ordförande.',
      });
      return;
    }
  }

  const customJson =
    customPermissions !== undefined
      ? JSON.stringify({
          grant: Array.isArray(customPermissions?.grant) ? customPermissions.grant : [],
          revoke: Array.isArray(customPermissions?.revoke) ? customPermissions.revoke : [],
        })
      : undefined;

  const nextShowEmailPublic =
    showEmailPublic !== undefined ? (showEmailPublic ? 1 : 0) : target.show_email_public;
  const nextShowTitlePublic =
    showTitlePublic !== undefined ? (showTitlePublic ? 1 : 0) : target.show_title_public;
  const nextShowPhonePublic =
    showPhonePublic !== undefined ? (showPhonePublic ? 1 : 0) : target.show_phone_public;
  const nextShowAddressPublic =
    showAddressPublic !== undefined ? (showAddressPublic ? 1 : 0) : target.show_address_public;

  await db.run(
    `UPDATE users
     SET name = COALESCE(?, name),
         email = COALESCE(?, email),
         password_hash = COALESCE(?, password_hash),
         role = ?,
         is_system_admin = ?,
         title = COALESCE(?, title),
         phone = COALESCE(?, phone),
         address = CASE WHEN ? = 1 THEN ? ELSE address END,
         is_active = ?,
         can_login = ?,
         show_email_public = ?,
         show_title_public = ?,
         show_phone_public = ?,
         show_address_public = ?,
         custom_permissions_json = COALESCE(?, custom_permissions_json)
     WHERE id = ? AND org_id = ?`,
    name ? String(name).trim() : null,
    nextEmail,
    nextPasswordHash,
    nextRole,
    nextSysAdmin,
    title !== undefined ? title : null,
    phone !== undefined ? phone : null,
    address !== undefined ? 1 : 0,
    address ? String(address).trim() : null,
    nextActive,
    nextCanLogin,
    nextShowEmailPublic,
    nextShowTitlePublic,
    nextShowPhonePublic,
    nextShowAddressPublic,
    customJson ?? null,
    target.id,
    req.user!.orgId
  );

  if (nextEmail && nextEmail !== target.email.toLowerCase()) {
    await db.run(
      'UPDATE invitations SET email = ? WHERE org_id = ? AND LOWER(email) = ? AND accepted_at IS NULL',
      nextEmail,
      req.user!.orgId,
      target.email.toLowerCase()
    );
  }

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: nextPasswordHash
      ? `Uppdaterade uppgifter och lösenord för ${target.name}`
      : `Uppdaterade behörigheter för ${target.name}`,
    entityType: 'user',
    entityId: target.id,
    details: `Roll: ${nextRole}${nextSysAdmin ? ' · Systemadmin' : ''}${nextActive ? '' : ' (Inaktiverad)'}${nextCanLogin ? '' : ' (Inloggning avstängd)'}`,
  });

  res.json({ ok: true });
});

// Delete user permanently
usersRouter.delete('/:id', requirePermission('users:manage'), async (req, res) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: 'Du kan inte ta bort ditt eget konto.' });
    return;
  }

  const target = await db.get<{
    id: string;
    name: string;
    role: RoleId;
    is_system_admin: number;
  }>(
    'SELECT id, name, role, is_system_admin FROM users WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );

  if (!target) {
    res.status(404).json({ error: 'Användaren hittades inte.' });
    return;
  }

  if (target.is_system_admin === 1 || target.role === 'admin') {
    const adminCount =
      (
        await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND (is_system_admin = 1 OR role = 'admin') AND is_active = 1",
          req.user!.orgId
        )
      )?.c ?? 0;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'Kan inte ta bort föreningens enda Systemadmin.' });
      return;
    }
  }

  if (target.role === 'chair') {
    const chairCount =
      (
        await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND role = 'chair' AND is_active = 1",
          req.user!.orgId
        )
      )?.c ?? 0;
    if (chairCount <= 1) {
      res.status(400).json({ error: 'Kan inte ta bort föreningens enda aktiva ordförande.' });
      return;
    }
  }

  await db.run('DELETE FROM users WHERE id = ? AND org_id = ?', target.id, req.user!.orgId);

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Tog bort användaren ${target.name}`,
    entityType: 'user',
    entityId: target.id,
  });

  res.json({ ok: true });
});

// Update organization-wide role permission matrix
usersRouter.put('/roles/matrix', requirePermission('users:manage'), async (req, res) => {
  const { roleMatrix } = req.body ?? {};
  if (!roleMatrix || typeof roleMatrix !== 'object') {
    res.status(400).json({ error: 'Ogiltig rättighetsmatris.' });
    return;
  }

  const validPermIds = new Set<string>(ALL_PERMISSIONS.map((p) => p.id));
  const sanitized: Record<string, PermissionId[]> = {};

  for (const role of ROLES) {
    if (role.id === 'admin' || role.id === 'chair') {
      sanitized[role.id] = ALL_PERMISSIONS.map((p) => p.id);
    } else if (Array.isArray(roleMatrix[role.id])) {
      sanitized[role.id] = roleMatrix[role.id].filter((p: string) => validPermIds.has(p));
    } else {
      sanitized[role.id] = role.defaultPermissions;
    }
  }

  await db.run(
    'UPDATE organizations SET role_permissions_json = ? WHERE id = ?',
    JSON.stringify(sanitized),
    req.user!.orgId
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: 'Uppdaterade föreningens rättighetsmatris för roller',
    entityType: 'organization',
    entityId: req.user!.orgId,
  });

  res.json({ roleMatrix: sanitized });
});
