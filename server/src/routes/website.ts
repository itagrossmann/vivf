import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { db, logActivity, UPLOADS_DIR } from '../db.js';
import { requireAuth, requirePermission } from '../auth.js';
import { ensureWebsiteSettingsForOrg, VIVF_ORG_ID } from '../seedWebsite.js';

export const publicSiteRouter = Router();
export const websiteAdminRouter = Router();

const ROLE_FALLBACK_LABELS: Record<string, string> = {
  admin: 'Administratör',
  chair: 'Ordförande',
  secretary: 'Sekreterare',
  treasurer: 'Kassör',
  member: 'Styrelseledamot',
  auditor: 'Revisor',
};

function boardRoleSortWeight(title: string | null, role: string): number {
  const t = (title || '').toLowerCase();
  if (t.includes('vice ordf')) return 2;
  if (t.includes('ordförande')) return 1;
  if (t.includes('kassör')) return 3;
  if (t.includes('sekreterare')) return 4;
  if (t.includes('vägfogde')) return 5;
  if (t.includes('ledamot')) return 6;
  if (t.includes('suppleant') && !t.includes('revisor')) return 7;
  if (t.includes('revisorssuppleant')) return 9;
  if (t.includes('revisor')) return 8;
  if (t.includes('valberedning')) return 10;
  const byRole: Record<string, number> = {
    admin: 1,
    chair: 2,
    treasurer: 3,
    secretary: 4,
    member: 6,
    auditor: 8,
  };
  return byRole[role] ?? 11;
}

async function getActiveBoardContacts(orgId: string) {
  const activeUsers = await db.all<{
    id: string;
    name: string;
    email: string;
    role: string;
    title: string | null;
    phone: string | null;
    address: string | null;
    show_email_public: number;
    show_title_public: number;
    show_phone_public: number;
    show_address_public: number;
  }>(
    `SELECT id, name, email, role, title, phone, address,
            show_email_public, show_title_public, show_phone_public, show_address_public
     FROM users
     WHERE org_id = ? AND is_active = 1
     ORDER BY name ASC`,
    orgId
  );

  return activeUsers
    .sort((a, b) => {
      const diff = boardRoleSortWeight(a.title, a.role) - boardRoleSortWeight(b.title, b.role);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'sv');
    })
    .map((u, idx) => ({
      id: u.id,
      sort_order: idx + 1,
      role_title: u.show_title_public
        ? (u.title && u.title.trim()) || ROLE_FALLBACK_LABELS[u.role] || 'Styrelsemedlem'
        : '',
      name: u.name,
      phone: u.show_phone_public && u.phone ? u.phone : null,
      email: u.show_email_public && u.email ? u.email : null,
      address: u.show_address_public && u.address ? u.address : null,
    }));
}

const mediaStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dir = path.join(UPLOADS_DIR, req.user!.orgId, 'media');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Endast bildfiler (JPG, PNG, WebP, GIF, SVG) tillåts.'));
    }
  },
});

// ==================== PUBLIC VIVF SITE ENDPOINTS ====================

publicSiteRouter.get('/sites/:slug', async (_req, res) => {
  const org = await db.get<{
    id: string;
    slug: string;
    name: string;
    org_number: string | null;
    org_type: string;
    description: string | null;
  }>(
    'SELECT id, slug, name, org_number, org_type, description FROM organizations WHERE id = ?',
    VIVF_ORG_ID
  );

  if (!org) {
    res.status(404).json({ error: 'Föreningssidan hittades inte.' });
    return;
  }

  await ensureWebsiteSettingsForOrg(db, org.id);

  const settings = await db.get<Record<string, unknown>>(
    'SELECT * FROM website_settings WHERE org_id = ?',
    org.id
  );

  if (!settings || !settings.is_published) {
    res.status(404).json({ error: 'Föreningens hemsida är för tillfället inte publicerad.' });
    return;
  }

  const [news, faqs, boardContacts, archiveLinks, publicDocuments] = await Promise.all([
    db.all(
      `SELECT id, title, category, summary, content, image_url, published_at, is_pinned, author_name
       FROM website_news
       WHERE org_id = ? AND is_published = 1
       ORDER BY is_pinned DESC, published_at DESC, created_at DESC`,
      org.id
    ),
    db.all(
      `SELECT id, sort_order, category, question, answer
       FROM website_faqs
       WHERE org_id = ?
       ORDER BY sort_order ASC, created_at ASC`,
      org.id
    ),
    getActiveBoardContacts(org.id),
    db.all(
      `SELECT id, section, year, title, description, url, document_id, sort_order
       FROM website_archive_links
       WHERE org_id = ?
       ORDER BY year DESC, sort_order ASC`,
      org.id
    ),
    db.all(
      `SELECT id, folder, title, description, file_name, mime_type, file_size, created_at
       FROM documents
       WHERE org_id = ? AND access_level = 'all'
       ORDER BY created_at DESC`,
      org.id
    ),
  ]);

  res.json({
    organization: org,
    settings,
    news,
    faqs,
    boardContacts,
    archiveLinks,
    publicDocuments,
  });
});

