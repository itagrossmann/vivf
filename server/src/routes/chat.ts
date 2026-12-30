import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { extractText, getDocumentProxy } from 'unpdf';
import { db, UPLOADS_DIR } from '../db.js';
import { requireAuth, type AuthUser } from '../auth.js';
import { canAccessDocument } from '../permissions.js';

export const chatRouter = Router();
chatRouter.use(requireAuth);

export interface ChatSource {
  id: string;
  type: 'document' | 'meeting' | 'recording' | 'news' | 'faq' | 'submission' | 'user' | 'website';
  typeLabel: string;
  title: string;
  subtitle?: string;
  excerpt: string;
  url: string;
  isExternal?: boolean;
}

interface SearchChunk {
  sourceId: string;
  type: ChatSource['type'];
  typeLabel: string;
  title: string;
  subtitle?: string;
  text: string;
  url: string;
  isExternal?: boolean;
  priorityBoost?: number;
}

const SWEDISH_STOPWORDS = new Set([
  'och', 'det', 'att', 'i', 'en', 'jag', 'hon', 'som', 'han', 'på', 'den', 'med', 'var', 'sig',
  'för', 'så', 'till', 'är', 'men', 'ett', 'om', 'hade', 'de', 'av', 'icke', 'mig', 'du', 'henne',
  'då', 'sin', 'nu', 'har', 'inte', 'hans', 'honom', 'skulle', 'hennes', 'där', 'min', 'man',
  'ej', 'vid', 'kunde', 'något', 'från', 'ut', 'när', 'efter', 'upp', 'vi', 'dem', 'vara', 'vad',
  'över', 'än', 'dig', 'kan', 'sina', 'här', 'ha', 'mot', 'alla', 'under', 'någon', 'eller',
  'allt', 'mycket', 'sedan', 'ju', 'denna', 'själv', 'detta', 'åt', 'utan', 'varit', 'hur',
  'ingen', 'mitt', 'ni', 'bli', 'blev', 'oss', 'din', 'dessa', 'några', 'deras', 'blir', 'mina',
  'samma', 'vilken', 'er', 'sådan', 'vår', 'blivit', 'dess', 'inom', 'mellan', 'sådant', 'varför',
  'varje', 'vilka', 'ditt', 'vem', 'vilket', 'sitta', 'sådana', 'vart', 'dina', 'vars', 'vårt',
  'våra', 'ert', 'era', 'vilkas', 'finns', 'gäller', 'står', 'säger', 'kan', 'ska', 'skall',
  'får', 'gör', 'göra', 'visa', 'berätta', 'hitta', 'kolla', 'sök', 'ge', 'mig', 'oss', 'våra',
  'föreningen', 'föreningens', 'styrelserum', 'sparat',
]);

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemSwedish(word: string): string {
  if (word.length <= 4) return word;
  const suffixes = [
    'elserna', 'ningen', 'ningar', 'arna', 'erna', 'orna', 'heten', 'heter',
    'ande', 'ende', 'elsen', 'else', 'arna', 'erna', 'orna', 'aste', 'are',
    'ens', 'ets', 'ars', 'ers', 'ors', 'en', 'et', 'ar', 'er', 'or', 'na', 's',
  ];
  for (const s of suffixes) {
    if (word.length > s.length + 3 && word.endsWith(s)) {
      return word.slice(0, -s.length);
    }
  }
  return word;
}

function tokenizeQuery(query: string): string[] {
  const norm = normalizeText(query);
  const raw = norm.split(' ').filter((w) => w.length >= 2);
  const filtered = raw.filter((w) => !SWEDISH_STOPWORDS.has(w));
  return filtered.length > 0 ? filtered : raw;
}

