import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FolderArchive,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  Save,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatDateTimeSv, formatFileSize } from '../api';
import { useAuth } from '../context/AuthContext';
import type {
  WebsiteArchiveLink,
  WebsiteBoardContact,
  WebsiteFaqItem,
  WebsiteMediaItem,
  WebsiteNewsItem,
  WebsiteSettings,
  WebsiteSubmission,
} from '../types';

interface WebsiteAdminPayload {
  organization: { id: string; slug: string; name: string };
  settings: WebsiteSettings;
  news: WebsiteNewsItem[];
  faqs: WebsiteFaqItem[];
  boardContacts: WebsiteBoardContact[];
  archiveLinks: WebsiteArchiveLink[];
  submissions: WebsiteSubmission[];
  orgUsers: Array<{ id: string; name: string; title: string | null; role: string }>;
  publicDocuments: Array<{ id: string; folder: string; title: string; file_name: string }>;
  media: WebsiteMediaItem[];
}

type CmsTab = 'general' | 'images' | 'news' | 'submissions' | 'faq' | 'welcome' | 'archive';

export const WebsiteCmsPage: React.FC<{ mode?: 'cms' | 'submissions' }> = ({ mode = 'cms' }) => {
  const { refreshMe } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<WebsiteAdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const initialTab = (searchParams.get('tab') as CmsTab) || 'news';
  const [tab, setTab] = useState<CmsTab>(
    mode === 'submissions'
      ? 'submissions'
      : ['news', 'faq', 'archive', 'images', 'general', 'welcome', 'submissions'].includes(initialTab)
        ? initialTab
        : 'news'
  );

  useEffect(() => {
    if (mode === 'submissions') {
      setTab('submissions');
    } else {
      const paramTab = searchParams.get('tab') as CmsTab | null;
      if (paramTab && ['news', 'faq', 'archive', 'images', 'general', 'welcome'].includes(paramTab)) {
        setTab(paramTab);
      } else if (tab === 'submissions') {
        setTab('news');
      }
    }
  }, [mode, searchParams]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    slug: '',
    isPublished: true,
    siteTitle: '',
    tagline: '',
    heroTitle: '',
    heroSubtitle: '',
    welcomeTitle: '',
    welcomeIntro: '',
    welcomeBody: '',
    contactEmail: '',
    contactResponseNote: '',
    postalAddress: '',
    boardTermLabel: '',
    addressFormEnabled: true,
    addressFormIntro: '',
    logoImageUrl: '',
    heroImageUrl: '',
    documentsImageUrl: '',
    welcomeImageUrl: '',
    addressImageUrl: '',
    faqImageUrl: '',
    contactImageUrl: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);

  // News form modal/inline
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [showNewsForm, setShowNewsForm] = useState(false);
  const [customNewsCategory, setCustomNewsCategory] = useState(false);
  const [newsForm, setNewsForm] = useState({
    title: '',
    category: 'Medlemsinfo',
    summary: '',
    content: '',
    imageUrl: '',
    publishedAt: new Date().toISOString().slice(0, 10),
    isPinned: false,
    isPublished: true,
  });

  // FAQ form
  const [showFaqForm, setShowFaqForm] = useState(false);
  const [customFaqCategory, setCustomFaqCategory] = useState(false);
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqForm, setFaqForm] = useState({ category: 'Fastighet & Bygge', question: '', answer: '' });

  // Archive link form & filters
  const [showArchiveForm, setShowArchiveForm] = useState(false);
  const [editingArchiveId, setEditingArchiveId] = useState<string | null>(null);
  const [uploadingArchiveFile, setUploadingArchiveFile] = useState(false);
  const [archiveSectionFilter, setArchiveSectionFilter] = useState<'all' | 'stadgar' | 'arsarkiv'>('all');
  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('all');
  const [archiveForm, setArchiveForm] = useState({
    section: 'arsarkiv' as 'stadgar' | 'arsarkiv',
    year: String(new Date().getFullYear()),
    title: '',
    description: '',
    url: '',
    documentId: '',
  });

  // Submission notes draft & status filter (default: 'nytt')
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [submissionFilter, setSubmissionFilter] = useState<'nytt' | 'pagaende' | 'klart' | 'alla'>(
    'nytt'
  );

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<WebsiteAdminPayload>('/api/website/admin');
      setData(res);
      setSettingsForm({
        slug: res.organization.slug || '',
        isPublished: Boolean(res.settings.is_published),
        siteTitle: res.settings.site_title || '',
        tagline: res.settings.tagline || '',
        heroTitle: res.settings.hero_title || '',
        heroSubtitle: res.settings.hero_subtitle || '',
        welcomeTitle: res.settings.welcome_title || '',
        welcomeIntro: res.settings.welcome_intro || '',
        welcomeBody: res.settings.welcome_body || '',
        contactEmail: res.settings.contact_email || '',
        contactResponseNote: res.settings.contact_response_note || '',
        postalAddress: res.settings.postal_address || '',
        boardTermLabel: res.settings.board_term_label || '',
        addressFormEnabled: Boolean(res.settings.address_form_enabled),
        addressFormIntro: res.settings.address_form_intro || '',
        logoImageUrl: res.settings.logo_image_url || '',
        heroImageUrl: res.settings.hero_image_url || '',
        documentsImageUrl: res.settings.documents_image_url || '',
        welcomeImageUrl: res.settings.welcome_image_url || '',
        addressImageUrl: res.settings.address_image_url || '',
        faqImageUrl: res.settings.faq_image_url || '',
        contactImageUrl: res.settings.contact_image_url || '',
      });
      const nMap: Record<string, string> = {};
      for (const s of res.submissions) {
        nMap[s.id] = s.internal_notes || '';
      }
      setNotesDraft(nMap);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ladda hemsidedata.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/website/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      await loadAdmin();
      await refreshMe();
      notify('ok', 'Ändringarna har publicerats till föreningens hemsida!');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara inställningar.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUploadImage = async (
    file: File,
    assignToSlot?:
      | 'logoImageUrl'
      | 'heroImageUrl'
      | 'documentsImageUrl'
      | 'welcomeImageUrl'
      | 'addressImageUrl'
      | 'faqImageUrl'
      | 'contactImageUrl'
      | 'newsImage'
  ) => {
    setUploadingImageKey(assignToSlot || 'library');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name.replace(/\.[^.]+$/, ''));
      const uploaded = await apiRequest<WebsiteMediaItem>('/api/website/media/upload', {
        method: 'POST',
        body: fd,
      });

      if (assignToSlot === 'newsImage') {
        setNewsForm((prev) => ({ ...prev, imageUrl: uploaded.url }));
        await loadAdmin();
        notify('ok', 'Nyhetsbild uppladdad!');
      } else if (assignToSlot) {
        const nextSettings = { ...settingsForm, [assignToSlot]: uploaded.url };
        setSettingsForm(nextSettings);
        await apiRequest('/api/website/settings', {
          method: 'PUT',
          body: JSON.stringify(nextSettings),
        });
        await loadAdmin();
        notify('ok', 'Ny bild uppladdad och publicerad på hemsidan!');
      } else {
        await loadAdmin();
        notify('ok', 'Bild uppladdad till föreningens bildbibliotek!');
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Bilduppladdningen misslyckades.');
    } finally {
      setUploadingImageKey(null);
    }
  };

  const handleDeleteMedia = async (id: string) => {
    if (!window.confirm('Ta bort bilden från bildbiblioteket?')) return;
    await apiRequest(`/api/website/media/${id}`, { method: 'DELETE' });
    await loadAdmin();
    notify('ok', 'Bild borttagen ur biblioteket.');
  };

  // News handlers
  const handleSaveNews = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingNewsId) {
        await apiRequest(`/api/website/news/${editingNewsId}`, {
          method: 'PUT',
          body: JSON.stringify(newsForm),
        });
        notify('ok', 'Nyheten uppdaterades.');
      } else {
        await apiRequest('/api/website/news', {
          method: 'POST',
          body: JSON.stringify(newsForm),
        });
        notify('ok', 'Ny nyhet publicerad på hemsidan.');
      }
      setShowNewsForm(false);
      setEditingNewsId(null);
      setNewsForm({
        title: '',
        category: 'Aktuella Nyheter',
        summary: '',
        content: '',
        imageUrl: '',
        publishedAt: new Date().toISOString().slice(0, 10),
        isPinned: false,
        isPublished: true,
      });
      await loadAdmin();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara nyhet.');
    }
  };

  const startEditNews = (n: WebsiteNewsItem) => {
    setEditingNewsId(n.id);
    setCustomNewsCategory(false);
    setNewsForm({
      title: n.title,
      category: n.category,
      summary: n.summary || '',
      content: n.content,
      imageUrl: n.image_url || '',
      publishedAt: n.published_at.slice(0, 10),
      isPinned: Boolean(n.is_pinned),
      isPublished: n.is_published !== 0,
    });
    setShowNewsForm(true);
  };

  const handleDeleteNews = async (id: string) => {
    if (!window.confirm('Ta bort denna nyhet från hemsidan?')) return;
    await apiRequest(`/api/website/news/${id}`, { method: 'DELETE' });
    await loadAdmin();
    notify('ok', 'Nyheten togs bort.');
  };

  // FAQ handlers
  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingFaqId) {
        await apiRequest(`/api/website/faqs/${editingFaqId}`, {
          method: 'PUT',
          body: JSON.stringify(faqForm),
        });
        notify('ok', 'FAQ-frågan uppdaterades.');
      } else {
        await apiRequest('/api/website/faqs', {
          method: 'POST',
          body: JSON.stringify(faqForm),
        });
        notify('ok', 'Ny fråga tillagd i FAQ.');
      }
      setEditingFaqId(null);
      setShowFaqForm(false);
      setFaqForm({ category: 'Allmänt', question: '', answer: '' });
      await loadAdmin();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara fråga.');
    }
  };

  const handleDeleteFaq = async (id: string) => {
    if (!window.confirm('Ta bort denna fråga från FAQ?')) return;
    await apiRequest(`/api/website/faqs/${id}`, { method: 'DELETE' });
    await loadAdmin();
  };

  const handleMoveFaq = async (index: number, direction: -1 | 1) => {
    if (!data) return;
    const target = index + direction;
    if (target < 0 || target >= data.faqs.length) return;
    const reordered = [...data.faqs];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setData({ ...data, faqs: reordered });
    await apiRequest('/api/website/faqs/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: reordered.map((f) => f.id) }),
    });
  };

  // Archive link handlers
  const handleSaveArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...archiveForm,
        documentId: archiveForm.documentId || null,
        url: archiveForm.url || null,
      };
      if (editingArchiveId) {
        await apiRequest(`/api/website/archive/${editingArchiveId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/website/archive', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowArchiveForm(false);
      setEditingArchiveId(null);
      setArchiveForm({
        section: archiveForm.section,
        year: archiveForm.year,
        title: '',
        description: '',
        url: '',
        documentId: '',
      });
      await loadAdmin();
      notify('ok', editingArchiveId ? 'Dokumentet har uppdaterats.' : 'Dokumentlänk tillagd på hemsidan.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara dokumentet.');
    }
  };

  const handleUploadArchiveFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingArchiveFile(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', archiveForm.title.trim() || file.name.replace(/\.[^.]+$/, ''));
      fd.append('description', archiveForm.description.trim());
      fd.append('folder', archiveForm.section === 'stadgar' ? 'Stadgar' : 'Årsmöte');
      fd.append('accessLevel', 'all');

      const res = await fetch('/api/documents', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Kunde inte ladda upp filen.');
      }
      const newDocId = json.document?.id as string | undefined;
      await loadAdmin();
      setArchiveForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : file.name.replace(/\.[^.]+$/, ''),
        documentId: newDocId || prev.documentId,
      }));
      notify('ok', `Filen "${file.name}" laddades upp och kopplades till dokumentet.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ladda upp filen.');
    } finally {
      setUploadingArchiveFile(false);
      e.target.value = '';
    }
  };

  const startEditArchive = (link: WebsiteArchiveLink) => {
    setEditingArchiveId(link.id);
    setArchiveForm({
      section: link.section,
      year: link.year || String(new Date().getFullYear()),
      title: link.title,
      description: link.description || '',
      url: link.url || '',
      documentId: link.document_id || '',
    });
    setShowArchiveForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMoveArchive = async (link: WebsiteArchiveLink, direction: -1 | 1) => {
    if (!data) return;
    const groupKey = `${link.section}::${link.year || ''}`;
    const groupItems = data.archiveLinks.filter((l) => `${l.section}::${l.year || ''}` === groupKey);
    const groupIndex = groupItems.findIndex((l) => l.id === link.id);
    const targetIndex = groupIndex + direction;
    if (targetIndex < 0 || targetIndex >= groupItems.length) return;

    const reorderedGroup = [...groupItems];
    const [moved] = reorderedGroup.splice(groupIndex, 1);
    reorderedGroup.splice(targetIndex, 0, moved);

    let ptr = 0;
    const nextLinks = data.archiveLinks.map((l) =>
      `${l.section}::${l.year || ''}` === groupKey ? reorderedGroup[ptr++] : l
    );
    setData({ ...data, archiveLinks: nextLinks });

    await apiRequest('/api/website/archive/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: reorderedGroup.map((l) => l.id) }),
    });
  };

  const handleDeleteArchive = async (id: string) => {
    await apiRequest(`/api/website/archive/${id}`, { method: 'DELETE' });
    await loadAdmin();
  };

  // Submission handlers
  const handleUpdateSubmission = async (id: string, status: string) => {
    await apiRequest(`/api/website/submissions/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status, internalNotes: notesDraft[id] ?? '' }),
    });
    await loadAdmin();
    notify('ok', 'Ärendet uppdaterat.');
  };

  const handleDeleteSubmission = async (id: string) => {
    if (!window.confirm('Ta bort detta inkomna ärende permanent?')) return;
    await apiRequest(`/api/website/submissions/${id}`, { method: 'DELETE' });
    await loadAdmin();
  };

  if (loading || !data) {
    return <div className="text-sm text-slate-500 py-10">Laddar hemsidehantering...</div>;
  }

  const publicUrl = '/';
  const newSubmissionsCount = data.submissions.filter((s) => s.status === 'nytt').length;
  const newsCategoryOptions = Array.from(
    new Set([
      ...data.news.map((n) => n.category).filter(Boolean),
      'Medlemsinfo',
      'Trafik & Väglag',
      'Vägunderhåll',
      'Årsstämma',
    ])
  ).sort((a, b) => a.localeCompare(b, 'sv'));
  const faqCategoryOptions = Array.from(
    new Set([
      ...data.faqs.map((f) => f.category).filter(Boolean),
      'Fastighet & Bygge',
      'Medlemskap & Avgifter',
      'Trafik & Hastighet',
      'Vinter & Snöröjning',
      'Årsstämma',
    ])
  ).sort((a, b) => a.localeCompare(b, 'sv'));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {mode === 'submissions' ? (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
                <Inbox className="h-3.5 w-3.5" />
                Ärendehantering
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5 flex items-center gap-2.5">
                Inkomna ärenden
                {newSubmissionsCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                    {newSubmissionsCount} nya
                  </span>
                )}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Hantera ägarbyten, uppdaterade medlemsuppgifter och frågor som skickats in via hemsidan.
              </p>
            </>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
                <Globe className="h-3.5 w-3.5" />
                CMS & Medlemsportal
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
                Föreningens hemsida
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Publicera nyheter, uppdatera FAQ, dokument, bilder och välkomstbrev — allt syns direkt på er publika sida.
              </p>
            </>
          )}
        </div>

        {mode !== 'submissions' && (
          <Link
            to={publicUrl}
            target="_blank"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] transition-colors shadow-xs self-start sm:self-auto"
          >
            Öppna publik hemsida
            <ExternalLink className="h-4 w-4" />
          </Link>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center gap-2 ${feedback.type === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-800'
            }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback.text}
        </div>
      )}

      {/* Tabs (shown only in CMS mode) */}
      {mode !== 'submissions' && (
        <div className="border-b border-slate-200 flex overflow-x-auto gap-1">
          {[
            { id: 'news', label: `Nyheter (${data.news.length})`, icon: Newspaper },
            { id: 'faq', label: `FAQ (${data.faqs.length})`, icon: HelpCircle },
            { id: 'archive', label: 'Dokument', icon: FolderArchive },
            { id: 'images', label: `Bilder (${data.media.length})`, icon: ImageIcon },
            { id: 'general', label: 'Allmänt', icon: Globe },
            { id: 'welcome', label: 'Välkomstbrev', icon: BookOpen },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id as CmsTab);
                  setSearchParams({ tab: t.id }, { replace: true });
                }}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${active
                  ? 'border-[#0D2C2B] text-[#0D2C2B]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== TAB 1: GENERAL & STATUS BANNER ==================== */}
      {tab === 'general' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 max-w-4xl">
          {/* Publishing & Hero */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display font-bold text-base text-slate-900">
                Startsida & Publicering
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.isPublished}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, isPublished: e.target.checked })
                  }
                  className="rounded border-slate-300 text-[#0D2C2B]"
                />
                Hemsidan är publicerad
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Sidtitel (i sidhuvudet)
              </label>
              <input
                type="text"
                required
                value={settingsForm.siteTitle}
                onChange={(e) => setSettingsForm({ ...settingsForm, siteTitle: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Undertitel / Område (t.ex. Brunnsnäs GA:2 · Lillängsdalsvägen)
              </label>
              <input
                type="text"
                value={settingsForm.tagline}
                onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Huvudrubrik på startsidan (Hero)
              </label>
              <input
                type="text"
                value={settingsForm.heroTitle}
                onChange={(e) => setSettingsForm({ ...settingsForm, heroTitle: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Ingress på startsidan
              </label>
              <textarea
                rows={3}
                value={settingsForm.heroSubtitle}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, heroSubtitle: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {/* Contact & Address Form Settings */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-4">
            <h2 className="font-display font-bold text-base text-slate-900 border-b border-slate-100 pb-3">
              Kontaktuppgifter & Adressändringsformulär
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Publik e-postadress
                </label>
                <input
                  type="email"
                  value={settingsForm.contactEmail}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, contactEmail: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Rubrik styrelseperiod
                </label>
                <input
                  type="text"
                  value={settingsForm.boardTermLabel}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, boardTermLabel: e.target.value })
                  }
                  placeholder="Styrelsen 2026/2027"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Postadress
                </label>
                <textarea
                  rows={3}
                  value={settingsForm.postalAddress}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, postalAddress: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Svarstid & kontaktinformation
                </label>
                <textarea
                  rows={3}
                  value={settingsForm.contactResponseNote}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, contactResponseNote: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.addressFormEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, addressFormEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-[#0D2C2B]"
                />
                Aktivera formulär för ägarbyte, adressändring & nyttjandegrad
              </label>
              <textarea
                rows={2}
                value={settingsForm.addressFormIntro}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, addressFormIntro: e.target.value })
                }
                placeholder="Introduktionstext ovanför formuläret..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] cursor-pointer shadow-xs"
          >
            <Save className="h-4 w-4" />
            {savingSettings ? 'Sparar...' : 'Spara & publicera ändringar'}
          </button>
        </form>
      )}

      {/* ==================== TAB 1B: IMAGES & MEDIA LIBRARY ==================== */}
      {tab === 'images' && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Sidbilder på föreningens publika hemsida
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ladda upp nya bilder, välj från föreningens bildbibliotek eller ange en bildadress
                för varje del av hemsidan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSaveSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer shrink-0"
            >
              <Save className="h-4 w-4" />
              {savingSettings ? 'Sparar...' : 'Spara alla sidbilder'}
            </button>
          </div>

          {/* 7 Section Image Slots */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {(
              [
                {
                  key: 'heroImageUrl',
                  label: 'Hero-bild (Startsida)',
                  desc: 'Stor bakgrundsbild högst upp på startsidan.',
                },
                {
                  key: 'logoImageUrl',
                  label: 'Logotyp (Sidhuvud)',
                  desc: 'Visas bredvid föreningens namn i menyn.',
                },
                {
                  key: 'documentsImageUrl',
                  label: 'Dokument & Årsstämma',
                  desc: 'Omslagsbild för dokument- och årsmötessidan.',
                },
                {
                  key: 'welcomeImageUrl',
                  label: 'Välkomstbrev',
                  desc: 'Stämningsbild ovanför välkomstbrevet.',
                },
                {
                  key: 'addressImageUrl',
                  label: 'Ändra adress & ägarbyte',
                  desc: 'Omslagsbild för formulärsidan.',
                },
                {
                  key: 'faqImageUrl',
                  label: 'FAQ (Vanliga frågor)',
                  desc: 'Omslagsbild för frågor och svar.',
                },
                {
                  key: 'contactImageUrl',
                  label: 'Kontakt & Styrelsen',
                  desc: 'Omslagsbild på kontaktsidan.',
                },
              ] as const
            ).map((slot) => {
              const currentUrl = settingsForm[slot.key];
              const isUploading = uploadingImageKey === slot.key;
              return (
                <div
                  key={slot.key}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col"
                >
                  <div className="aspect-[16/9] bg-slate-100 relative overflow-hidden flex items-center justify-center">
                    {currentUrl ? (
                      <img
                        src={currentUrl}
                        alt={slot.label}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center text-slate-400">
                        <ImageIcon className="h-8 w-8 mx-auto mb-1 opacity-50" />
                        <span className="text-xs">Ingen bild vald</span>
                      </div>
                    )}
                    {currentUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm((prev) => ({ ...prev, [slot.key]: '' }))
                        }
                        title="Ta bort bild"
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white hover:bg-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="font-display font-bold text-sm text-slate-900">
                        {slot.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{slot.desc}</div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-semibold cursor-pointer transition-colors">
                        <Upload className="h-3.5 w-3.5" />
                        {isUploading ? 'Laddar upp...' : 'Ladda upp ny bild'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={isUploading}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadImage(f, slot.key);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      {data.media.length > 0 && (
                        <select
                          value={data.media.some((m) => m.url === currentUrl) ? currentUrl : ''}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({ ...prev, [slot.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                        >
                          <option value="">Välj från bildbibliotek...</option>
                          {data.media.map((m) => (
                            <option key={m.id} value={m.url}>
                              {m.title}
                            </option>
                          ))}
                        </select>
                      )}

                      <input
                        type="text"
                        value={currentUrl}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, [slot.key]: e.target.value }))
                        }
                        placeholder="Eller klistra in bild-URL..."
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-mono text-slate-600"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Media Library */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Föreningens bildbibliotek ({data.media.length} bilder)
                </h3>
                <p className="text-xs text-slate-500">
                  Alla uppladdade och importerade bilder kan återanvändas på sidsektioner och i nyhetsinlägg.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer w-fit">
                <Upload className="h-3.5 w-3.5" />
                {uploadingImageKey === 'library' ? 'Laddar upp...' : 'Ladda upp bild till biblioteket'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadImage(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {data.media.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Inga bilder i biblioteket ännu.
              </div>
            ) : (
              <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {data.media.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-slate-200 overflow-hidden relative">
                      <img src={m.url} alt={m.title} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleDeleteMedia(m.id)}
                        title="Ta bort bild"
                        className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white hover:bg-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="p-2.5">
                      <div className="text-xs font-semibold text-slate-800 truncate" title={m.title}>
                        {m.title}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {formatFileSize(m.file_size)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: NEWS ==================== */}
      {tab === 'news' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Nyhetsinlägg på hemsidan
            </h2>
            <button
              onClick={() => {
                setEditingNewsId(null);
                setCustomNewsCategory(false);
                setNewsForm({
                  title: '',
                  category: newsCategoryOptions[0] || 'Medlemsinfo',
                  summary: '',
                  content: '',
                  imageUrl: '',
                  publishedAt: new Date().toISOString().slice(0, 10),
                  isPinned: false,
                  isPublished: true,
                });
                setShowNewsForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Skriv ny nyhet
            </button>
          </div>

          {showNewsForm && (
            <form
              onSubmit={handleSaveNews}
              className="bg-white rounded-2xl border-2 border-emerald-700/25 p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-900">
                  {editingNewsId ? 'Redigera nyhet' : 'Publicera ny nyhet'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewsForm(false)}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Rubrik *</label>
                  <input
                    type="text"
                    required
                    value={newsForm.title}
                    onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kategori
                  </label>
                  <select
                    value={
                      customNewsCategory || !newsCategoryOptions.includes(newsForm.category)
                        ? '__custom__'
                        : newsForm.category
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomNewsCategory(true);
                        setNewsForm({ ...newsForm, category: '' });
                      } else {
                        setCustomNewsCategory(false);
                        setNewsForm({ ...newsForm, category: e.target.value });
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {newsCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__custom__">+ Ny kategori...</option>
                  </select>
                  {(customNewsCategory ||
                    (newsForm.category !== '' && !newsCategoryOptions.includes(newsForm.category))) && (
                      <input
                        type="text"
                        required
                        value={newsForm.category}
                        onChange={(e) => setNewsForm({ ...newsForm, category: e.target.value })}
                        placeholder="Skriv ny kategori..."
                        className="mt-2 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kort sammanfattning (visas i nyhetskortet)
                  </label>
                  <input
                    type="text"
                    value={newsForm.summary}
                    onChange={(e) => setNewsForm({ ...newsForm, summary: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Publiceringsdatum
                  </label>
                  <input
                    type="date"
                    value={newsForm.publishedAt}
                    onChange={(e) => setNewsForm({ ...newsForm, publishedAt: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Omslagsbild för nyheten (valfritt)
                </label>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  {newsForm.imageUrl && (
                    <div className="w-40 aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 shrink-0 relative">
                      <img
                        src={newsForm.imageUrl}
                        alt="Förhandsvisning"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setNewsForm({ ...newsForm, imageUrl: '' })}
                        className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-white hover:bg-red-600 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-semibold cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingImageKey === 'newsImage' ? 'Laddar upp...' : 'Ladda upp bild'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadImage(f, 'newsImage');
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {data.media.length > 0 && (
                        <select
                          value={
                            data.media.some((m) => m.url === newsForm.imageUrl)
                              ? newsForm.imageUrl
                              : ''
                          }
                          onChange={(e) =>
                            setNewsForm({ ...newsForm, imageUrl: e.target.value })
                          }
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="">Välj från bildbibliotek...</option>
                          {data.media.map((m) => (
                            <option key={m.id} value={m.url}>
                              {m.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <input
                      type="text"
                      value={newsForm.imageUrl}
                      onChange={(e) => setNewsForm({ ...newsForm, imageUrl: e.target.value })}
                      placeholder="Eller ange bild-URL..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-mono text-slate-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Fullständig text *
                </label>
                <textarea
                  rows={5}
                  required
                  value={newsForm.content}
                  onChange={(e) => setNewsForm({ ...newsForm, content: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-5 text-xs font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newsForm.isPinned}
                      onChange={(e) => setNewsForm({ ...newsForm, isPinned: e.target.checked })}
                    />
                    Fäst överst (Pin)
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newsForm.isPublished}
                      onChange={(e) =>
                        setNewsForm({ ...newsForm, isPublished: e.target.checked })
                      }
                    />
                    Publicerad (synlig för medlemmar)
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewsForm(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Avbryt
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
                  >
                    {editingNewsId ? 'Spara ändringar' : 'Publicera nyhet'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100">
            {data.news.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Inga nyheter skrivna ännu.
              </div>
            ) : (
              data.news.map((n) => (
                <div
                  key={n.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    {n.image_url && (
                      <img
                        src={n.image_url}
                        alt={n.title}
                        className="w-24 h-16 rounded-xl object-cover border border-slate-200 shrink-0 hidden sm:block"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-900 font-semibold">
                          {n.category}
                        </span>
                        <span className="text-slate-500">{formatDateSv(n.published_at)}</span>
                        {n.is_pinned === 1 && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <Pin className="h-3 w-3" /> Fäst
                          </span>
                        )}
                        {n.is_published === 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                            Utkast
                          </span>
                        )}
                      </div>
                      <h3 className="font-display font-bold text-base text-slate-900">{n.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {n.summary || n.content}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => startEditNews(n)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Redigera
                    </button>
                    <button
                      onClick={() => handleDeleteNews(n.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: INCOMING SUBMISSIONS ==================== */}
      {tab === 'submissions' && (() => {
        const countNytt = data.submissions.filter((s) => s.status === 'nytt').length;
        const countPagaende = data.submissions.filter((s) => s.status === 'pagaende').length;
        const countKlart = data.submissions.filter((s) => s.status === 'klart').length;
        const visibleSubmissions = data.submissions.filter((s) =>
          submissionFilter === 'alla' ? true : s.status === submissionFilter
        );

        const filterButtons: Array<{
          id: 'nytt' | 'pagaende' | 'klart' | 'alla';
          label: string;
          count: number;
          activeCls: string;
          badgeCls: string;
        }> = [
            {
              id: 'nytt',
              label: 'Nytt',
              count: countNytt,
              activeCls: 'bg-amber-600 text-white border-amber-600',
              badgeCls: 'bg-amber-100 text-amber-900',
            },
            {
              id: 'pagaende',
              label: 'Under hantering',
              count: countPagaende,
              activeCls: 'bg-sky-700 text-white border-sky-700',
              badgeCls: 'bg-sky-100 text-sky-900',
            },
            {
              id: 'klart',
              label: 'Klart',
              count: countKlart,
              activeCls: 'bg-emerald-700 text-white border-emerald-700',
              badgeCls: 'bg-emerald-100 text-emerald-900',
            },
            {
              id: 'alla',
              label: 'Alla',
              count: data.submissions.length,
              activeCls: 'bg-[#0D2C2B] text-white border-[#0D2C2B]',
              badgeCls: 'bg-slate-100 text-slate-700',
            },
          ];

        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Inkomna ärenden & frågor
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Alla formulär och frågor som medlemmar skickar in via den publika hemsidan samlas här.
                </p>
              </div>

              {/* Filter buttons with counts */}
              <div className="flex flex-wrap gap-2">
                {filterButtons.map((btn) => {
                  const active = submissionFilter === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setSubmissionFilter(btn.id)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${active
                        ? btn.activeCls
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <span>{btn.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none ${active ? 'bg-white/25 text-white' : btn.badgeCls
                          }`}
                      >
                        {btn.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {visibleSubmissions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
                {submissionFilter === 'nytt'
                  ? 'Inga nya ohanterade ärenden just nu!'
                  : submissionFilter === 'pagaende'
                    ? 'Inga ärenden under hantering just nu.'
                    : submissionFilter === 'klart'
                      ? 'Inga avslutade ärenden ännu.'
                      : 'Inga inkomna ärenden eller frågor ännu.'}
              </div>
            ) : (
              <div className="space-y-4">
                {visibleSubmissions.map((sub) => {
                  const isQuestion = sub.case_type === 'Fråga';
                  const isOwnershipChange =
                    sub.case_type === 'Ägarbyte' ||
                    sub.case_type === 'Inflyttning' ||
                    sub.case_type === 'Avflyttning';
                  return (
                    <div
                      key={sub.id}
                      className={`bg-white rounded-2xl border p-6 shadow-xs space-y-4 ${sub.status === 'nytt' ? 'border-amber-300' : 'border-slate-200/90'
                        }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${sub.status === 'nytt'
                                ? 'bg-amber-100 text-amber-900'
                                : sub.status === 'pagaende'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-emerald-100 text-emerald-900'
                                }`}
                            >
                              {sub.status === 'nytt'
                                ? 'Nytt'
                                : sub.status === 'pagaende'
                                  ? 'Under hantering'
                                  : 'Klart'}
                            </span>
                            {isQuestion && (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-900 border border-emerald-200">
                                Fråga till föreningen
                              </span>
                            )}
                            <span className="font-display font-bold text-base text-slate-900">
                              {isQuestion
                                ? `Fråga från ${sub.current_owner_name}`
                                : `${sub.case_type}: ${sub.property_designation}${sub.property_address ? ` (${sub.property_address})` : ''}`}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1.5">
                            <span>Inkom {formatDateTimeSv(sub.created_at)}</span>
                            {sub.updated_by_name && sub.updated_at ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                                <UserCheck className="h-3 w-3 text-emerald-700" />
                                Senast uppdaterad av{' '}
                                <strong className="text-slate-900">{sub.updated_by_name}</strong> ·{' '}
                                {formatDateTimeSv(sub.updated_at)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100/80 text-slate-500">
                                Ej uppdaterad ännu
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={sub.status}
                            onChange={(e) => handleUpdateSubmission(sub.id, e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <option value="nytt">Nytt</option>
                            <option value="pagaende">Under hantering</option>
                            <option value="klart">Klart</option>
                          </select>
                          <button
                            onClick={() => handleDeleteSubmission(sub.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            title="Ta bort ärende"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {isQuestion ? (
                        <div className="space-y-3">
                          {/* Fråga överst precis som i kontaktformuläret */}
                          {sub.message && (
                            <div className="rounded-2xl bg-emerald-50/55 border border-emerald-200/80 p-4 space-y-1.5">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                                Fråga
                              </div>
                              <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {sub.message}
                              </p>
                            </div>
                          )}
                          {/* Avsändare */}
                          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Namn
                              </div>
                              <div className="font-semibold text-sm text-slate-900 mt-0.5">
                                {sub.current_owner_name}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                E-post
                              </div>
                              <div className="mt-0.5">
                                {sub.current_owner_email ? (
                                  <a
                                    href={`mailto:${sub.current_owner_email}`}
                                    className="font-semibold text-emerald-800 hover:underline"
                                  >
                                    {sub.current_owner_email}
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Telefon
                              </div>
                              <div className="font-medium text-slate-800 mt-0.5">
                                {sub.current_owner_phone || '—'}
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {/* Grupp 1: Fastighet & typ av ärende */}
                          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/90 p-4 space-y-2.5">
                            <div className="flex items-center gap-2 border-b border-slate-200/70 pb-2">
                              <span className="h-5 w-5 rounded-full bg-[#0D2C2B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                1
                              </span>
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                                Fastighet & typ av ärende
                              </span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                              <div>
                                <div className="text-[10px] text-slate-500">Typ av ärende</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{sub.case_type}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Gäller från</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{sub.effective_date}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Fastighetsbeteckning</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{sub.property_designation || '—'}</div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Fastighetens adress</div>
                                <div className="font-semibold text-slate-900 mt-0.5">{sub.property_address || '—'}</div>
                              </div>
                            </div>
                          </div>

                          {/* Grupp 2: Nuvarande ägare (visas endast vid Ägarbyte) */}
                          {isOwnershipChange && (
                            <div className="rounded-2xl bg-sky-50/60 border border-sky-200/80 p-4 space-y-2.5">
                              <div className="flex items-center gap-2 border-b border-sky-200/70 pb-2">
                                <span className="h-5 w-5 rounded-full bg-sky-800 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                  2
                                </span>
                                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-950">
                                  Nuvarande ägare
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                <div>
                                  <div className="text-[10px] text-slate-500">Namn</div>
                                  <div className="font-semibold text-slate-900 mt-0.5">{sub.current_owner_name || '—'}</div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-slate-500">Telefon</div>
                                  <div className="font-medium text-slate-800 mt-0.5">{sub.current_owner_phone || '—'}</div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-slate-500">Privat e-post</div>
                                  <div className="mt-0.5">
                                    {sub.current_owner_email ? (
                                      <a
                                        href={`mailto:${sub.current_owner_email}`}
                                        className="font-medium text-sky-900 hover:underline"
                                      >
                                        {sub.current_owner_email}
                                      </a>
                                    ) : (
                                      '—'
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Grupp 3 (eller 2): Ny ägare / Fastighetsägare & uppgifter */}
                          <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-4 space-y-2.5">
                            <div className="flex items-center gap-2 border-b border-emerald-200/70 pb-2">
                              <span className="h-5 w-5 rounded-full bg-emerald-800 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                {isOwnershipChange ? 3 : 2}
                              </span>
                              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-950">
                                {isOwnershipChange ? 'Ny ägare' : 'Fastighetsägare & uppgifter'}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                              <div>
                                <div className="text-[10px] text-slate-500">Nyttjandegrad</div>
                                <div className="font-semibold text-emerald-950 mt-0.5">
                                  {sub.occupancy_level || '—'}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Namn</div>
                                <div className="font-semibold text-slate-900 mt-0.5">
                                  {isOwnershipChange
                                    ? sub.new_owner_name || '—'
                                    : sub.current_owner_name || '—'}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Telefon</div>
                                <div className="font-medium text-slate-800 mt-0.5">
                                  {isOwnershipChange
                                    ? sub.new_owner_phone || '—'
                                    : sub.current_owner_phone || '—'}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">Privat e-post</div>
                                <div className="mt-0.5">
                                  {(isOwnershipChange ? sub.new_owner_email : sub.current_owner_email) ? (
                                    <a
                                      href={`mailto:${isOwnershipChange ? sub.new_owner_email : sub.current_owner_email}`}
                                      className="font-medium text-emerald-900 hover:underline"
                                    >
                                      {isOwnershipChange ? sub.new_owner_email : sub.current_owner_email}
                                    </a>
                                  ) : (
                                    '—'
                                  )}
                                </div>
                              </div>
                              <div className="sm:col-span-2">
                                <div className="text-[10px] text-slate-500">Postadress</div>
                                <div className="font-medium text-slate-800 mt-0.5">
                                  {sub.street_address || '—'}
                                </div>
                              </div>
                              <div className="sm:col-span-2">
                                <div className="text-[10px] text-slate-500">Postnr & Ort</div>
                                <div className="font-medium text-slate-800 mt-0.5">
                                  {sub.postal_address || '—'}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Grupp 4 (eller 3): Meddelande till styrelsen */}
                          {sub.message && (
                            <div className="rounded-2xl bg-slate-50/90 border border-slate-200/90 p-4 space-y-2">
                              <div className="flex items-center gap-2 border-b border-slate-200/70 pb-2">
                                <span className="h-5 w-5 rounded-full bg-slate-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                  {isOwnershipChange ? 4 : 3}
                                </span>
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                                  Meddelande till styrelsen
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {sub.message}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={notesDraft[sub.id] ?? ''}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Intern styrelseanteckning (t.ex. Besvarat via e-post 10/12)..."
                          className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
                        />
                        <button
                          onClick={() => handleUpdateSubmission(sub.id, sub.status)}
                          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shrink-0"
                        >
                          Spara anteckning
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== TAB 4: FAQ ==================== */}
      {tab === 'faq' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Vanliga frågor (FAQ)
            </h2>
            <button
              onClick={() => {
                setEditingFaqId(null);
                setCustomFaqCategory(false);
                setFaqForm({ category: faqCategoryOptions[0] || 'Fastighet & Bygge', question: '', answer: '' });
                setShowFaqForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Lägg till ny fråga
            </button>
          </div>

          {showFaqForm && (
            <form
              onSubmit={handleSaveFaq}
              className="bg-white rounded-2xl border-2 border-emerald-700/25 p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-900">
                  {editingFaqId ? 'Redigera FAQ-fråga' : 'Lägg till ny fråga i FAQ'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowFaqForm(false);
                    setEditingFaqId(null);
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                  <select
                    value={
                      customFaqCategory || !faqCategoryOptions.includes(faqForm.category)
                        ? '__custom__'
                        : faqForm.category
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomFaqCategory(true);
                        setFaqForm({ ...faqForm, category: '' });
                      } else {
                        setCustomFaqCategory(false);
                        setFaqForm({ ...faqForm, category: e.target.value });
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {faqCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__custom__">+ Ny kategori...</option>
                  </select>
                  {(customFaqCategory ||
                    (faqForm.category !== '' && !faqCategoryOptions.includes(faqForm.category))) && (
                      <input
                        type="text"
                        required
                        value={faqForm.category}
                        onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })}
                        placeholder="Skriv ny kategori..."
                        className="mt-2 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Fråga *</label>
                  <input
                    type="text"
                    required
                    value={faqForm.question}
                    onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Svar *</label>
                <textarea
                  rows={4}
                  required
                  value={faqForm.answer}
                  onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowFaqForm(false);
                    setEditingFaqId(null);
                    setFaqForm({ category: 'Allmänt', question: '', answer: '' });
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
                >
                  {editingFaqId ? 'Uppdatera fråga' : 'Lägg till i FAQ'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100">
            {data.faqs.map((faq, idx) => (
              <div key={faq.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    {faq.category}
                  </span>
                  <div className="font-semibold text-sm text-slate-900">{faq.question}</div>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                    {faq.answer}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveFaq(idx, -1)}
                    title="Flytta upp"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === data.faqs.length - 1}
                    onClick={() => handleMoveFaq(idx, 1)}
                    title="Flytta ner"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFaqId(faq.id);
                      setCustomFaqCategory(false);
                      setFaqForm({
                        category: faq.category,
                        question: faq.question,
                        answer: faq.answer,
                      });
                      setShowFaqForm(true);
                    }}
                    title="Redigera"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteFaq(faq.id)}
                    title="Ta bort"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: WELCOME LETTER & BOARD CONTACTS ==================== */}
      {tab === 'welcome' && (
        <div className="space-y-6">
          {/* Welcome Letter Editor */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-4">
            <h2 className="font-display font-bold text-base text-slate-900">
              Välkomstbrev till nyinflyttade
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Rubrik</label>
                <input
                  type="text"
                  value={settingsForm.welcomeTitle}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, welcomeTitle: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Ingress</label>
                <input
                  type="text"
                  value={settingsForm.welcomeIntro}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, welcomeIntro: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Brödtext (välkomstbrev & regler)
              </label>
              <textarea
                rows={10}
                value={settingsForm.welcomeBody}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, welcomeBody: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed"
              />
            </div>
            <button
              type="button"
              onClick={() => handleSaveSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
            >
              <Save className="h-4 w-4" />
              Spara välkomstbrev
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: ARCHIVE & STADGAR ==================== */}
      {tab === 'archive' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Dokument & Årsstämma ({data.archiveLinks.length})
            </h2>
            <button
              onClick={() => {
                setEditingArchiveId(null);
                setArchiveForm({
                  section: 'arsarkiv',
                  year: String(new Date().getFullYear()),
                  title: '',
                  description: '',
                  url: '',
                  documentId: '',
                });
                setShowArchiveForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Lägg till dokument
            </button>
          </div>

          {showArchiveForm && (
            <form
              onSubmit={handleSaveArchive}
              className="bg-white rounded-2xl border-2 border-emerald-700/25 p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-900">
                  {editingArchiveId
                    ? 'Redigera dokument i Övrigt / Årsstämma'
                    : 'Lägg till dokument i Övrigt / Årsstämma'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowArchiveForm(false);
                    setEditingArchiveId(null);
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Sektion</label>
                  <select
                    value={archiveForm.section}
                    onChange={(e) =>
                      setArchiveForm({
                        ...archiveForm,
                        section: e.target.value as 'stadgar' | 'arsarkiv',
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="arsarkiv">Årsstämma</option>
                    <option value="stadgar">Övrigt</option>
                  </select>
                </div>
                {archiveForm.section === 'arsarkiv' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">År</label>
                    <input
                      type="text"
                      value={archiveForm.year}
                      onChange={(e) => setArchiveForm({ ...archiveForm, year: e.target.value })}
                      placeholder="2026"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                )}
                <div className={archiveForm.section === 'arsarkiv' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Titel *</label>
                  <input
                    type="text"
                    required
                    value={archiveForm.title}
                    onChange={(e) => setArchiveForm({ ...archiveForm, title: e.target.value })}
                    placeholder="t.ex. Protokoll Årsstämma 2026"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kort beskrivning
                </label>
                <input
                  type="text"
                  value={archiveForm.description}
                  onChange={(e) => setArchiveForm({ ...archiveForm, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Välj uppladdat dokument eller ladda upp ny fil
                  </label>
                  <select
                    value={archiveForm.documentId}
                    onChange={(e) => setArchiveForm({ ...archiveForm, documentId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Ingen kopplad fil (använd extern URL nedan)</option>
                    {data.publicDocuments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.folder}: {d.title} ({d.file_name})
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-semibold cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingArchiveFile ? 'Laddar upp fil...' : 'Ladda upp ny fil (PDF m.m.)'}
                    <input
                      type="file"
                      disabled={uploadingArchiveFile}
                      onChange={handleUploadArchiveFile}
                      className="hidden"
                    />
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    Eller extern PDF-/webblänk
                  </label>
                  <input
                    type="url"
                    value={archiveForm.url}
                    onChange={(e) => setArchiveForm({ ...archiveForm, url: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowArchiveForm(false);
                    setEditingArchiveId(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={uploadingArchiveFile}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-60 cursor-pointer"
                >
                  {editingArchiveId ? 'Spara ändringar' : 'Lägg till i arkivet'}
                </button>
              </div>
            </form>
          )}

          {/* Filter bar: Alla / Övrigt / Årsstämma + År */}
          {(() => {
            const ovrigtCount = data.archiveLinks.filter((l) => l.section === 'stadgar').length;
            const arsstammaCount = data.archiveLinks.filter((l) => l.section === 'arsarkiv').length;
            const archiveYears = Array.from(
              new Set(
                data.archiveLinks
                  .filter((l) => l.section === 'arsarkiv' && l.year)
                  .map((l) => String(l.year))
              )
            ).sort((a, b) => b.localeCompare(a));

            const filteredArchiveLinks = data.archiveLinks.filter((link) => {
              if (archiveSectionFilter === 'stadgar' && link.section !== 'stadgar') return false;
              if (archiveSectionFilter === 'arsarkiv' && link.section !== 'arsarkiv') return false;
              if (archiveSectionFilter !== 'stadgar' && archiveYearFilter !== 'all') {
                return link.section === 'arsarkiv' && String(link.year || '') === archiveYearFilter;
              }
              return true;
            });

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all', label: 'Alla', count: data.archiveLinks.length },
                      { id: 'stadgar', label: 'Övrigt', count: ovrigtCount },
                      { id: 'arsarkiv', label: 'Årsstämma', count: arsstammaCount },
                    ].map((f) => {
                      const active = archiveSectionFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            const next = f.id as 'all' | 'stadgar' | 'arsarkiv';
                            setArchiveSectionFilter(next);
                            if (next === 'stadgar') setArchiveYearFilter('all');
                          }}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0D2C2B] text-white border-[#0D2C2B] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span>{f.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                              active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {f.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {archiveSectionFilter !== 'stadgar' && archiveYears.length > 0 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-600">År:</label>
                      <select
                        value={archiveYearFilter}
                        onChange={(e) => setArchiveYearFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20"
                      >
                        <option value="all">Alla år</option>
                        {archiveYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100">
                  {filteredArchiveLinks.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-slate-500">
                      Inga dokument matchar valt filter.
                    </div>
                  ) : (
                    filteredArchiveLinks.map((link) => {
                      const groupKey = `${link.section}::${link.year || ''}`;
                      const groupItems = data.archiveLinks.filter(
                        (l) => `${l.section}::${l.year || ''}` === groupKey
                      );
                      const gIdx = groupItems.findIndex((l) => l.id === link.id);
                      return (
                        <div
                          key={link.id}
                          className="px-6 py-4 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-slate-700">
                                {link.section === 'stadgar' ? 'Övrigt' : `Årsstämma ${link.year}`}
                              </span>
                              {link.document_id && (
                                <span className="text-emerald-700 font-semibold">Kopplad uppladdad fil</span>
                              )}
                            </div>
                            <div className="font-semibold text-sm text-slate-900 mt-1">{link.title}</div>
                            {link.description && (
                              <div className="text-xs text-slate-500">{link.description}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditArchive(link)}
                              title="Redigera dokument"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={gIdx <= 0}
                              onClick={() => handleMoveArchive(link, -1)}
                              title="Flytta upp"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={gIdx >= groupItems.length - 1}
                              onClick={() => handleMoveArchive(link, 1)}
                              title="Flytta ner"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteArchive(link.id)}
                              title="Ta bort"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};