// Download a public document (access_level = 'all') from a public association site
publicSiteRouter.get('/sites/:slug/documents/:docId/download', async (req, res) => {
  const slug = String(req.params.slug).trim().toLowerCase();
  const docId = String(req.params.docId);

  const org = await db.get<{ id: string }>('SELECT id FROM organizations WHERE slug = ?', slug);
  if (!org) {
    res.status(404).json({ error: 'Föreningen hittades inte.' });
    return;
  }

  const doc = await db.get<{
    id: string;
    file_name: string;
    stored_name: string;
    mime_type: string;
    access_level: string;
  }>(
    `SELECT id, file_name, stored_name, mime_type, access_level
     FROM documents WHERE id = ? AND org_id = ? AND access_level = 'all'`,
    docId,
    org.id
  );

  if (!doc) {
    res.status(404).json({ error: 'Dokumentet hittades inte eller är inte publikt.' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, org.id, doc.stored_name);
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

// Serve public website media images for an association
publicSiteRouter.get('/sites/:slug/media/:storedName', async (req, res) => {
  const slug = String(req.params.slug).trim().toLowerCase();
  const safeName = path.basename(String(req.params.storedName));

  const org = await db.get<{ id: string }>('SELECT id FROM organizations WHERE slug = ?', slug);
  if (!org) {
    res.status(404).end();
    return;
  }

  const filePath = path.join(UPLOADS_DIR, org.id, 'media', safeName);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// Submit "Ändra adress / Ägarbyte / Nyttjandegrad" form
publicSiteRouter.post('/sites/:slug/submissions', async (req, res) => {
  const slug = String(req.params.slug).trim().toLowerCase();
  const org = await db.get<{ id: string; name: string }>(
    'SELECT id, name FROM organizations WHERE slug = ?',
    slug
  );

  if (!org) {
    res.status(404).json({ error: 'Föreningen hittades inte.' });
    return;
  }

  const settings = await db.get<{ address_form_enabled: number }>(
    'SELECT address_form_enabled FROM website_settings WHERE org_id = ?',
    org.id
  );
  if (settings && !settings.address_form_enabled) {
    res.status(400).json({ error: 'Formuläret är för tillfället inaktiverat.' });
    return;
  }

  const {
    effectiveDate,
    propertyDesignation,
    propertyAddress,
    caseType,
    currentOwnerName,
    currentOwnerPhone,
    currentOwnerEmail,
    newOwnerName,
    newOwnerPhone,
    newOwnerEmail,
    streetAddress,
    postalAddress,
    occupancyLevel,
    message,
  } = req.body ?? {};

  if (
    !effectiveDate?.trim() ||
    !propertyDesignation?.trim() ||
    !propertyAddress?.trim() ||
    !currentOwnerName?.trim()
  ) {
    res.status(400).json({
      error: 'Fyll i gällandedatum, fastighetsbeteckning, fastighetens adress och nuvarande ägare.',
    });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const safeCaseType = [
    'Ägarbyte',
    'Uppdatera mina uppgifter',
    'Nyttjandegrad',
    'Uppdatering av uppgifter',
    'Avflyttning',
    'Inflyttning',
  ].includes(caseType)
    ? caseType
    : 'Ägarbyte';
  const safeOccupancy = [
    'Permanentboende',
    'Sommarboende',
    'Obebyggt',
    'Annan verksamhet',
  ].includes(occupancyLevel)
    ? occupancyLevel
    : 'Permanentboende';

  await db.run(
    `INSERT INTO website_submissions (
      id, org_id, effective_date, property_designation, property_address, case_type,
      current_owner_name, current_owner_phone, current_owner_email,
      new_owner_name, new_owner_phone, new_owner_email,
      street_address, postal_address, occupancy_level, message, status, internal_notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nytt', '', ?)`,
    id,
    org.id,
    String(effectiveDate).trim(),
    String(propertyDesignation).trim(),
    String(propertyAddress).trim(),
    safeCaseType,
    String(currentOwnerName).trim(),
    currentOwnerPhone ? String(currentOwnerPhone).trim() : null,
    currentOwnerEmail ? String(currentOwnerEmail).trim() : null,
    newOwnerName ? String(newOwnerName).trim() : null,
    newOwnerPhone ? String(newOwnerPhone).trim() : null,
    newOwnerEmail ? String(newOwnerEmail).trim() : null,
    streetAddress ? String(streetAddress).trim() : null,
    postalAddress ? String(postalAddress).trim() : null,
    safeOccupancy,
    message ? String(message).trim() : null,
    now
  );

  await logActivity({
    orgId: org.id,
    userId: null,
    userName: String(currentOwnerName).trim(),
    action: `Skickade in hemsideärende: ${safeCaseType} (${String(propertyDesignation).trim()})`,
    entityType: 'website_submission',
    entityId: id,
    details: `${String(propertyAddress).trim()} · ${safeOccupancy}`,
  });

  res.status(201).json({
    id,
    message: 'Tack! Din anmälan har registrerats och skickats till styrelsen.',
  });
});

// Submit a general question to the association ("Ställ en fråga till föreningen")
publicSiteRouter.post('/sites/:slug/questions', async (req, res) => {
  const slug = String(req.params.slug).trim().toLowerCase();
  const org = await db.get<{ id: string; name: string }>(
    'SELECT id, name FROM organizations WHERE slug = ?',
    slug
  );

  if (!org) {
    res.status(404).json({ error: 'Föreningen hittades inte.' });
    return;
  }

  const { name, firstName, lastName, email, phone, subject, question } = req.body ?? {};
  const fullName = (name ? String(name) : `${firstName || ''} ${lastName || ''}`).trim();

  if (!fullName || !email?.trim() || !phone?.trim() || !question?.trim()) {
    res.status(400).json({
      error: 'Fyll i namn, e-postadress, telefonnummer och din fråga.',
    });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanSubject = subject?.trim() ? String(subject).trim() : 'Allmän fråga';

  await db.run(
    `INSERT INTO website_submissions (
      id, org_id, effective_date, property_designation, property_address, case_type,
      current_owner_name, current_owner_phone, current_owner_email,
      new_owner_name, new_owner_phone, new_owner_email,
      street_address, postal_address, occupancy_level, message, status, internal_notes, created_at
    ) VALUES (?, ?, ?, ?, '', 'Fråga', ?, ?, ?, NULL, NULL, NULL, NULL, NULL, '', ?, 'nytt', '', ?)`,
    id,
    org.id,
    now.slice(0, 10),
    cleanSubject,
    fullName,
    String(phone).trim(),
    String(email).trim(),
    String(question).trim(),
    now
  );

  await logActivity({
    orgId: org.id,
    userId: null,
    userName: fullName,
    action: `Skickade en fråga till föreningen: "${cleanSubject}"`,
    entityType: 'website_submission',
    entityId: id,
    details: String(email).trim(),
  });

  res.status(201).json({
    id,
    message: 'Tack för din fråga! Styrelsen har tagit emot den och återkommer så snart som möjligt.',
  });
});

// ==================== AUTHENTICATED BOARD CMS ENDPOINTS ====================

websiteAdminRouter.use(requireAuth);
websiteAdminRouter.use(requirePermission('website:manage'));

websiteAdminRouter.get('/admin', async (req, res) => {
  const orgId = req.user!.orgId;
  await ensureWebsiteSettingsForOrg(db, orgId);

  const [
    org,
    settings,
    news,
    faqs,
    boardContacts,
    archiveLinks,
    submissions,
    orgUsers,
    publicDocuments,
    rawMedia,
  ] = await Promise.all([
    db.get<{ id: string; slug: string; name: string; org_number: string | null; org_type: string }>(
      'SELECT id, slug, name, org_number, org_type FROM organizations WHERE id = ?',
      orgId
    ),
    db.get('SELECT * FROM website_settings WHERE org_id = ?', orgId),
    db.all(
      `SELECT * FROM website_news
       WHERE org_id = ?
       ORDER BY is_pinned DESC, published_at DESC, created_at DESC`,
      orgId
    ),
    db.all(
      `SELECT * FROM website_faqs
       WHERE org_id = ?
       ORDER BY sort_order ASC, created_at ASC`,
      orgId
    ),
    getActiveBoardContacts(orgId),
    db.all(
      `SELECT * FROM website_archive_links
       WHERE org_id = ?
       ORDER BY year DESC, sort_order ASC`,
      orgId
    ),
    db.all(
      `SELECT s.*, u.name AS updated_by_name, u.title AS updated_by_title
       FROM website_submissions s
       LEFT JOIN users u ON u.id = s.updated_by_user_id
       WHERE s.org_id = ?
       ORDER BY CASE s.status WHEN 'nytt' THEN 0 WHEN 'pagaende' THEN 1 ELSE 2 END, s.created_at DESC`,
      orgId
    ),
    db.all(
      `SELECT id, name, title, role
       FROM users
       WHERE org_id = ? AND is_active = 1
       ORDER BY name ASC`,
      orgId
    ),
    db.all(
      `SELECT id, folder, title, file_name, access_level
       FROM documents
       WHERE org_id = ? AND access_level = 'all'
       ORDER BY created_at DESC`,
      orgId
    ),
    db.all<{
      id: string;
      title: string;
      file_name: string;
      stored_name: string;
      mime_type: string;
      file_size: number;
      created_at: string;
    }>(
      `SELECT id, title, file_name, stored_name, mime_type, file_size, created_at
       FROM website_media
       WHERE org_id = ?
       ORDER BY created_at DESC`,
      orgId
    ),
  ]);

  const orgSlug = org?.slug || 'vivf';
  const media = rawMedia.map((m) => ({
    ...m,
    url: `/api/public/sites/${orgSlug}/media/${encodeURIComponent(m.stored_name)}`,
  }));

  res.json({
    organization: org,
    settings,
    news,
    faqs,
    boardContacts,
    archiveLinks,
    submissions,
    orgUsers,
    publicDocuments,
    media,
  });
});

// Upload image into association's media library
websiteAdminRouter.post('/media/upload', mediaUpload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Ingen bildfil bifogad.' });
    return;
  }

  const org = await db.get<{ slug: string }>(
    'SELECT slug FROM organizations WHERE id = ?',
    req.user!.orgId
  );
  const slug = org?.slug || req.user!.orgSlug;

  const id = crypto.randomUUID();
  const title = req.body?.title?.trim()
    ? String(req.body.title).trim()
    : file.originalname.replace(/\.[^.]+$/, '');
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO website_media (id, org_id, title, file_name, stored_name, mime_type, file_size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.orgId,
    title,
    file.originalname,
    file.filename,
    file.mimetype,
    file.size,
    now
  );

  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Laddade upp bilden "${title}" till hemsidans bildbibliotek`,
    entityType: 'website_media',
    entityId: id,
  });

  res.status(201).json({
    id,
    title,
    file_name: file.originalname,
    stored_name: file.filename,
    mime_type: file.mimetype,
    file_size: file.size,
    created_at: now,
    url: `/api/public/sites/${slug}/media/${encodeURIComponent(file.filename)}`,
  });
});

// Delete image from media library
websiteAdminRouter.delete('/media/:id', async (req, res) => {
  const row = await db.get<{ id: string; stored_name: string }>(
    'SELECT id, stored_name FROM website_media WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  if (!row) {
    res.status(404).json({ error: 'Bilden hittades inte.' });
    return;
  }

  const filePath = path.join(UPLOADS_DIR, req.user!.orgId, 'media', path.basename(row.stored_name));
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  await db.run('DELETE FROM website_media WHERE id = ? AND org_id = ?', row.id, req.user!.orgId);
  res.json({ ok: true });
});

// Update general website settings, status banner, welcome letter & contact info
websiteAdminRouter.put('/settings', async (req, res) => {
  const orgId = req.user!.orgId;
  await ensureWebsiteSettingsForOrg(db, orgId);

  const {
    isPublished,
    siteTitle,
    tagline,
    heroTitle,
    heroSubtitle,
    alertEnabled,
    alertLevel,
    alertTitle,
    alertText,
    welcomeTitle,
    welcomeIntro,
    welcomeBody,
    contactEmail,
    contactResponseNote,
    postalAddress,
    boardTermLabel,
    addressFormEnabled,
    addressFormIntro,
    logoImageUrl,
    heroImageUrl,
    documentsImageUrl,
    welcomeImageUrl,
    addressImageUrl,
    faqImageUrl,
    contactImageUrl,
  } = req.body ?? {};

  const safeAlertLevel = ['info', 'warning', 'urgent'].includes(alertLevel)
    ? alertLevel
    : null;

  await db.run(
    `UPDATE website_settings
     SET is_published = COALESCE(?, is_published),
         site_title = COALESCE(?, site_title),
         tagline = COALESCE(?, tagline),
         hero_title = COALESCE(?, hero_title),
         hero_subtitle = COALESCE(?, hero_subtitle),
         alert_enabled = COALESCE(?, alert_enabled),
         alert_level = COALESCE(?, alert_level),
         alert_title = COALESCE(?, alert_title),
         alert_text = COALESCE(?, alert_text),
         welcome_title = COALESCE(?, welcome_title),
         welcome_intro = COALESCE(?, welcome_intro),
         welcome_body = COALESCE(?, welcome_body),
         contact_email = COALESCE(?, contact_email),
         contact_response_note = COALESCE(?, contact_response_note),
         postal_address = COALESCE(?, postal_address),
         board_term_label = COALESCE(?, board_term_label),
         address_form_enabled = COALESCE(?, address_form_enabled),
         address_form_intro = COALESCE(?, address_form_intro),
         logo_image_url = CASE WHEN ? = 1 THEN ? ELSE logo_image_url END,
         hero_image_url = CASE WHEN ? = 1 THEN ? ELSE hero_image_url END,
         documents_image_url = CASE WHEN ? = 1 THEN ? ELSE documents_image_url END,
         welcome_image_url = CASE WHEN ? = 1 THEN ? ELSE welcome_image_url END,
         address_image_url = CASE WHEN ? = 1 THEN ? ELSE address_image_url END,
         faq_image_url = CASE WHEN ? = 1 THEN ? ELSE faq_image_url END,
         contact_image_url = CASE WHEN ? = 1 THEN ? ELSE contact_image_url END,
         updated_at = ?
     WHERE org_id = ?`,
    isPublished !== undefined ? (isPublished ? 1 : 0) : null,
    siteTitle !== undefined ? String(siteTitle).trim() : null,
    tagline !== undefined ? String(tagline) : null,
    heroTitle !== undefined ? String(heroTitle) : null,
    heroSubtitle !== undefined ? String(heroSubtitle) : null,
    alertEnabled !== undefined ? (alertEnabled ? 1 : 0) : null,
    safeAlertLevel,
    alertTitle !== undefined ? String(alertTitle) : null,
    alertText !== undefined ? String(alertText) : null,
    welcomeTitle !== undefined ? String(welcomeTitle) : null,
    welcomeIntro !== undefined ? String(welcomeIntro) : null,
    welcomeBody !== undefined ? String(welcomeBody) : null,
    contactEmail !== undefined ? String(contactEmail) : null,
    contactResponseNote !== undefined ? String(contactResponseNote) : null,
    postalAddress !== undefined ? String(postalAddress) : null,
    boardTermLabel !== undefined ? String(boardTermLabel) : null,
    addressFormEnabled !== undefined ? (addressFormEnabled ? 1 : 0) : null,
    addressFormIntro !== undefined ? String(addressFormIntro) : null,
    logoImageUrl !== undefined ? 1 : 0,
    logoImageUrl ? String(logoImageUrl).trim() : null,
    heroImageUrl !== undefined ? 1 : 0,
    heroImageUrl ? String(heroImageUrl).trim() : null,
    documentsImageUrl !== undefined ? 1 : 0,
    documentsImageUrl ? String(documentsImageUrl).trim() : null,
    welcomeImageUrl !== undefined ? 1 : 0,
    welcomeImageUrl ? String(welcomeImageUrl).trim() : null,
    addressImageUrl !== undefined ? 1 : 0,
    addressImageUrl ? String(addressImageUrl).trim() : null,
    faqImageUrl !== undefined ? 1 : 0,
    faqImageUrl ? String(faqImageUrl).trim() : null,
    contactImageUrl !== undefined ? 1 : 0,
    contactImageUrl ? String(contactImageUrl).trim() : null,
    new Date().toISOString(),
    orgId
  );

  await logActivity({
    orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: 'Uppdaterade föreningens publika hemsida',
    entityType: 'website',
    entityId: orgId,
  });

  res.json({ ok: true, slug: 'vivf' });
});

// ---- NEWS CRUD ----
websiteAdminRouter.post('/news', async (req, res) => {
  const { title, category, summary, content, imageUrl, publishedAt, isPinned, isPublished } =
    req.body ?? {};
  if (!title?.trim() || !content?.trim()) {
    res.status(400).json({ error: 'Ange rubrik och brödtext för nyheten.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO website_news (id, org_id, title, category, summary, content, image_url, published_at, is_pinned, is_published, author_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.orgId,
    String(title).trim(),
    category ? String(category).trim() : 'Aktuella Nyheter',
    summary ? String(summary).trim() : '',
    String(content).trim(),
    imageUrl ? String(imageUrl).trim() : null,
    publishedAt || now.slice(0, 10),
    isPinned ? 1 : 0,
    isPublished === false ? 0 : 1,
    req.user!.name,
    now
  );
  await logActivity({
    orgId: req.user!.orgId,
    userId: req.user!.id,
    userName: req.user!.name,
    action: `Publicerade nyheten "${String(title).trim()}" på hemsidan`,
    entityType: 'website_news',
    entityId: id,
  });
  res.status(201).json({ id });
});

websiteAdminRouter.put('/news/:id', async (req, res) => {
  const newsId = String(req.params.id);
  const { title, category, summary, content, imageUrl, publishedAt, isPinned, isPublished } =
    req.body ?? {};
  await db.run(
    `UPDATE website_news
     SET title = COALESCE(?, title),
         category = COALESCE(?, category),
         summary = COALESCE(?, summary),
         content = COALESCE(?, content),
         image_url = CASE WHEN ? = 1 THEN ? ELSE image_url END,
         published_at = COALESCE(?, published_at),
         is_pinned = COALESCE(?, is_pinned),
         is_published = COALESCE(?, is_published)
     WHERE id = ? AND org_id = ?`,
    title !== undefined ? String(title).trim() : null,
    category !== undefined ? String(category).trim() : null,
    summary !== undefined ? String(summary).trim() : null,
    content !== undefined ? String(content).trim() : null,
    imageUrl !== undefined ? 1 : 0,
    imageUrl ? String(imageUrl).trim() : null,
    publishedAt || null,
    isPinned !== undefined ? (isPinned ? 1 : 0) : null,
    isPublished !== undefined ? (isPublished ? 1 : 0) : null,
    newsId,
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.delete('/news/:id', async (req, res) => {
  await db.run(
    'DELETE FROM website_news WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

// ---- FAQ CRUD ----
websiteAdminRouter.post('/faqs', async (req, res) => {
  const { category, question, answer } = req.body ?? {};
  if (!question?.trim() || !answer?.trim()) {
    res.status(400).json({ error: 'Ange både fråga och svar.' });
    return;
  }
  const maxOrder =
    (
      await db.get<{ m: number }>(
        'SELECT COALESCE(MAX(sort_order), 0) AS m FROM website_faqs WHERE org_id = ?',
        req.user!.orgId
      )
    )?.m ?? 0;
  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO website_faqs (id, org_id, sort_order, category, question, answer, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.orgId,
    maxOrder + 1,
    category ? String(category).trim() : 'Allmänt',
    String(question).trim(),
    String(answer).trim(),
    new Date().toISOString()
  );
  res.status(201).json({ id });
});

websiteAdminRouter.put('/faqs/:id', async (req, res) => {
  const { category, question, answer, sortOrder } = req.body ?? {};
  await db.run(
    `UPDATE website_faqs
     SET category = COALESCE(?, category),
         question = COALESCE(?, question),
         answer = COALESCE(?, answer),
         sort_order = COALESCE(?, sort_order)
     WHERE id = ? AND org_id = ?`,
    category !== undefined ? String(category).trim() : null,
    question !== undefined ? String(question).trim() : null,
    answer !== undefined ? String(answer).trim() : null,
    sortOrder !== undefined ? Number(sortOrder) : null,
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.delete('/faqs/:id', async (req, res) => {
  await db.run(
    'DELETE FROM website_faqs WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.post('/faqs/reorder', async (req, res) => {
  const { orderedIds } = req.body ?? {};
  if (!Array.isArray(orderedIds)) {
    res.status(400).json({ error: 'orderedIds krävs.' });
    return;
  }
  for (let idx = 0; idx < orderedIds.length; idx++) {
    await db.run(
      'UPDATE website_faqs SET sort_order = ? WHERE id = ? AND org_id = ?',
      idx + 1,
      String(orderedIds[idx]),
      req.user!.orgId
    );
  }
  res.json({ ok: true });
});

// ---- BOARD CONTACTS CRUD ----
websiteAdminRouter.post('/contacts', async (req, res) => {
  const { roleTitle, name, phone, email, address } = req.body ?? {};
  if (!roleTitle?.trim() || !name?.trim()) {
    res.status(400).json({ error: 'Ange roll och namn.' });
    return;
  }
  const maxOrder =
    (
      await db.get<{ m: number }>(
        'SELECT COALESCE(MAX(sort_order), 0) AS m FROM website_board_contacts WHERE org_id = ?',
        req.user!.orgId
      )
    )?.m ?? 0;
  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO website_board_contacts (id, org_id, sort_order, role_title, name, phone, email, address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.orgId,
    maxOrder + 1,
    String(roleTitle).trim(),
    String(name).trim(),
    phone ? String(phone).trim() : null,
    email ? String(email).trim() : null,
    address ? String(address).trim() : null
  );
  res.status(201).json({ id });
});

websiteAdminRouter.put('/contacts/:id', async (req, res) => {
  const { roleTitle, name, phone, email, address } = req.body ?? {};
  await db.run(
    `UPDATE website_board_contacts
     SET role_title = COALESCE(?, role_title),
         name = COALESCE(?, name),
         phone = ?,
         email = ?,
         address = ?
     WHERE id = ? AND org_id = ?`,
    roleTitle !== undefined ? String(roleTitle).trim() : null,
    name !== undefined ? String(name).trim() : null,
    phone ? String(phone).trim() : null,
    email ? String(email).trim() : null,
    address ? String(address).trim() : null,
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.delete('/contacts/:id', async (req, res) => {
  await db.run(
    'DELETE FROM website_board_contacts WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

// ---- ARCHIVE & STADGAR LINKS CRUD ----
websiteAdminRouter.post('/archive', async (req, res) => {
  const { section, year, title, description, url, documentId } = req.body ?? {};
  if (!title?.trim()) {
    res.status(400).json({ error: 'Ange titel för dokumentlänken.' });
    return;
  }
  const safeSection = section === 'stadgar' ? 'stadgar' : 'arsarkiv';
  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO website_archive_links (id, org_id, section, year, title, description, url, document_id, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    id,
    req.user!.orgId,
    safeSection,
    safeSection === 'arsarkiv' ? (year ? String(year).trim() : String(new Date().getFullYear())) : null,
    String(title).trim(),
    description ? String(description).trim() : null,
    url ? String(url).trim() : null,
    documentId || null,
    new Date().toISOString()
  );
  res.status(201).json({ id });
});

websiteAdminRouter.put('/archive/:id', async (req, res) => {
  const { section, year, title, description, url, documentId } = req.body ?? {};
  if (title !== undefined && !String(title).trim()) {
    res.status(400).json({ error: 'Ange titel för dokumentlänken.' });
    return;
  }
  const safeSection = section === 'stadgar' ? 'stadgar' : section === 'arsarkiv' ? 'arsarkiv' : null;
  const nextYear =
    safeSection === 'stadgar'
      ? null
      : year !== undefined
        ? String(year).trim() || String(new Date().getFullYear())
        : null;

  await db.run(
    `UPDATE website_archive_links
     SET section = COALESCE(?, section),
         year = CASE WHEN ? = 1 THEN ? ELSE year END,
         title = COALESCE(?, title),
         description = CASE WHEN ? = 1 THEN ? ELSE description END,
         url = CASE WHEN ? = 1 THEN ? ELSE url END,
         document_id = CASE WHEN ? = 1 THEN ? ELSE document_id END
     WHERE id = ? AND org_id = ?`,
    safeSection,
    safeSection !== null || year !== undefined ? 1 : 0,
    nextYear,
    title !== undefined ? String(title).trim() : null,
    description !== undefined ? 1 : 0,
    description ? String(description).trim() : null,
    url !== undefined ? 1 : 0,
    url ? String(url).trim() : null,
    documentId !== undefined ? 1 : 0,
    documentId ? String(documentId).trim() : null,
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.delete('/archive/:id', async (req, res) => {
  await db.run(
    'DELETE FROM website_archive_links WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.post('/archive/reorder', async (req, res) => {
  const { orderedIds } = req.body ?? {};
  if (!Array.isArray(orderedIds)) {
    res.status(400).json({ error: 'orderedIds krävs.' });
    return;
  }
  for (let idx = 0; idx < orderedIds.length; idx++) {
    await db.run(
      'UPDATE website_archive_links SET sort_order = ? WHERE id = ? AND org_id = ?',
      idx + 1,
      String(orderedIds[idx]),
      req.user!.orgId
    );
  }
  res.json({ ok: true });
});

// ---- MEMBER SUBMISSIONS (ÄGARBYTE / ADRESSÄNDRING / FRÅGOR) ----
websiteAdminRouter.put('/submissions/:id', async (req, res) => {
  const subId = String(req.params.id);
  const existing = await db.get<{ id: string; status: string }>(
    'SELECT id, status FROM website_submissions WHERE id = ? AND org_id = ?',
    subId,
    req.user!.orgId
  );

  if (!existing) {
    res.status(404).json({ error: 'Ärendet hittades inte.' });
    return;
  }

  const { status, internalNotes } = req.body ?? {};
  const safeStatus = ['nytt', 'pagaende', 'klart'].includes(status) ? status : existing.status;

  await db.run(
    `UPDATE website_submissions
     SET status = ?,
         internal_notes = COALESCE(?, internal_notes),
         updated_by_user_id = ?,
         updated_at = ?
     WHERE id = ? AND org_id = ?`,
    safeStatus,
    internalNotes !== undefined ? String(internalNotes) : null,
    req.user!.id,
    new Date().toISOString(),
    subId,
    req.user!.orgId
  );
  res.json({ ok: true });
});

websiteAdminRouter.delete('/submissions/:id', async (req, res) => {
  await db.run(
    'DELETE FROM website_submissions WHERE id = ? AND org_id = ?',
    String(req.params.id),
    req.user!.orgId
  );
  res.json({ ok: true });
});
