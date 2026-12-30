import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import { Document, Packer, Paragraph, TextRun, BorderStyle } from 'docx';
import { db, logActivity, UPLOADS_DIR } from '../db.js';
import { requireAuth, requirePermission } from '../auth.js';

export const recordingsRouter = Router();

recordingsRouter.use(requireAuth);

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

const docStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dir = path.join(UPLOADS_DIR, req.user!.orgId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const transcriptFileUpload = multer({
  storage: docStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.txt', '.md', '.srt', '.vtt', '.docx', '.doc'];
    if (file.mimetype.startsWith('text/') || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Endast text- och Word-filer (.txt, .md, .srt, .vtt, .docx, .doc) stöds för transkribering.'));
    }
  },
});

const wordProtocolUpload = multer({
  storage: docStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (
      ext === '.docx' ||
      ext === '.doc' ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.mimetype === 'application/msword'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Endast Word-filer (.docx eller .doc) stöds för färdigt protokoll.'));
    }
  },
});

const audioStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dir = path.join(UPLOADS_DIR, req.user!.orgId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.webm';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function resolveAudioPath(orgId: string, storedName: string): string | null {
  const safeName = path.basename(storedName);
  const rootPath = path.join(UPLOADS_DIR, orgId, safeName);
  if (fs.existsSync(rootPath)) return rootPath;
  const legacyPath = path.join(UPLOADS_DIR, orgId, 'recordings', safeName);
  if (fs.existsSync(legacyPath)) return legacyPath;
  return null;
}

const audioUpload = multer({
  storage: audioStorage,
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.aac', '.flac', '.mp4', '.oga'];
    if (file.mimetype.startsWith('audio/') || file.mimetype === 'video/webm' || file.mimetype === 'video/mp4' || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Endast ljudfiler (MP3, WAV, M4A, OGG, WebM, AAC, FLAC) stöds.'));
    }
  },
});

interface OrgTranscriptionCfg {
  provider: 'local' | 'openai' | 'gemini' | 'groq';
  apiKey: string;
}

async function getOrgTranscriptionConfig(orgId: string): Promise<OrgTranscriptionCfg> {
  const row = await db.get<{ transcription_config_json: string | null }>(
    'SELECT transcription_config_json FROM organizations WHERE id = ?',
    orgId
  );

  let cfg: { provider?: string; apiKey?: string } = {};
  if (row?.transcription_config_json) {
    try {
      cfg = JSON.parse(row.transcription_config_json);
    } catch {
      cfg = {};
    }
  }

  const provider = (cfg.provider || 'local') as OrgTranscriptionCfg['provider'];
  let apiKey = cfg.apiKey || '';
  if (!apiKey) {
    if (provider === 'openai') apiKey = process.env.OPENAI_API_KEY || '';
    else if (provider === 'gemini') apiKey = process.env.GEMINI_API_KEY || '';
    else if (provider === 'groq') apiKey = process.env.GROQ_API_KEY || '';
  }

  return { provider, apiKey };
}

