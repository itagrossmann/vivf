import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DbAdapter } from './db.js';
import { hashPassword } from './auth.js';

export const VIVF_ORG_ID = 'demo-org-vivf';
export const VIVF_DEMO_EMAIL = 'styrelsen@vivf.se';
export const VIVF_DEMO_PASSWORD = 'demo1234';

export function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/å/g, 'a')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `forening-${crypto.randomBytes(3).toString('hex')}`;
}

export async function ensureUniqueSlug(
  db: DbAdapter,
  desired: string,
  excludeOrgId?: string
): Promise<string> {
  const clean = slugifyOrgName(desired);
  let candidate = clean;
  let counter = 2;
  while (true) {
    const row = await db.get<{ id: string }>(
      'SELECT id FROM organizations WHERE slug = ?',
      candidate
    );
    if (!row || (excludeOrgId && row.id === excludeOrgId)) {
      return candidate;
    }
    candidate = `${clean}-${counter}`;
    counter += 1;
  }
}

export async function ensureWebsiteSettingsForOrg(db: DbAdapter, orgId: string): Promise<void> {
  const existing = await db.get('SELECT org_id FROM website_settings WHERE org_id = ?', orgId);
  if (existing) return;

  const org = await db.get<{ name: string; description: string | null }>(
    'SELECT name, description FROM organizations WHERE id = ?',
    orgId
  );
  if (!org) return;

  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO website_settings (
      org_id, is_published, site_title, tagline, hero_title, hero_subtitle,
      alert_enabled, alert_level, alert_title, alert_text,
      welcome_title, welcome_intro, welcome_body,
      contact_email, contact_response_note, postal_address, board_term_label,
      address_form_enabled, address_form_intro, updated_at
    ) VALUES (?, 1, ?, ?, ?, ?, 0, 'info', '', '', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    orgId,
    org.name,
    'Medlemsportal & föreningssida',
    `Välkommen till ${org.name}`,
    org.description || 'Här hittar du aktuella nyheter, dokument, vanliga frågor och kontaktuppgifter till styrelsen.',
    'Välkommen som ny medlem!',
    `Information för dig som nyligen anslutit till ${org.name}.`,
    `Här kan styrelsen lägga in föreningens välkomstbrev med praktisk information, regler och viktiga kontaktvägar för nya medlemmar.`,
    'styrelsen@forening.se',
    'Vi svarar så snart vi kan, normalt inom en till två veckor.',
    `${org.name}\nSverige`,
    `Styrelsen ${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
    'Använd formuläret nedan för att anmäla ägarbyte, adressändring eller ändrad nyttjandegrad.',
    now
  );
}

export async function ensureVivfBoardUsers(db: DbAdapter): Promise<void> {
  const orgExists = await db.get('SELECT id FROM organizations WHERE id = ?', VIVF_ORG_ID);
  if (!orgExists) return;

  const now = new Date().toISOString();
  const pwHash = hashPassword(VIVF_DEMO_PASSWORD);

  const vivfUsers = [
    {
      id: 'vivf-user-admin',
      name: 'Håkan Jonsson',
      email: VIVF_DEMO_EMAIL,
      role: 'chair',
      isSystemAdmin: 1,
      title: 'Ordförande',
      phone: '070-531 90 02',
      address: 'Lillängsdalsvägen 105, 134 61 Ingarö',
    },
    {
      id: 'vivf-user-vice',
      name: 'Christoffer Lindquist',
      email: 'vice@vivf.se',
      role: 'chair',
      isSystemAdmin: 0,
      title: 'Vice ordförande',
      phone: null,
      address: 'Ringstensuddevägen 2, 134 61 Ingarö',
    },
    {
      id: 'vivf-user-fogde',
      name: 'Claes Malmberg',
      email: 'vagfogde@vivf.se',
      role: 'secretary',
      isSystemAdmin: 0,
      title: 'Vägfogde',
      phone: null,
      address: 'Forsviksvägen 6, 134 61 Ingarö',
    },
    {
      id: 'vivf-user-ledamot-2',
      name: 'Ekaterina Fasth',
      email: 'ekaterina.fasth@vivf.se',
      role: 'member',
      isSystemAdmin: 0,
      title: 'Styrelseledamot',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-ledamot-1',
      name: 'Ita Grossmann',
      email: 'ledamot@vivf.se',
      role: 'member',
      isSystemAdmin: 0,
      title: 'Styrelseledamot',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-suppleant-1',
      name: 'Felicia Hellmann',
      email: 'felicia.hellmann@vivf.se',
      role: 'deputy',
      isSystemAdmin: 0,
      title: 'Suppleant',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-suppleant-2',
      name: 'Rikard Lekting',
      email: 'rikard.lekting@vivf.se',
      role: 'deputy',
      isSystemAdmin: 0,
      title: 'Suppleant',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-revisor',
      name: 'Jan Tillberg',
      email: 'revisor@vivf.se',
      role: 'auditor',
      isSystemAdmin: 0,
      title: 'Revisor',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-revisor-2',
      name: 'Mats Igelström',
      email: 'mats.igelstrom@vivf.se',
      role: 'auditor',
      isSystemAdmin: 0,
      title: 'Revisor',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-revisor-supp',
      name: 'Malin Öberg',
      email: 'malin.oberg@vivf.se',
      role: 'auditor',
      isSystemAdmin: 0,
      title: 'Revisorssuppleant',
      phone: null,
      address: null,
    },
    {
      id: 'vivf-user-valberedning',
      name: 'Fredrik Örnstedt',
      email: 'fredrik.ornstedt@vivf.se',
      role: 'deputy',
      isSystemAdmin: 0,
      title: 'Valberedning',
      phone: null,
      address: null,
    },
  ];

  for (const u of vivfUsers) {
    await db.run(
      `INSERT INTO users (
        id, org_id, name, email, password_hash, role, is_system_admin, title, phone, address, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT DO NOTHING`,
      u.id,
      VIVF_ORG_ID,
      u.name,
      u.email,
      pwHash,
      u.role,
      u.isSystemAdmin,
      u.title,
      u.phone,
      u.address,
      now
    );
    if (u.address) {
      await db.run(
        "UPDATE users SET address = ? WHERE id = ? AND (address IS NULL OR address = '')",
        u.address,
        u.id
      );
    }
  }
}

export async function seedVivfOrganization(db: DbAdapter, uploadsDir: string): Promise<void> {
  const existing = await db.get('SELECT id FROM organizations WHERE id = ?', VIVF_ORG_ID);
  if (existing) return;

  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO organizations (id, slug, name, org_number, org_type, description, created_at)
     VALUES (?, 'vivf', ?, ?, 'samfallighet', ?, ?)`,
    VIVF_ORG_ID,
    'Västra Ingarö Vägförening',
    '717904-1234',
    'Vägföreningen ansvarar för och förvaltar gemensamhetsanläggningen Brunnsnäs GA:2, omfattande Lillängsdalsvägen samt delar av Kalkarsvedsvägen och Lillängsbergsvägen.',
    now
  );

  await ensureVivfBoardUsers(db);

  await db.run(
    `INSERT INTO website_settings (
      org_id, is_published, site_title, tagline, hero_title, hero_subtitle,
      alert_enabled, alert_level, alert_title, alert_text,
      welcome_title, welcome_intro, welcome_body,
      contact_email, contact_response_note, postal_address, board_term_label,
      address_form_enabled, address_form_intro, updated_at
    ) VALUES (?, 1, ?, ?, ?, ?, 1, 'warning', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    VIVF_ORG_ID,
    'Västra Ingarö Vägförening',
    'Brunnsnäs GA:2 · Lillängsdalsvägen med omnejd',
    'Trygga och välskötta vägar på Västra Ingarö',
    'Vägföreningen förvaltar gemensamhetsanläggningen Brunnsnäs GA:2 — Lillängsdalsvägen samt delar av Kalkarsvedsvägen och Lillängsbergsvägen. Rekommenderad hastighet är 40 km/h.',
    'Vägtrummor & Vinterberedskap',
    'Håll sopkärl väl åt sidan och skotta inte ut snö på vägbanan så att plogbilen kommer fram säkert. Vid tjällossning i vår gäller 4 tons axeltrycksbegränsning.',
    'Välkomstbrev till nyinflyttade',
    'Information till dig som flyttar in till något av områdena där ni trafikerar Lillängsdalsvägen.',
    `Vägföreningen hälsar dig varmt välkommen till Brunnsnäs GA:2 och Lillängsdalsvägen med omnejd!

Vägföreningen ansvarar för, och förvaltar, gemensamhetsanläggningen Brunnsnäs GA:2 vilken omfattar Lillängsdalsvägen i sin fulla sträckning samt delar av Kalkarsvedsvägen och Lillängsbergsvägen. Vi i styrelsen gör vårt bästa för att dessa vägsträckor ska vara i så gott farbart skick som möjligt och att trafiksäkerheten hålls så hög som möjligt.

Du blir automatiskt medlem i föreningen genom din fastighet och kommer årligen få en faktura för väghållningen. Med stöd av Anläggningslagen (§48) och senaste lantmäteriförrättningen debiteras vägavgifter med hänsyn till nyttjandet av vägen.

Regler för dig som bygger om, till eller nytt:
• Infarter till fastigheter ska vara försedda, eller förses, med vägtrummor. Föreningens vägfogde stöttar gärna med information om trummans utformning och storlek.
• Diken får EJ fyllas igen.
• Föreningen har avgifter för nybyggnationer och större om- och tillbyggnader. Anmäl till vägföreningen via mail när bygget startar så att faktureringen blir så lätthanterlig som möjligt.
• Du som fastighetsägare är ansvarig för eventuella skador som åsamkas vägen i samband med t.ex. lastning och lossning av grävmaskiner eller andra tunga fordon. Kostnader för reparation bekostas av beställande fastighetsägare.

I övrigt bör följande beaktas:
• Tomtmarkeringar får ej flyttas eller plockas bort.
• Staket, häckar och slänter ska anläggas innanför tomtgränsen.
• På våren, under tjällossningen, begränsas axeltrycket till 4 ton. Skyltar sätts upp vid infarten till Lillängsdalsvägen och information publiceras här på hemsidan. Det åligger fastighetsägaren att informera entreprenörer och leverantörer om dessa begränsningar.

Kontakta gärna föreningens vägfogde eller annan person i styrelsen innan eventuellt arbete påbörjas — på så sätt minskas risken för onödiga kostnader.

Vänligen,
Styrelsen — Västra Ingarö Vägförening`,
    'info@vivf.se',
    'Bästa sättet att komma i kontakt med oss är via e-post. Mailet bör innehålla en kort beskrivning av ert ärende samt hur vi kan nå er. Vi svarar så snart vi kan, dock senast två veckor efter mottagen korrespondens.',
    'Västra Ingarö Vägförening\nc/o Claes Malmberg\nForsviksvägen 6\n134 61 Ingarö',
    'Styrelsen 2026/2027',
    'Använd formuläret nedan för att anmäla ägarbyte, adressändring eller förändring i nyttjandegrad av medlemsfastigheter i Brunnsnäs GA:2. Detta gäller om du flyttar, byter ägare eller ändrar mellan permanent- och sommarboende.',
    now
  );

  const newsItems = [
    {
      title: 'Vägarbete — Spolning av vägtrummor',
      category: 'Vägarbete',
      publishedAt: '2026-11-01',
      pinned: 1,
      summary: 'Fredagen den 6 november spolas vägtrummorna längs Lillängsdalsvägen med viss begränsad framkomlighet.',
      content:
        'Fredagen den 6 november spolas vägtrummorna längs Lillängsdalsvägen. Under arbetet kommer servicefordon att behöva stå på vägen på vissa sträckor, vilket kan medföra begränsad framkomlighet. Kör försiktigt och visa hänsyn.',
    },
    {
      title: 'Sandning av vägarna i sommarvärmen',
      category: 'Vägunderhåll',
      publishedAt: '2026-06-27',
      pinned: 0,
      summary: 'Vid stark sommarvärme kan asfalten mjukna och "blöda". Vi sandar vid behov för att skydda vägbanan.',
      content:
        'Hej alla medlemmar!\n\nNär sommarvärmen slår till ordentligt kan asfalten på våra vägar bli mjuk och "blöda" (olja tränger upp till ytan). För att skydda vägbanan och förhindra att asfalten förstörs eller fastnar på däck och skor, kommer vi att sanda vägarna vid behov.\n\nBra att veta: Sandningen sker inte på fasta tider, utan vi håller koll på väglaget och rycker ut så fort vi ser att värmen börjar påverka vägen.\n\nTack för er förståelse och fortsatt trevlig sommar!\nVänliga hälsningar, Styrelsen',
    },
    {
      title: 'Begränsat axeltryck på Lillängsdalsvägen',
      category: 'Trafik & Restriktioner',
      publishedAt: '2026-03-15',
      pinned: 0,
      summary: 'Under tjällossningen införs 4 tons axeltrycksbegränsning för att skydda vägbanan mot skador.',
      content:
        'Vintern sjunger på sista versen och tjälen håller nu på att släppa under Lillängsdalsvägen. För att skydda vägbanan mot skador under tjällossningen inför vi restriktioner.\n\n• Begränsning: Max 4 tons axeltryck.\n• Varaktighet: Tills vägen har torkat upp ordentligt (vi skyltar om när restriktionen hävs).\n\nVi ber alla trafikanter och fastighetsägare med pågående leveranser att respektera detta för att skona vägen och undvika onödiga kostnader. Observera att polisen kan utfärda höga böter vid överträdelser av viktbegränsningar.',
    },
    {
      title: 'Justering av farthinder i Lillängsdal',
      category: 'Vägunderhåll',
      publishedAt: '2025-10-28',
      pinned: 0,
      summary: 'Entreprenören har sänkt höjden på farthindren med ca 5 cm efter medlemsåterkoppling.',
      content:
        'Farthindren inom Lillängsdal har sedan ombyggnationen upplevts som alltför höga av många boende och besökare. Efter återkoppling från medlemmar har entreprenören nu genomfört åtgärder där asfalten i mitten av samtliga farthinder har tagits bort och höjden har sänkts med cirka 5 cm.\n\nYtterligare justeringar av slitbanor genomförs under våren för att skapa ett jämnt underlag utan att tumma på trafiksäkerheten.',
    },
    {
      title: 'Vi behöver din aktuella e-postadress',
      category: 'Medlemsinfo',
      publishedAt: '2025-05-12',
      pinned: 0,
      summary: 'Hjälp oss kommunicera snabbare och mer hållbart genom att registrera din e-post hos föreningen.',
      content:
        'Då vi alltmer går över till digital kommunikation med våra medlemmar vill vi gärna uppdatera våra kontaktuppgifter med din e-postadress om du inte redan lämnat den. Maila gärna till info@vivf.se eller använd formuläret under "Ändra adress & ägarbyte".',
    },
  ];

  for (const n of newsItems) {
    await db.run(
      `INSERT INTO website_news (id, org_id, title, category, summary, content, published_at, is_pinned, is_published, author_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'Styrelsen', ?)`,
      crypto.randomUUID(),
      VIVF_ORG_ID,
      n.title,
      n.category,
      n.summary,
      n.content,
      n.publishedAt,
      n.pinned,
      now
    );
  }

  const faqs = [
    {
      cat: 'Trafik & Hastighet',
      q: 'Vad gäller för hastighet på vägen?',
      a: 'Utifrån Trafikverkets regler gäller 70 km/h på vår väg. Vi har ansökt om sänkning men fått avslag eftersom vägen ligger utanför tätbebyggt område fram till Lillängsdal (där 30 km/h gäller). Tillsammans med våra medlemmar har vi beslutat om rekommenderad hastighet 40 km/h. Kör försiktigt, visa hänsyn till gående och använd mötesplatserna.',
    },
    {
      cat: 'Trafik & Hastighet',
      q: 'Vem bestämmer hastigheten på Lillängsdalsvägen och Ingaröbron?',
      a: 'Det är Trafikverket som är juridiskt ansvarig för hastighetsgränsen. Västra Ingarö Vägförening har satt upp de blå rekommenderade 40 km/h-skyltarna och sköter underhållet av skyltarna, men kan inte ändra den juridiska hastighetsbegränsningen.',
    },
    {
      cat: 'Trafik & Hastighet',
      q: 'Vad gäller vid axeltrycksbegränsning på vägen?',
      a: 'Under tidig vår brukar vi införa en axeltrycksbegränsning på 4 ton när tjälen släpper under Lillängsdalsvägen. Begränsningen gäller normalt i 3–4 veckor tills vägen torkat upp. Överträdelse kan medföra dryga böter och indraget körkort. Kom ihåg att meddela entreprenörer och leverantörer.',
    },
    {
      cat: 'Vinter & Snöröjning',
      q: 'Får jag skotta ut snö på vägen från min uppfart?',
      a: 'Nej, det är förbjudet att skotta ut snö på vägen från den egna uppfarten. Upplogade vallar får man finna sig i och snön ska skottas sidledes eller in på den egna fastigheten.',
    },
    {
      cat: 'Vinter & Snöröjning',
      q: 'Får jag använda egna maskiner för att ploga vägen utanför min fastighet?',
      a: 'Nej. Arbetet som utförs på vägen omfattas av arbetarskydd och försäkringar vid olycka. Egen snöröjning på föreningens väg sätter försäkringsskyddet ur spel.',
    },
    {
      cat: 'Vinter & Snöröjning',
      q: 'Hur ska jag ställa mitt sopkärl på vintern?',
      a: 'Sopkärl bör stå väl åt sidan på vintern för snöröjningens skull. Sopbilen når ca 2 meter ut med armen som plockar upp kärlet.',
    },
    {
      cat: 'Fastighet & Bygge',
      q: 'Hur gör jag om jag behöver bygga om eller anlägga en ny utfart mot vägen?',
      a: 'Kontakta styrelsen så snart som möjligt för att tillsammans hitta en bra lösning (t.ex. korrekt vägtrumma). Kostnaden står fastighetsägaren för; styrelsen har en konsulterande roll.',
    },
    {
      cat: 'Fastighet & Bygge',
      q: 'Det rinner vatten från min uppfart ut på vägen — är det ett problem?',
      a: 'Ja, vattnet ska ledas av uppfarten så att det rinner ut i därför avsedda diken och inte skadar vägbanan. Konsultera gärna styrelsen och vägfogden innan åtgärd utförs.',
    },
    {
      cat: 'Fastighet & Bygge',
      q: 'Jag ska bygga nytt — behöver jag betala något till VIVF för detta?',
      a: 'Ja. På årsstämman 2015-06-04 beslöts om nybyggnadsavgifter för den ökade belastning som ett större bygge innebär för vägen. Se dokumentet "Nybyggnadsavgifter" under Dokument & Årsarkiv och anmäl byggstart till info@vivf.se.',
    },
    {
      cat: 'Medlemskap & Avgifter',
      q: 'Vad behöver jag tänka på om jag flyttar permanent till mitt sommarställe?',
      a: 'Du behöver meddela styrelsen om förändrat boende/nyttjandegrad eftersom det påverkar andelstalet och avgiften till föreningen. Använd formuläret under "Ändra adress & ägarbyte".',
    },
    {
      cat: 'Medlemskap & Avgifter',
      q: 'Jag har sålt min fastighet — vad gäller för avgiften och medlemskapet?',
      a: 'Medlemskapet är knutet till fastigheten och övergår automatiskt vid tillträde, men den nya ägaren måste anmälas via vårt formulär. Verksamhetsåret löper 1 maj – 30 april och fakturan skickas till den som ägde fastigheten den 1 maj. Reglering mellan köpare och säljare görs lämpligen via mäklarens likvidavräkning.',
    },
    {
      cat: 'Årsstämma',
      q: 'Hur lämnar jag in en motion?',
      a: 'Sista datum framgår av stadgarna. Behandla ett ämne per motion, skriv tydlig rubrik, beskriv bakgrunden och formulera en konkret "att-sats" ("Jag föreslår att..."). Skicka motionen via e-post till info@vivf.se.',
    },
    {
      cat: 'Årsstämma',
      q: 'Hur utformar jag en fullmakt till årsmötet?',
      a: 'Om du inte kan närvara på årsstämman kan du ge fullmakt till någon du har förtroende för. Fullmakten bör ange fullmaktsgivare, fullmaktstagare, vad fullmakten omfattar, giltighetstid samt datum och underskrift.',
    },
  ];

  for (let idx = 0; idx < faqs.length; idx++) {
    const f = faqs[idx];
    await db.run(
      `INSERT INTO website_faqs (id, org_id, sort_order, category, question, answer, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      VIVF_ORG_ID,
      idx + 1,
      f.cat,
      f.q,
      f.a,
      now
    );
  }

  const contacts = [
    { role: 'Ordförande', name: 'Håkan Jonsson', phone: '070-531 90 02', email: 'info@vivf.se', addr: 'Lillängsdalsvägen 105, 134 61 Ingarö' },
    { role: 'Vice ordförande', name: 'Christoffer Lindquist', phone: '', email: '', addr: 'Ringstensuddevägen 2, 134 61 Ingarö' },
    { role: 'Vägfogde', name: 'Claes Malmberg', phone: '', email: '', addr: 'Forsviksvägen 6, 134 61 Ingarö' },
    { role: 'Styrelseledamot', name: 'Ekaterina Fasth', phone: '', email: '', addr: '' },
    { role: 'Styrelseledamot', name: 'Ita Grossmann', phone: '', email: '', addr: '' },
    { role: 'Suppleanter', name: 'Felicia Hellmann & Rikard Lekting', phone: '', email: '', addr: '' },
    { role: 'Revisorer', name: 'Jan Tillberg & Mats Igelström', phone: '', email: '', addr: '' },
    { role: 'Revisorssuppleant', name: 'Malin Öberg', phone: '', email: '', addr: '' },
    { role: 'Valberedning', name: 'Fredrik Örnstedt', phone: '', email: '', addr: '' },
  ];

  for (let idx = 0; idx < contacts.length; idx++) {
    const c = contacts[idx];
    await db.run(
      `INSERT INTO website_board_contacts (id, org_id, sort_order, role_title, name, phone, email, address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      VIVF_ORG_ID,
      idx + 1,
      c.role,
      c.name,
      c.phone || null,
      c.email || null,
      c.addr || null
    );
  }

  const orgUploadDir = path.join(uploadsDir, VIVF_ORG_ID);
  fs.mkdirSync(orgUploadDir, { recursive: true });
  const stadgarFile = 'vivf_stadgar.txt';
  const stadgarContent =
    'STADGAR FÖR VÄSTRA INGARÖ VÄGFÖRENING (Brunnsnäs GA:2)\nAntagna på årsstämma 2015-06-04.\n\n§ 1 Firma och ändamål\nFöreningens firma är Västra Ingarö Vägförening. Föreningen förvaltar gemensamhetsanläggningen Brunnsnäs GA:2.\n\n§ 2 Verksamhetsår\nFöreningens räkenskaps- och verksamhetsår löper från 1 maj till 30 april.\n';
  fs.writeFileSync(path.join(orgUploadDir, stadgarFile), stadgarContent, 'utf8');

  const stadgarDocId = 'vivf-doc-stadgar';
  await db.run(
    `INSERT INTO documents (
      id, org_id, folder, title, description, file_name, stored_name, mime_type, file_size, access_level, uploaded_by, created_at
    ) VALUES (?, ?, 'Stadgar', ?, ?, 'Stadgar_VIVF.txt', ?, 'text/plain; charset=utf-8', ?, 'all', 'vivf-user-admin', ?)`,
    stadgarDocId,
    VIVF_ORG_ID,
    'Föreningens stadgar (VIVF)',
    'Gällande stadgar för Västra Ingarö Vägförening.',
    stadgarFile,
    Buffer.byteLength(stadgarContent, 'utf8'),
    now
  );

  const archiveLinks = [
    { section: 'stadgar', year: null, title: 'Föreningens stadgar (PDF)', desc: 'Gällande stadgar antagna på årsstämman.', url: 'https://www.vivf.se/wp-content/uploads/2023/05/Stadgar-VIV-20150604-1.pdf', docId: stadgarDocId },
    { section: 'stadgar', year: null, title: 'Nybyggnadsavgifter (beslutade 2026)', desc: 'Riktlinjer och avgifter vid ny-, om- och tillbyggnation.', url: 'https://www.vivf.se/wp-content/uploads/2026/08/Nybyggnadsavgifter_2026_beslutade.pdf', docId: null },
    { section: 'stadgar', year: null, title: 'Artikel om slitageersättningar (REV Bulletinen)', desc: 'Information från Riksförbundet Enskilda Vägar om slitageersättning.', url: 'https://vivf.se/Dokument/slitage.pdf', docId: null },
    { section: 'arsarkiv', year: '2026', title: 'Kallelse till årsstämma 2026', desc: 'Kallelse och dagordning för 2026 års stämma.', url: 'https://www.vivf.se/?page_id=744', docId: null },
    { section: 'arsarkiv', year: '2026', title: 'Verksamhetsberättelse 2025/2026', desc: 'Styrelsens redogörelse för verksamhetsåret.', url: 'https://www.vivf.se/?page_id=744', docId: null },
    { section: 'arsarkiv', year: '2026', title: 'Årsbokslut 2025/2026', desc: 'Resultat- och balansräkning.', url: 'https://www.vivf.se/?page_id=744', docId: null },
    { section: 'arsarkiv', year: '2026', title: 'Protokoll Årsstämma 2026', desc: 'Justerat stämmoprotokoll.', url: 'https://www.vivf.se/?page_id=744', docId: null },
    { section: 'arsarkiv', year: '2025', title: 'Protokoll Årsstämma 2025', desc: 'Justerat protokoll från årsstämman 2025.', url: 'https://www.vivf.se/?page_id=667', docId: null },
    { section: 'arsarkiv', year: '2025', title: 'Kallelse till stämma 2025', desc: 'Kallelse och dagordning.', url: 'https://www.vivf.se/?page_id=667', docId: null },
    { section: 'arsarkiv', year: '2025', title: 'Årsbokslut & Motion VIVF 2025', desc: 'Ekonomisk redovisning samt inkommen motion.', url: 'https://www.vivf.se/?page_id=667', docId: null },
    { section: 'arsarkiv', year: '2024', title: 'Protokoll Årsstämma 2024', desc: 'Stämmoprotokoll 2024.', url: 'https://www.vivf.se/?page_id=558', docId: null },
    { section: 'arsarkiv', year: '2024', title: 'Kallelse, Årsbokslut & Motion (16 april 2024)', desc: 'Samtliga stämmohandlingar 2024.', url: 'https://www.vivf.se/?page_id=558', docId: null },
    { section: 'arsarkiv', year: '2023', title: 'Verksamhetsberättelse & Budget 2023–2024', desc: 'Kallelse, budget och verksamhetsberättelse.', url: 'https://www.vivf.se/?page_id=478', docId: null },
    { section: 'arsarkiv', year: '2022', title: 'Protokoll, Verksamhetsberättelse & Motioner 2022', desc: 'Bl.a. beslut om parkeringsövervakning och farthinder.', url: 'https://www.vivf.se/?page_id=420', docId: null },
  ];

  for (let idx = 0; idx < archiveLinks.length; idx++) {
    const l = archiveLinks[idx];
    await db.run(
      `INSERT INTO website_archive_links (id, org_id, section, year, title, description, url, document_id, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      VIVF_ORG_ID,
      l.section,
      l.year,
      l.title,
      l.desc,
      l.url,
      l.docId,
      idx + 1,
      now
    );
  }

  await db.run(
    `INSERT INTO website_submissions (
      id, org_id, effective_date, property_designation, property_address, case_type,
      current_owner_name, current_owner_phone, current_owner_email,
      new_owner_name, new_owner_phone, new_owner_email,
      street_address, postal_address, occupancy_level, message, status, internal_notes, created_at
    ) VALUES (?, ?, '2026-12-01', 'Brunnsnäs 1:42', 'Lillängsdalsvägen 48', 'Inflyttning',
      'Anders Ek', '070-112 23 34', 'anders.ek@example.se',
      'Maja & Johan Sjö', '073-554 19 82', 'maja.sjo@example.se',
      'Lillängsdalsvägen 48', '134 61 Ingarö', 'Permanentboende',
      'Hej! Vi tillträdde fastigheten 1 december och bor här permanent framöver. Önskar gärna få fakturor via e-post.',
      'nytt', '', ?)`,
    crypto.randomUUID(),
    VIVF_ORG_ID,
    now
  );

  const vivfMeetingId = 'vivf-meeting-1';
  await db.run(
    `INSERT INTO meetings (
      id, org_id, title, meeting_type, meeting_number, date, start_time, end_time,
      location, status, notice_text, chair_user_id, secretary_user_id, adjuster_user_id,
      minutes_status, created_by, created_at, updated_at
    ) VALUES (?, ?, 'Styrelsemöte VIVF — Vinterväghållning & Vårens axeltryck', 'ordinarie', '2026-06',
      '2026-12-18', '18:30', '20:30', 'Ingarö / Digitalt', 'planerat',
      'Genomgång av snöröjning, spolning av vägtrummor samt inkomna ägarbyten.',
      'vivf-user-admin', 'vivf-user-fogde', 'vivf-user-ledamot-1', 'utkast', 'vivf-user-admin', ?, ?)`,
    vivfMeetingId,
    VIVF_ORG_ID,
    now,
    now
  );

  const sampleAgenda: Array<[string, string, string, number, string]> = [
    ['Mötets öppnande & val av justerare', 'formalitet', 'Håkan Jonsson', 5, 'Fastställande av dagordning.'],
    ['Status vägtrummor & vinterberedskap', 'information', 'Claes Malmberg', 20, 'Rapport från höstens spolning av vägtrummor längs Lillängsdalsvägen.'],
    ['Inkomna ägarbyten & nyttjandegrad', 'beslut', 'Claes Malmberg', 15, 'Genomgång av anmälningar från hemsidans formulär.'],
    ['Planering inför årsstämman 2027', 'diskussion', 'Håkan Jonsson', 25, 'Tidsplan för budget, kallelse och motioner.'],
  ];

  for (let idx = 0; idx < sampleAgenda.length; idx++) {
    const row = sampleAgenda[idx];
    await db.run(
      `INSERT INTO agenda_items (id, meeting_id, sort_order, title, item_type, presenter, duration_minutes, description, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      vivfMeetingId,
      idx + 1,
      row[0],
      row[1],
      row[2],
      row[3],
      row[4],
      now
    );
  }
}

export async function seedVivfImages(db: DbAdapter, uploadsDir: string): Promise<void> {
  const org = await db.get('SELECT id FROM organizations WHERE id = ?', VIVF_ORG_ID);
  if (!org) return;

  const mediaDir = path.join(uploadsDir, VIVF_ORG_ID, 'media');
  if (!fs.existsSync(mediaDir)) return;

  const countRow = await db.get<{ c: number }>(
    'SELECT COUNT(*) AS c FROM website_media WHERE org_id = ?',
    VIVF_ORG_ID
  );
  const existingMediaCount = countRow?.c ?? 0;

  const baseUrl = '/api/public/sites/vivf/media';
  const catalog = [
    { file: 'hero-road.jpg', title: 'Lillängsdalsvägen (Startsida / Hero)', mime: 'image/jpeg' },
    { file: 'ingaro-road.jpg', title: 'Västra Ingarö vägvy 1', mime: 'image/jpeg' },
    { file: 'ingaro-road-2.jpg', title: 'Västra Ingarö vägvy 2 (Kontakt)', mime: 'image/jpeg' },
    { file: 'docs-gavel.jpg', title: 'Ordförandeklubba (Dokument & Årsstämma)', mime: 'image/jpeg' },
    { file: 'welcome-lake.jpg', title: 'Skärgård & sjövy (Välkomstbrev)', mime: 'image/jpeg' },
    { file: 'address-mailbox.jpg', title: 'Brevlådor (Adressändring & Medlemsinfo)', mime: 'image/jpeg' },
    { file: 'faq-road.jpg', title: 'Vägskylt & väg (Vanliga frågor / FAQ)', mime: 'image/jpeg' },
    { file: 'news-vagtrumma.png', title: 'Spolning av vägtrummor', mime: 'image/png' },
    { file: 'news-sandning.png', title: 'Sandning av väg i sommarvärmen', mime: 'image/png' },
    { file: 'news-axeltryck.png', title: 'Skylt 40 km/h & axeltrycksbegränsning', mime: 'image/png' },
    { file: 'news-farthinder.png', title: 'Justering av farthinder i Lillängsdal', mime: 'image/png' },
  ];

  if (existingMediaCount === 0) {
    const now = new Date().toISOString();
    for (const item of catalog) {
      const fullPath = path.join(mediaDir, item.file);
      if (!fs.existsSync(fullPath)) continue;
      const stat = fs.statSync(fullPath);
      await db.run(
        `INSERT INTO website_media (id, org_id, title, file_name, stored_name, mime_type, file_size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        VIVF_ORG_ID,
        item.title,
        item.file,
        item.file,
        item.mime,
        stat.size,
        now
      );
    }
  }

  const ws = await db.get<{ hero_image_url: string | null }>(
    'SELECT hero_image_url FROM website_settings WHERE org_id = ?',
    VIVF_ORG_ID
  );

  if (ws && !ws.hero_image_url) {
    await db.run(
      `UPDATE website_settings
       SET hero_image_url = ?,
           documents_image_url = ?,
           welcome_image_url = ?,
           address_image_url = ?,
           faq_image_url = ?,
           contact_image_url = ?
       WHERE org_id = ?`,
      `${baseUrl}/hero-road.jpg`,
      `${baseUrl}/docs-gavel.jpg`,
      `${baseUrl}/welcome-lake.jpg`,
      `${baseUrl}/address-mailbox.jpg`,
      `${baseUrl}/faq-road.jpg`,
      `${baseUrl}/ingaro-road-2.jpg`,
      VIVF_ORG_ID
    );
  }

  const newsImageMap: Array<[string, string]> = [
    ['vägtrummor', `${baseUrl}/news-vagtrumma.png`],
    ['Sandning', `${baseUrl}/news-sandning.png`],
    ['axeltryck', `${baseUrl}/news-axeltryck.png`],
    ['farthinder', `${baseUrl}/news-farthinder.png`],
    ['e-postadress', `${baseUrl}/address-mailbox.jpg`],
  ];

  for (const [needle, imgUrl] of newsImageMap) {
    await db.run(
      `UPDATE website_news
       SET image_url = ?
       WHERE org_id = ? AND (image_url IS NULL OR image_url = '') AND title LIKE ?`,
      imgUrl,
      VIVF_ORG_ID,
      `%${needle}%`
    );
  }
}
