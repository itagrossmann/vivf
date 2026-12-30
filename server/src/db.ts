import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  ensureVivfBoardUsers,
  seedVivfImages,
  seedVivfOrganization,
  VIVF_ORG_ID,
} from './seedWebsite.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure PostgreSQL BIGINT (e.g. COUNT(*)) is parsed as JS number to match SQLite
pg.types.setTypeParser(20, (val: string) => parseInt(val, 10));

const isProduction = process.env.NODE_ENV === 'production';

export const DATA_DIR = path.resolve(
  process.env.DATA_DIR || (isProduction ? '/var/data' : path.resolve(__dirname, '../data'))
);

export const UPLOADS_DIR = path.resolve(
  process.env.UPLOAD_DIR ||
    process.env.UPLOADS_DIR ||
    (isProduction ? path.join(DATA_DIR, 'uploads') : path.resolve(__dirname, '../uploads'))
);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export type SqlParam = string | number | bigint | Buffer | Uint8Array | null | undefined;

export interface DbRunResult {
  changes: number;
}

export interface DbAdapter {
  readonly isPostgres: boolean;
  get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]>;
  run(sql: string, ...params: SqlParam[]): Promise<DbRunResult>;
  exec(sql: string): Promise<void>;
}

let activeAdapter: DbAdapter | null = null;

function requireAdapter(): DbAdapter {
  if (!activeAdapter) {
    throw new Error('Database has not been initialized. Call await initDatabase() first.');
  }
  return activeAdapter;
}

export const db: DbAdapter = {
  get isPostgres() {
    return requireAdapter().isPostgres;
  },
  get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
    return requireAdapter().get<T>(sql, ...params);
  },
  all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
    return requireAdapter().all<T>(sql, ...params);
  },
  run(sql: string, ...params: SqlParam[]) {
    return requireAdapter().run(sql, ...params);
  },
  exec(sql: string) {
    return requireAdapter().exec(sql);
  },
};

function convertPlaceholdersToPg(sql: string): string {
  let index = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDoubleQuote) {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      out += ch;
      continue;
    }
    if (ch === '?' && !inSingleQuote && !inDoubleQuote) {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }

  return out;
}

function normalizeParams(params: SqlParam[]): Array<string | number | bigint | Uint8Array | null> {
  return params.map((p) => (p === undefined ? null : p));
}

