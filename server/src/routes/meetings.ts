import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { db, logActivity } from '../db.js';
import { requireAuth, requirePermission } from '../auth.js';
import { canAccessDocument } from '../permissions.js';

export const meetingsRouter = Router();

meetingsRouter.use(requireAuth);

const STANDARD_AGENDA_TEMPLATE = [
  {
    title: 'Mötets öppnande & närvaro',
    item_type: 'formalitet',
    duration_minutes: 5,
    description: 'Ordföranden förklarar mötet öppnat och fastställer närvarolistan.',
  },
  {
    title: 'Val av justerare',
    item_type: 'beslut',
    duration_minutes: 5,
    description: 'Utse en ledamot att jämte ordföranden justera protokollet.',
  },
  {
    title: 'Godkännande av dagordning',
    item_type: 'beslut',
    duration_minutes: 5,
    description: 'Genomgång och fastställande av dagordningen samt anmälan av övriga frågor.',
  },
  {
    title: 'Föregående protokoll',
    item_type: 'information',
    duration_minutes: 10,
    description: 'Genomgång och uppföljning av beslut från föregående styrelsemöte.',
  },
  {
    title: 'Ekonomisk rapport',
    item_type: 'information',
    duration_minutes: 20,
    description: 'Kassören redovisar aktuellt resultat, likviditet och budgetuppföljning.',
  },
  {
    title: 'Löpande ärenden & beslutsfrågor',
    item_type: 'beslut',
    duration_minutes: 30,
    description: 'Behandling av inkomna ärenden och förslag till styrelsebeslut.',
  },
  {
    title: 'Övriga frågor',
    item_type: 'diskussion',
    duration_minutes: 10,
    description: 'Anmälda övriga frågor och informationspunkter.',
  },
  {
    title: 'Nästa möte & mötets avslutande',
    item_type: 'formalitet',
    duration_minutes: 5,
    description: 'Bekräfta datum för nästa möte och avsluta sammanträdet.',
  },
];

// List all meetings in organization
meetingsRouter.get('/', requirePermission('meetings:view'), async (req, res) => {
  const meetings = await db.all(
    `SELECT m.*,
            cu.name AS chair_name,
            su.name AS secretary_name,
            au.name AS adjuster_name,
            (SELECT COUNT(*) FROM agenda_items ai WHERE ai.meeting_id = m.id) AS agenda_count,
            (SELECT COUNT(*) FROM documents d
             WHERE d.meeting_id = m.id
               AND d.folder != 'Protokoll'
               AND COALESCE(d.description, '') NOT IN (
                 'Färdig protokollfil (Word)',
                 'Importerad transkribering',
                 'Ljudinspelning från möte',
                 'Automatisk transkribering från ljudinspelning'
               )) AS doc_count,
            (SELECT COUNT(*) FROM minutes_approvals ma WHERE ma.meeting_id = m.id) AS approval_count
     FROM meetings m
     LEFT JOIN users cu ON cu.id = m.chair_user_id
     LEFT JOIN users su ON su.id = m.secretary_user_id
     LEFT JOIN users au ON au.id = m.adjuster_user_id
     WHERE m.org_id = ?
     ORDER BY m.date DESC, m.start_time DESC`,
    req.user!.orgId
  );

  res.json({ meetings });
});