function chunkLongText(text: string, maxLen = 1000, overlap = 160): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + maxLen, cleaned.length);
    if (end < cleaned.length) {
      const lastBreak = Math.max(
        cleaned.lastIndexOf('\n\n', end),
        cleaned.lastIndexOf('. ', end),
        cleaned.lastIndexOf(' ', end)
      );
      if (lastBreak > start + maxLen * 0.55) {
        end = lastBreak + 1;
      }
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

async function ensureDocumentTextCache(orgId: string, docIds?: Set<string>): Promise<void> {
  const docs = await db.all<{
    id: string;
    stored_name: string;
    mime_type: string;
    file_name: string;
  }>(
    `SELECT d.id, d.stored_name, d.mime_type, d.file_name
     FROM documents d
     LEFT JOIN document_text_cache c ON c.document_id = d.id
     WHERE d.org_id = ? AND c.document_id IS NULL`,
    orgId
  );

  for (const d of docs) {
    if (docIds && !docIds.has(d.id)) continue;
    const filePath = path.join(UPLOADS_DIR, orgId, d.stored_name);
    let extracted = '';
    try {
      if (fs.existsSync(filePath)) {
        const lowerName = d.file_name.toLowerCase();
        if (d.mime_type === 'application/pdf' || lowerName.endsWith('.pdf')) {
          const buf = new Uint8Array(fs.readFileSync(filePath));
          const pdf = await getDocumentProxy(buf);
          const { text } = await extractText(pdf, { mergePages: true });
          extracted = (text || '').trim();
        } else if (
          d.mime_type.startsWith('text/') ||
          lowerName.endsWith('.txt') ||
          lowerName.endsWith('.md') ||
          lowerName.endsWith('.csv')
        ) {
          extracted = fs.readFileSync(filePath, 'utf8').trim();
        }
      }
    } catch {
      extracted = '';
    }
    await db.run(
      `INSERT INTO document_text_cache (document_id, text_content, extracted_at)
       VALUES (?, ?, ?)
       ON CONFLICT(document_id) DO UPDATE SET text_content = excluded.text_content, extracted_at = excluded.extracted_at`,
      d.id,
      extracted.slice(0, 150000),
      new Date().toISOString()
    );
  }
}

async function resolveAiProvider(orgId: string): Promise<{
  provider: 'local' | 'openai' | 'gemini' | 'groq';
  apiKey: string | null;
  label: string;
}> {
  const orgRow = await db.get<{ transcription_config_json: string | null }>(
    'SELECT transcription_config_json FROM organizations WHERE id = ?',
    orgId
  );

  if (orgRow?.transcription_config_json) {
    try {
      const cfg = JSON.parse(orgRow.transcription_config_json) as {
        provider?: string;
        apiKey?: string;
      };
      if (cfg.provider === 'openai' && cfg.apiKey) {
        return { provider: 'openai', apiKey: cfg.apiKey, label: 'AI-assistent (OpenAI)' };
      }
      if (cfg.provider === 'gemini' && cfg.apiKey) {
        return { provider: 'gemini', apiKey: cfg.apiKey, label: 'AI-assistent (Gemini)' };
      }
      if (cfg.provider === 'groq' && cfg.apiKey) {
        return { provider: 'groq', apiKey: cfg.apiKey, label: 'AI-assistent (Groq)' };
      }
    } catch {
      // ignore
    }
  }

  if (process.env.GEMINI_API_KEY) {
    return { provider: 'gemini', apiKey: process.env.GEMINI_API_KEY, label: 'AI-assistent (Gemini)' };
  }
  if (process.env.OPENAI_API_KEY) {
    return { provider: 'openai', apiKey: process.env.OPENAI_API_KEY, label: 'AI-assistent (OpenAI)' };
  }
  if (process.env.GROQ_API_KEY) {
    return { provider: 'groq', apiKey: process.env.GROQ_API_KEY, label: 'AI-assistent (Groq)' };
  }

  return { provider: 'local', apiKey: null, label: 'Inbyggd sökassistent (lokal)' };
}

async function getIndexStats(user: AuthUser) {
  const orgId = user.orgId;
  const hasMeetings = user.permissions.includes('meetings:view');
  const hasDocs = user.permissions.includes('documents:view');
  const hasUsers = user.permissions.includes('users:view');
  const hasWebsite = user.permissions.includes('website:manage');

  const rawDocs = hasDocs
    ? await db.all<{ id: string; access_level: string }>(
        'SELECT id, access_level FROM documents WHERE org_id = ?',
        orgId
      )
    : [];
  const allowedDocs = rawDocs.filter((d) =>
    canAccessDocument(d.access_level, user.role, user.permissions)
  );
  const indexedDocs = allowedDocs.length
    ? (
        await db.get<{ c: number }>(
          `SELECT COUNT(*) AS c FROM document_text_cache c
           JOIN documents d ON d.id = c.document_id
           WHERE d.org_id = ? AND LENGTH(c.text_content) > 20`,
          orgId
        )
      )?.c ?? 0
    : 0;

  return {
    meetings: hasMeetings
      ? (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM meetings WHERE org_id = ?', orgId))?.c ?? 0
      : 0,
    documents: allowedDocs.length,
    indexedDocs,
    news: (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM website_news WHERE org_id = ?', orgId))?.c ?? 0,
    faqs: (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM website_faqs WHERE org_id = ?', orgId))?.c ?? 0,
    submissions: hasWebsite
      ? (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM website_submissions WHERE org_id = ?', orgId))?.c ?? 0
      : 0,
    users: hasUsers
      ? (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM users WHERE org_id = ? AND is_active = 1', orgId))?.c ?? 0
      : 0,
    recordings: hasMeetings
      ? (
          await db.get<{ c: number }>(
            "SELECT COUNT(*) AS c FROM meeting_recordings WHERE org_id = ? AND LENGTH(COALESCE(transcript_text, '')) > 10",
            orgId
          )
        )?.c ?? 0
      : 0,
  };
}

async function buildKnowledgeChunks(user: AuthUser): Promise<SearchChunk[]> {
  const orgId = user.orgId;
  const chunks: SearchChunk[] = [];

  const org = await db.get<{ name: string; org_number: string | null; description: string | null }>(
    'SELECT name, org_number, description FROM organizations WHERE id = ?',
    orgId
  );

  const ws = await db.get<Record<string, unknown>>(
    'SELECT * FROM website_settings WHERE org_id = ?',
    orgId
  );

  if (org) {
    const infoLines = [
      `Förening: ${org.name}`,
      org.org_number ? `Organisationsnummer: ${org.org_number}` : '',
      org.description ? `Beskrivning: ${org.description}` : '',
      ws?.contact_email ? `Kontakt e-post: ${ws.contact_email}` : '',
      ws?.postal_address ? `Postadress: ${String(ws.postal_address).replace(/\n/g, ', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    chunks.push({
      sourceId: 'org-info',
      type: 'website',
      typeLabel: 'Föreningsinfo',
      title: org.name,
      subtitle: org.org_number ? `Org.nr ${org.org_number}` : undefined,
      text: infoLines,
      url: '/app/settings',
    });
  }

  if (ws?.alert_enabled && (ws.alert_title || ws.alert_text)) {
    chunks.push({
      sourceId: 'website-alert',
      type: 'website',
      typeLabel: 'Driftmeddelande',
      title: String(ws.alert_title || 'Viktigt driftmeddelande'),
      subtitle: 'Aktiv statusbanner på startsidan',
      text: `${ws.alert_title || ''}\n${ws.alert_text || ''}`,
      url: '/app',
      priorityBoost: 1.15,
    });
  }

  if (ws?.welcome_body) {
    const bodyChunks = chunkLongText(String(ws.welcome_body), 1000, 150);
    bodyChunks.forEach((piece, idx) => {
      chunks.push({
        sourceId: `welcome-${idx}`,
        type: 'website',
        typeLabel: 'Välkomstbrev',
        title: String(ws.welcome_title || 'Välkomstbrev till nyinflyttade'),
        subtitle: ws.welcome_intro ? String(ws.welcome_intro) : undefined,
        text: piece,
        url: '/app/website?tab=welcome',
      });
    });
  }

  if (user.permissions.includes('users:view')) {
    const activeUsers = await db.all<{
      id: string;
      name: string;
      email: string;
      role: string;
      is_system_admin: number;
      title: string | null;
      phone: string | null;
      address: string | null;
    }>(
      `SELECT id, name, email, role, is_system_admin, title, phone, address, is_active
       FROM users
       WHERE org_id = ? AND is_active = 1
       ORDER BY LOWER(name) ASC`,
      orgId
    );

    const rosterSummary = activeUsers
      .map((u) =>
        [
          `${u.title || u.role}: ${u.name}`,
          u.phone ? `tel ${u.phone}` : '',
          u.email,
          u.address || '',
          u.is_system_admin ? '(Systemadmin)' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      )
      .join('\n');

    chunks.push({
      sourceId: 'board-roster',
      type: 'user',
      typeLabel: 'Styrelse & Användare',
      title: `Aktiva styrelsemedlemmar & funktionärer (${activeUsers.length} personer)`,
      subtitle: String(ws?.board_term_label || 'Styrelsen'),
      text: `Styrelsen och aktiva användare i föreningen:\n${rosterSummary}`,
      url: '/app/users',
      priorityBoost: 1.1,
    });

    for (const u of activeUsers) {
      chunks.push({
        sourceId: `user-${u.id}`,
        type: 'user',
        typeLabel: 'Användare',
        title: `${u.name} (${u.title || u.role})`,
        subtitle: u.email,
        text: `Namn: ${u.name}\nBefattning/Roll: ${u.title || u.role}\nE-post: ${u.email}${
          u.phone ? `\nTelefon: ${u.phone}` : ''
        }${u.address ? `\nAdress: ${u.address}` : ''}${
          u.is_system_admin ? '\nSystemadmin: Ja (full behörighet)' : ''
        }`,
        url: '/app/users',
      });
    }
  }

  if (user.permissions.includes('meetings:view')) {
    const canViewMinutes = user.permissions.includes('minutes:view');
    const meetings = await db.all<Record<string, unknown>>(
      `SELECT m.*, cu.name AS chair_name, su.name AS secretary_name
       FROM meetings m
       LEFT JOIN users cu ON cu.id = m.chair_user_id
       LEFT JOIN users su ON su.id = m.secretary_user_id
       WHERE m.org_id = ?
       ORDER BY m.date DESC`,
      orgId
    );

    for (const m of meetings) {
      const mId = String(m.id);
      const agendaItems = await db.all<Record<string, unknown>>(
        `SELECT sort_order, title, item_type, description, minutes_notes, decision_text, reservation_text
         FROM agenda_items
         WHERE meeting_id = ?
         ORDER BY sort_order ASC`,
        mId
      );

      const attendees = await db.all<{ name: string; status: string; title: string | null }>(
        `SELECT u.name, ma.status, u.title
         FROM meeting_attendees ma
         JOIN users u ON u.id = ma.user_id
         WHERE ma.meeting_id = ?`,
        mId
      );

      const agendaSummary = agendaItems
        .map((a) => {
          const parts = [`§${a.sort_order} ${a.title}`];
          if (a.description) parts.push(`Beskrivning: ${a.description}`);
          if (canViewMinutes && a.minutes_notes) parts.push(`Protokoll: ${a.minutes_notes}`);
          if (canViewMinutes && a.decision_text) parts.push(`Beslut: ${a.decision_text}`);
          if (canViewMinutes && a.reservation_text) parts.push(`Reservation: ${a.reservation_text}`);
          return parts.join(' — ');
        })
        .join('\n');

      const attendeeText = attendees
        .map((a) => `${a.name}${a.title ? ` (${a.title})` : ''}: ${a.status}`)
        .join(', ');

      const meetingBody = [
        `Möte: ${m.title}`,
        `Datum & tid: ${m.date} kl. ${m.start_time}${m.end_time ? `–${m.end_time}` : ''}`,
        m.location ? `Plats: ${m.location}` : '',
        `Status: ${m.status} · Protokollstatus: ${m.minutes_status}`,
        m.notice_text ? `Kallelse: ${m.notice_text}` : '',
        attendeeText ? `Deltagare: ${attendeeText}` : '',
        canViewMinutes && m.minutes_summary ? `Sammanfattning protokoll: ${m.minutes_summary}` : '',
        agendaSummary ? `Dagordning & punkter:\n${agendaSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      chunks.push({
        sourceId: `meeting-${mId}`,
        type: 'meeting',
        typeLabel: 'Styrelsemöte',
        title: String(m.title),
        subtitle: `${m.date} kl. ${m.start_time}${m.location ? ` · ${m.location}` : ''}`,
        text: meetingBody,
        url: `/app/meetings/${mId}`,
        priorityBoost: 1.15,
      });

      const recordings = await db.all<{
        id: string;
        title: string;
        transcript_text: string;
        created_at: string;
      }>(
        `SELECT id, title, transcript_text, created_at
         FROM meeting_recordings
         WHERE meeting_id = ? AND LENGTH(COALESCE(transcript_text, '')) > 10`,
        mId
      );

      for (const rec of recordings) {
        const recChunks = chunkLongText(rec.transcript_text, 1000, 150);
        recChunks.forEach((piece, idx) => {
          chunks.push({
            sourceId: `recording-${rec.id}-${idx}`,
            type: 'recording',
            typeLabel: 'Mötestranskribering',
            title: `${rec.title} (${m.title})`,
            subtitle: `Inspelning från ${m.date}`,
            text: piece,
            url: `/app/meetings/${mId}?tab=recordings`,
          });
        });
      }
    }
  }

  const news = await db.all<{
    id: string;
    title: string;
    category: string;
    summary: string | null;
    content: string;
    published_at: string;
    author_name: string | null;
  }>(
    `SELECT id, title, category, summary, content, published_at, author_name
     FROM website_news
     WHERE org_id = ?
     ORDER BY published_at DESC`,
    orgId
  );

  for (const n of news) {
    chunks.push({
      sourceId: `news-${n.id}`,
      type: 'news',
      typeLabel: 'Nyhet',
      title: n.title,
      subtitle: `${n.category} · ${n.published_at}`,
      text: `Rubrik: ${n.title}\nKategori: ${n.category}\nDatum: ${n.published_at}\n${
        n.summary ? `${n.summary}\n` : ''
      }${n.content}`,
      url: '/app/website?tab=news',
    });
  }

  const faqs = await db.all<{ id: string; category: string; question: string; answer: string }>(
    `SELECT id, category, question, answer
     FROM website_faqs
     WHERE org_id = ?
     ORDER BY sort_order ASC`,
    orgId
  );

  for (const f of faqs) {
    chunks.push({
      sourceId: `faq-${f.id}`,
      type: 'faq',
      typeLabel: 'FAQ',
      title: f.question,
      subtitle: f.category,
      text: `Kategori: ${f.category}\nFråga: ${f.question}\nSvar: ${f.answer}`,
      url: '/app/website?tab=faq',
      priorityBoost: 1.2,
    });
  }

  if (user.permissions.includes('website:manage')) {
    const subs = await db.all<Record<string, unknown>>(
      `SELECT id, effective_date, property_designation, property_address, case_type,
              current_owner_name, current_owner_email, current_owner_phone,
              new_owner_name, occupancy_level, message, status, internal_notes, created_at
       FROM website_submissions
       WHERE org_id = ?
       ORDER BY created_at DESC`,
      orgId
    );

    for (const s of subs) {
      const statusLabel =
        s.status === 'nytt' ? 'Nytt' : s.status === 'pagaende' ? 'Under hantering' : 'Klart';
      const isQ = s.case_type === 'Fråga';
      const title = isQ
        ? `Fråga från ${s.current_owner_name}`
        : `${s.case_type}: ${s.property_designation}`;
      const body = [
        `Ärendetyp: ${s.case_type} · Status: ${statusLabel}`,
        `Inkom: ${String(s.created_at).slice(0, 16).replace('T', ' ')}`,
        s.property_designation ? `Fastighet/Ämne: ${s.property_designation}` : '',
        s.property_address ? `Adress: ${s.property_address}` : '',
        s.current_owner_name ? `Avsändare/Nuvarande ägare: ${s.current_owner_name}` : '',
        s.new_owner_name ? `Ny ägare: ${s.new_owner_name}` : '',
        s.occupancy_level ? `Nyttjandegrad: ${s.occupancy_level}` : '',
        s.message ? `Meddelande/Fråga: ${s.message}` : '',
        s.internal_notes ? `Intern anteckning: ${s.internal_notes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      chunks.push({
        sourceId: `sub-${s.id}`,
        type: 'submission',
        typeLabel: `Inkommet ärende (${statusLabel})`,
        title,
        subtitle: `${statusLabel} · ${String(s.created_at).slice(0, 10)}`,
        text: body,
        url: '/app/submissions',
      });
    }
  }

  if (user.permissions.includes('documents:view')) {
    const rawDocs = await db.all<{
      id: string;
      folder: string;
      title: string;
      description: string | null;
      file_name: string;
      access_level: string;
      created_at: string;
      text_content: string | null;
    }>(
      `SELECT d.id, d.folder, d.title, d.description, d.file_name, d.access_level, d.created_at,
              c.text_content
       FROM documents d
       LEFT JOIN document_text_cache c ON c.document_id = d.id
       WHERE d.org_id = ?
       ORDER BY d.created_at DESC`,
      orgId
    );

    const allowedDocs = rawDocs.filter((d) =>
      canAccessDocument(d.access_level, user.role, user.permissions)
    );

    const uncachedIds = new Set(allowedDocs.filter((d) => d.text_content === null).map((d) => d.id));
    if (uncachedIds.size > 0) {
      await ensureDocumentTextCache(orgId, uncachedIds);
      const refreshed = await db.all<{ document_id: string; text_content: string }>(
        'SELECT document_id, text_content FROM document_text_cache'
      );
      const cacheMap = new Map(refreshed.map((r) => [r.document_id, r.text_content]));
      for (const d of allowedDocs) {
        if (uncachedIds.has(d.id)) {
          d.text_content = cacheMap.get(d.id) || '';
        }
      }
    }

    for (const d of allowedDocs) {
      const docUrl = `/api/documents/${d.id}/download?inline=1`;
      const metaText = `${d.title}\nMapp: ${d.folder}\nFilnamn: ${d.file_name}${
        d.description ? `\nBeskrivning: ${d.description}` : ''
      }`;
      const bodyText = (d.text_content || '').trim();

      if (!bodyText) {
        chunks.push({
          sourceId: `doc-${d.id}`,
          type: 'document',
          typeLabel: 'Dokument',
          title: d.title,
          subtitle: `${d.folder} · ${d.file_name}`,
          text: metaText,
          url: docUrl,
          isExternal: true,
        });
      } else {
        const pieces = chunkLongText(bodyText, 1100, 180);
        pieces.slice(0, 25).forEach((piece, idx) => {
          chunks.push({
            sourceId: `doc-${d.id}`,
            type: 'document',
            typeLabel: 'PDF-dokument',
            title: d.title,
            subtitle: `${d.folder} · ${d.file_name}${pieces.length > 1 ? ` (del ${idx + 1})` : ''}`,
            text: idx === 0 ? `${metaText}\n\n${piece}` : `${d.title} (${d.folder}):\n${piece}`,
            url: docUrl,
            isExternal: true,
          });
        });
      }
    }
  }

  return chunks;
}

function scoreAndRetrieve(query: string, chunks: SearchChunk[], topK = 8): Array<SearchChunk & { score: number }> {
  const normQuery = normalizeText(query);
  const tokens = tokenizeQuery(query);
  const stems = tokens.map(stemSwedish);

  const wantsBoard = /(styrelse|ordförande|vägfogde|revisor|suppleant|valberedning|ledamot|vem är|vilka sitter|kontakt|telefon)/.test(normQuery);
  const wantsMeetings = /(möte|nästa möte|dagordning|protokoll|beslut|kallelse|närvaro)/.test(normQuery);
  const wantsSubmissions = /(ärende|ärenden|ägarbyte|nytt|inkomna|frågor från medlem)/.test(normQuery);
  const wantsDocs = /(stadgar|budget|balans|resultat|motion|årsstämma|dokument|pdf|avgift|nybyggnad|faktura|avtal)/.test(normQuery);
  const wantsBanner = /(banner|driftmeddelande|axeltryck|vinter|plog|snö|sopkärl)/.test(normQuery);

  const df = new Map<string, number>();
  const normalizedChunks = chunks.map((c) => {
    const nt = normalizeText(`${c.title} ${c.subtitle || ''} ${c.text}`);
    const nTitle = normalizeText(`${c.title} ${c.subtitle || ''}`);
    for (const s of new Set(stems)) {
      if (nt.includes(s)) df.set(s, (df.get(s) || 0) + 1);
    }
    return { chunk: c, nt, nTitle };
  });

  const N = Math.max(chunks.length, 1);
  const scored: Array<SearchChunk & { score: number }> = [];

  for (const { chunk, nt, nTitle } of normalizedChunks) {
    let score = 0;
    let matchedTerms = 0;

    if (normQuery.length >= 4 && nt.includes(normQuery)) {
      score += 12;
    }

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const stem = stems[i];
      const idf = Math.log(1 + N / (1 + (df.get(stem) || 0)));

      if (nt.includes(tok)) {
        matchedTerms++;
        score += 3.2 * idf;
        if (nTitle.includes(tok)) score += 3.5 * idf;
      } else if (stem.length >= 3 && nt.includes(stem)) {
        matchedTerms++;
        score += 2.0 * idf;
        if (nTitle.includes(stem)) score += 2.2 * idf;
      }
    }

    if (tokens.length > 1 && matchedTerms > 1) {
      score *= 1 + (matchedTerms / tokens.length) * 0.65;
    }

    if (wantsBoard && chunk.type === 'user') score += chunk.sourceId === 'board-roster' ? 6 : 2.5;
    if (wantsMeetings && (chunk.type === 'meeting' || chunk.type === 'recording')) score += 4;
    if (wantsSubmissions && chunk.type === 'submission') score += 5;
    if (wantsDocs && chunk.type === 'document') score += 2.5;
    if (wantsBanner && chunk.sourceId === 'website-alert') score += 6;

    if (chunk.priorityBoost && score > 0) {
      score *= chunk.priorityBoost;
    }

    if (score > 0.5) {
      scored.push({ ...chunk, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const seenSources = new Map<string, number>();
  const results: Array<SearchChunk & { score: number }> = [];
  for (const item of scored) {
    const count = seenSources.get(item.sourceId) || 0;
    if (count >= 1) continue;
    seenSources.set(item.sourceId, count + 1);
    results.push(item);
    if (results.length >= topK) break;
  }

  return results;
}

function buildHighlightedSnippet(text: string, query: string, maxLen = 340): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;

  const tokens = tokenizeQuery(query);
  const lower = clean.toLowerCase();
  let bestPos = -1;
  for (const tok of tokens) {
    const idx = lower.indexOf(tok);
    if (idx !== -1 && (bestPos === -1 || idx < bestPos)) {
      bestPos = idx;
    }
  }
  if (bestPos === -1) {
    for (const tok of tokens.map(stemSwedish)) {
      const idx = lower.indexOf(tok);
      if (idx !== -1) {
        bestPos = idx;
        break;
      }
    }
  }

  if (bestPos <= 40) {
    return `${clean.slice(0, maxLen).trim()}…`;
  }
  const start = Math.max(0, bestPos - 80);
  const end = Math.min(clean.length, start + maxLen);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

function buildLocalAnswer(
  question: string,
  matches: Array<SearchChunk & { score: number }>,
  orgName: string
): string {
  if (matches.length === 0) {
    return (
      `Jag hittade tyvärr inget sparat underlag i **${orgName}s** Styrelserum som matchar *"${question}"*.\n\n` +
      `Tips: Prova att söka med kortare nyckelord som t.ex. **stadgar**, **nybyggnadsavgift**, **hastighet**, **vägfogde**, **årsstämma 2026**, **snöröjning** eller **ärenden**.`
    );
  }

  const top = matches.slice(0, 5);
  const lines: string[] = [];

  const first = top[0];
  if (first.type === 'faq' && first.score > 5) {
    const answerPart = first.text.split('Svar:')[1]?.trim() || first.text;
    lines.push(`**${first.title}**\n${answerPart}`);
    const rest = top.slice(1, 4);
    if (rest.length > 0) {
      lines.push('\n**Relaterat i Styrelserum:**');
      for (const m of rest) {
        lines.push(`- **${m.title}** *(${m.typeLabel})* — ${buildHighlightedSnippet(m.text, question, 200)}`);
      }
    }
    return lines.join('\n');
  }

  if (first.sourceId === 'board-roster' && first.score > 6) {
    lines.push(`Här är de aktiva personerna i **${orgName}** som finns registrerade under *Användare & Rättigheter*:`);
    const bodyLines = first.text.split('\n').slice(1);
    for (const row of bodyLines) {
      lines.push(`- ${row}`);
    }
    return lines.join('\n');
  }

  lines.push(`Här är vad jag hittade i **${orgName}s** Styrelserum kring din fråga:\n`);
  for (const m of top) {
    const snippet = buildHighlightedSnippet(m.text, question, 320);
    lines.push(`**${m.title}** *(${m.typeLabel}${m.subtitle ? ` · ${m.subtitle}` : ''})*`);
    lines.push(`${snippet}\n`);
  }
  lines.push('*Klicka på källorna nedan för att öppna originaldokumentet eller sidan direkt.*');

  return lines.join('\n');
}

async function callExternalLlm(params: {
  provider: 'openai' | 'gemini' | 'groq';
  apiKey: string;
  orgName: string;
  question: string;
  history: Array<{ role: string; content: string }>;
  matches: Array<SearchChunk & { score: number }>;
}): Promise<string> {
  const contextBlock =
    params.matches.length > 0
      ? params.matches
          .map(
            (m, i) =>
              `[Källa ${i + 1}: ${m.typeLabel} — ${m.title}${m.subtitle ? ` (${m.subtitle})` : ''}]\n${m.text.slice(0, 1500)}`
          )
          .join('\n\n---\n\n')
      : 'Inga direkta träffar hittades i databasen.';

  const systemPrompt =
    `Du är Styrelserums interna AI-assistent för föreningen ${params.orgName}. ` +
    `Svara alltid på tydlig, hjälpsam och koncis svenska. ` +
    `Basera ditt svar uteslutande på de bifogade källorna från föreningens Styrelserum. ` +
    `Nämn tydligt vilken källa (t.ex. dokument, protokoll, FAQ, nyhet eller styrelseförteckning) uppgiften kommer ifrån. ` +
    `Om svaret inte finns i källorna, säg det tydligt och gissa inte.\n\n` +
    `TILLGÄNGLIGA KÄLLOR:\n${contextBlock}`;

  if (params.provider === 'gemini') {
    const recentHistory = params.history.slice(-4).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content }],
    }));
    const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-latest'];
    let lastErr: Error | null = null;
    for (const model of geminiModels) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          params.apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [...recentHistory, { role: 'user', parts: [{ text: params.question }] }],
            generationConfig: { temperature: 0.2 },
          }),
        }
      );
      if (!resp.ok) {
        lastErr = new Error(`Gemini (${model}) HTTP ${resp.status}`);
        continue;
      }
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (text) return text;
      lastErr = new Error(`Tomt svar från Gemini (${model})`);
    }
    throw lastErr || new Error('Gemini misslyckades');
  }

  const endpoint =
    params.provider === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';
  const model = params.provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';

  const messages = [
    { role: 'system', content: systemPrompt },
    ...params.history.slice(-4).map((h) => ({
      role: h.role === 'assistant' ? 'assistant' : 'user',
      content: h.content,
    })),
    { role: 'user', content: params.question },
  ];

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({ model, messages, temperature: 0.2 }),
  });
  if (!resp.ok) throw new Error(`${params.provider} HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Tomt svar från AI-tjänsten');
  return text;
}

// Get chat history + index stats
chatRouter.get('/history', async (req, res) => {
  const user = req.user!;
  const rows = await db.all<{
    id: string;
    role: string;
    content: string;
    sources_json: string | null;
    engine: string | null;
    created_at: string;
  }>(
    `SELECT id, role, content, sources_json, engine, created_at
     FROM chat_messages
     WHERE org_id = ? AND user_id = ?
     ORDER BY created_at ASC
     LIMIT 100`,
    user.orgId,
    user.id
  );

  const messages = rows.map((r) => {
    let sources: ChatSource[] = [];
    if (r.sources_json) {
      try {
        sources = JSON.parse(r.sources_json);
      } catch {
        sources = [];
      }
    }
    return {
      id: r.id,
      role: r.role as 'user' | 'assistant',
      content: r.content,
      sources,
      engine: r.engine || 'local',
      createdAt: r.created_at,
    };
  });

  const [ai, indexStats] = await Promise.all([
    resolveAiProvider(user.orgId),
    getIndexStats(user),
  ]);

  res.json({
    messages,
    indexStats,
    aiConfig: { provider: ai.provider, label: ai.label },
  });
});

// Clear chat history for current user
chatRouter.delete('/history', async (req, res) => {
  await db.run(
    'DELETE FROM chat_messages WHERE org_id = ? AND user_id = ?',
    req.user!.orgId,
    req.user!.id
  );
  res.json({ ok: true });
});

// Ask a question across all permitted org data
chatRouter.post('/ask', async (req, res) => {
  const user = req.user!;
  const question = String(req.body?.question || '').trim();
  if (!question) {
    res.status(400).json({ error: 'Skriv en fråga först.' });
    return;
  }

  try {
    const historyRows = await db.all<{ role: string; content: string }>(
      `SELECT role, content FROM chat_messages
       WHERE org_id = ? AND user_id = ?
       ORDER BY created_at DESC LIMIT 6`,
      user.orgId,
      user.id
    );
    const recentHistory = historyRows.reverse();

    const chunks = await buildKnowledgeChunks(user);
    const matches = scoreAndRetrieve(question, chunks, 7);

    const sources: ChatSource[] = matches.slice(0, 6).map((m) => ({
      id: m.sourceId,
      type: m.type,
      typeLabel: m.typeLabel,
      title: m.title,
      subtitle: m.subtitle,
      excerpt: buildHighlightedSnippet(m.text, question, 200),
      url: m.url,
      isExternal: m.isExternal,
    }));

    const ai = await resolveAiProvider(user.orgId);
    let answer = '';
    let usedEngine: string = ai.provider;

    if (ai.provider !== 'local' && ai.apiKey) {
      try {
        answer = await callExternalLlm({
          provider: ai.provider,
          apiKey: ai.apiKey,
          orgName: user.orgName,
          question,
          history: recentHistory,
          matches,
        });
      } catch {
        answer = buildLocalAnswer(question, matches, user.orgName);
        usedEngine = 'local';
      }
    } else {
      answer = buildLocalAnswer(question, matches, user.orgName);
      usedEngine = 'local';
    }

    const nowUser = new Date().toISOString();
    const userMsgId = crypto.randomUUID();
    await db.run(
      `INSERT INTO chat_messages (id, org_id, user_id, role, content, sources_json, engine, created_at)
       VALUES (?, ?, ?, 'user', ?, '[]', 'user', ?)`,
      userMsgId,
      user.orgId,
      user.id,
      question,
      nowUser
    );

    const nowBot = new Date(Date.now() + 5).toISOString();
    const botMsgId = crypto.randomUUID();
    await db.run(
      `INSERT INTO chat_messages (id, org_id, user_id, role, content, sources_json, engine, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`,
      botMsgId,
      user.orgId,
      user.id,
      answer,
      JSON.stringify(sources),
      usedEngine,
      nowBot
    );

    res.json({
      userMessage: {
        id: userMsgId,
        role: 'user',
        content: question,
        sources: [],
        engine: 'user',
        createdAt: nowUser,
      },
      assistantMessage: {
        id: botMsgId,
        role: 'assistant',
        content: answer,
        sources,
        engine: usedEngine,
        createdAt: nowBot,
      },
      indexStats: await getIndexStats(user),
    });
  } catch (err) {
    console.error('[500 Chat Error]', err);
    res.status(500).json({ error: 'Kunde inte behandla frågan just nu.' });
  }
});