interface RecordingRow {
  id: string;
  org_id: string;
  meeting_id: string;
  title: string;
  file_name: string;
  stored_name: string;
  mime_type: string;
  file_size: number;
  duration_seconds: number | null;
  language: string;
  engine: string;
  status: string;
  transcript_text: string;
  segments_json: string;
  error_message: string | null;
  uploaded_by: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

function formatRecording(row: RecordingRow) {
  let segments: Array<{ start: number; end: number; text: string }> = [];
  try {
    const parsed = JSON.parse(row.segments_json || '[]');
    if (Array.isArray(parsed)) segments = parsed;
  } catch {
    segments = [];
  }
  return {
    ...row,
    segments,
    audioUrl: row.stored_name ? `/api/meetings/${row.meeting_id}/recordings/${row.id}/audio` : '',
  };
}

// List recordings for a meeting
recordingsRouter.get('/:meetingId/recordings', requirePermission('meetings:view'), async (req, res) => {
  const meetingId = String(req.params.meetingId);
  const meeting = await db.get(
    'SELECT id FROM meetings WHERE id = ? AND org_id = ?',
    meetingId,
    req.user!.orgId
  );
  if (!meeting) {
    res.status(404).json({ error: 'Mötet hittades inte.' });
    return;
  }

  const rows = await db.all<RecordingRow>(
    `SELECT r.*, u.name AS uploaded_by_name
     FROM meeting_recordings r
     LEFT JOIN users u ON u.id = r.uploaded_by
     WHERE r.meeting_id = ? AND r.org_id = ?
     ORDER BY r.created_at DESC`,
    meetingId,
    req.user!.orgId
  );

  const cfg = await getOrgTranscriptionConfig(req.user!.orgId);

  res.json({
    recordings: rows.map(formatRecording),
    cloudProvider: cfg.provider !== 'local' && cfg.apiKey ? cfg.provider : null,
  });
});

// Upload an audio recording attached to a meeting
recordingsRouter.post(
  '/:meetingId/recordings',
  requirePermission('minutes:edit'),
  audioUpload.single('file'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const meeting = await db.get<{ id: string; title: string }>(
      'SELECT id, title FROM meetings WHERE id = ? AND org_id = ?',
      meetingId,
      req.user!.orgId
    );

    if (!meeting) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Ingen ljudfil bifogad.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const originalName = fixFilenameEncoding(file.originalname);
    const title = req.body?.title?.trim()
      ? String(req.body.title).trim()
      : originalName.replace(/\.[^.]+$/, '');
    const language = req.body?.language ? String(req.body.language).trim() : 'sv';
    const engine = req.body?.engine ? String(req.body.engine).trim() : 'uppladdad';
    const durationSeconds = req.body?.durationSeconds ? Number(req.body.durationSeconds) : null;

    await db.run(
      `INSERT INTO meeting_recordings (
        id, org_id, meeting_id, title, file_name, stored_name, mime_type, file_size,
        duration_seconds, language, engine, status, transcript_text, segments_json,
        uploaded_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'klar', '', '[]', ?, ?, ?)`,
      id,
      req.user!.orgId,
      meetingId,
      title,
      originalName,
      file.filename,
      file.mimetype || 'audio/mpeg',
      file.size,
      Number.isFinite(durationSeconds) ? durationSeconds : null,
      language,
      engine,
      req.user!.id,
      now,
      now
    );

    const docId = crypto.randomUUID();
    await db.run(
      `INSERT INTO documents (
        id, org_id, meeting_id, agenda_item_id, folder, title, description,
        file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
      ) VALUES (?, ?, ?, NULL, 'Underlag', ?, 'Ljudinspelning från möte', ?, ?, ?, ?, 'board', ?, ?)`,
      docId,
      req.user!.orgId,
      meetingId,
      title,
      originalName,
      file.filename,
      file.mimetype || 'audio/mpeg',
      file.size,
      req.user!.id,
      now
    );

    await logActivity({
      orgId: req.user!.orgId,
      userId: req.user!.id,
      userName: req.user!.name,
      action: `Laddade upp ljudinspelningen "${title}" (${meeting.title})`,
      entityType: 'meeting_recording',
      entityId: id,
    });

    const created = (await db.get<RecordingRow>(
      `SELECT r.*, u.name AS uploaded_by_name
       FROM meeting_recordings r
       LEFT JOIN users u ON u.id = r.uploaded_by
       WHERE r.id = ?`,
      id
    ))!;

    res.status(201).json({ recording: formatRecording(created) });
  }
);

// Stream audio with Range support for seeking in HTML5 <audio>
recordingsRouter.get(
  '/:meetingId/recordings/:recId/audio',
  requirePermission('meetings:view'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const recId = String(req.params.recId);

    const row = await db.get<{ stored_name: string; mime_type: string; file_name: string }>(
      `SELECT stored_name, mime_type, file_name
       FROM meeting_recordings
       WHERE id = ? AND meeting_id = ? AND org_id = ?`,
      recId,
      meetingId,
      req.user!.orgId
    );

    if (!row || !row.stored_name) {
      res.status(404).json({ error: 'Ingen ljudfil kopplad till denna post.' });
      return;
    }

    const filePath = resolveAudioPath(req.user!.orgId, row.stored_name);
    if (!filePath) {
      res.status(404).json({ error: 'Ljudfilen saknas på servern.' });
      return;
    }

    if (req.query.download === '1') {
      res.setHeader('Content-Type', row.mime_type || 'audio/mpeg');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`
      );
      res.sendFile(filePath);
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': row.mime_type || 'audio/mpeg',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': total,
        'Accept-Ranges': 'bytes',
        'Content-Type': row.mime_type || 'audio/mpeg',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  }
);

// Save or edit transcript text, segments, and status
recordingsRouter.put(
  '/:meetingId/recordings/:recId/transcript',
  requirePermission('minutes:edit'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const recId = String(req.params.recId);
    const existing = await db.get<{ id: string; title: string }>(
      'SELECT id, title FROM meeting_recordings WHERE id = ? AND meeting_id = ? AND org_id = ?',
      recId,
      meetingId,
      req.user!.orgId
    );

    if (!existing) {
      res.status(404).json({ error: 'Inspelningen hittades inte.' });
      return;
    }

    const { transcriptText, segments, status, durationSeconds, engine, errorMessage } =
      req.body ?? {};

    const safeStatus = ['uppladdad', 'transkriberar', 'klar', 'fel'].includes(status)
      ? status
      : 'klar';
    const segJson = Array.isArray(segments) ? JSON.stringify(segments) : undefined;

    await db.run(
      `UPDATE meeting_recordings
       SET transcript_text = COALESCE(?, transcript_text),
           segments_json = COALESCE(?, segments_json),
           status = ?,
           duration_seconds = COALESCE(?, duration_seconds),
           engine = COALESCE(?, engine),
           error_message = ?,
           updated_at = ?
       WHERE id = ? AND org_id = ?`,
      transcriptText !== undefined ? String(transcriptText) : null,
      segJson ?? null,
      safeStatus,
      durationSeconds !== undefined && durationSeconds !== null ? Number(durationSeconds) : null,
      engine ? String(engine) : null,
      errorMessage ? String(errorMessage) : null,
      new Date().toISOString(),
      recId,
      req.user!.orgId
    );

    const updated = (await db.get<RecordingRow>(
      `SELECT r.*, u.name AS uploaded_by_name
       FROM meeting_recordings r
       LEFT JOIN users u ON u.id = r.uploaded_by
       WHERE r.id = ?`,
      recId
    ))!;

    res.json({ recording: formatRecording(updated) });
  }
);

// Server-side cloud transcription (OpenAI Whisper, Groq Whisper, or Gemini) when API key is configured
recordingsRouter.post(
  '/:meetingId/recordings/:recId/transcribe-cloud',
  requirePermission('minutes:edit'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const recId = String(req.params.recId);

    const row = await db.get<RecordingRow>(
      'SELECT * FROM meeting_recordings WHERE id = ? AND meeting_id = ? AND org_id = ?',
      recId,
      meetingId,
      req.user!.orgId
    );

    if (!row || !row.stored_name) {
      res.status(404).json({ error: 'Ingen ljudfil kopplad till denna post.' });
      return;
    }

    const cfg = await getOrgTranscriptionConfig(req.user!.orgId);
    if (cfg.provider === 'local' || !cfg.apiKey) {
      res.status(400).json({
        error: 'Ingen moln-API-nyckel är konfigurerad. Använd den inbyggda lokala AI-transkriberingen eller lägg till en API-nyckel under Föreningsinställningar.',
      });
      return;
    }

    const filePath = resolveAudioPath(req.user!.orgId, row.stored_name);
    if (!filePath) {
      res.status(404).json({ error: 'Ljudfilen saknas på servern.' });
      return;
    }

    if (req.query.download === '1') {
      res.setHeader('Content-Type', row.mime_type || 'audio/mpeg');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`
      );
      res.sendFile(filePath);
      return;
    }

    await db.run(
      `UPDATE meeting_recordings SET status = 'transkriberar', engine = ?, error_message = NULL, updated_at = ? WHERE id = ?`,
      cfg.provider,
      new Date().toISOString(),
      recId
    );

    try {
      const fileBuf = fs.readFileSync(filePath);
      let transcriptText = '';
      let segments: Array<{ start: number; end: number; text: string }> = [];

      if (cfg.provider === 'openai' || cfg.provider === 'groq') {
        const endpoint =
          cfg.provider === 'groq'
            ? 'https://api.groq.com/openai/v1/audio/transcriptions'
            : 'https://api.openai.com/v1/audio/transcriptions';
        const model = cfg.provider === 'groq' ? 'whisper-large-v3' : 'whisper-1';

        const fd = new FormData();
        fd.append('file', new Blob([fileBuf], { type: row.mime_type }), row.file_name);
        fd.append('model', model);
        fd.append('language', row.language || 'sv');
        fd.append('response_format', 'verbose_json');

        const apiRes = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfg.apiKey}` },
          body: fd,
        });
        if (!apiRes.ok) {
          const errText = await apiRes.text();
          throw new Error(`Molntjänsten svarade ${apiRes.status}: ${errText.slice(0, 200)}`);
        }
        const json = (await apiRes.json()) as {
          text?: string;
          segments?: Array<{ start: number; end: number; text: string }>;
        };
        transcriptText = (json.text || '').trim();
        segments = Array.isArray(json.segments)
          ? json.segments.map((s) => ({
              start: Number(s.start) || 0,
              end: Number(s.end) || 0,
              text: String(s.text || '').trim(),
            }))
          : [];
      } else if (cfg.provider === 'gemini') {
        const base64Audio = fileBuf.toString('base64');
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Transkribera denna ljudinspelning från ett svenskt styrelsemöte noggrant på svenska (${row.language || 'sv'}). Returnera ren transkriberingstext uppdelad i tydliga stycken.`,
                    },
                    {
                      inline_data: {
                        mime_type: row.mime_type || 'audio/mpeg',
                        data: base64Audio,
                      },
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          throw new Error(`Gemini svarade ${geminiRes.status}: ${errText.slice(0, 200)}`);
        }
        const json = (await geminiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        transcriptText = (json.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      }

      const nowIso = new Date().toISOString();
      await db.run(
        `UPDATE meeting_recordings
         SET transcript_text = ?, segments_json = ?, status = 'klar', engine = ?, error_message = NULL, updated_at = ?
         WHERE id = ?`,
        transcriptText,
        JSON.stringify(segments),
        cfg.provider,
        nowIso,
        recId
      );

      if (transcriptText) {
        const orgDir = path.join(UPLOADS_DIR, req.user!.orgId);
        fs.mkdirSync(orgDir, { recursive: true });
        const storedTxtName = `${crypto.randomUUID()}.txt`;
        const txtContent = `${row.title}\n${'='.repeat(row.title.length)}\n\n${transcriptText}\n`;
        fs.writeFileSync(path.join(orgDir, storedTxtName), txtContent, 'utf8');
        const txtDocId = crypto.randomUUID();
        const safeTxtFileName = `${row.title.replace(/[^a-z0-9åäöÅÄÖ _-]+/gi, '_')}_transkribering.txt`;
        await db.run(
          `INSERT INTO documents (
            id, org_id, meeting_id, agenda_item_id, folder, title, description,
            file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
          ) VALUES (?, ?, ?, NULL, 'Underlag', ?, 'Automatisk transkribering från ljudinspelning', ?, ?, 'text/plain; charset=utf-8', ?, 'board', ?, ?)`,
          txtDocId,
          req.user!.orgId,
          meetingId,
          `${row.title} (transkribering)`,
          safeTxtFileName,
          storedTxtName,
          Buffer.byteLength(txtContent, 'utf8'),
          req.user!.id,
          nowIso
        );
        await db.run(
          `INSERT INTO document_text_cache (document_id, text_content, extracted_at)
           VALUES (?, ?, ?)
           ON CONFLICT(document_id) DO UPDATE SET text_content = excluded.text_content, extracted_at = excluded.extracted_at`,
          txtDocId,
          transcriptText,
          nowIso
        );
      }

      const updated = (await db.get<RecordingRow>(
        `SELECT r.*, u.name AS uploaded_by_name
         FROM meeting_recordings r
         LEFT JOIN users u ON u.id = r.uploaded_by
         WHERE r.id = ?`,
        recId
      ))!;

      res.json({ recording: formatRecording(updated) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transkriberingen misslyckades.';
      await db.run(
        `UPDATE meeting_recordings SET status = 'fel', error_message = ?, updated_at = ? WHERE id = ?`,
        msg,
        new Date().toISOString(),
        recId
      );
      res.status(502).json({ error: msg });
    }
  }
);

// Delete a recording
recordingsRouter.delete(
  '/:meetingId/recordings/:recId',
  requirePermission('minutes:edit'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const recId = String(req.params.recId);
    const row = await db.get<{ id: string; stored_name: string; title: string }>(
      'SELECT id, stored_name, title FROM meeting_recordings WHERE id = ? AND meeting_id = ? AND org_id = ?',
      recId,
      meetingId,
      req.user!.orgId
    );

    if (!row) {
      res.status(404).json({ error: 'Posten hittades inte.' });
      return;
    }

    if (row.stored_name) {
      const filePath = resolveAudioPath(req.user!.orgId, row.stored_name);
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
      await db.run(
        'DELETE FROM documents WHERE stored_name = ? AND org_id = ?',
        row.stored_name,
        req.user!.orgId
      );
    }

    await db.run('DELETE FROM meeting_recordings WHERE id = ? AND org_id = ?', row.id, req.user!.orgId);

    await logActivity({
      orgId: req.user!.orgId,
      userId: req.user!.id,
      userName: req.user!.name,
      action: `Tog bort inspelningen/transkriberingen "${row.title}"`,
      entityType: 'meeting_recording',
      entityId: row.id,
    });

    res.json({ ok: true });
  }
);

// Import an existing transcript file (.txt, .md, .srt, .vtt, .docx, .doc)
recordingsRouter.post(
  '/:meetingId/recordings/import-transcript',
  requirePermission('minutes:edit'),
  transcriptFileUpload.single('file'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const meeting = await db.get<{ id: string; title: string }>(
      'SELECT id, title FROM meetings WHERE id = ? AND org_id = ?',
      meetingId,
      req.user!.orgId
    );

    if (!meeting) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Ingen transkriberingsfil bifogad.' });
      return;
    }

    try {
      const originalName = fixFilenameEncoding(file.originalname);
      const ext = path.extname(originalName).toLowerCase();
      let extractedText = '';

      if (ext === '.docx') {
        const result = await mammoth.extractRawText({ path: file.path });
        extractedText = (result.value || '').trim();
      } else if (ext === '.doc') {
        extractedText = '';
      } else {
        extractedText = fs.readFileSync(file.path, 'utf8').trim();
      }

      const now = new Date().toISOString();
      const title = req.body?.title?.trim()
        ? String(req.body.title).trim()
        : originalName.replace(/\.[^.]+$/, '');

      const docId = crypto.randomUUID();
      await db.run(
        `INSERT INTO documents (
          id, org_id, meeting_id, agenda_item_id, folder, title, description,
          file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
        ) VALUES (?, ?, ?, NULL, 'Underlag', ?, 'Importerad transkribering', ?, ?, ?, ?, 'board', ?, ?)`,
        docId,
        req.user!.orgId,
        meetingId,
        title,
        originalName,
        file.filename,
        file.mimetype || 'text/plain',
        file.size,
        req.user!.id,
        now
      );

      if (extractedText) {
        await db.run(
          `INSERT INTO document_text_cache (document_id, text_content, extracted_at)
           VALUES (?, ?, ?)
           ON CONFLICT(document_id) DO UPDATE SET text_content = excluded.text_content, extracted_at = excluded.extracted_at`,
          docId,
          extractedText,
          now
        );
      }

      const recId = crypto.randomUUID();
      await db.run(
        `INSERT INTO meeting_recordings (
          id, org_id, meeting_id, title, file_name, stored_name, mime_type, file_size,
          duration_seconds, language, engine, status, transcript_text, segments_json,
          uploaded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, NULL, 'sv', 'importerad', 'klar', ?, '[]', ?, ?, ?)`,
        recId,
        req.user!.orgId,
        meetingId,
        title,
        originalName,
        file.mimetype || 'text/plain',
        file.size,
        extractedText,
        req.user!.id,
        now,
        now
      );

      await logActivity({
        orgId: req.user!.orgId,
        userId: req.user!.id,
        userName: req.user!.name,
        action: `Importerade transkribering "${title}" (${meeting.title})`,
        entityType: 'meeting_recording',
        entityId: recId,
      });

      const created = (await db.get<RecordingRow>(
        `SELECT r.*, u.name AS uploaded_by_name
         FROM meeting_recordings r
         LEFT JOIN users u ON u.id = r.uploaded_by
         WHERE r.id = ?`,
        recId
      ))!;

      res.status(201).json({ recording: formatRecording(created), documentId: docId });
    } catch (err) {
      console.error('[500 Transcript Import Error]', err);
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Kunde inte läsa transkriberingsfilen.',
      });
    }
  }
);

