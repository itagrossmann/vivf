import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSignature,
  FolderArchive,
  Inbox,
  Plus,
  Save,
  Users,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatDateTimeSv } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Meeting } from '../types';
import { ROLE_LABELS } from '../types';

interface DashboardData {
  stats: {
    totalMeetings: number;
    upcomingCount: number;
    newSubmissionsCount: number;
    totalSubmissionsCount: number;
    pendingApprovalCount: number;
    approvedMinutesCount: number;
    documentCount: number;
    activeUsersCount: number;
  };
  upcomingMeetings: Meeting[];
  pendingMinutes: Array<{
    id: string;
    title: string;
    meeting_number: string | null;
    date: string;
    approval_count: number;
  }>;
  newSubmissions: Array<{
    id: string;
    case_type: string;
    property_designation: string;
    property_address: string;
    current_owner_name: string;
    occupancy_level: string;
    created_at: string;
  }>;
  alertBanner: {
    alertEnabled: boolean;
    alertLevel: 'info' | 'warning' | 'urgent';
    alertTitle: string;
    alertText: string;
  };
}

export const DashboardPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [alertForm, setAlertForm] = useState({
    alertEnabled: false,
    alertLevel: 'info' as 'info' | 'warning' | 'urgent',
    alertTitle: '',
    alertText: '',
  });
  const [savingAlert, setSavingAlert] = useState(false);
  const [alertSaved, setAlertSaved] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<DashboardData>('/api/dashboard/summary')
      .then((res) => {
        setData(res);
        if (res.alertBanner) {
          setAlertForm(res.alertBanner);
        }
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  const handleSaveAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlert(true);
    setAlertSaved(null);
    try {
      await apiRequest('/api/dashboard/alert', {
        method: 'PUT',
        body: JSON.stringify(alertForm),
      });
      setAlertSaved('Statusbannern har sparats och uppdaterats på hemsidan.');
      setTimeout(() => setAlertSaved(null), 4000);
    } finally {
      setSavingAlert(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-10 w-64 bg-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
          {user?.orgName} · {user ? ROLE_LABELS[user.role] : ''}
          {user?.isSystemAdmin ? ' · Systemadmin' : ''}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
          Hej {user?.name.split(' ')[0]}!
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Här är en överblick över nya inkomna ärenden, kommande styrelsemöten och protokoll att justera.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/app/submissions"
          className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Nya inkomna ärenden
            </span>
            <Inbox className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-slate-900">
            {data.stats.newSubmissionsCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Totalt {data.stats.totalSubmissionsCount} inkomna ärenden & frågor
          </p>
        </Link>

        <Link
          to="/app/meetings"
          className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-amber-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Protokoll för justering
            </span>
            <FileSignature className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-slate-900">
            {data.stats.pendingApprovalCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {data.stats.approvedMinutesCount} färdigjusterade protokoll
          </p>
        </Link>

        <Link
          to="/app/website?tab=externalDocs"
          className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-emerald-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Tillgängliga dokument
            </span>
            <FolderArchive className="h-5 w-5 text-sky-700" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-slate-900">
            {data.stats.documentCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {hasPermission('documents:restricted')
              ? 'Inkl. begränsade dokument'
              : 'Styrelse- & allmänna dokument'}
          </p>
        </Link>

        <Link
          to="/app/users"
          className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-emerald-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Aktiva användare
            </span>
            <Users className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-slate-900">
            {data.stats.activeUsersCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Styrelsemedlemmar & revisorer
          </p>
        </Link>
      </div>

      {/* Main Content */}
      <div className="space-y-6">
        {/* Pending Minutes Alert Card */}
        {data.pendingMinutes.length > 0 && (
          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-base">
              <FileSignature className="h-5 w-5 text-amber-700" />
              Protokoll som väntar på justering
            </div>
            <div className="mt-3 space-y-2.5">
              {data.pendingMinutes.map((pm) => (
                <Link
                  key={pm.id}
                  to={`/app/meetings/${pm.id}?tab=minutes`}
                  className="flex items-center justify-between gap-4 bg-white rounded-xl border border-amber-200/80 px-4 py-3 hover:border-amber-400 transition-colors"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{pm.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Mötesdatum: {formatDateSv(pm.date)} · {pm.approval_count} signering(ar) registrerade
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 shrink-0">
                    Granska & justera
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Upcoming Meetings */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              Kommande styrelsemöten
            </h2>
            <Link
              to="/app/meetings"
              className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
            >
              Alla möten <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data.upcomingMeetings.length === 0 ? (
            <div className="p-8 text-center">
              <CalendarDays className="h-10 w-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">Inga kommande möten inplanerade ännu.</p>
              {hasPermission('meetings:manage') && (
                <Link
                  to="/app/meetings?new=1"
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D2C2B] hover:underline"
                >
                  <Plus className="h-4 w-4" /> Planera första mötet
                </Link>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcomingMeetings.map((m) => (
                <Link
                  key={m.id}
                  to={`/app/meetings/${m.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-start gap-4">
                    <div className="rounded-xl bg-emerald-900/8 border border-emerald-900/10 px-3 py-2 text-center shrink-0 min-w-[64px]">
                      <div className="text-[11px] font-semibold uppercase text-emerald-800">
                        {new Date(`${m.date}T12:00:00`).toLocaleDateString('sv-SE', {
                          month: 'short',
                        })}
                      </div>
                      <div className="font-display text-lg font-bold text-slate-900 leading-tight">
                        {new Date(`${m.date}T12:00:00`).getDate()}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{m.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          kl. {m.start_time}
                          {m.end_time ? `–${m.end_time}` : ''}
                        </span>
                        {m.location && <span>· {m.location}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 shrink-0">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-medium">
                      {m.agenda_count ?? 0} punkter
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-medium">
                      {m.doc_count ?? 0} underlag
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* New Incoming Submissions */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <Inbox className="h-4 w-4 text-amber-600" />
              Nya inkomna ärenden
            </h2>
            <Link
              to="/app/submissions"
              className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
            >
              Alla ärenden <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data.newSubmissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Inga nya ohanterade ärenden just nu.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.newSubmissions.map((sub) => {
                const isQ = sub.case_type === 'Fråga';
                return (
                  <Link
                    key={sub.id}
                    to="/app/submissions"
                    className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                          Nytt
                        </span>
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {isQ
                            ? `Fråga från ${sub.current_owner_name}`
                            : `${sub.case_type}: ${sub.property_designation}${sub.property_address ? ` (${sub.property_address})` : ''}`}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {isQ ? 'Fråga till föreningen' : `${sub.current_owner_name} · ${sub.occupancy_level}`} ·{' '}
                        {formatDateTimeSv(sub.created_at)}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#0D2C2B] shrink-0 inline-flex items-center gap-1">
                      Hantera <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Alert / Driftmeddelande Banner (moved from Website CMS) */}
        {hasPermission('website:manage') && (
          <form
            onSubmit={handleSaveAlert}
            className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                Viktigt driftmeddelande / Statusbanner (t.ex. axeltryck, vägarbete)
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={alertForm.alertEnabled}
                  onChange={(e) =>
                    setAlertForm({ ...alertForm, alertEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-amber-700"
                />
                Visa banner på startsidan
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nivå</label>
                <select
                  value={alertForm.alertLevel}
                  onChange={(e) =>
                    setAlertForm({
                      ...alertForm,
                      alertLevel: e.target.value as 'info' | 'warning' | 'urgent',
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="info">Information (Blå)</option>
                  <option value="warning">Varning / Trafikinfo (Gul)</option>
                  <option value="urgent">Akut avstängning (Röd)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Rubrik</label>
                <input
                  type="text"
                  value={alertForm.alertTitle}
                  onChange={(e) => setAlertForm({ ...alertForm, alertTitle: e.target.value })}
                  placeholder="t.ex. 4 tons axeltrycksbegränsning aktiv"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Meddelandetext
              </label>
              <textarea
                rows={2}
                value={alertForm.alertText}
                onChange={(e) => setAlertForm({ ...alertForm, alertText: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div>
                {alertSaved && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {alertSaved}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={savingAlert}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-60 cursor-pointer shadow-xs"
              >
                <Save className="h-3.5 w-3.5" />
                {savingAlert ? 'Sparar...' : 'Spara statusbanner'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
