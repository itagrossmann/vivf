import { Router } from 'express';
import { db, logActivity } from '../db.js';
import { requireAuth, requirePermission } from '../auth.js';
import { canAccessDocument } from '../permissions.js';
import { ensureWebsiteSettingsForOrg } from '../seedWebsite.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/summary', async (req, res) => {
  const user = req.user!;
  const orgId = user.orgId;

  const todaySv = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

  const upcomingMeetings = await db.all(
    `SELECT m.*,
            (SELECT COUNT(*) FROM agenda_items ai WHERE ai.meeting_id = m.id) AS agenda_count,
            (SELECT COUNT(*) FROM documents d WHERE d.meeting_id = m.id) AS doc_count
     FROM meetings m
     WHERE m.org_id = ? AND m.status IN ('planerat', 'pagande') AND m.date >= ?
     ORDER BY m.date ASC, m.start_time ASC
     LIMIT 5`,
    orgId,
    todaySv
  );

  const pendingMinutes = await db.all(
    `SELECT m.id, m.title, m.meeting_number, m.date, m.minutes_status,
            m.chair_user_id, m.secretary_user_id, m.adjuster_user_id,
            (SELECT COUNT(*) FROM minutes_approvals ma WHERE ma.meeting_id = m.id) AS approval_count
     FROM meetings m
     WHERE m.org_id = ? AND m.minutes_status = 'for_justering'
     ORDER BY m.date DESC
     LIMIT 10`,
    orgId
  );

  const allDocs = await db.all<{ access_level: string }>(
    `SELECT d.access_level
     FROM documents d
     WHERE d.org_id = ?`,
    orgId
  );

  const newSubmissions = await db.all(
    `SELECT id, case_type, property_designation, property_address, current_owner_name, occupancy_level, status, created_at
     FROM website_submissions
     WHERE org_id = ? AND status = 'nytt'
     ORDER BY created_at DESC
     LIMIT 6`,
    orgId
  );

  const newSubmissionsCount =
    (
      await db.get<{ c: number }>(
        "SELECT COUNT(*) AS c FROM website_submissions WHERE org_id = ? AND status = 'nytt'",
        orgId
      )
    )?.c ?? 0;

  const totalSubmissionsCount =
    (
      await db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM website_submissions WHERE org_id = ?',
        orgId
      )
    )?.c ?? 0;

  const recentActivity = await db.all(
    `SELECT * FROM activity_log
     WHERE org_id = ?
     ORDER BY created_at DESC
     LIMIT 5`,
    orgId
  );

  const totalMeetings =
    (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM meetings WHERE org_id = ?', orgId))
      ?.c ?? 0;
  const upcomingCount =
    (
      await db.get<{ c: number }>(
        "SELECT COUNT(*) AS c FROM meetings WHERE org_id = ? AND status IN ('planerat', 'pagande') AND date >= ?",
        orgId,
        todaySv
      )
    )?.c ?? 0;
  const approvedMinutesCount =
    (
      await db.get<{ c: number }>(
        "SELECT COUNT(*) AS c FROM meetings WHERE org_id = ? AND minutes_status = 'justerat'",
        orgId
      )
    )?.c ?? 0;
  const activeUsersCount =
    (
      await db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND is_active = 1',
        orgId
      )
    )?.c ?? 0;

  const stats = {
    totalMeetings,
    upcomingCount,
    newSubmissionsCount,
    totalSubmissionsCount,
    pendingApprovalCount: pendingMinutes.length,
    approvedMinutesCount,
    documentCount: allDocs.filter((d) =>
      canAccessDocument(String(d.access_level), user.role, user.permissions)
    ).length,
    activeUsersCount,
  };

  await ensureWebsiteSettingsForOrg(db, orgId);
  const ws = await db.get<{
    alert_enabled: number;
    alert_level: string | null;
    alert_title: string | null;
    alert_text: string | null;
  }>(
    'SELECT alert_enabled, alert_level, alert_title, alert_text FROM website_settings WHERE org_id = ?',
    orgId
  );

  const alertBanner = {
    alertEnabled: Boolean(ws?.alert_enabled),
    alertLevel: (['info', 'warning', 'urgent'].includes(ws?.alert_level || '')
      ? ws!.alert_level
      : 'info') as 'info' | 'warning' | 'urgent',
    alertTitle: ws?.alert_title || '',
    alertText: ws?.alert_text || '',
  };

  res.json({
    stats,
    upcomingMeetings,
    pendingMinutes,
    newSubmissions,
    recentActivity,
    alertBanner,
  });
});