// Upload a finished Word protocol (.docx / .doc) attached to the meeting
recordingsRouter.post(
  '/:meetingId/protocol-word',
  requirePermission('minutes:edit'),
  wordProtocolUpload.single('file'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const meeting = await db.get<{ id: string; title: string; date: string }>(
      'SELECT id, title, date FROM meetings WHERE id = ? AND org_id = ?',
      meetingId,
      req.user!.orgId
    );

    if (!meeting) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Ingen Word-fil bifogad.' });
      return;
    }

    try {
      const originalName = fixFilenameEncoding(file.originalname);
      const ext = path.extname(originalName).toLowerCase();
      let extractedText = '';

      if (ext === '.docx') {
        try {
          const result = await mammoth.extractRawText({ path: file.path });
          extractedText = (result.value || '').trim();
        } catch {
          extractedText = '';
        }
      }

      const now = new Date().toISOString();
      const docId = crypto.randomUUID();
      const docTitle = req.body?.title?.trim()
        ? String(req.body.title).trim()
        : originalName.replace(/\.[^.]+$/, '');
      const mimeType =
        ext === '.docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/msword';

      await db.run(
        `INSERT INTO documents (
          id, org_id, meeting_id, agenda_item_id, folder, title, description,
          file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
        ) VALUES (?, ?, ?, NULL, 'Protokoll', ?, 'Färdig protokollfil (Word)', ?, ?, ?, ?, 'board', ?, ?)`,
        docId,
        req.user!.orgId,
        meetingId,
        docTitle,
        originalName,
        file.filename,
        mimeType,
        file.size,
        req.user!.id,
        now
      );

      if (extractedText) {
        await db.run(
          `INSERT INTO document_text_cache (document_id, text_content, extracted_at)
           VALUES (?, ?, ?)
           ON CONFLICT(document_id) DO UPDATE SET text_content = excluded.text_content, extracted_at = excluded.extracted_at`,
          docId,
          extractedText,
          now
        );
      }

      await logActivity({
        orgId: req.user!.orgId,
        userId: req.user!.id,
        userName: req.user!.name,
        action: `Laddade upp färdigt Word-protokoll "${docTitle}" (${meeting.title})`,
        entityType: 'document',
        entityId: docId,
      });

      const created = await db.get(
        `SELECT d.*, u.name AS uploaded_by_name
         FROM documents d LEFT JOIN users u ON u.id = d.uploaded_by
         WHERE d.id = ?`,
        docId
      );

      res.status(201).json({ document: created, previewText: extractedText });
    } catch (err) {
      console.error('[500 Protocol Word Upload Error]', err);
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Kunde inte spara Word-protokollet.',
      });
    }
  }
);

