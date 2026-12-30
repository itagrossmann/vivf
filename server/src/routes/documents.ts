import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import { db, logActivity, UPLOADS_DIR } from '../db.js';
import { requireAuth, requirePermission } from '../auth.js';
import { canAccessDocument } from '../permissions.js';
import { convertDocxToPdfBuffer } from '../utils/docxToPdf.js';

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const orgId = req.user!.orgId;
    const dir = path.join(UPLOADS_DIR, orgId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

function fixFilenameEncoding(name: string): string {
  if (/[ÃÂ]/.test(name)) {
    try {
      return Buffer.from(name, 'latin1').toString('utf8');
    } catch {
      return name;
    }
  }
  return name;
}

export const DOCUMENT_FOLDERS = [
  'Stadgar',
  'Ekonomi & Budget',
  'Protokoll',
  'Avtal',
  'Underlag',
  'Årsmöte',
  'Övrigt',
];

// List documents accessible to current user
documentsRouter.get('/', requirePermission('documents:view'), async (req, res) => {
  const user = req.user!;
  const { folder, meetingId, q } = req.query;

  const rows = await db.all<Record<string, unknown>>(
    `SELECT d.*, u.name AS uploaded_by_name, m.title AS meeting_title, m.date AS meeting_date, m.meeting_type AS meeting_type
     FROM documents d
     LEFT JOIN users u ON u.id = d.uploaded_by
     LEFT JOIN meetings m ON m.id = d.meeting_id
     WHERE d.org_id = ?
     ORDER BY d.created_at DESC`,
    user.orgId
  );

  const filtered = rows.filter((d) => {
    if (!canAccessDocument(String(d.access_level), user.role, user.permissions)) {
      return false;
    }
    if (folder && folder !== 'Alla' && d.folder !== folder) return false;
    if (meetingId && d.meeting_id !== meetingId) return false;
    if (q) {
      const needle = String(q).toLowerCase();
      const hay = `${d.title} ${d.description ?? ''} ${d.file_name} ${d.folder}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  res.json({ documents: filtered, folders: DOCUMENT_FOLDERS });
});

// Upload a new document
documentsRouter.post(
  '/',
  requirePermission('documents:upload'),
  upload.single('file'),
  async (req, res) => {
    const user = req.user!;
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Ingen fil bifogad.' });
      return;
    }

    const { title, description, folder, accessLevel, meetingId, agendaItemId } = req.body ?? {};
    const safeAccess = ['all', 'board', 'restricted'].includes(accessLevel)
      ? accessLevel
      : 'board';

    if (safeAccess === 'restricted' && !user.permissions.includes('documents:restricted')) {
      fs.unlinkSync(file.path);
      res.status(403).json({
        error: 'Du saknar behörighet att ladda upp dokument med begränsad åtkomst.',
      });
      return;
    }

    const safeFolder = DOCUMENT_FOLDERS.includes(folder) ? folder : 'Underlag';
    const docId = crypto.randomUUID();
    const originalName = fixFilenameEncoding(file.originalname);
    const docTitle = title?.trim() ? String(title).trim() : originalName;
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO documents (
        id, org_id, meeting_id, agenda_item_id, folder, title, description,
        file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      docId,
      user.orgId,
      meetingId || null,
      agendaItemId || null,
      safeFolder,
      docTitle,
      description ? String(description).trim() : null,
      originalName,
      file.filename,
      file.mimetype || 'application/octet-stream',
      file.size,
      safeAccess,
      user.id,
      now
    );

    await logActivity({
      orgId: user.orgId,
      userId: user.id,
      userName: user.name,
      action: `Laddade upp dokumentet "${docTitle}"`,
      entityType: 'document',
      entityId: docId,
      details: `Mapp: ${safeFolder}`,
    });

    const created = await db.get(
      `SELECT d.*, u.name AS uploaded_by_name
       FROM documents d LEFT JOIN users u ON u.id = d.uploaded_by
       WHERE d.id = ?`,
      docId
    );

    res.status(201).json({ document: created });
  }
);

// Download or inline preview a document
documentsRouter.get('/:id/download', requirePermission('documents:view'), async (req, res) => {
  const user = req.user!;
  const doc = await db.get<{
    id: string;
    file_name: string;
    stored_name: string;
    mime_type: string;
    access_level: string;
  }>('SELECT * FROM documents WHERE id = ? AND org_id = ?', String(req.params.id), user.orgId);

  if (!doc) {
    res.status(404).json({ error: 'Dokumentet hittades inte.' });
    return;
  }

  if (!canAccessDocument(doc.access_level, user.role, user.permissions)) {
    res.status(403).json({ error: 'Du har inte behörighet att öppna detta dokument.' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, user.orgId, doc.stored_name);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Filen saknas på servern.' });
    return;
  }

  const inline = req.query.inline === '1';
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`
  );
  res.sendFile(filePath);
});

// Convert a Word (.docx) document on the fly to a formatted A4 PDF
documentsRouter.get('/:id/pdf', requirePermission('documents:view'), async (req, res) => {
  const user = req.user!;
  const doc = await db.get<{
    id: string;
    title: string;
    file_name: string;
    stored_name: string;
    mime_type: string;
    access_level: string;
  }>(
    'SELECT id, title, file_name, stored_name, mime_type, access_level FROM documents WHERE id = ? AND org_id = ?',
    String(req.params.id),
    user.orgId
  );

  if (!doc) {
    res.status(404).json({ error: 'Dokumentet hittades inte.' });
    return;
  }

  if (!canAccessDocument(doc.access_level, user.role, user.permissions)) {
    res.status(403).json({ error: 'Du har inte behörighet att öppna detta dokument.' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, user.orgId, doc.stored_name);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Filen saknas på servern.' });
    return;
  }

  const ext = path.extname(doc.file_name).toLowerCase();
  if (ext === '.pdf') {
    const inline = req.query.inline === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`
    );
    res.sendFile(filePath);
    return;
  }

  if (ext !== '.docx') {
    res.status(400).json({ error: 'PDF-konvertering stöds för Word-filer i .docx-format.' });
    return;
  }

  try {
    const pdfBuffer = await convertDocxToPdfBuffer(filePath, doc.title);
    const pdfName = `${doc.file_name.replace(/\.docx$/i, '')}.pdf`;
    const inline = req.query.inline === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(pdfName)}`
    );
    res.send(pdfBuffer);
  } catch (err) {
    console.error('[500 PDF Conversion Error]', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Kunde inte skapa PDF från Word-filen.',
    });
  }
});

// Extract readable plain text for inline preview (.docx, .txt, etc.)
documentsRouter.get('/:id/text', requirePermission('documents:view'), async (req, res) => {
  const user = req.user!;
  const doc = await db.get<{
    id: string;
    file_name: string;
    stored_name: string;
    mime_type: string;
    access_level: string;
  }>(
    'SELECT id, file_name, stored_name, mime_type, access_level FROM documents WHERE id = ? AND org_id = ?',
    String(req.params.id),
    user.orgId
  );

  if (!doc) {
    res.status(404).json({ error: 'Dokumentet hittades inte.' });
    return;
  }

  if (!canAccessDocument(doc.access_level, user.role, user.permissions)) {
    res.status(403).json({ error: 'Du har inte behörighet att öppna detta dokument.' });
    return;
  }

  const cached = await db.get<{ text_content: string }>(
    'SELECT text_content FROM document_text_cache WHERE document_id = ?',
    doc.id
  );

  if (cached?.text_content) {
    res.json({ text: cached.text_content });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, user.orgId, doc.stored_name);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Filen saknas på servern.' });
    return;
  }

  try {
    const ext = path.extname(doc.file_name).toLowerCase();
    let text = '';
    if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      text = (result.value || '').trim();
    } else if (doc.mime_type.startsWith('text/') || ['.txt', '.md', '.srt', '.vtt'].includes(ext)) {
      text = fs.readFileSync(filePath, 'utf8').trim();
    }
    if (text) {
      await db.run(
        `INSERT INTO document_text_cache (document_id, text_content, extracted_at)
         VALUES (?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET text_content = excluded.text_content, extracted_at = excluded.extracted_at`,
        doc.id,
        text,
        new Date().toISOString()
      );
    }
    res.json({ text });
  } catch {
    res.json({ text: '' });
  }
});

// Delete document
documentsRouter.delete('/:id', requirePermission('documents:delete'), async (req, res) => {
  const user = req.user!;
  const doc = await db.get<{
    id: string;
    title: string;
    stored_name: string;
    access_level: string;
  }>(
    'SELECT id, title, stored_name, access_level FROM documents WHERE id = ? AND org_id = ?',
    String(req.params.id),
    user.orgId
  );

  if (!doc) {
    res.status(404).json({ error: 'Dokumentet hittades inte.' });
    return;
  }

  if (!canAccessDocument(doc.access_level, user.role, user.permissions)) {
    res.status(403).json({ error: 'Du saknar åtkomst för att ta bort detta begränsade dokument.' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, user.orgId, doc.stored_name);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  await db.run('DELETE FROM documents WHERE id = ? AND org_id = ?', doc.id, user.orgId);

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    userName: user.name,
    action: `Tog bort dokumentet "${doc.title}"`,
    entityType: 'document',
    entityId: doc.id,
  });

  res.json({ ok: true });
});