async function createPostgresAdapter(connectionString: string): Promise<DbAdapter> {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('sslmode=disable');

  const preferSslFirst = !isLocal;
  const candidates: Array< false | { rejectUnauthorized: boolean } > = preferSslFirst
    ? [{ rejectUnauthorized: false }, false]
    : [false, { rejectUnauthorized: false }];

  let connectedPool: pg.Pool | null = null;
  let lastErr: unknown = null;

  for (const sslOption of candidates) {
    const candidatePool = new pg.Pool({
      connectionString,
      ssl: sslOption,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    try {
      await candidatePool.query('SELECT 1');
      connectedPool = candidatePool;
      break;
    } catch (err) {
      lastErr = err;
      await candidatePool.end().catch(() => {});
    }
  }

  if (!connectedPool) {
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Kunde inte ansluta till PostgreSQL via DATABASE_URL.');
  }

  const pool = connectedPool;
  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err);
  });

  return {
    isPostgres: true,
    async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined> {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await pool.query(pgSql, normalizeParams(params));
      return (res.rows[0] as T | undefined) ?? undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]> {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await pool.query(pgSql, normalizeParams(params));
      return res.rows as T[];
    },
    async run(sql: string, ...params: SqlParam[]): Promise<DbRunResult> {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await pool.query(pgSql, normalizeParams(params));
      return { changes: res.rowCount ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
  };
}

async function createSqliteAdapter(): Promise<DbAdapter> {
  // Lazy-load node:sqlite ONLY when DATABASE_URL is not configured (local dev)
  const { DatabaseSync } = await import('node:sqlite');
  const dbFilePath = path.join(DATA_DIR, 'styrelserum.db');
  const sqlite = new DatabaseSync(dbFilePath);

  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');

  return {
    isPostgres: false,
    async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined> {
      const row = sqlite.prepare(sql).get(...(normalizeParams(params) as Array<string | number | bigint | Uint8Array | null>));
      return (row as T | undefined) ?? undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]> {
      const rows = sqlite.prepare(sql).all(...(normalizeParams(params) as Array<string | number | bigint | Uint8Array | null>));
      return rows as T[];
    },
    async run(sql: string, ...params: SqlParam[]): Promise<DbRunResult> {
      const res = sqlite.prepare(sql).run(...(normalizeParams(params) as Array<string | number | bigint | Uint8Array | null>));
      return { changes: Number(res.changes ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(sql);
    },
  };
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    slug TEXT,
    name TEXT NOT NULL,
    org_number TEXT,
    org_type TEXT NOT NULL DEFAULT 'ideell',
    description TEXT,
    role_permissions_json TEXT,
    transcription_config_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    is_system_admin INTEGER NOT NULL DEFAULT 0,
    title TEXT,
    phone TEXT,
    address TEXT,
    custom_permissions_json TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    can_login INTEGER NOT NULL DEFAULT 1,
    show_email_public INTEGER NOT NULL DEFAULT 0,
    show_title_public INTEGER NOT NULL DEFAULT 1,
    show_phone_public INTEGER NOT NULL DEFAULT 0,
    show_address_public INTEGER NOT NULL DEFAULT 0,
    last_login_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT,
    role TEXT NOT NULL DEFAULT 'member',
    is_system_admin INTEGER NOT NULL DEFAULT 0,
    title TEXT,
    token TEXT NOT NULL UNIQUE,
    invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    accepted_at TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    meeting_type TEXT NOT NULL DEFAULT 'ordinarie',
    meeting_number TEXT,
    date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT,
    location TEXT,
    meeting_link TEXT,
    status TEXT NOT NULL DEFAULT 'planerat',
    notice_text TEXT,
    chair_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    secretary_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    adjuster_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    minutes_status TEXT NOT NULL DEFAULT 'utkast',
    minutes_summary TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS meeting_attendees (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'kallad',
    meeting_role TEXT DEFAULT 'ledamot',
    UNIQUE(meeting_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS agenda_items (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    item_type TEXT NOT NULL DEFAULT 'diskussion',
    presenter TEXT,
    duration_minutes INTEGER DEFAULT 10,
    description TEXT,
    minutes_notes TEXT DEFAULT '',
    decision_text TEXT DEFAULT '',
    reservation_text TEXT DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS minutes_approvals (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_label TEXT NOT NULL,
    approved_at TEXT NOT NULL,
    comment TEXT,
    UNIQUE(meeting_id, user_id, role_label)
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    meeting_id TEXT REFERENCES meetings(id) ON DELETE SET NULL,
    agenda_item_id TEXT REFERENCES agenda_items(id) ON DELETE SET NULL,
    folder TEXT NOT NULL DEFAULT 'Underlag',
    title TEXT NOT NULL,
    description TEXT,
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    access_level TEXT NOT NULL DEFAULT 'board',
    uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activity_log (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    user_name TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_settings (
    org_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    is_published INTEGER NOT NULL DEFAULT 1,
    site_title TEXT NOT NULL,
    tagline TEXT,
    hero_title TEXT,
    hero_subtitle TEXT,
    alert_enabled INTEGER NOT NULL DEFAULT 0,
    alert_level TEXT NOT NULL DEFAULT 'info',
    alert_title TEXT,
    alert_text TEXT,
    welcome_title TEXT,
    welcome_intro TEXT,
    welcome_body TEXT,
    contact_email TEXT,
    contact_response_note TEXT,
    postal_address TEXT,
    board_term_label TEXT,
    address_form_enabled INTEGER NOT NULL DEFAULT 1,
    address_form_intro TEXT,
    logo_image_url TEXT,
    hero_image_url TEXT,
    documents_image_url TEXT,
    welcome_image_url TEXT,
    address_image_url TEXT,
    faq_image_url TEXT,
    contact_image_url TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_news (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Aktuella Nyheter',
    summary TEXT,
    content TEXT NOT NULL,
    image_url TEXT,
    published_at TEXT NOT NULL,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    author_name TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_faqs (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 1,
    category TEXT NOT NULL DEFAULT 'Allmänt',
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_board_contacts (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 1,
    role_title TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    address TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS website_archive_links (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    section TEXT NOT NULL DEFAULT 'arsarkiv',
    year TEXT,
    title TEXT NOT NULL,
    description TEXT,
    url TEXT,
    document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    sort_order INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_submissions (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    effective_date TEXT NOT NULL,
    property_designation TEXT NOT NULL,
    property_address TEXT NOT NULL,
    case_type TEXT NOT NULL,
    current_owner_name TEXT NOT NULL,
    current_owner_phone TEXT,
    current_owner_email TEXT,
    new_owner_name TEXT,
    new_owner_phone TEXT,
    new_owner_email TEXT,
    street_address TEXT,
    postal_address TEXT,
    occupancy_level TEXT NOT NULL,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'nytt',
    internal_notes TEXT DEFAULT '',
    assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS website_media (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS meeting_recordings (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    duration_seconds REAL,
    language TEXT NOT NULL DEFAULT 'sv',
    engine TEXT NOT NULL DEFAULT 'local-whisper',
    status TEXT NOT NULL DEFAULT 'uppladdad',
    transcript_text TEXT DEFAULT '',
    segments_json TEXT DEFAULT '[]',
    error_message TEXT,
    uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS document_text_cache (
    document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    text_content TEXT NOT NULL DEFAULT '',
    extracted_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    sources_json TEXT DEFAULT '[]',
    engine TEXT DEFAULT 'local',
    created_at TEXT NOT NULL
  )`,
];

// Copy bundled public website images (server/assets/seed-media) to the persistent uploads dir if missing
function copyBundledSeedMedia(): void {
  const srcDir = path.resolve(__dirname, '../assets/seed-media');
  if (!fs.existsSync(srcDir)) return;
  const destDir = path.join(UPLOADS_DIR, VIVF_ORG_ID, 'media');
  fs.mkdirSync(destDir, { recursive: true });
  for (const file of fs.readdirSync(srcDir)) {
    const dest = path.join(destDir, file);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(path.join(srcDir, file), dest);
    }
  }
}

async function ensureColumn(table: string, column: string, definition: string): Promise<void> {
  if (db.isPostgres) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${definition}`);
  } else {
    const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

export async function initDatabase(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    activeAdapter = await createPostgresAdapter(databaseUrl);
    console.log('[DB] Ansluten till PostgreSQL via DATABASE_URL');
  } else {
    activeAdapter = await createSqliteAdapter();
    console.log(`[DB] Ansluten till lokal SQLite (${path.join(DATA_DIR, 'styrelserum.db')})`);
  }

  for (const stmt of SCHEMA_STATEMENTS) {
    await db.exec(stmt);
  }

  // Safe migrations for existing databases
  for (const col of [
    'logo_image_url',
    'hero_image_url',
    'documents_image_url',
    'welcome_image_url',
    'address_image_url',
    'faq_image_url',
    'contact_image_url',
  ]) {
    await ensureColumn('website_settings', col, 'TEXT');
  }

  await ensureColumn('website_news', 'image_url', 'TEXT');
  await ensureColumn('website_submissions', 'assigned_user_id', 'TEXT REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('website_submissions', 'updated_by_user_id', 'TEXT REFERENCES users(id) ON DELETE SET NULL');
  await ensureColumn('website_submissions', 'updated_at', 'TEXT');
  await ensureColumn('users', 'is_system_admin', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('users', 'address', 'TEXT');
  await ensureColumn('users', 'can_login', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('users', 'show_email_public', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('users', 'show_title_public', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn('users', 'show_phone_public', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('users', 'show_address_public', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('users', 'last_login_at', 'TEXT');
  await ensureColumn('invitations', 'is_system_admin', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('organizations', 'slug', 'TEXT');
  await ensureColumn('organizations', 'transcription_config_json', 'TEXT');

  await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_slug ON organizations(slug)');

  // Single-tenant VIVF mode: remove any other organizations and their uploads
  const otherOrgs = await db.all<{ id: string }>(
    'SELECT id FROM organizations WHERE id != ?',
    VIVF_ORG_ID
  );
  for (const other of otherOrgs) {
    await db.run('DELETE FROM organizations WHERE id = ?', other.id);
    const otherUploadDir = path.join(UPLOADS_DIR, other.id);
    if (fs.existsSync(otherUploadDir)) {
      fs.rmSync(otherUploadDir, { recursive: true, force: true });
    }
  }

  copyBundledSeedMedia();
  await seedVivfOrganization(db, UPLOADS_DIR);
  await ensureVivfBoardUsers(db);
  await seedVivfImages(db, UPLOADS_DIR);
  await db.run("UPDATE organizations SET slug = 'vivf' WHERE id = ?", VIVF_ORG_ID);

  // Backfill system admin flag for any legacy role='admin' users
  const legacyAdmins = await db.all<{ id: string; title: string | null }>(
    "SELECT id, title FROM users WHERE role = 'admin'"
  );
  for (const u of legacyAdmins) {
    const nextRole = (u.title || '').toLowerCase().includes('ordförande') ? 'chair' : 'member';
    await db.run('UPDATE users SET is_system_admin = 1, role = ? WHERE id = ?', nextRole, u.id);
  }

  // Ensure every org with active users has at least one system admin
  const orgsWithoutSysAdmin = await db.all<{ org_id: string }>(
    `SELECT DISTINCT u.org_id
     FROM users u
     WHERE u.is_active = 1
       AND NOT EXISTS (
         SELECT 1 FROM users u2 WHERE u2.org_id = u.org_id AND u2.is_system_admin = 1 AND u2.is_active = 1
       )`
  );
  for (const row of orgsWithoutSysAdmin) {
    const firstUser = await db.get<{ id: string }>(
      `SELECT id FROM users WHERE org_id = ? AND is_active = 1
       ORDER BY CASE role WHEN 'chair' THEN 0 ELSE 1 END, created_at ASC LIMIT 1`,
      row.org_id
    );
    if (firstUser) {
      await db.run('UPDATE users SET is_system_admin = 1 WHERE id = ?', firstUser.id);
    }
  }
}

export async function logActivity(params: {
  orgId: string;
  userId?: string | null;
  userName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string | null;
}): Promise<void> {
  await db.run(
    `INSERT INTO activity_log (id, org_id, user_id, user_name, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    params.orgId,
    params.userId ?? null,
    params.userName ?? null,
    params.action,
    params.entityType,
    params.entityId ?? null,
    params.details ?? null,
    new Date().toISOString()
  );
}