// Export meeting protocol as a formatted Word (.docx) file
recordingsRouter.get(
  '/:meetingId/minutes/docx',
  requirePermission('minutes:view'),
  async (req, res) => {
    const meetingId = String(req.params.meetingId);
    const meeting = await db.get<{
      id: string;
      title: string;
      meeting_number: string | null;
      date: string;
      start_time: string;
      end_time: string | null;
      location: string | null;
      org_name: string;
      org_number: string | null;
    }>(
      `SELECT m.*, o.name AS org_name, o.org_number
       FROM meetings m
       JOIN organizations o ON o.id = m.org_id
       WHERE m.id = ? AND m.org_id = ?`,
      meetingId,
      req.user!.orgId
    );

    if (!meeting) {
      res.status(404).json({ error: 'Mötet hittades inte.' });
      return;
    }

    const attendees = await db.all<{ name: string; status: string }>(
      `SELECT u.name, a.status
       FROM meeting_attendees a
       JOIN users u ON u.id = a.user_id
       WHERE a.meeting_id = ?
       ORDER BY u.name ASC`,
      meetingId
    );

    const agendaItems = await db.all<{
      sort_order: number;
      title: string;
      minutes_notes: string;
    }>(
      `SELECT sort_order, title, minutes_notes
       FROM agenda_items
       WHERE meeting_id = ?
       ORDER BY sort_order ASC`,
      meetingId
    );

    const presentNames = attendees
      .filter((a) => a.status === 'narvarande')
      .map((a) => a.name)
      .join(', ');

    const paragraphs: Paragraph[] = [
      new Paragraph({
        children: [
          new TextRun({
            text: `STYRELSEPROTOKOLL${meeting.meeting_number ? ` NR ${meeting.meeting_number}` : ''}`,
            bold: true,
            size: 20,
            color: '475569',
          }),
        ],
        spacing: { after: 80 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: meeting.org_name,
            bold: true,
            size: 32,
            color: '0F172A',
          }),
        ],
        spacing: { after: 60 },
      }),
      ...(meeting.org_number
        ? [
            new Paragraph({
              children: [
                new TextRun({
                  text: `Org.nr ${meeting.org_number}`,
                  size: 20,
                  color: '64748B',
                }),
              ],
              spacing: { after: 160 },
            }),
          ]
        : []),
      new Paragraph({
        children: [
          new TextRun({ text: 'Datum: ', bold: true, size: 22 }),
          new TextRun({ text: meeting.date, size: 22 }),
          new TextRun({ text: '   |   Tid: ', bold: true, size: 22 }),
          new TextRun({
            text: `kl. ${meeting.start_time}${meeting.end_time ? `–${meeting.end_time}` : ''}`,
            size: 22,
          }),
          ...(meeting.location
            ? [
                new TextRun({ text: '   |   Plats: ', bold: true, size: 22 }),
                new TextRun({ text: meeting.location, size: 22 }),
              ]
            : []),
        ],
        spacing: { after: 120 },
      }),
      new Paragraph({
        children: [
          new TextRun({ text: 'Närvarande: ', bold: true, size: 22 }),
          new TextRun({
            text: presentNames || 'Ej angivet',
            size: 22,
          }),
        ],
        border: {
          bottom: { color: '0F172A', space: 8, style: BorderStyle.SINGLE, size: 8 },
        },
        spacing: { after: 280 },
      }),
    ];

    agendaItems.forEach((item, idx) => {
      paragraphs.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `§ ${idx + 1} ${item.title}`,
              bold: true,
              size: 24,
              color: '0F172A',
            }),
          ],
          spacing: { before: 200, after: 80 },
        })
      );

      const notes = (item.minutes_notes || '').trim();
      if (notes) {
        notes.split(/\r?\n/).forEach((line) => {
          paragraphs.push(
            new Paragraph({
              children: [new TextRun({ text: line, size: 22 })],
              spacing: { after: 80 },
            })
          );
        });
      } else {
        paragraphs.push(
          new Paragraph({
            children: [
              new TextRun({
                text: 'Ingen anteckning registrerad.',
                italics: true,
                color: '94A3B8',
                size: 20,
              }),
            ],
            spacing: { after: 80 },
          })
        );
      }
    });

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: paragraphs,
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    const fileName = `Styrelseprotokoll_${meeting.date}.docx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
    );
    res.send(buffer);
  }
);