// Create meeting
meetingsRouter.post('/', requirePermission('meetings:manage'), async (req, res) => {
  const {
    title,
    meetingType,
    meetingNumber,
    date,
    startTime,
    endTime,
    location,
    meetingLink,
    noticeText,
    chairUserId,
    secretaryUserId,
    adjusterUserId,
    useStandardAgenda,
  } = req.body ?? {};

  if (!title?.trim() || !date || !startTime) {
    res.status(400).json({ error: 'Ange titel, datum och starttid för mötet.' });
    return;
  }

  const now = new Date().toISOString();
  const meetingId = crypto.randomUUID();
  const orgId = req.user!.orgId;

  await db.run(
    `INSERT INTO meetings (
      id, org_id, title, meeting_type, meeting_number, date, start_time, end_time,
      location, meeting_link, status, notice_text, chair_user_id, secretary_user_id,
      adjuster_user_id, minutes_status, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'planerat', ?, ?, ?, ?, 'utkast', ?, ?, ?)`,
    meetingId,
    orgId,
    String(title).trim(),
    meetingType || 'ordinarie',
    meetingNumber ? String(meetingNumber).trim() : null,
    date,
    startTime,
    endTime || null,
    location ? String(location).trim() : null,
    meetingLink ? String(meetingLink).trim() : null,
    noticeText ? String(noticeText).trim() : null,
    chairUserId || null,
    secretaryUserId || null,
    adjusterUserId || null,
    req.user!.id,
    now,
    now
  );

  // Automatically invite active board members (exclude revisorer & valberedning by default)
  const orgUsers = await db.all<{ id: string; role: string; title: string | null }>(
    'SELECT id, role, title FROM users WHERE org_id = ? AND is_active = 1',
    orgId
  );

  for (const u of orgUsers) {
    const titleLower = (u.title || '').toLowerCase();
    if (
      u.role === 'auditor' ||
      titleLower.includes('revisor') ||
      titleLower.includes('valberedning')
    ) {
      continue;
    }
    const roleLabel =
      u.id === chairUserId
        ? 'ordforande'
        : u.id === secretaryUserId
          ? 'sekreterare'
          : u.id === adjusterUserId
            ? 'justerare'
            : u.role === 'deputy'
              ? 'suppleant'
              : 'ledamot';
    await db.run(
      `INSERT INTO meeting_attendees (id, meeting_id, user_id, status, meeting_role)
       VALUES (?, ?, ?, 'kallad', ?)`,
      crypto.randomUUID(),
      meetingId,
      u.id,
      roleLabel
    );
  }

  if (useStandardAgenda) {
    for (let index = 0; index < STANDARD_AGENDA_TEMPLATE.length; index++) {
      const item = STANDARD_AGENDA_TEMPLATE[index];
      await db.run(
        `INSERT INTO agenda_items (
          id, meeting_id, sort_order, title, item_type, duration_minutes, description, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        meetingId,
        index + 1,
        item.title,
        item.item_type,
        item.duration_minutes,
        item.description,
        now
      );
    }
  }

  await logActivity({
    orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Skapade mötet "${String(title).trim()}"`,
    entityType: 'meeting',
    entityId: meetingId,
    details: `${date} kl. ${startTime}`,
  });

  res.status(201).json({ id: meetingId });
});

// Get full meeting details (attendees, agenda, approvals, documents)
meetingsRouter.get('/:id', requirePermission('meetings:view'), async (req, res) => {
  const user = req.user!;
  const meetingId = String(req.params.id);
  const meeting = await db.get(
    `SELECT m.*,
            cu.name AS chair_name,
            su.name AS secretary_name,
            au.name AS adjuster_name,
            o.name AS org_name,
            o.org_number AS org_number
     FROM meetings m
     JOIN organizations o ON o.id = m.org_id
     LEFT JOIN users cu ON cu.id = m.chair_user_id
     LEFT JOIN users su ON su.id = m.secretary_user_id
     LEFT JOIN users au ON au.id = m.adjuster_user_id
     WHERE m.id = ? AND m.org_id = ?`,
    meetingId,
    user.orgId
  );

  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const [attendees, agendaItems, approvals, rawDocs, orgUsers] = await Promise.all([
    db.all(
      `SELECT ma.*, u.name, u.email, u.role AS user_role, u.title AS user_title
       FROM meeting_attendees ma
       JOIN users u ON u.id = ma.user_id
       WHERE ma.meeting_id = ?
       ORDER BY u.name ASC`,
      meetingId
    ),
    db.all(
      `SELECT * FROM agenda_items
       WHERE meeting_id = ?
       ORDER BY sort_order ASC, created_at ASC`,
      meetingId
    ),
    db.all(
      `SELECT ma.*, u.name AS user_name, u.title AS user_title
       FROM minutes_approvals ma
       JOIN users u ON u.id = ma.user_id
       WHERE ma.meeting_id = ?
       ORDER BY ma.approved_at ASC`,
      meetingId
    ),
    db.all<Record<string, unknown>>(
      `SELECT d.*, u.name AS uploaded_by_name
       FROM documents d
       LEFT JOIN users u ON u.id = d.uploaded_by
       WHERE d.meeting_id = ? AND d.org_id = ?
       ORDER BY d.created_at DESC`,
      meetingId,
      user.orgId
    ),
    db.all(
      `SELECT id, name, email, role, title FROM users
       WHERE org_id = ? AND is_active = 1
       ORDER BY name ASC`,
      user.orgId
    ),
  ]);

  const documents = rawDocs.filter((d) =>
    canAccessDocument(String(d.access_level), user.role, user.permissions)
  );

  res.json({
    meeting,
    attendees,
    agendaItems,
    approvals,
    documents,
    orgUsers,
  });
});

// Update meeting details
meetingsRouter.put('/:id', requirePermission('meetings:manage'), async (req, res) => {
  const meetingId = String(req.params.id);
  const existing = await db.get<{ id: string; title: string }>(
    'SELECT id, title FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );

  if (!existing) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const {
    title,
    meetingType,
    meetingNumber,
    date,
    startTime,
    endTime,
    location,
    meetingLink,
    status,
    noticeText,
    chairUserId,
    secretaryUserId,
    adjusterUserId,
  } = req.body ?? {};

  await db.run(
    `UPDATE meetings
     SET title = COALESCE(?, title),
         meeting_type = COALESCE(?, meeting_type),
         meeting_number = ?,
         date = COALESCE(?, date),
         start_time = COALESCE(?, start_time),
         end_time = ?,
         location = ?,
         meeting_link = ?,
         status = COALESCE(?, status),
         notice_text = ?,
         chair_user_id = ?,
         secretary_user_id = ?,
         adjuster_user_id = ?,
         updated_at = ?
     WHERE id = ? AND org_id = ?`,
    title ? String(title).trim() : null,
    meetingType || null,
    meetingNumber ?? null,
    date || null,
    startTime || null,
    endTime ?? null,
    location ?? null,
    meetingLink ?? null,
    status || null,
    noticeText ?? null,
    chairUserId || null,
    secretaryUserId || null,
    adjusterUserId || null,
    new Date().toISOString(),
    meetingId,
    req.user!.orgId
  );

  res.json({ ok: true });
});

// Delete meeting
meetingsRouter.delete('/:id', requirePermission('meetings:manage'), async (req, res) => {
  const meetingId = String(req.params.id);
  const existing = await db.get<{ id: string; title: string }>(
    'SELECT id, title FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );

  if (!existing) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  await db.run('DELETE FROM meetings WHERE id = ? AND org_id = ?', meetingId, req.user!.orgId);

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Tog bort mötet "${existing.title}"`,
    entityType: 'meeting',
    entityId: existing.id,
  });

  res.json({ ok: true });
});

// Update or add attendee status
meetingsRouter.put('/:id/attendees', requirePermission('meetings:manage'), async (req, res) => {
  const meetingId = String(req.params.id);
  const meeting = await db.get(
    'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const { userId, status, meetingRole } = req.body ?? {};
  if (!userId) {
    res.status(400).json({ error: 'Användar-ID saknas.' });
    return;
  }

  const existing = await db.get<{ id: string }>(
    'SELECT id FROM meeting_attendees WHERE meeting_id = ? AND user_id = ?',
    meetingId,
    String(userId)
  );

  if (existing) {
    await db.run(
      `UPDATE meeting_attendees
       SET status = COALESCE(?, status), meeting_role = COALESCE(?, meeting_role)
       WHERE id = ?`,
      status || null,
      meetingRole || null,
      existing.id
    );
  } else {
    await db.run(
      `INSERT INTO meeting_attendees (id, meeting_id, user_id, status, meeting_role)
       VALUES (?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      meetingId,
      String(userId),
      status || 'kallad',
      meetingRole || 'ledamot'
    );
  }

  res.json({ ok: true });
});

// Remove attendee from meeting
meetingsRouter.delete(
  '/:id/attendees/:userId',
  requirePermission('meetings:manage'),
  async (req, res) => {
    const meetingId = String(req.params.id);
    const meeting = await db.get(
      'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
      meetingId,
      req.user!.orgId
    );
    if (!meeting) {
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    await db.run(
      'DELETE FROM meeting_attendees WHERE meeting_id = ? AND user_id = ?',
      meetingId,
      String(req.params.userId)
    );
    res.json({ ok: true });
  }
);

// Apply Swedish standard agenda template
meetingsRouter.post('/:id/agenda/template', requirePermission('agenda:edit'), async (req, res) => {
  const meetingId = String(req.params.id);
  const meeting = await db.get(
    'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const maxOrderRow = await db.get<{ max_order: number }>(
    'SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM agenda_items WHERE meeting_id = ?',
    meetingId
  );
  let order = maxOrderRow?.max_order ?? 0;
  const now = new Date().toISOString();

  for (const item of STANDARD_AGENDA_TEMPLATE) {
    order += 1;
    await db.run(
      `INSERT INTO agenda_items (
        id, meeting_id, sort_order, title, item_type, duration_minutes, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      meetingId,
      order,
      item.title,
      item.item_type,
      item.duration_minutes,
      item.description,
      now
    );
  }

  res.status(201).json({ ok: true });
});

// Add agenda item
meetingsRouter.post('/:id/agenda', requirePermission('agenda:edit'), async (req, res) => {
  const meetingId = String(req.params.id);
  const meeting = await db.get(
    'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const { title, itemType, presenter, durationMinutes, description } = req.body ?? {};
  if (!title?.trim()) {
    res.status(400).json({ error: 'Ange rubrik för dagordningspunkten.' });
    return;
  }

  const maxOrderRow = await db.get<{ max_order: number }>(
    'SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM agenda_items WHERE meeting_id = ?',
    meetingId
  );

  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO agenda_items (
      id, meeting_id, sort_order, title, item_type, presenter, duration_minutes, description, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    meetingId,
    (maxOrderRow?.max_order ?? 0) + 1,
    String(title).trim(),
    itemType || 'diskussion',
    presenter ? String(presenter).trim() : null,
    Number(durationMinutes) || 10,
    description ? String(description).trim() : null,
    new Date().toISOString()
  );

  res.status(201).json({ id });
});

// Update agenda item (metadata or minutes fields)
meetingsRouter.put('/:id/agenda/:itemId', async (req, res) => {
  const user = req.user!;
  const meetingId = String(req.params.id);
  const itemId = String(req.params.itemId);
  const meeting = await db.get<{ id: string; minutes_status: string }>(
    'SELECT id, minutes_status FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    user.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const {
    title,
    itemType,
    presenter,
    durationMinutes,
    description,
    minutesNotes,
    decisionText,
    reservationText,
  } = req.body ?? {};

  const editingAgenda =
    title !== undefined ||
    itemType !== undefined ||
    presenter !== undefined ||
    durationMinutes !== undefined ||
    description !== undefined;

  const editingMinutes =
    minutesNotes !== undefined ||
    decisionText !== undefined ||
    reservationText !== undefined;

  if (editingAgenda && !user.permissions.includes('agenda:edit')) {
    res.status(403).json({ error: 'Du saknar behörighet att redigera dagordningen.' });
    return;
  }
  if (editingMinutes && !user.permissions.includes('minutes:edit')) {
    res.status(403).json({ error: 'Du saknar behörighet att redigera protokoll.' });
    return;
  }
  if (editingMinutes && meeting.minutes_status === 'justerat') {
    res.status(400).json({ error: 'Protokollet är redan justerat och låst för redigering.' });
    return;
  }

  const item = await db.get<Record<string, string | number | null>>(
    'SELECT * FROM agenda_items WHERE id = ? AND meeting_id = ?',
    itemId,
    meetingId
  );

  if (!item) {
    res.status(404).json({ error: 'Dagordningspunkten hittades inte.' });
    return;
  }

  await db.run(
    `UPDATE agenda_items
     SET title = ?,
         item_type = ?,
         presenter = ?,
         duration_minutes = ?,
         description = ?,
         minutes_notes = ?,
         decision_text = ?,
         reservation_text = ?
     WHERE id = ? AND meeting_id = ?`,
    title !== undefined ? String(title).trim() : item.title,
    itemType !== undefined ? String(itemType) : item.item_type,
    presenter !== undefined ? (presenter ? String(presenter) : null) : item.presenter,
    durationMinutes !== undefined ? Number(durationMinutes) || 10 : item.duration_minutes,
    description !== undefined ? (description ? String(description) : null) : item.description,
    minutesNotes !== undefined ? String(minutesNotes) : item.minutes_notes,
    decisionText !== undefined ? String(decisionText) : item.decision_text,
    reservationText !== undefined ? String(reservationText) : item.reservation_text,
    itemId,
    meetingId
  );

  res.json({ ok: true });
});

// Reorder agenda items
meetingsRouter.post('/:id/agenda/reorder', requirePermission('agenda:edit'), async (req, res) => {
  const meetingId = String(req.params.id);
  const { orderedIds } = req.body ?? {};
  if (!Array.isArray(orderedIds)) {
    res.status(400).json({ error: 'orderedIds måste vara en lista.' });
    return;
  }

  for (let index = 0; index < orderedIds.length; index++) {
    await db.run(
      'UPDATE agenda_items SET sort_order = ? WHERE id = ? AND meeting_id = ?',
      index + 1,
      String(orderedIds[index]),
      meetingId
    );
  }

  res.json({ ok: true });
});

// Delete agenda item
meetingsRouter.delete('/:id/agenda/:itemId', requirePermission('agenda:edit'), async (req, res) => {
  const meetingId = String(req.params.id);
  const itemId = String(req.params.itemId);
  const meeting = await db.get(
    'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  await db.run('DELETE FROM agenda_items WHERE id = ? AND meeting_id = ?', itemId, meetingId);
  res.json({ ok: true });
});

// Update minutes summary & status (utkast -> for_justering -> justerat)
meetingsRouter.put('/:id/minutes', requirePermission('minutes:edit'), async (req, res) => {
  const meetingId = String(req.params.id);
  const meeting = await db.get<{ id: string; title: string; minutes_status: string }>(
    'SELECT id, title, minutes_status FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );

  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const { minutesSummary, minutesStatus } = req.body ?? {};
  const allowedStatuses = ['utkast', 'for_justering', 'justerat'];
  const nextStatus =
    minutesStatus && allowedStatuses.includes(minutesStatus)
      ? minutesStatus
      : meeting.minutes_status;

  if (nextStatus === 'utkast' && meeting.minutes_status !== 'utkast') {
    await db.run('DELETE FROM minutes_approvals WHERE meeting_id = ?', meetingId);
  }

  await db.run(
    `UPDATE meetings
     SET minutes_summary = COALESCE(?, minutes_summary),
         minutes_status = ?,
         updated_at = ?
     WHERE id = ? AND org_id = ?`,
    minutesSummary !== undefined ? minutesSummary : null,
    nextStatus,
    new Date().toISOString(),
    meetingId,
    req.user!.orgId
  );

  if (nextStatus !== meeting.minutes_status) {
    const labelMap: Record<string, string> = {
      utkast: 'återöppnade protokoll som utkast',
      for_justering: 'skickade protokoll för justering',
      justerat: 'markerade protokoll som justerat',
    };
    await logActivity({
      orgId: req.user!.orgId,
      userId: req.user!.id,
      userName: req.user!.name,
      action: `${labelMap[nextStatus]} (${meeting.title})`,
      entityType: 'meeting',
      entityId: meeting.id,
    });
  }

  res.json({ ok: true });
});

// Digitally approve / sign minutes (Justering)
meetingsRouter.post(
  '/:id/minutes/approve',
  requirePermission('minutes:approve'),
  async (req, res) => {
    const user = req.user!;
    const meetingId = String(req.params.id);
    const meeting = await db.get<{
      id: string;
      title: string;
      minutes_status: string;
      chair_user_id: string | null;
      secretary_user_id: string | null;
      adjuster_user_id: string | null;
    }>(
      `SELECT id, title, minutes_status, chair_user_id, secretary_user_id, adjuster_user_id
       FROM meetings WHERE id = ? AND org_id = ?`,
      meetingId,
      user.orgId
    );

    if (!meeting) {
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    if (meeting.minutes_status === 'utkast') {
      res.status(400).json({
        error: 'Protokollet är fortfarande ett utkast. Skicka det för justering innan det kan justeras.',
      });
      return;
    }

    const { roleLabel, comment } = req.body ?? {};
    let computedRoleLabel = roleLabel;
    if (!computedRoleLabel) {
      if (meeting.chair_user_id === user.id) computedRoleLabel = 'Ordförande';
      else if (meeting.secretary_user_id === user.id) computedRoleLabel = 'Sekreterare';
      else if (meeting.adjuster_user_id === user.id) computedRoleLabel = 'Justerare';
      else computedRoleLabel = 'Justerare';
    }

    const existing = await db.get(
      'SELECT id FROM minutes_approvals WHERE meeting_id = ? AND user_id = ? AND role_label = ?',
      meeting.id,
      user.id,
      computedRoleLabel
    );

    if (existing) {
      res.status(409).json({ error: 'Du har redan justerat detta protokoll i den rollen.' });
      return;
    }

    await db.run(
      `INSERT INTO minutes_approvals (id, meeting_id, user_id, role_label, approved_at, comment)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      meeting.id,
      user.id,
      computedRoleLabel,
      new Date().toISOString(),
      comment ? String(comment).trim() : null
    );

    const approvals = await db.all<{ user_id: string }>(
      'SELECT user_id FROM minutes_approvals WHERE meeting_id = ?',
      meeting.id
    );
    const signedIds = new Set(approvals.map((a) => a.user_id));

    const requiredIds = [
      meeting.chair_user_id,
      meeting.secretary_user_id,
      meeting.adjuster_user_id,
    ].filter(Boolean) as string[];

    const allRequiredSigned =
      requiredIds.length > 0
        ? requiredIds.every((id) => signedIds.has(id))
        : signedIds.size >= 2;

    if (allRequiredSigned) {
      await db.run(
        `UPDATE meetings SET minutes_status = 'justerat', status = 'genomfort', updated_at = ? WHERE id = ?`,
        new Date().toISOString(),
        meeting.id
      );
    }

    await logActivity({
      orgId: user.orgId,
      userId: user.id,
      userName: user.name,
      action: `Justerade protokoll som ${computedRoleLabel} (${meeting.title})`,
      entityType: 'meeting',
      entityId: meeting.id,
      details: allRequiredSigned ? 'Samtliga parter har justerat — protokollet är nu låst.' : null,
    });

    res.status(201).json({ ok: true, fullyApproved: allRequiredSigned });
  }
);

// Generate a clean A4 PDF for Kallelse & Dagordning (matching VIVF's official layout)
meetingsRouter.get('/:id/agenda/pdf', requirePermission('meetings:view'), async (req, res) => {
  const user = req.user!;
  const meetingId = String(req.params.id);

  const meeting = await db.get<{
    id: string;
    title: string;
    meeting_type: string;
    date: string;
    start_time: string;
    end_time: string | null;
    location: string | null;
    meeting_link: string | null;
    notice_text: string | null;
    chair_name: string | null;
    org_name: string;
  }>(
    `SELECT m.*, cu.name AS chair_name, o.name AS org_name
     FROM meetings m
     JOIN organizations o ON o.id = m.org_id
     LEFT JOIN users cu ON cu.id = m.chair_user_id
     WHERE m.id = ? AND m.org_id = ?`,
    meetingId,
    user.orgId
  );

  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const attendees = await db.all<{ name: string }>(
    `SELECT u.name
     FROM meeting_attendees ma
     JOIN users u ON u.id = ma.user_id
     WHERE ma.meeting_id = ?
     ORDER BY LOWER(u.name) ASC`,
    meetingId
  );

  const agendaItems = await db.all<{
    sort_order: number;
    title: string;
    description: string | null;
  }>(
    `SELECT sort_order, title, description
     FROM agenda_items
     WHERE meeting_id = ?
     ORDER BY sort_order ASC, created_at ASC`,
    meetingId
  );

  let signOffName = meeting.chair_name;
  if (!signOffName) {
    const activeChair = await db.get<{ name: string }>(
      `SELECT name FROM users
       WHERE org_id = ? AND is_active = 1
       ORDER BY CASE
         WHEN LOWER(COALESCE(title, '')) = 'ordförande' THEN 0
         WHEN role = 'chair' THEN 1
         ELSE 2
       END, created_at ASC
       LIMIT 1`,
      user.orgId
    );
    signOffName = activeChair?.name || user.name;
  }

  const dateObj = new Date(`${meeting.date}T12:00:00`);
  const svWeekdays = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
  const svMonths = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const dateLabel = Number.isNaN(dateObj.getTime())
    ? meeting.date
    : `${svWeekdays[dateObj.getDay()]} ${dateObj.getDate()} ${svMonths[dateObj.getMonth()]}`;

  const timeLabel = meeting.start_time.endsWith(':00')
    ? meeting.start_time.slice(0, 2)
    : meeting.start_time;

  const meetingTypeLabel: Record<string, { kallelse: string; dagordning: string }> = {
    ordinarie: { kallelse: 'styrelsemöte', dagordning: 'Dagordning styrelsemöte' },
    extra: { kallelse: 'extra styrelsemöte', dagordning: 'Dagordning extra styrelsemöte' },
    konstituerande: { kallelse: 'konstituerande styrelsemöte', dagordning: 'Dagordning konstituerande styrelsemöte' },
    arsmote: { kallelse: 'årsmöte', dagordning: 'Dagordning årsmöte' },
  };
  const labels = meetingTypeLabel[meeting.meeting_type] || meetingTypeLabel.ordinarie;

  const isDownload = req.query.download === '1';
  const fileName = `Kallelse_Dagordning_VIVF_${meeting.date}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fileName)}`
  );

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 58, bottom: 56, left: 60, right: 60 },
    info: {
      Title: `Kallelse & Dagordning — ${meeting.title}`,
      Author: meeting.org_name,
    },
  });

  doc.pipe(res);

  const regularFont = fs.existsSync('C:\\Windows\\Fonts\\times.ttf')
    ? 'C:\\Windows\\Fonts\\times.ttf'
    : fs.existsSync('/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf')
      ? '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf'
      : fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf')
        ? '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'
        : 'Times-Roman';
  const boldFont = fs.existsSync('C:\\Windows\\Fonts\\timesbd.ttf')
    ? 'C:\\Windows\\Fonts\\timesbd.ttf'
    : fs.existsSync('/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf')
      ? '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf'
      : fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf')
        ? '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
        : 'Times-Bold';
  const italicFont = fs.existsSync('C:\\Windows\\Fonts\\timesi.ttf')
    ? 'C:\\Windows\\Fonts\\timesi.ttf'
    : fs.existsSync('/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf')
      ? '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf'
      : 'Times-Italic';
  const signatureFont = fs.existsSync('C:\\Windows\\Fonts\\VIVALDII.TTF')
    ? 'C:\\Windows\\Fonts\\VIVALDII.TTF'
    : fs.existsSync('C:\\Windows\\Fonts\\FRSCRIPT.TTF')
      ? 'C:\\Windows\\Fonts\\FRSCRIPT.TTF'
      : italicFont;

  const pageLeft = 60;
  const contentWidth = doc.page.width - 120;

  const headerParts = [
    `Kallelse ${labels.kallelse} VIVF ${dateLabel} kl ${timeLabel}`,
    meeting.location ? `Plats: ${meeting.location}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  doc.font(regularFont).fontSize(11.5).fillColor('#111827').text(headerParts, pageLeft, 58, {
    width: contentWidth,
    lineGap: 3,
  });

  if (meeting.meeting_link) {
    doc.moveDown(0.25);
    doc.font(regularFont).fontSize(10).fillColor('#374151').text(`Digital möteslänk: ${meeting.meeting_link}`, {
      width: contentWidth,
    });
  }

  if (attendees.length > 0) {
    doc.moveDown(0.9);
    const kalladeText = `Kallade: ${attendees.map((a) => a.name).join(', ')}`;
    doc.font(regularFont).fontSize(11.5).fillColor('#111827').text(kalladeText, {
      width: contentWidth,
      lineGap: 3,
    });
  }

  if (meeting.notice_text && meeting.notice_text.trim()) {
    doc.moveDown(0.7);
    doc.font(regularFont).fontSize(11).fillColor('#1f2937').text(meeting.notice_text.trim(), {
      width: contentWidth,
      lineGap: 3,
    });
  }

  doc.moveDown(1.2);
  doc.font(boldFont).fontSize(11.5).fillColor('#111827').text(labels.dagordning, pageLeft, doc.y);
  doc.moveDown(0.9);

  const numX = pageLeft + 18;
  const textX = pageLeft + 92;
  const itemTextWidth = doc.page.width - 60 - textX;

  agendaItems.forEach((item, idx) => {
    if (doc.y > doc.page.height - 120) {
      doc.addPage();
    }

    const rowY = doc.y;
    doc.font(regularFont).fontSize(11.5).fillColor('#111827').text(String(idx + 1), numX, rowY, {
      width: 50,
    });

    doc.font(regularFont).fontSize(11.5).fillColor('#111827').text(item.title, textX, rowY, {
      width: itemTextWidth,
      lineGap: 2,
    });

    if (item.description && item.description.trim()) {
      const descLines = item.description
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      if (descLines.length > 0) {
        doc.moveDown(0.35);
        for (const rawLine of descLines) {
          if (doc.y > doc.page.height - 90) {
            doc.addPage();
          }
          const bulletMatch = rawLine.match(/^[-•*]\s*(.+)$/);
          if (bulletMatch) {
            const bY = doc.y;
            doc.font(regularFont).fontSize(11).fillColor('#1f2937').text('-', textX + 2, bY, {
              width: 14,
            });
            doc.font(regularFont).fontSize(11).fillColor('#1f2937').text(bulletMatch[1], textX + 18, bY, {
              width: itemTextWidth - 18,
              lineGap: 2,
            });
          } else {
            doc.font(regularFont).fontSize(11).fillColor('#1f2937').text(rawLine, textX, doc.y, {
              width: itemTextWidth,
              lineGap: 2,
            });
          }
        }
      }
    }

    doc.moveDown(0.75);
  });

  if (doc.y > doc.page.height - 135) {
    doc.addPage();
  }
  doc.moveDown(0.6);
  doc
    .font(boldFont)
    .fontSize(11)
    .fillColor('#111827')
    .text('Eventuella förhinder meddelas i god tid innan mötet, avser även ', pageLeft, doc.y, {
      continued: true,
      width: contentWidth,
    })
    .text('suppleanter.', { underline: true });

  doc.moveDown(1.0);
  doc.font(regularFont).fontSize(11.5).fillColor('#111827').text('Väl mött !', pageLeft);

  if (signOffName) {
    doc.moveDown(0.5);
    doc
      .font(signatureFont)
      .fontSize(signatureFont === italicFont ? 14 : 22)
      .fillColor('#111827')
      .text(signOffName, pageLeft);
  }

  doc.end();
});
