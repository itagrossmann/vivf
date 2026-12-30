import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  ListOrdered,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatFileSize } from '../api';
import { useAuth } from '../context/AuthContext';
import { MeetingRecordingsPanel } from '../components/MeetingRecordingsPanel';
import {
  MEETING_TYPE_LABELS,
  type AgendaItem,
  type DocumentItem,
  type Meeting,
  type MeetingAttendee,
} from '../types';

interface MeetingDetailPayload {
  meeting: Meeting;
  attendees: MeetingAttendee[];
  agendaItems: AgendaItem[];
  documents: DocumentItem[];
  orgUsers: Array<{ id: string; name: string; email: string; role: string; title: string | null }>;
}

const ATTENDANCE_LABELS: Record<string, string> = {
  kallad: 'Kallad',
  narvarande: 'Närvarande',
  anmalt_forhinder: 'Anmält förhinder',
  franvarande: 'Frånvarande',
};

export const MeetingDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission } = useAuth();

  const paramTab = searchParams.get('tab');
  const initialTab: 'overview' | 'agenda' | 'recordings' | 'docs' =
    paramTab === 'overview' || paramTab === 'agenda' || paramTab === 'recordings' || paramTab === 'docs'
      ? paramTab
      : 'agenda';
  const [activeTab, setActiveTab] = useState<'overview' | 'agenda' | 'recordings' | 'docs'>(
    initialTab
  );

  const [data, setData] = useState<MeetingDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add agenda item state
  const [newItem, setNewItem] = useState({
    title: '',
    itemType: 'beslut',
    presenter: '',
    durationMinutes: 15,
    description: '',
  });
  const [showAddAgenda, setShowAddAgenda] = useState(false);

  // Edit existing agenda item inline
  const [editingAgendaId, setEditingAgendaId] = useState<string | null>(null);
  const [editAgendaForm, setEditAgendaForm] = useState({
    title: '',
    itemType: 'diskussion',
    presenter: '',
    durationMinutes: 10,
    description: '',
  });
  const [savingAgendaEdit, setSavingAgendaEdit] = useState(false);

  // Quick upload doc attached to this meeting
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  // Edit meeting information modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [addAttendeeUserId, setAddAttendeeUserId] = useState('');
  const [editForm, setEditForm] = useState({
    meetingType: 'ordinarie',
    date: '',
    startTime: '',
    endTime: '',
    location: '',
    meetingLink: '',
    noticeText: '',
  });

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4000);
  };

  const fetchMeeting = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiRequest<MeetingDetailPayload>(`/api/meetings/${id}`);
      setData(res);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ladda mötet.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchMeeting();
  }, [fetchMeeting]);

  const switchTab = (tab: 'overview' | 'agenda' | 'recordings' | 'docs') => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  if (loading) {
    return <div className="text-sm text-slate-500 py-10">Laddar mötesrum...</div>;
  }

  if (!data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-slate-700 font-medium">Mötet kunde inte hittas.</p>
        <Link to="/app/meetings" className="text-sm text-[#0D2C2B] font-semibold mt-2 inline-block">
          Tillbaka till möten
        </Link>
      </div>
    );
  }

  const { meeting, attendees, agendaItems, documents, orgUsers } = data;
  const availableUsersToAdd = orgUsers
    .filter((u) => !attendees.some((a) => a.user_id === u.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const canManageMeeting = hasPermission('meetings:manage');
  const canEditAgenda = hasPermission('agenda:edit');
  const canEditMinutes = hasPermission('minutes:edit');

  const isRecordingTabDoc = (d: DocumentItem) =>
    d.folder === 'Protokoll' ||
    d.description === 'Färdig protokollfil (Word)' ||
    d.description === 'Importerad transkribering' ||
    d.description === 'Ljudinspelning från möte' ||
    d.description === 'Automatisk transkribering från ljudinspelning';

  const underlagDocs = documents.filter((d) => !isRecordingTabDoc(d));

  const openEditModal = () => {
    setEditForm({
      meetingType: meeting.meeting_type || 'ordinarie',
      date: meeting.date || '',
      startTime: meeting.start_time || '',
      endTime: meeting.end_time || '',
      location: meeting.location || '',
      meetingLink: meeting.meeting_link || '',
      noticeText: meeting.notice_text || '',
    });
    setShowEditModal(true);
  };

  const handleSaveMeetingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const oldAutoTitle = `${MEETING_TYPE_LABELS[meeting.meeting_type] || 'Styrelsemöte'} — ${meeting.date}`;
      const newAutoTitle = `${MEETING_TYPE_LABELS[editForm.meetingType] || 'Styrelsemöte'} — ${editForm.date}`;
      const nextTitle = meeting.title === oldAutoTitle ? newAutoTitle : meeting.title;

      await apiRequest(`/api/meetings/${meeting.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: nextTitle,
          meetingType: editForm.meetingType,
          meetingNumber: meeting.meeting_number,
          date: editForm.date,
          startTime: editForm.startTime,
          endTime: editForm.endTime.trim() || null,
          location: editForm.location.trim() || null,
          meetingLink: editForm.meetingLink.trim() || null,
          status: meeting.status,
          noticeText: editForm.noticeText.trim() || null,
          chairUserId: meeting.chair_user_id,
          secretaryUserId: meeting.secretary_user_id,
          adjusterUserId: meeting.adjuster_user_id,
        }),
      });
      await fetchMeeting();
      setShowEditModal(false);
      notify('ok', 'Mötesinformationen har uppdaterats.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte uppdatera mötet.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteMeeting = async () => {
    if (!window.confirm('Vill du permanent ta bort detta möte inklusive dagordning och protokoll?')) {
      return;
    }
    try {
      await apiRequest(`/api/meetings/${meeting.id}`, { method: 'DELETE' });
      navigate('/app/meetings');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ta bort mötet.');
    }
  };

  const handleAttendeeChange = async (userId: string, status: string) => {
    try {
      await apiRequest(`/api/meetings/${meeting.id}/attendees`, {
        method: 'PUT',
        body: JSON.stringify({ userId, status }),
      });
      await fetchMeeting();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte uppdatera närvaro.');
    }
  };

  const handleAddAttendee = async () => {
    if (!addAttendeeUserId) return;
    try {
      await apiRequest(`/api/meetings/${meeting.id}/attendees`, {
        method: 'PUT',
        body: JSON.stringify({ userId: addAttendeeUserId, status: 'kallad' }),
      });
      setAddAttendeeUserId('');
      await fetchMeeting();
      notify('ok', 'Deltagare tillagd i närvarolistan.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte lägga till deltagare.');
    }
  };

  const handleRemoveAttendee = async (userId: string, name: string) => {
    try {
      await apiRequest(`/api/meetings/${meeting.id}/attendees/${userId}`, {
        method: 'DELETE',
      });
      await fetchMeeting();
      notify('ok', `${name} togs bort från närvarolistan.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ta bort deltagare.');
    }
  };

  const handleApplyTemplate = async () => {
    try {
      await apiRequest(`/api/meetings/${meeting.id}/agenda/template`, { method: 'POST' });
      await fetchMeeting();
      notify('ok', 'Svensk standarddagordning lades till.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte lägga till mall.');
    }
  };

  const handleAddAgendaItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/meetings/${meeting.id}/agenda`, {
        method: 'POST',
        body: JSON.stringify(newItem),
      });
      setNewItem({ title: '', itemType: 'beslut', presenter: '', durationMinutes: 15, description: '' });
      setShowAddAgenda(false);
      await fetchMeeting();
      notify('ok', 'Dagordningspunkt tillagd.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte lägga till punkt.');
    }
  };

  const handleMoveAgenda = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= agendaItems.length) return;
    const ids = agendaItems.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    await apiRequest(`/api/meetings/${meeting.id}/agenda/reorder`, {
      method: 'POST',
      body: JSON.stringify({ orderedIds: ids }),
    });
    await fetchMeeting();
  };

  const startEditAgenda = (item: AgendaItem) => {
    setEditingAgendaId(item.id);
    setEditAgendaForm({
      title: item.title,
      itemType: item.item_type,
      presenter: item.presenter || '',
      durationMinutes: Number(item.duration_minutes) || 10,
      description: item.description || '',
    });
  };

  const handleSaveAgendaEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgendaId || !editAgendaForm.title.trim()) return;
    setSavingAgendaEdit(true);
    try {
      await apiRequest(`/api/meetings/${meeting.id}/agenda/${editingAgendaId}`, {
        method: 'PUT',
        body: JSON.stringify(editAgendaForm),
      });
      setEditingAgendaId(null);
      await fetchMeeting();
      notify('ok', 'Dagordningspunkten har uppdaterats.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte uppdatera punkt.');
    } finally {
      setSavingAgendaEdit(false);
    }
  };

  const handleDeleteAgenda = async (itemId: string) => {
    if (!window.confirm('Ta bort denna dagordningspunkt?')) return;
    await apiRequest(`/api/meetings/${meeting.id}/agenda/${itemId}`, { method: 'DELETE' });
    await fetchMeeting();
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('title', uploadTitle || uploadFile.name);
      fd.append('folder', 'Underlag');
      fd.append('accessLevel', 'board');
      fd.append('meetingId', meeting.id);

      await apiRequest('/api/documents', { method: 'POST', body: fd });
      setUploadFile(null);
      setUploadTitle('');
      await fetchMeeting();
      notify('ok', 'Underlag uppladdat och kopplat till mötet.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Uppladdningen misslyckades.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Back + Header (hidden on print) */}
      <div className="no-print space-y-4">
        <Link
          to="/app/meetings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Tillbaka till styrelsemöten
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                {meeting.title}
              </h1>
              {canManageMeeting && (
                <button
                  type="button"
                  onClick={openEditModal}
                  title="Uppdatera information"
                  aria-label="Uppdatera information"
                  className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-slate-400" />
                {formatDateSv(meeting.date)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-slate-400" />
                kl. {meeting.start_time}
                {meeting.end_time ? `–${meeting.end_time}` : ''}
              </span>
              {meeting.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {meeting.location}
                </span>
              )}
              {meeting.meeting_link && (
                <a
                  href={meeting.meeting_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-800 font-medium hover:underline"
                >
                  Anslut digitalt <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageMeeting && (
              <button
                onClick={handleDeleteMeeting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Ta bort
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Tab Bar */}
        <div className="border-b border-slate-200 flex overflow-x-auto gap-1">
          {[
            { id: 'agenda', label: `Dagordning (${agendaItems.length})`, icon: ListOrdered },
            { id: 'docs', label: `Underlag (${underlagDocs.length})`, icon: FolderArchive },
            { id: 'overview', label: 'Närvaro', icon: Users },
            { id: 'recordings', label: 'Protokoll', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => switchTab(t.id as typeof activeTab)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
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
      </div>

      {/* TAB 1: OVERVIEW & ATTENDANCE */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Attendance */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Närvarolista
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {attendees.filter((a) => a.status === 'narvarande').length} av{' '}
                  {attendees.length} markerade som närvarande
                </p>
              </div>
              {canManageMeeting && availableUsersToAdd.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={addAttendeeUserId}
                    onChange={(e) => setAddAttendeeUserId(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">Lägg till användare...</option>
                    {availableUsersToAdd.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                        {u.title ? ` (${u.title})` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!addAttendeeUserId}
                    onClick={handleAddAttendee}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Lägg till
                  </button>
                </div>
              )}
            </div>
            {attendees.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Inga deltagare tillagda ännu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {attendees.map((att) => (
                  <div
                    key={att.id}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-medium text-sm text-slate-900">{att.name}</div>
                      <div className="text-xs text-slate-500">
                        {att.user_title || att.meeting_role} · {att.email}
                      </div>
                    </div>
                    {canManageMeeting ? (
                      <div className="flex items-center gap-2">
                        <select
                          value={att.status}
                          onChange={(e) => handleAttendeeChange(att.user_id, e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          {Object.entries(ATTENDANCE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttendee(att.user_id, att.name)}
                          title="Ta bort från närvarolistan"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 w-fit">
                        {ATTENDANCE_LABELS[att.status] || att.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AGENDA BUILDER */}
      {activeTab === 'agenda' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Dagordning ({agendaItems.length} punkter)
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {agendaItems.length > 0 && (
                <>
                  <a
                    href={`/api/meetings/${meeting.id}/agenda/pdf?inline=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5 text-emerald-800" />
                    PDF
                  </a>
                  <a
                    href={`/api/meetings/${meeting.id}/agenda/pdf?download=1`}
                    title="Ladda ner dagordning som PDF"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Ladda ner
                  </a>
                </>
              )}
              {canEditAgenda && agendaItems.length === 0 && (
                <button
                  onClick={handleApplyTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Lägg in standarddagordning
                </button>
              )}
              {canEditAgenda && (
                <button
                  onClick={() => setShowAddAgenda((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ny dagordningspunkt
                </button>
              )}
            </div>
          </div>

          {showAddAgenda && canEditAgenda && (
            <form
              onSubmit={handleAddAgendaItem}
              className="bg-white rounded-2xl border-2 border-emerald-700/25 p-5 shadow-sm space-y-4"
            >
              <h3 className="font-display font-bold text-sm text-slate-900">
                Lägg till punkt § {agendaItems.length + 1}
              </h3>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Rubrik *
                </label>
                <input
                  type="text"
                  required
                  value={newItem.title}
                  onChange={(e) => setNewItem({ ...newItem, title: e.target.value })}
                  placeholder="t.ex. Beslut om ny underhållsplan"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Beskrivning / beslutsförslag
                </label>
                <textarea
                  rows={4}
                  value={newItem.description}
                  onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                  placeholder="Underlag, bakgrund eller förslag till beslut inför punkten..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddAgenda(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer"
                >
                  Lägg till punkt
                </button>
              </div>
            </form>
          )}

          {agendaItems.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
              <ListOrdered className="h-10 w-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">Dagordningen är tom.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {agendaItems.map((item, idx) => {
                const linkedDocs = documents.filter((d) => d.agenda_item_id === item.id);
                const isEditing = editingAgendaId === item.id;

                if (isEditing && canEditAgenda) {
                  return (
                    <form
                      key={item.id}
                      onSubmit={handleSaveAgendaEdit}
                      className="bg-white rounded-2xl border-2 border-emerald-700/30 p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-lg bg-[#0D2C2B] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                            § {idx + 1}
                          </div>
                          <h3 className="font-display font-bold text-sm text-slate-900">
                            Redigera dagordningspunkt
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingAgendaId(null)}
                          className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Rubrik *
                        </label>
                        <input
                          type="text"
                          required
                          value={editAgendaForm.title}
                          onChange={(e) =>
                            setEditAgendaForm({ ...editAgendaForm, title: e.target.value })
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Beskrivning / beslutsförslag
                        </label>
                        <textarea
                          rows={4}
                          value={editAgendaForm.description}
                          onChange={(e) =>
                            setEditAgendaForm({ ...editAgendaForm, description: e.target.value })
                          }
                          placeholder="Underlag, bakgrund eller förslag till beslut inför punkten..."
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/20 focus:border-[#0D2C2B]"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingAgendaId(null)}
                          className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Avbryt
                        </button>
                        <button
                          type="submit"
                          disabled={savingAgendaEdit}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-60 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingAgendaEdit ? 'Sparar...' : 'Spara ändringar'}
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-[#0D2C2B] text-white font-display font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        § {idx + 1}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm sm:text-base text-slate-900">
                          {item.title}
                        </h3>
                        {item.description && (
                          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed whitespace-pre-wrap">
                            {item.description}
                          </p>
                        )}
                        {linkedDocs.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {linkedDocs.map((doc) => (
                              <a
                                key={doc.id}
                                href={`/api/documents/${doc.id}/download`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 text-xs font-medium text-slate-700 hover:text-emerald-900"
                              >
                                <FileText className="h-3.5 w-3.5 text-emerald-700" />
                                {doc.title}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {canEditAgenda && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => startEditAgenda(item)}
                          title="Redigera punkt"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleMoveAgenda(idx, -1)}
                          disabled={idx === 0}
                          title="Flytta upp"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleMoveAgenda(idx, 1)}
                          disabled={idx === agendaItems.length - 1}
                          title="Flytta ner"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteAgenda(item.id)}
                          title="Ta bort punkt"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RECORDINGS, TRANSCRIPTS & WORD PROTOCOL */}
      {activeTab === 'recordings' && (
        <MeetingRecordingsPanel
          meetingId={meeting.id}
          agendaItems={agendaItems}
          documents={documents}
          canEditMinutes={canEditMinutes}
          onMinutesUpdated={fetchMeeting}
          onNotify={notify}
        />
      )}

      {/* TAB 5: MEETING DOCUMENTS */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="font-display font-bold text-base text-slate-900">
                Bifogade underlag till mötet
              </h2>
            </div>
            {underlagDocs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Inga underlag är bifogade till detta möte ännu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {underlagDocs.map((doc) => {
                  const linkedAgenda = agendaItems.find((a) => a.id === doc.agenda_item_id);
                  return (
                    <div
                      key={doc.id}
                      className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-emerald-900/8 text-emerald-800 flex items-center justify-center shrink-0">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900">
                              {doc.title}
                            </span>
                            {doc.access_level === 'restricted' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                <Lock className="h-2.5 w-2.5" /> Begränsad
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {doc.file_name} · {formatFileSize(doc.file_size)}
                          </div>
                          {linkedAgenda && (
                            <div className="text-xs text-emerald-800 font-medium mt-1">
                              Kopplad till: § {linkedAgenda.sort_order} {linkedAgenda.title}
                            </div>
                          )}
                        </div>
                      </div>
                      <a
                        href={`/api/documents/${doc.id}/download`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Hämta
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {hasPermission('documents:upload') && (
            <form
              onSubmit={handleUploadDoc}
              className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4 h-fit"
            >
              <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <Upload className="h-4 w-4 text-emerald-700" />
                Ladda upp mötesunderlag
              </h3>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fil *</label>
                <input
                  type="file"
                  required
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setUploadFile(f);
                    if (f && !uploadTitle) setUploadTitle(f.name.replace(/\.[^.]+$/, ''));
                  }}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-900 file:font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Titel</label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="t.ex. Offert vägarbete"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={!uploadFile || uploading}
                className="w-full py-2.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-50 cursor-pointer"
              >
                {uploading ? 'Laddar upp...' : 'Ladda upp & bifoga'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Edit Meeting Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Uppdatera mötesinformation
              </h2>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMeetingEdit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Datum *</label>
                  <input
                    type="date"
                    required
                    value={editForm.date}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start *</label>
                  <input
                    type="time"
                    required
                    value={editForm.startTime}
                    onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Slut</label>
                  <input
                    type="time"
                    value={editForm.endTime}
                    onChange={(e) => setEditForm({ ...editForm, endTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Plats</label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    placeholder="Föreningslokalen eller Digitalt"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Videolänk (valfritt)
                  </label>
                  <input
                    type="url"
                    value={editForm.meetingLink}
                    onChange={(e) => setEditForm({ ...editForm, meetingLink: e.target.value })}
                    placeholder="https://meet.google.com/..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Kallelsetext / Information inför mötet
                </label>
                <textarea
                  rows={3}
                  value={editForm.noticeText}
                  onChange={(e) => setEditForm({ ...editForm, noticeText: e.target.value })}
                  placeholder="Välkommen till styrelsemöte..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Sparar...' : 'Spara ändringar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

