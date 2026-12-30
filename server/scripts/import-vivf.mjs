import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.resolve(__dirname, '../data/styrelserum.db');
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');
const VIVF_ORG_ID = 'demo-org-vivf';
const VIVF_SLUG = 'vivf';
const ADMIN_USER_ID = 'vivf-user-admin';

const orgUploadDir = path.join(UPLOADS_DIR, VIVF_ORG_ID);
const mediaDir = path.join(orgUploadDir, 'media');
fs.mkdirSync(orgUploadDir, { recursive: true });
fs.mkdirSync(mediaDir, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');

function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#8216;/g, '‘')
    .replace(/&#8217;/g, '’')
    .replace(/&#8220;/g, '”')
    .replace(/&#8221;/g, '”')
    .replace(/&#8230;/g, '…')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

function htmlToReadableText(html) {
  if (!html) return '';
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  text = decodeEntities(text)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return text;
}

function normalizeCategory(rawCats, title) {
  const t = title.toLowerCase();
  if (t.includes('vägarbete') || t.includes('beläggning') || t.includes('hål') || t.includes('farthinder') || t.includes('sandning') || t.includes('vägtrumm')) {
    return 'Vägunderhåll';
  }
  if (t.includes('axeltryck') || t.includes('avstängning') || t.includes('parkering') || t.includes('kör försiktigt') || t.includes('vinter')) {
    return 'Trafik & Väglag';
  }
  if (t.includes('årsstämma') || t.includes('årsmöte') || t.includes('motion') || t.includes('protokoll')) {
    return 'Årsstämma';
  }
  return 'Medlemsinfo';
}

function classifyFolder(title, section) {
  if (section === 'stadgar') return 'Stadgar';
  const t = title.toLowerCase();
  if (t.includes('protokoll')) return 'Protokoll';
  if (t.includes('budget') || t.includes('bokslut') || t.includes('balans') || t.includes('resultat') || t.includes('årsredovisning')) {
    return 'Ekonomi & Budget';
  }
  return 'Årsmöte';
}

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  Accept: 'application/json, application/pdf, image/*, */*',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { headers: FETCH_HEADERS, redirect: 'follow' });
      if (res.ok || res.status === 404 || res.status === 410) return res;
    } catch {
      // retry
    }
    await sleep(500 * (i + 1));
  }
  return fetch(url, { headers: FETCH_HEADERS, redirect: 'follow' });
}

async function fetchJson(url) {
  for (let i = 0; i < 4; i++) {
    const res = await fetchWithRetry(url, 2);
    const text = await res.text();
    if (text.trim().startsWith('[') || text.trim().startsWith('{')) {
      return JSON.parse(text);
    }
    await sleep(1000 * (i + 1));
  }
  throw new Error(`Kunde inte hämta JSON från ${url}`);
}

function safeFileNameFromUrl(url, fallback) {
  try {
    const parsed = new URL(url);
    const base = decodeURIComponent(path.basename(parsed.pathname));
    if (base && base.includes('.')) return base;
  } catch {
    // ignore
  }
  return fallback;
}

async function downloadToMedia(url, title) {
  if (!url) return null;
  try {
    const cleanUrl = url.replace('http://', 'https://');
    const originalName = safeFileNameFromUrl(cleanUrl, 'image.jpg');
    const ext = path.extname(originalName).toLowerCase() || '.jpg';
    const hash = crypto.createHash('md5').update(cleanUrl).digest('hex').slice(0, 10);
    const storedName = `vivf-${hash}${ext}`;
    const fullPath = path.join(mediaDir, storedName);

    let size = 0;
    let mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    if (!fs.existsSync(fullPath)) {
      await sleep(120);
      const res = await fetchWithRetry(cleanUrl);
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (!ct.startsWith('image/')) return null;
      mime = ct.split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(fullPath, buf);
      size = buf.length;
    } else {
      size = fs.statSync(fullPath).size;
    }

    const exists = db
      .prepare('SELECT id FROM website_media WHERE org_id = ? AND stored_name = ?')
      .get(VIVF_ORG_ID, storedName);
    if (!exists) {
      db.prepare(
        `INSERT INTO website_media (id, org_id, title, file_name, stored_name, mime_type, file_size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        VIVF_ORG_ID,
        title.slice(0, 80),
        originalName,
        storedName,
        mime,
        size,
        new Date().toISOString()
      );
    }

    return `/api/public/sites/${VIVF_SLUG}/media/${encodeURIComponent(storedName)}`;
  } catch {
    return null;
  }
}

async function downloadDocumentFile(url, title, folder, yearLabel) {
  if (!url) return null;
  try {
    const cleanUrl = url.replace('http://', 'https://');
    const originalName = safeFileNameFromUrl(cleanUrl, `${title.replace(/[^a-z0-9]/gi, '_')}.pdf`);
    const ext = path.extname(originalName).toLowerCase() || '.pdf';
    const hash = crypto.createHash('md5').update(cleanUrl).digest('hex').slice(0, 12);
    const storedName = `vivf-doc-${hash}${ext}`;
    const fullPath = path.join(orgUploadDir, storedName);

    let size = 0;
    let mime = ext === '.xls' ? 'application/vnd.ms-excel' : ext === '.xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';

    if (!fs.existsSync(fullPath)) {
      await sleep(120);
      const res = await fetchWithRetry(cleanUrl);
      if (!res.ok) {
        console.log(`  ! Skipping unavailable file (${res.status}): ${cleanUrl}`);
        return null;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        console.log(`  ! Skipping HTML redirect instead of PDF: ${cleanUrl}`);
        return null;
      }
      if (ct) mime = ct.split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(fullPath, buf);
      size = buf.length;
    } else {
      size = fs.statSync(fullPath).size;
    }

    const existing = db
      .prepare('SELECT id FROM documents WHERE org_id = ? AND stored_name = ?')
      .get(VIVF_ORG_ID, storedName);
    if (existing) return existing.id;

    const docId = crypto.randomUUID();
    const fullTitle = yearLabel && !title.includes(yearLabel) ? `${title} (${yearLabel})` : title;
    db.prepare(
      `INSERT INTO documents (
        id, org_id, folder, title, description, file_name, stored_name, mime_type, file_size,
        access_level, uploaded_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'all', ?, ?)`
    ).run(
      docId,
      VIVF_ORG_ID,
      folder,
      fullTitle,
      `Importerad från vivf.se${yearLabel ? ` — Årsstämma ${yearLabel}` : ''}`,
      originalName,
      storedName,
      mime,
      size,
      ADMIN_USER_ID,
      new Date().toISOString()
    );
    return docId;
  } catch (err) {
    console.log(`  ! Failed download ${url}: ${err.message}`);
    return null;
  }
}

async function main() {
  console.log('=== Importerar komplett innehåll från https://www.vivf.se/ ===');

  const orgCheck = db.prepare('SELECT id FROM organizations WHERE id = ?').get(VIVF_ORG_ID);
  if (!orgCheck) {
    throw new Error('VIVF-organisationen saknas i databasen. Starta servern en gång först.');
  }

  // 1. Fetch ALL WP Posts & ALL WP Pages upfront before downloading binary files
  const allPosts = await fetchJson(
    'https://www.vivf.se/index.php?rest_route=/wp/v2/posts&per_page=100&_embed=1'
  );
  await sleep(300);
  const pages = await fetchJson(
    'https://www.vivf.se/index.php?rest_route=/wp/v2/pages&per_page=100'
  );
  console.log(`→ Hämtade ${allPosts.length} inlägg och ${pages.length} sidor från vivf.se`);

  // Extract Welcome Letter (post 142) and update website_settings
  const welcomePost = allPosts.find((p) => p.id === 142);
  if (welcomePost) {
    const welcomeText = htmlToReadableText(welcomePost.content?.rendered || '');
    db.prepare(
      `UPDATE website_settings
       SET welcome_title = ?, welcome_body = ?, updated_at = ?
       WHERE org_id = ?`
    ).run(
      decodeEntities(welcomePost.title?.rendered || 'Välkomstbrev till nyinflyttade'),
      welcomeText,
      new Date().toISOString(),
      VIVF_ORG_ID
    );
    console.log('✓ Välkomstbrev synkat exakt från vivf.se');
  }

  // Replace website_news with ALL 24 actual news posts from vivf.se
  const newsPosts = allPosts.filter((p) => p.id !== 142);
  db.prepare('DELETE FROM website_news WHERE org_id = ?').run(VIVF_ORG_ID);

  const insertNews = db.prepare(
    `INSERT INTO website_news (
      id, org_id, title, category, summary, content, image_url, published_at, is_pinned, is_published, author_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Styrelsen', ?)`
  );

  let newsImgCount = 0;
  for (let idx = 0; idx < newsPosts.length; idx++) {
    const post = newsPosts[idx];
    const title = decodeEntities(post.title?.rendered || '').trim();
    const content = htmlToReadableText(post.content?.rendered || '');
    const firstSentence = content.split(/\n/)[0] || content;
    const summary =
      firstSentence.length > 180 ? `${firstSentence.slice(0, 177).trim()}…` : firstSentence;
    const rawCats = (post._embedded?.['wp:term']?.[0] || []).map((c) => decodeEntities(c.name));
    const category = normalizeCategory(rawCats, title);
    const featuredUrl = post._embedded?.['wp:featuredmedia']?.[0]?.source_url || null;
    const localImg = featuredUrl ? await downloadToMedia(featuredUrl, title) : null;
    if (localImg) newsImgCount += 1;

    insertNews.run(
      crypto.randomUUID(),
      VIVF_ORG_ID,
      title,
      category,
      summary,
      content,
      localImg,
      (post.date || new Date().toISOString()).slice(0, 10),
      idx === 0 ? 1 : 0,
      new Date().toISOString()
    );
  }
  console.log(`✓ Importerade ${newsPosts.length} nyhetsinlägg (${newsImgCount} med originalbilder)`);

  // 2. Import ALL WP Pages (2016–2026 + Stadgar mm) and download every PDF into Dokumentarkiv + website_archive_links

  // Remove old placeholder stadgar txt & old archive links before clean import
  db.prepare("DELETE FROM documents WHERE org_id = ? AND id = 'vivf-doc-stadgar'").run(VIVF_ORG_ID);
  db.prepare('DELETE FROM website_archive_links WHERE org_id = ?').run(VIVF_ORG_ID);

  const insertLink = db.prepare(
    `INSERT INTO website_archive_links (
      id, org_id, section, year, title, description, url, document_id, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let totalLinks = 0;
  let downloadedDocs = 0;

  // First import Stadgar & Nybyggnadsavgifter (page 195 + 2026 updated Nybyggnadsavgifter PDF)
  const stadgarPage = pages.find((p) => p.id === 195);
  const stadgarEntries = [];
  if (stadgarPage) {
    const rawLinks = [
      ...(stadgarPage.content?.rendered || '').matchAll(
        /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
      ),
    ];
    for (const m of rawLinks) {
      const url = m[1].trim();
      const title = decodeEntities(m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      if (title && url) stadgarEntries.push({ title, url });
    }
  }
  // Ensure 2026 Nybyggnadsavgifter PDF (referenced in FAQ) is also included
  if (!stadgarEntries.some((e) => e.url.includes('Nybyggnadsavgifter_2026_beslutade.pdf'))) {
    stadgarEntries.push({
      title: 'Nybyggnadsavgifter (beslutade 2026)',
      url: 'https://www.vivf.se/wp-content/uploads/2026/08/Nybyggnadsavgifter_2026_beslutade.pdf',
    });
  }

  let sOrder = 1;
  for (const entry of stadgarEntries) {
    const docId = await downloadDocumentFile(entry.url, entry.title, 'Stadgar', null);
    if (docId) downloadedDocs += 1;
    insertLink.run(
      crypto.randomUUID(),
      VIVF_ORG_ID,
      'stadgar',
      null,
      entry.title,
      docId ? 'Lagrad direkt i föreningens dokumentarkiv' : 'Extern länk till vivf.se',
      entry.url,
      docId,
      sOrder++,
      new Date().toISOString()
    );
    totalLinks += 1;
  }

  // Now import ALL year archive pages (2026 down to 2016)
  const yearPages = pages
    .filter((p) => /^20\d\d$/.test((p.title?.rendered || '').trim()))
    .sort((a, b) => b.title.rendered.trim().localeCompare(a.title.rendered.trim()));

  for (const yp of yearPages) {
    const year = yp.title.rendered.trim();
    const rawLinks = [
      ...(yp.content?.rendered || '').matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi),
    ];
    console.log(`→ Importerar årsarkiv ${year} (${rawLinks.length} dokument)...`);
    let order = 1;
    for (const m of rawLinks) {
      const url = m[1].trim();
      let title = decodeEntities(m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      // Fix minor typos from original WordPress page titles gently while keeping meaning
      title = title
        .replace(/^Protkoll\b/i, 'Protokoll')
        .replace(/Resultatrappotrt/gi, 'Resultatrapport')
        .replace(/Årstämma/g, 'Årsstämma');
      if (!title || !url) continue;

      const folder = classifyFolder(title, 'arsarkiv');
      const docId = await downloadDocumentFile(url, title, folder, year);
      if (docId) downloadedDocs += 1;

      insertLink.run(
        crypto.randomUUID(),
        VIVF_ORG_ID,
        'arsarkiv',
        year,
        title,
        `Årsstämma ${year} · ${folder}`,
        url,
        docId,
        order++,
        new Date().toISOString()
      );
      totalLinks += 1;
    }
  }

  // Update activity log
  db.prepare(
    `INSERT INTO activity_log (id, org_id, user_id, user_name, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, 'Systemimport', ?, 'website', ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    VIVF_ORG_ID,
    ADMIN_USER_ID,
    `Importerade allt innehåll från vivf.se (${newsPosts.length} nyheter, ${totalLinks} arkivdokument)`,
    VIVF_ORG_ID,
    `${downloadedDocs} PDF/Excel-filer nedladdade till Dokumentarkivet`,
    new Date().toISOString()
  );

  console.log('\n=== IMPORT KLAR ===');
  console.log(`Nyheter importerade: ${newsPosts.length}`);
  console.log(`Dokumentlänkar i Stadgar & Årsarkiv (2016–2026): ${totalLinks}`);
  console.log(`Filer lokalt lagrade i Dokumentarkivet: ${downloadedDocs}`);
}

main().catch((err) => {
  console.error('IMPORT FEL:', err);
  process.exit(1);
});
