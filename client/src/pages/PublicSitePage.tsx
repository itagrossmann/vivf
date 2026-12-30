import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  HelpCircle,
  Home,
  Info,
  Lock,
  Mail,
  MapPin,
  Menu,
  Newspaper,
  Phone,
  Pin,
  Search,
  Send,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatFileSize } from '../api';
import { useAuth } from '../context/AuthContext';
import type {
  WebsiteArchiveLink,
  WebsiteBoardContact,
  WebsiteFaqItem,
  WebsiteNewsItem,
  WebsiteSettings,
} from '../types';

interface PublicSitePayload {
  organization: {
    id: string;
    slug: string;
    name: string;
    org_number: string | null;
    org_type: string;
    description: string | null;
  };
  settings: WebsiteSettings;
  news: WebsiteNewsItem[];
  faqs: WebsiteFaqItem[];
  boardContacts: WebsiteBoardContact[];
  archiveLinks: WebsiteArchiveLink[];
  publicDocuments: Array<{
    id: string;
    folder: string;
    title: string;
    description: string | null;
    file_name: string;
    file_size: number;
    created_at: string;
  }>;
}

type SiteSection = 'hem' | 'dokument' | 'valkomstbrev' | 'adress' | 'faq' | 'kontakt';

export const PublicSitePage: React.FC = () => {
  const slug = 'vivf';
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, hasPermission } = useAuth();

  const initialSection = (searchParams.get('sida') as SiteSection) || 'hem';
  const [section, setSection] = useState<SiteSection>(initialSection);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [site, setSite] = useState<PublicSitePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // News state
  const [newsSearch, setNewsSearch] = useState('');
  const [newsCategory, setNewsCategory] = useState('Aktuellt');
  const [expandedNewsId, setExpandedNewsId] = useState<string | null>(null);

  // Archive year tab
  const [selectedYear, setSelectedYear] = useState<string>('');

  // FAQ state
  const [faqSearch, setFaqSearch] = useState('');
  const [faqCategory, setFaqCategory] = useState('Alla');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Address / ownership change form
  const [formState, setFormState] = useState({
    effectiveDate: new Date().toISOString().slice(0, 10),
    propertyDesignation: '',
    propertyAddress: '',
    caseType: 'Ägarbyte',
    currentOwnerFirstName: '',
    currentOwnerLastName: '',
    currentOwnerPhone: '',
    currentOwnerEmail: '',
    newOwnerFirstName: '',
    newOwnerLastName: '',
    newOwnerPhone: '',
    newOwnerEmail: '',
    streetAddress: '',
    postalCode: '',
    city: '',
    newOwnerOther: '',
    occupancyLevel: 'Permanentboende',
    message: '',
  });
  const [submittingForm, setSubmittingForm] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  // Question to the association form
  const [questionForm, setQuestionForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    subject: '',
    question: '',
  });
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [questionSuccess, setQuestionSuccess] = useState<string | null>(null);
  const [questionError, setQuestionError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiRequest<PublicSitePayload>(`/api/public/sites/${slug}`)
      .then((data) => {
        setSite(data);
        const years = Array.from(
          new Set(
            data.archiveLinks
              .filter((l) => l.section === 'arsarkiv' && l.year)
              .map((l) => l.year as string)
          )
        ).sort((a, b) => b.localeCompare(a));
        if (years.length > 0) setSelectedYear(years[0]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Sidan kunde inte laddas.'))
      .finally(() => setLoading(false));
  }, [slug]);

  const navigateSection = (next: SiteSection) => {
    setSection(next);
    setMobileMenu(false);
    if (next === 'hem') {
      searchParams.delete('sida');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ sida: next }, { replace: true });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const archiveYears = useMemo(() => {
    if (!site) return [];
    return Array.from(
      new Set(
        site.archiveLinks
          .filter((l) => l.section === 'arsarkiv' && l.year)
          .map((l) => l.year as string)
      )
    ).sort((a, b) => b.localeCompare(a));
  }, [site]);

  const newsCategories = useMemo(() => {
    if (!site) return ['Aktuellt', 'Alla'];
    const dynamic = Array.from(new Set(site.news.map((n) => n.category))).filter(
      (c) => c !== 'Aktuellt' && c !== 'Alla'
    );
    return ['Aktuellt', 'Alla', ...dynamic];
  }, [site]);

  const faqCategories = useMemo(() => {
    if (!site) return ['Alla'];
    return ['Alla', ...Array.from(new Set(site.faqs.map((f) => f.category)))];
  }, [site]);

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess(null);
    setSubmittingForm(true);
    try {
      const isOwnershipChange = formState.caseType === 'Ägarbyte';
      const currentOwnerName = isOwnershipChange
        ? `${formState.currentOwnerFirstName} ${formState.currentOwnerLastName}`.trim()
        : `${formState.newOwnerFirstName} ${formState.newOwnerLastName}`.trim();
      const newOwnerName = isOwnershipChange
        ? `${formState.newOwnerFirstName} ${formState.newOwnerLastName}`.trim()
        : '';
      const postalAddress = `${formState.postalCode} ${formState.city}`.trim();
      const combinedMessage = [
        formState.newOwnerOther.trim()
          ? `Övrigt (${isOwnershipChange ? 'ny ägare' : 'uppgifter'}): ${formState.newOwnerOther.trim()}`
          : '',
        formState.message.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');
      const res = await apiRequest<{ id: string; message: string }>(
        `/api/public/sites/${slug}/submissions`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...formState,
            currentOwnerName,
            currentOwnerPhone: isOwnershipChange
              ? formState.currentOwnerPhone
              : formState.newOwnerPhone,
            currentOwnerEmail: isOwnershipChange
              ? formState.currentOwnerEmail
              : formState.newOwnerEmail,
            newOwnerName,
            newOwnerPhone: isOwnershipChange ? formState.newOwnerPhone : '',
            newOwnerEmail: isOwnershipChange ? formState.newOwnerEmail : '',
            postalAddress,
            message: combinedMessage,
          }),
        }
      );
      setFormSuccess(res.message);
      setFormState({
        effectiveDate: new Date().toISOString().slice(0, 10),
        propertyDesignation: '',
        propertyAddress: '',
        caseType: 'Ägarbyte',
        currentOwnerFirstName: '',
        currentOwnerLastName: '',
        currentOwnerPhone: '',
        currentOwnerEmail: '',
        newOwnerFirstName: '',
        newOwnerLastName: '',
        newOwnerPhone: '',
        newOwnerEmail: '',
        streetAddress: '',
        postalCode: '',
        city: '',
        newOwnerOther: '',
        occupancyLevel: 'Permanentboende',
        message: '',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Kunde inte skicka in formuläret.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuestionError('');
    setQuestionSuccess(null);
    setSubmittingQuestion(true);
    try {
      const res = await apiRequest<{ id: string; message: string }>(
        `/api/public/sites/${slug}/questions`,
        {
          method: 'POST',
          body: JSON.stringify(questionForm),
        }
      );
      setQuestionSuccess(res.message);
      setQuestionForm({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        subject: '',
        question: '',
      });
    } catch (err) {
      setQuestionError(err instanceof Error ? err.message : 'Kunde inte skicka frågan.');
    } finally {
      setSubmittingQuestion(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center text-sm text-slate-500">
        Laddar föreningens hemsida...
      </div>
    );
  }

  if (error || !site) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md text-center space-y-3 shadow-xs">
          <h1 className="font-display font-bold text-xl text-slate-900">
            Hemsidan är tillfälligt otillgänglig
          </h1>
          <p className="text-sm text-slate-600">{error}</p>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D2C2B] hover:underline"
          >
            Inloggning Digitalt Styrelserum
          </Link>
        </div>
      </div>
    );
  }

  const { organization, settings, news, faqs, boardContacts, archiveLinks, publicDocuments } = site;
  const isBoardEditor = user && user.orgId === organization.id && hasPermission('website:manage');

  const navLinks: Array<{ id: SiteSection; label: string; icon: React.FC<{ className?: string }> }> =
    [
      { id: 'hem', label: 'Hem & Nyheter', icon: Home },
      { id: 'dokument', label: 'Dokument & Årsarkiv', icon: FolderArchive },
      ...(settings.address_form_enabled
        ? [{ id: 'adress' as const, label: 'Ändra uppgifter', icon: UserCheck }]
        : []),
      { id: 'faq', label: 'FAQ', icon: HelpCircle },
      { id: 'kontakt', label: 'Kontakt', icon: Mail },
    ];

  const filteredNews = (() => {
    const query = newsSearch.trim().toLowerCase();
    if (newsCategory === 'Aktuellt' && !query) {
      return [...news]
        .sort((a, b) => b.published_at.localeCompare(a.published_at))
        .slice(0, 2);
    }
    return news.filter((n) => {
      if (newsCategory !== 'Alla' && newsCategory !== 'Aktuellt' && n.category !== newsCategory) {
        return false;
      }
      if (query) {
        return (
          n.title.toLowerCase().includes(query) ||
          (n.summary || '').toLowerCase().includes(query) ||
          n.content.toLowerCase().includes(query)
        );
      }
      return true;
    });
  })();

  const filteredFaqs = faqs.filter((f) => {
    if (faqCategory !== 'Alla' && f.category !== faqCategory) return false;
    if (faqSearch.trim()) {
      const q = faqSearch.toLowerCase();
      return f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q);
    }
    return true;
  });

  const stadgarLinks = archiveLinks.filter((l) => l.section === 'stadgar');
  const yearLinks = archiveLinks.filter((l) => l.section === 'arsarkiv' && l.year === selectedYear);

  const resolveLinkHref = (link: WebsiteArchiveLink): string | null => {
    if (link.document_id) {
      return `/api/public/sites/${organization.slug}/documents/${link.document_id}/download`;
    }
    return link.url || null;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-[#182220]">
      {/* Board editor top bar if logged in as board member of this org */}
      {isBoardEditor && (
        <div className="bg-[#09201F] text-emerald-100 text-xs px-4 py-2 flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2">
            <Settings className="h-3.5 w-3.5 text-emerald-400" />
            Du är inloggad som styrelsemedlem i <strong>{organization.name}</strong>.
          </span>
          <Link
            to="/app/website"
            className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-white underline-offset-2 hover:underline"
          >
            Redigera hemsidan i Digitalt Styrelserum <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between md:justify-center gap-4">
          {/* Mobile menu button */}
          <button
            onClick={() => setMobileMenu((v) => !v)}
            className="md:hidden inline-flex items-center gap-2 px-2.5 py-2 -ml-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Meny"
          >
            {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            <span>Meny</span>
          </button>

          {/* Desktop Centered Single-Row Nav */}
          <nav className="hidden md:flex items-center justify-center gap-2 overflow-x-auto">
            {navLinks.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateSection(item.id)}
                  className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${active
                    ? 'bg-[#0D2C2B]/8 text-[#0D2C2B] font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenu && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1 shadow-lg">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${active ? 'bg-[#0D2C2B] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
            <Link
              to={isBoardEditor ? '/app/website' : '/login'}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-emerald-900 bg-emerald-50 mt-2"
            >
              <Lock className="h-4 w-4" />
              {isBoardEditor ? 'Öppna CMS i Digitalt Styrelserum' : 'Logga in i styrelseportalen'}
            </Link>
          </div>
        )}
      </header>

      {/* ==================== SECTION 1: HEM & NYHETER ==================== */}
      {section === 'hem' && (
        <main className="flex-1">
          {/* Modern Nordic Hero with optional authentic photo */}
          <section className="relative overflow-hidden bg-[#0D2C2B] text-white">
            {settings.hero_image_url ? (
              <>
                <img
                  src={settings.hero_image_url}
                  alt={settings.site_title}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09201F]/92 via-[#0D2C2B]/78 to-[#0D2C2B]/45" />
              </>
            ) : (
              <div
                className="absolute inset-0 opacity-25 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 80% 20%, #34d399 0%, transparent 45%), radial-gradient(circle at 15% 85%, #0f766e 0%, transparent 45%)',
                }}
              />
            )}
            <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
              <div className="max-w-3xl">
                {settings.tagline && (
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-emerald-200 text-xs font-semibold tracking-wide mb-5">
                    <MapPin className="h-3.5 w-3.5" />
                    {settings.tagline}
                  </div>
                )}
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1]">
                  {settings.hero_title || settings.site_title}
                </h1>
                {settings.hero_subtitle && (
                  <p className="mt-5 text-base sm:text-lg text-emerald-100/85 leading-relaxed max-w-2xl">
                    {settings.hero_subtitle}
                  </p>
                )}

                <div className="mt-8 flex flex-wrap gap-3">
                  {settings.address_form_enabled === 1 && (
                    <button
                      onClick={() => navigateSection('adress')}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-400 text-[#0D2C2B] font-bold text-sm hover:bg-emerald-300 transition-colors cursor-pointer shadow-sm"
                    >
                      Anmäl ägarbyte / adressändring
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => navigateSection('dokument')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/12 hover:bg-white/18 border border-white/20 text-white font-semibold text-sm transition-colors cursor-pointer"
                  >
                    <FolderArchive className="h-4 w-4" />
                    Dokument & Årsarkiv
                  </button>
                  <button
                    onClick={() => navigateSection('faq')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-emerald-100 font-semibold text-sm transition-colors cursor-pointer"
                  >
                    <HelpCircle className="h-4 w-4" />
                    Vanliga frågor (FAQ)
                  </button>
                </div>
              </div>
            </div>
          </section>

          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
            {/* Active Status / Driftmeddelande Banner */}
            {settings.alert_enabled === 1 && (settings.alert_title || settings.alert_text) && (
              <div
                className={`rounded-2xl border p-5 flex items-start gap-4 shadow-xs ${settings.alert_level === 'urgent'
                  ? 'bg-red-50 border-red-200 text-red-950'
                  : settings.alert_level === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-sky-50 border-sky-200 text-sky-950'
                  }`}
              >
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${settings.alert_level === 'urgent'
                    ? 'bg-red-100 text-red-700'
                    : settings.alert_level === 'warning'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-sky-100 text-sky-700'
                    }`}
                >
                  {settings.alert_level === 'info' ? (
                    <Info className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  {settings.alert_title && (
                    <h2 className="font-display font-bold text-base">{settings.alert_title}</h2>
                  )}
                  {settings.alert_text && (
                    <p className="text-sm mt-1 leading-relaxed opacity-90">{settings.alert_text}</p>
                  )}
                </div>
              </div>
            )}

            {/* Quick Service Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  id: 'valkomstbrev' as const,
                  icon: BookOpen,
                  title: 'Nyinflyttad?',
                  desc: 'Läs vårt välkomstbrev med viktiga regler för väg, bygge & diken.',
                },
                {
                  id: 'adress' as const,
                  icon: UserCheck,
                  title: 'Ändra adress & ägarbyte',
                  desc: 'Anmäl ägarbyte, ny kontaktadress eller ändrad nyttjandegrad.',
                },
                {
                  id: 'dokument' as const,
                  icon: FolderArchive,
                  title: 'Stadgar & Årsstämmor',
                  desc: 'Hämta stadgar, nybyggnadsavgifter, budget och stämmoprotokoll.',
                },
                {
                  id: 'faq' as const,
                  icon: HelpCircle,
                  title: 'Vanliga frågor (FAQ)',
                  desc: 'Svar om hastighet, snöröjning, sopkärl, axeltryck och motioner.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    onClick={() => navigateSection(card.id)}
                    className="text-left bg-white rounded-2xl border border-slate-200/90 p-5 hover:border-emerald-400 hover:shadow-md transition-all cursor-pointer group"
                  >
                    <div className="h-10 w-10 rounded-xl bg-emerald-900/8 text-[#0D2C2B] flex items-center justify-center mb-3.5 group-hover:bg-[#0D2C2B] group-hover:text-emerald-300 transition-colors">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="font-display font-bold text-sm text-slate-900 flex items-center justify-between">
                      {card.title}
                      <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-emerald-700 transition-colors" />
                    </h3>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Aktuellt */}
            <section className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="shrink-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                    <Newspaper className="h-3.5 w-3.5" />
                    Från styrelsen
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
                    Aktuellt
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {newsCategories.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setNewsCategory(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${newsCategory === cat
                          ? 'bg-[#0D2C2B] text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newsSearch}
                      onChange={(e) => setNewsSearch(e.target.value)}
                      placeholder="Sök nyheter..."
                      className="pl-9 pr-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs w-44 sm:w-48 focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20"
                    />
                  </div>
                </div>
              </div>

              {filteredNews.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  Inga nyheter publicerade som matchar filtret.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {filteredNews.map((item) => {
                    const expanded = expandedNewsId === item.id;
                    return (
                      <article
                        key={item.id}
                        className={`bg-white rounded-2xl border overflow-hidden shadow-xs flex flex-col justify-between transition-all hover:shadow-md ${item.is_pinned
                          ? 'border-emerald-300 ring-1 ring-emerald-500/15'
                          : 'border-slate-200/90'
                          }`}
                      >
                        <div>
                          {item.image_url && (
                            <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
                              <img
                                src={item.image_url}
                                alt={item.title}
                                className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                              />
                            </div>
                          )}
                          <div className="p-6 pb-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-900/8 text-emerald-900 font-semibold">
                                {item.is_pinned === 1 && <Pin className="h-3 w-3 text-emerald-700" />}
                                {item.category}
                              </span>
                              <time className="text-slate-500 font-medium">
                                {formatDateSv(item.published_at)}
                              </time>
                            </div>

                            <h3 className="font-display font-bold text-lg text-slate-900 mt-3 leading-snug">
                              {item.title}
                            </h3>

                            <p className="mt-2.5 text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
                              {expanded
                                ? item.content
                                : item.summary || `${item.content.slice(0, 190)}${item.content.length > 190 ? '…' : ''}`}
                            </p>
                          </div>
                        </div>

                        <div className="mx-6 mt-3 mb-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-slate-400">
                            Av {item.author_name || 'Styrelsen'}
                          </span>
                          <button
                            onClick={() => setExpandedNewsId(expanded ? null : item.id)}
                            className="font-semibold text-[#0D2C2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            {expanded ? 'Visa mindre' : 'Läs hela inlägget'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </main>
      )}

      {/* ==================== SECTION 2: DOKUMENT & ÅRSARKIV ==================== */}
      {section === 'dokument' && (
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
          <div className="relative overflow-hidden rounded-3xl bg-[#0D2C2B] text-white p-7 sm:p-10 shadow-sm">
            {settings.documents_image_url && (
              <>
                <img
                  src={settings.documents_image_url}
                  alt="Dokument & Årsarkiv"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09201F]/90 via-[#0D2C2B]/75 to-[#0D2C2B]/45" />
              </>
            )}
            <div className="relative max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Handlingar & Protokoll
              </p>
              <h1 className="font-display text-3xl font-bold mt-1">
                Dokument & Årsarkiv
              </h1>
              <p className="text-sm text-emerald-100/85 mt-1.5">
                Här samlar vi föreningens stadgar, riktlinjer samt kallelser, verksamhetsberättelser,
                årsbokslut, motioner och protokoll från årsstämmorna.
              </p>
            </div>
          </div>

          {/* Stadgar & Riktlinjer */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60">
              <h2 className="font-display font-bold text-base text-slate-900">
                Stadgar, avgifter & riktlinjer
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {stadgarLinks.map((link) => {
                const href = resolveLinkHref(link);
                return (
                  <div
                    key={link.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-900/8 text-emerald-800 flex items-center justify-center shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{link.title}</div>
                        {link.description && (
                          <div className="text-xs text-slate-500 mt-0.5">{link.description}</div>
                        )}
                      </div>
                    </div>
                    {href && (
                      <a
                        href={href}
                        target={link.document_id ? undefined : '_blank'}
                        rel={link.document_id ? undefined : 'noreferrer'}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold shrink-0 w-fit"
                      >
                        {link.document_id ? (
                          <>
                            <Download className="h-3.5 w-3.5" /> Ladda ner
                          </>
                        ) : (
                          <>
                            <ExternalLink className="h-3.5 w-3.5" /> Öppna dokument
                          </>
                        )}
                      </a>
                    )}
                  </div>
                );
              })}

              {/* Also list any extra public documents from Styrelserum's archive not already in Stadgar/Årsarkiv */}
              {publicDocuments
                .filter((pd) => !archiveLinks.some((al) => al.document_id === pd.id))
                .map((pd) => (
                  <div
                    key={pd.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{pd.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {pd.folder} · {pd.file_name} ({formatFileSize(pd.file_size)})
                        </div>
                      </div>
                    </div>
                    <a
                      href={`/api/public/sites/${organization.slug}/documents/${pd.id}/download`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold shrink-0 w-fit"
                    >
                      <Download className="h-3.5 w-3.5" /> Ladda ner
                    </a>
                  </div>
                ))}
            </div>
          </div>

          {/* Årsarkiv per år */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
              <h2 className="font-display font-bold text-base text-slate-900">
                Årsstämmor & Årsarkiv
              </h2>
              {archiveYears.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {archiveYears.map((yr) => (
                    <button
                      key={yr}
                      onClick={() => setSelectedYear(yr)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${selectedYear === yr
                        ? 'bg-[#0D2C2B] text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {yearLinks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Inga handlingar upplagda i årsarkivet ännu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {yearLinks.map((link) => {
                  const href = resolveLinkHref(link);
                  return (
                    <div
                      key={link.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                    >
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{link.title}</div>
                        {link.description && (
                          <div className="text-xs text-slate-500 mt-0.5">{link.description}</div>
                        )}
                      </div>
                      {href && (
                        <a
                          href={href}
                          target={link.document_id ? undefined : '_blank'}
                          rel={link.document_id ? undefined : 'noreferrer'}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-900 text-slate-700 text-xs font-semibold shrink-0 w-fit"
                        >
                          {link.document_id ? (
                            <>
                              <Download className="h-3.5 w-3.5" /> Hämta fil
                            </>
                          ) : (
                            <>
                              <ExternalLink className="h-3.5 w-3.5" /> Öppna
                            </>
                          )}
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      )}

      {/* ==================== SECTION 3: VÄLKOMSTBREV ==================== */}
      {section === 'valkomstbrev' && (
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
            {settings.welcome_image_url && (
              <div className="h-56 sm:h-72 w-full overflow-hidden bg-slate-100">
                <img
                  src={settings.welcome_image_url}
                  alt={settings.welcome_title || 'Välkomstbrev'}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-7 sm:p-10 space-y-6">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 text-xs font-semibold mb-3">
                  <BookOpen className="h-3.5 w-3.5" />
                  Nyinflyttad medlem
                </div>
                <h1 className="font-display text-3xl font-bold text-slate-900">
                  {settings.welcome_title || 'Välkomstbrev till nyinflyttade'}
                </h1>
                {settings.welcome_intro && (
                  <p className="mt-2 text-base text-slate-600">{settings.welcome_intro}</p>
                )}
              </div>

              <div className="border-t border-slate-100 pt-6 text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-wrap">
                {settings.welcome_body}
              </div>

              <div className="pt-6 border-t border-slate-100 flex flex-wrap gap-3">
                {settings.address_form_enabled === 1 && (
                  <button
                    onClick={() => navigateSection('adress')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] cursor-pointer"
                  >
                    Anmäl inflyttning & kontaktuppgifter
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => navigateSection('kontakt')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold hover:bg-slate-200 cursor-pointer"
                >
                  Kontakta styrelsen
                </button>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ==================== SECTION 4: ÄNDRA ADRESS / ÄGARBYTE ==================== */}
      {section === 'adress' && (
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#0D2C2B] text-white p-7 sm:p-9 shadow-sm">
            {settings.address_image_url && (
              <>
                <img
                  src={settings.address_image_url}
                  alt="Ändra adress och ägarbyte"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09201F]/92 via-[#0D2C2B]/80 to-[#0D2C2B]/45" />
              </>
            )}
            <div className="relative">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Medlemsservice
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
                Anmäl ägarbyte, adressändring eller boendegrad
              </h1>
              {settings.address_form_intro && (
                <p className="text-sm text-emerald-100/85 mt-2 leading-relaxed">
                  {settings.address_form_intro}
                </p>
              )}
            </div>
          </div>

          {formSuccess ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-8 text-center space-y-3">
              <CheckCircle2 className="h-12 w-12 text-emerald-700 mx-auto" />
              <h2 className="font-display font-bold text-xl text-emerald-950">
                Anmälan mottagen!
              </h2>
              <p className="text-sm text-emerald-900 max-w-md mx-auto">{formSuccess}</p>
              <button
                onClick={() => setFormSuccess(null)}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold cursor-pointer"
              >
                Skicka en ny anmälan
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleAddressSubmit}
              className="bg-white/95 backdrop-blur-sm rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-8 space-y-5"
            >
              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {formError}
                </div>
              )}

              {/* Grupp 1: Fastighet & Ärende */}
              <div className="rounded-2xl bg-slate-50/90 backdrop-blur-xs border border-slate-200/90 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-200/70 pb-3">
                  <span className="h-6 w-6 rounded-full bg-[#0D2C2B] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-800">
                    Fastighet & typ av ärende
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Typ av ärende *
                    </label>
                    <select
                      value={formState.caseType}
                      onChange={(e) => setFormState({ ...formState, caseType: e.target.value })}
                      className="w-full h-[42px] rounded-xl bg-white border border-slate-300 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                    >
                      <option value="Ägarbyte">Ägarbyte</option>
                      <option value="Uppdatera mina uppgifter">Uppdatera mina uppgifter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Datum då ändringen blir gällande *
                    </label>
                    <input
                      type="date"
                      required
                      value={formState.effectiveDate}
                      onChange={(e) =>
                        setFormState({ ...formState, effectiveDate: e.target.value })
                      }
                      className="w-full h-[42px] rounded-xl bg-white border border-slate-300 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Fastighetsbeteckning *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.propertyDesignation}
                      onChange={(e) =>
                        setFormState({ ...formState, propertyDesignation: e.target.value })
                      }
                      placeholder="t.ex. Brunnsnäs 1:42"
                      className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Fastighetens adress *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.propertyAddress}
                      onChange={(e) =>
                        setFormState({ ...formState, propertyAddress: e.target.value })
                      }
                      placeholder="t.ex. Lillängsdalsvägen 48"
                      className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                    />
                  </div>
                </div>
              </div>

              {/* Grupp 2: Nuvarande ägare (visas endast vid Ägarbyte) */}
              {formState.caseType === 'Ägarbyte' && (
                <div className="rounded-2xl bg-sky-50/60 backdrop-blur-xs border border-sky-200/80 p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-sky-200/70 pb-3">
                    <span className="h-6 w-6 rounded-full bg-sky-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider text-sky-950">
                      Nuvarande ägare
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Förnamn *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.currentOwnerFirstName}
                        onChange={(e) =>
                          setFormState({ ...formState, currentOwnerFirstName: e.target.value })
                        }
                        placeholder="Förnamn"
                        className="w-full rounded-xl bg-white border border-sky-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Efternamn *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.currentOwnerLastName}
                        onChange={(e) =>
                          setFormState({ ...formState, currentOwnerLastName: e.target.value })
                        }
                        placeholder="Efternamn"
                        className="w-full rounded-xl bg-white border border-sky-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Telefon *
                      </label>
                      <input
                        type="tel"
                        required
                        value={formState.currentOwnerPhone}
                        onChange={(e) =>
                          setFormState({ ...formState, currentOwnerPhone: e.target.value })
                        }
                        placeholder="070-123 45 67"
                        className="w-full rounded-xl bg-white border border-sky-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Privat e-post *
                      </label>
                      <input
                        type="email"
                        required
                        value={formState.currentOwnerEmail}
                        onChange={(e) =>
                          setFormState({ ...formState, currentOwnerEmail: e.target.value })
                        }
                        placeholder="namn@exempel.se"
                        className="w-full rounded-xl bg-white border border-sky-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Grupp 3 (eller 2): Ny ägare / Ägare & uppgifter */}
              <div className="rounded-2xl bg-emerald-50/60 backdrop-blur-xs border border-emerald-200/80 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-emerald-200/70 pb-3">
                  <span className="h-6 w-6 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {formState.caseType === 'Ägarbyte' ? 3 : 2}
                  </span>
                  <div>
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-950">
                      {formState.caseType === 'Ägarbyte' ? 'Ny ägare' : 'Fastighetsägare & uppgifter'}
                    </h2>
                  </div>
                </div>
                <div className="sm:max-w-xs">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nyttjandegrad *
                  </label>
                  <select
                    value={formState.occupancyLevel}
                    onChange={(e) =>
                      setFormState({ ...formState, occupancyLevel: e.target.value })
                    }
                    className="w-full h-[42px] rounded-xl bg-white border border-emerald-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  >
                    <option value="Permanentboende">Permanentboende</option>
                    <option value="Sommarboende">Sommarboende</option>
                    <option value="Obebyggt">Obebyggt</option>
                    <option value="Annan verksamhet">Annan verksamhet</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Förnamn *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.newOwnerFirstName}
                      onChange={(e) =>
                        setFormState({ ...formState, newOwnerFirstName: e.target.value })
                      }
                      placeholder="Förnamn"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Efternamn *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.newOwnerLastName}
                      onChange={(e) =>
                        setFormState({ ...formState, newOwnerLastName: e.target.value })
                      }
                      placeholder="Efternamn"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Telefon *
                    </label>
                    <input
                      type="tel"
                      required
                      value={formState.newOwnerPhone}
                      onChange={(e) =>
                        setFormState({ ...formState, newOwnerPhone: e.target.value })
                      }
                      placeholder="070-123 45 67"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Privat e-post *
                    </label>
                    <input
                      type="email"
                      required
                      value={formState.newOwnerEmail}
                      onChange={(e) =>
                        setFormState({ ...formState, newOwnerEmail: e.target.value })
                      }
                      placeholder="namn@exempel.se"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-1">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Postadress *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.streetAddress}
                      onChange={(e) =>
                        setFormState({ ...formState, streetAddress: e.target.value })
                      }
                      placeholder="t.ex. Lillängsdalsvägen 48"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Postnr *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.postalCode}
                      onChange={(e) =>
                        setFormState({ ...formState, postalCode: e.target.value })
                      }
                      placeholder="134 61"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Ort *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.city}
                      onChange={(e) =>
                        setFormState({ ...formState, city: e.target.value })
                      }
                      placeholder="Ingarö"
                      className="w-full rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Övrigt
                  </label>
                  <input
                    type="text"
                    value={formState.newOwnerOther}
                    onChange={(e) =>
                      setFormState({ ...formState, newOwnerOther: e.target.value })
                    }
                    placeholder="t.ex. medägare, c/o eller övriga uppgifter"
                    className="w-full h-[42px] rounded-xl bg-white border border-emerald-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Grupp 4 (eller 3): Meddelande till styrelsen */}
              <div className="rounded-2xl bg-slate-50/90 backdrop-blur-xs border border-slate-200/90 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-200/70 pb-3">
                  <span className="h-6 w-6 rounded-full bg-slate-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {formState.caseType === 'Ägarbyte' ? 4 : 3}
                  </span>
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-800">
                    Meddelande till styrelsen (valfritt)
                  </h2>
                </div>

                <div>
                  <textarea
                    rows={3}
                    value={formState.message}
                    onChange={(e) => setFormState({ ...formState, message: e.target.value })}
                    placeholder="Eventuella tillägg eller frågor..."
                    className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={submittingForm}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0D2C2B] text-white font-semibold text-sm hover:bg-[#144341] transition-colors disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  <Send className="h-4 w-4" />
                  {submittingForm ? 'Skickar anmälan...' : 'Skicka anmälan till styrelsen'}
                </button>
              </div>
            </form>
          )}
        </main>
      )}

      {/* ==================== SECTION 5: FAQ ==================== */}
      {section === 'faq' && (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#0D2C2B] text-white p-7 sm:p-10 shadow-sm">
            {settings.faq_image_url && (
              <>
                <img
                  src={settings.faq_image_url}
                  alt="Vanliga frågor och svar"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09201F]/90 via-[#0D2C2B]/78 to-[#0D2C2B]/45" />
              </>
            )}
            <div className="relative max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Kunskapsbank
              </p>
              <h1 className="font-display text-3xl font-bold mt-1">
                Vanliga frågor och svar
              </h1>
              <p className="text-sm text-emerald-100/85 mt-1.5">
                Hittar du inte svaret på din fråga? Kontakta oss gärna på{' '}
                {settings.contact_email ? (
                  <a
                    href={`mailto:${settings.contact_email}`}
                    className="font-semibold text-emerald-300 hover:underline"
                  >
                    {settings.contact_email}
                  </a>
                ) : (
                  'styrelsen'
                )}
                .
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {faqCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFaqCategory(cat)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${faqCategory === cat
                    ? 'bg-[#0D2C2B] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={faqSearch}
                onChange={(e) => setFaqSearch(e.target.value)}
                placeholder="Sök bland frågor och svar (t.ex. snö, hastighet, motion)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden"
                >
                  <button
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">
                        {faq.category}
                      </span>
                      <div className="font-display font-bold text-sm sm:text-base text-slate-900 mt-0.5">
                        {faq.question}
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-emerald-700' : ''
                        }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 pt-1 text-sm text-slate-600 leading-relaxed whitespace-pre-wrap border-t border-slate-100">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* CTA to ask a question directly */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display font-bold text-base text-emerald-950">
                Hittade du inte svaret på din fråga?
              </h3>
              <p className="text-sm text-emerald-900/80 mt-0.5">
                Skicka din fråga direkt till styrelsen via vårt kontaktformulär.
              </p>
            </div>
            <button
              onClick={() => navigateSection('kontakt')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] transition-colors cursor-pointer shrink-0 w-fit"
            >
              Ställ en fråga till föreningen
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </main>
      )}

      {/* ==================== SECTION 6: KONTAKT & STYRELSEN ==================== */}
      {section === 'kontakt' && (
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
          <div className="relative overflow-hidden rounded-3xl bg-[#0D2C2B] text-white p-7 sm:p-10 shadow-sm">
            {settings.contact_image_url && (
              <>
                <img
                  src={settings.contact_image_url}
                  alt="Kontakta styrelsen"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09201F]/90 via-[#0D2C2B]/75 to-[#0D2C2B]/40" />
              </>
            )}
            <div className="relative">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Kontaktvägar
              </p>
              <h1 className="font-display text-3xl font-bold mt-1">
                Kontakta styrelsen
              </h1>
            </div>
          </div>

          {/* Ställ en fråga till föreningen */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-6 sm:p-8 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Kontaktformulär
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                Ställ en fråga till föreningen
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Fyll i dina uppgifter och skriv din fråga så skickas den direkt till styrelsen.
              </p>
            </div>

            {questionSuccess ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center space-y-3">
                <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto" />
                <h3 className="font-display font-bold text-lg text-emerald-950">
                  Frågan är skickad!
                </h3>
                <p className="text-sm text-emerald-900 max-w-md mx-auto">{questionSuccess}</p>
                <button
                  type="button"
                  onClick={() => setQuestionSuccess(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold cursor-pointer"
                >
                  Ställ en ny fråga
                </button>
              </div>
            ) : (
              <form onSubmit={handleQuestionSubmit} className="space-y-4">
                {questionError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                    {questionError}
                  </div>
                )}

                <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-5 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Din fråga *
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={questionForm.question}
                      onChange={(e) =>
                        setQuestionForm({ ...questionForm, question: e.target.value })
                      }
                      placeholder="Skriv din fråga till föreningen här..."
                      className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Förnamn *
                      </label>
                      <input
                        type="text"
                        required
                        value={questionForm.firstName}
                        onChange={(e) =>
                          setQuestionForm({ ...questionForm, firstName: e.target.value })
                        }
                        placeholder="Förnamn"
                        className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Efternamn *
                      </label>
                      <input
                        type="text"
                        required
                        value={questionForm.lastName}
                        onChange={(e) =>
                          setQuestionForm({ ...questionForm, lastName: e.target.value })
                        }
                        placeholder="Efternamn"
                        className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        E-post *
                      </label>
                      <input
                        type="email"
                        required
                        value={questionForm.email}
                        onChange={(e) =>
                          setQuestionForm({ ...questionForm, email: e.target.value })
                        }
                        placeholder="namn@exempel.se"
                        className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Telefon *
                      </label>
                      <input
                        type="tel"
                        required
                        value={questionForm.phone}
                        onChange={(e) =>
                          setQuestionForm({ ...questionForm, phone: e.target.value })
                        }
                        placeholder="070-123 45 67"
                        className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingQuestion}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0D2C2B] text-white font-semibold text-sm hover:bg-[#144341] transition-colors disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  <Send className="h-4 w-4" />
                  {submittingQuestion ? 'Skickar fråga...' : 'Skicka fråga till föreningen'}
                </button>
              </form>
            )}
          </div>

          {/* Board Members Directory */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-700" />
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {settings.board_term_label || 'Styrelsen'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {boardContacts.map((member) => (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-1.5"
                >
                  {member.role_title && (
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      {member.role_title}
                    </div>
                  )}
                  <div className="font-display font-bold text-base text-slate-900">
                    {member.name}
                  </div>
                  {member.phone && (
                    <a
                      href={`tel:${member.phone.replace(/[^+\d]/g, '')}`}
                      className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-emerald-800 pt-1"
                    >
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {member.phone}
                    </a>
                  )}
                  {member.email && (
                    <a
                      href={`mailto:${member.email}`}
                      className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-emerald-800"
                    >
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      {member.email}
                    </a>
                  )}
                  {member.address && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-500 pt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{member.address}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Merged Postadress & E-post Card at bottom under Styrelsen */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-7 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:divide-x sm:divide-slate-100">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-emerald-900/10 text-[#0D2C2B] flex items-center justify-center shrink-0">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">Postadress</h2>
                  <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed font-medium">
                    {settings.postal_address || organization.name}
                  </p>
                  {organization.org_number && (
                    <p className="text-xs text-slate-500 mt-1">Org.nr: {organization.org_number}</p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-4 sm:pl-6">
                <div className="h-10 w-10 rounded-xl bg-emerald-900/10 text-[#0D2C2B] flex items-center justify-center shrink-0">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">E-post</h2>
                  {settings.contact_email && (
                    <a
                      href={`mailto:${settings.contact_email}`}
                      className="inline-block mt-1 font-display text-base font-bold text-emerald-800 hover:underline"
                    >
                      {settings.contact_email}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Footer */}
      <footer className="mt-auto bg-[#0D2C2B] text-emerald-100/80 border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div>
            <div className="font-display font-bold text-white text-sm">
              {settings.site_title || organization.name}
            </div>
            {settings.tagline && <div className="mt-0.5 text-emerald-200/70">{settings.tagline}</div>}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={() => navigateSection('kontakt')}
              className="hover:text-white cursor-pointer"
            >
              Kontakt
            </button>
            <Link to="/app" className="text-emerald-300 hover:text-white font-semibold">
              Inloggning Digitalt Styrelserum
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