dashboardRouter.put('/alert', requirePermission('website:manage'), async (req, res) => {
  const orgId = req.user!.orgId;
  await ensureWebsiteSettingsForOrg(db, orgId);

  const { alertEnabled, alertLevel, alertTitle, alertText } = req.body ?? {};
  const safeLevel = ['info', 'warning', 'urgent'].includes(alertLevel) ? alertLevel : 'info';

  await db.run(
    `UPDATE website_settings
     SET alert_enabled = ?,
         alert_level = ?,
         alert_title = ?,
         alert_text = ?,
         updated_at = ?
     WHERE org_id = ?`,
    alertEnabled ? 1 : 0,
    safeLevel,
    alertTitle !== undefined ? String(alertTitle) : '',
    alertText !== undefined ? String(alertText) : '',
    new Date().toISOString(),
    orgId
  );

  await logActivity({
    orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: alertEnabled
      ? `Uppdaterade driftmeddelande: "${String(alertTitle || '').trim() || 'Statusbanner'}"`
      : 'Stängde av driftmeddelande på hemsidan',
    entityType: 'website',
    entityId: orgId,
  });

  res.json({
    ok: true,
    alertBanner: {
      alertEnabled: Boolean(alertEnabled),
      alertLevel: safeLevel,
      alertTitle: alertTitle !== undefined ? String(alertTitle) : '',
      alertText: alertText !== undefined ? String(alertText) : '',
    },
  });
});

dashboardRouter.get('/organization', async (req, res) => {
  const org = await db.get<Record<string, unknown>>(
    'SELECT id, slug, name, org_number, org_type, description, transcription_config_json, created_at FROM organizations WHERE id = ?',
    req.user!.orgId
  );

  let transcriptionConfig: {
    provider: string;
    hasApiKey: boolean;
    model?: string;
  } = { provider: 'local', hasApiKey: false };

  if (org?.transcription_config_json) {
    try {
      const parsed = JSON.parse(String(org.transcription_config_json));
      transcriptionConfig = {
        provider: parsed.provider || 'local',
        hasApiKey: Boolean(parsed.apiKey),
        model: parsed.model || undefined,
      };
    } catch {
      // ignore
    }
  }

  const envProviders = {
    openai: Boolean(process.env.OPENAI_API_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY),
    groq: Boolean(process.env.GROQ_API_KEY),
  };

  if (org) delete org.transcription_config_json;
  res.json({ organization: org, transcriptionConfig, envProviders });
});

dashboardRouter.put('/organization', requirePermission('org:manage'), async (req, res) => {
  const { name, orgNumber, orgType, description, transcriptionProvider, transcriptionApiKey, clearApiKey } =
    req.body ?? {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Föreningsnamn krävs.' });
    return;
  }
  const allowedTypes = ['brf', 'ideell', 'idrott', 'samfallighet', 'ekonomisk', 'ovrigt'];
  const safeType = allowedTypes.includes(orgType) ? orgType : 'ideell';

  const currentRow = await db.get<{ transcription_config_json: string | null }>(
    'SELECT transcription_config_json FROM organizations WHERE id = ?',
    req.user!.orgId
  );
  let currentCfg: { provider?: string; apiKey?: string } = {};
  if (currentRow?.transcription_config_json) {
    try {
      currentCfg = JSON.parse(currentRow.transcription_config_json);
    } catch {
      // ignore
    }
  }

  const nextProvider = ['local', 'openai', 'gemini', 'groq'].includes(transcriptionProvider)
    ? transcriptionProvider
    : currentCfg.provider || 'local';
  const nextApiKey = clearApiKey
    ? ''
    : transcriptionApiKey && String(transcriptionApiKey).trim()
      ? String(transcriptionApiKey).trim()
      : currentCfg.apiKey || '';

  const nextCfgJson = JSON.stringify({
    provider: nextProvider,
    apiKey: nextApiKey,
  });

  await db.run(
    `UPDATE organizations
     SET name = ?, org_number = ?, org_type = ?, description = ?, transcription_config_json = ?
     WHERE id = ?`,
    String(name).trim(),
    orgNumber ? String(orgNumber).trim() : null,
    safeType,
    description ? String(description).trim() : '',
    nextCfgJson,
    req.user!.orgId
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: 'Uppdaterade föreningsinställningar',
    entityType: 'organization',
    entityId: req.user!.orgId,
  });

  const updated = await db.get(
    'SELECT id, slug, name, org_number, org_type, description, created_at FROM organizations WHERE id = ?',
    req.user!.orgId
  );
  res.json({
    organization: updated,
    transcriptionConfig: { provider: nextProvider, hasApiKey: Boolean(nextApiKey) },
  });
});
