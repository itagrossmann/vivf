import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  Clock,
  MapPin,
  Plus,
  X,
} from 'lucide-react';
import { apiRequest } from '../api';
import { useAuth } from '../context/AuthContext';
import { MEETING_TYPE_LABELS, type Meeting } from '../types';

export const MeetingsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const currentYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [showNewModal, setShowNewModal] = useState(searchParams.get('new') === '1');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    meetingType: 'ordinarie',
    date: new Date().toISOString().slice(0, 10),
    startTime: '18:30',
    endTime: '20:30',
    location: '',
    meetingLink: '',
    noticeText: '',
    useStandardAgenda: true,
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const mRes = await apiRequest<{ meetings: Meeting[] }>('/api/meetings');
      setMeetings(mRes.meetings);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowNewModal(true);
    }
  }, [searchParams]);

  const closeModal = () => {
    setShowNewModal(false);
    if (searchParams.has('new')) {
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const typeLabel = MEETING_TYPE_LABELS[form.meetingType] || 'Styrelsemöte';
      const autoTitle = `${typeLabel} — ${form.date}`;
      const res = await apiRequest<{ id: string }>('/api/meetings', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          title: autoTitle,
          meetingNumber: '',
        }),
      });
      closeModal();
      navigate(`/app/meetings/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte skapa möte.');
    } finally {
      setCreating(false);
    }
  };

  const availableYears = Array.from(
    new Set([
      currentYear,
      ...meetings
        .map((m) => (m.date || '').slice(0, 4))
        .filter((y) => /^\d{4}$/.test(y)),
    ])
  ).sort((a, b) => b.localeCompare(a));

  const filtered = meetings.filter((m) => {
    if (selectedYear !== 'alla' && !(m.date || '').startsWith(selectedYear)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Styrelsemöten & Protokoll
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Hantera kallelser, dagordningar, närvarolistor och protokoll.
          </p>
        </div>

        {hasPermission('meetings:manage') && (
          <button
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] transition-colors shadow-xs cursor-pointer self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Skapa nytt möte
          </button>
        )}
      </div>

      {/* Year Filter */}
      <div className="flex items-center">
        <div className="inline-flex items-center gap-2 bg-white px-3.5 py-2 rounded-xl border border-slate-200 w-fit">
          <CalendarDays className="h-4 w-4 text-slate-400" />
          <label htmlFor="meetings-year-filter" className="text-xs font-semibold text-slate-500">
            År:
          </label>
          <select
            id="meetings-year-filter"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="alla">Alla år</option>
          </select>
        </div>
      </div>

      {/* Meetings list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <CalendarDays className="h-11 w-11 text-slate-300 mx-auto mb-3" />
          <h3 className="font-display font-bold text-slate-900">Inga möten hittades</h3>
          <p className="text-sm text-slate-500 mt-1">
            {selectedYear === 'alla'
              ? 'Skapa ert första styrelsemöte för att bygga dagordning och protokoll.'
              : `Inga möten skapade för ${selectedYear}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
              <Link
                key={m.id}
                to={`/app/meetings/${m.id}`}
                className="block bg-white rounded-2xl border border-slate-200/90 p-5 hover:border-emerald-400 hover:shadow-sm transition-all"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="rounded-xl bg-[#0D2C2B]/6 border border-[#0D2C2B]/10 px-3.5 py-2.5 text-center shrink-0 min-w-[74px]">
                      <div className="text-[11px] font-semibold uppercase text-emerald-800">
                        {new Date(`${m.date}T12:00:00`).toLocaleDateString('sv-SE', {
                          month: 'short',
                        })}
                      </div>
                      <div className="font-display text-xl font-bold text-slate-900 leading-tight">
                        {new Date(`${m.date}T12:00:00`).getDate()}
                      </div>
                      <div className="text-[10px] text-slate-500">{m.date.slice(0, 4)}</div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {m.meeting_number && (
                          <span className="text-xs font-mono font-semibold text-slate-500">
                            #{m.meeting_number}
                          </span>
                        )}
                        <h3 className="font-display font-bold text-base text-slate-900">
                          {m.title}
                        </h3>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          kl. {m.start_time}
                          {m.end_time ? `–${m.end_time}` : ''}
                        </span>
                        {m.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-slate-400" />
                            {m.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                    <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                      <div className="font-bold text-slate-900">{m.agenda_count ?? 0}</div>
                      <div className="text-[10px] text-slate-500">Punkter</div>
                    </div>
                    <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                      <div className="font-bold text-slate-900">{m.doc_count ?? 0}</div>
                      <div className="text-[10px] text-slate-500">Underlag</div>
                    </div>
                  </div>
                </div>
              </Link>
          ))}
        </div>
      )}

      {/* New Meeting Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Skapa nytt styrelsemöte
              </h2>
              <button
                onClick={closeModal}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Mötestyp
                </label>
                <select
                  value={form.meetingType}
                  onChange={(e) => setForm({ ...form, meetingType: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                >
                  {Object.entries(MEETING_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Datum *</label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Start *</label>
                  <input
                    type="time"
                    required
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Slut</label>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Plats</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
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
                    value={form.meetingLink}
                    onChange={(e) => setForm({ ...form, meetingLink: e.target.value })}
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
                  rows={2}
                  value={form.noticeText}
                  onChange={(e) => setForm({ ...form, noticeText: e.target.value })}
                  placeholder="Välkommen till styrelsemöte..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.useStandardAgenda}
                  onChange={(e) => setForm({ ...form, useStandardAgenda: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 text-[#0D2C2B] focus:ring-[#0D2C2B]"
                />
                <div className="text-sm">
                  <div className="font-semibold text-emerald-950">
                    Fyll i svensk standarddagordning automatiskt
                  </div>
                  <div className="text-xs text-emerald-800/80">
                    Lägger till §1 Mötets öppnande, §2 Val av justerare, §3 Godkännande av dagordning,
                    §4 Föregående protokoll, §5 Ekonomi m.fl.
                  </div>
                </div>
              </label>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Skapar...' : 'Skapa möte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

