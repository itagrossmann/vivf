import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Mic, Save, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api';
import { useAuth } from '../context/AuthContext';
import { ORG_TYPE_LABELS } from '../types';

export const SettingsPage: React.FC = () => {
  const { refreshMe } = useAuth();
  const [form, setForm] = useState({
    name: '',
    orgNumber: '',
    orgType: 'ideell',
    description: '',
    transcriptionProvider: 'local',
    transcriptionApiKey: '',
  });
  const [hasStoredApiKey, setHasStoredApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{
      organization: {
        name: string;
        org_number: string | null;
        org_type: string;
        description: string | null;
      };
      transcriptionConfig?: {
        provider: string;
        hasApiKey: boolean;
      };
    }>('/api/dashboard/organization')
      .then((res) => {
        setForm({
          name: res.organization.name || '',
          orgNumber: res.organization.org_number || '',
          orgType: res.organization.org_type || 'ideell',
          description: res.organization.description || '',
          transcriptionProvider: res.transcriptionConfig?.provider || 'local',
          transcriptionApiKey: '',
        });
        setHasStoredApiKey(Boolean(res.transcriptionConfig?.hasApiKey));
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const res = await apiRequest<{
        transcriptionConfig?: { provider: string; hasApiKey: boolean };
      }>('/api/dashboard/organization', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await refreshMe();
      setHasStoredApiKey(Boolean(res.transcriptionConfig?.hasApiKey));
      setForm((prev) => ({ ...prev, transcriptionApiKey: '' }));
      setSavedMsg('Föreningsinställningarna har sparats.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte spara.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Laddar föreningsinställningar...</div>;
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Föreningsinställningar
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Uppgifterna visas i sidhuvudet på era mötesprotokoll och inbjudningar.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
          <Building2 className="h-4 w-4 text-emerald-700" />
          Grunduppgifter
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {savedMsg}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Föreningens namn *
          </label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Föreningstyp
            </label>
            <select
              value={form.orgType}
              onChange={(e) => setForm({ ...form, orgType: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
            >
              {Object.entries(ORG_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Organisationsnummer
            </label>
            <input
              type="text"
              value={form.orgNumber}
              onChange={(e) => setForm({ ...form, orgNumber: e.target.value })}
              placeholder="769618-4821"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Beskrivning
          </label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Kort beskrivning av föreningen och styrelsens arbetsrutiner..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
          />
        </div>

        {/* AI Transcription Settings */}
        <div className="pt-5 border-t border-slate-200 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Mic className="h-4 w-4 text-emerald-700" />
            AI-transkribering av mötesinspelningar
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Som standard används <strong>inbyggd lokal AI (Whisper)</strong> direkt i webbläsaren —
            helt gratis, utan API-nyckel och utan att ljudet skickas till någon tredje part. För extra
            snabb transkribering av långa möten kan ni valfritt ansluta en molntjänst nedan.
          </p>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Standardmotor för transkribering
            </label>
            <select
              value={form.transcriptionProvider}
              onChange={(e) => setForm({ ...form, transcriptionProvider: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="local">Lokal AI i webbläsaren (Whisper — rekommenderad, gratis)</option>
              <option value="openai">OpenAI Whisper API (kräver egen API-nyckel)</option>
              <option value="gemini">Google Gemini API (kräver egen API-nyckel)</option>
              <option value="groq">Groq Whisper Large v3 (kräver egen API-nyckel)</option>
            </select>
          </div>

          {form.transcriptionProvider !== 'local' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                API-nyckel ({form.transcriptionProvider.toUpperCase()})
              </label>
              <input
                type="password"
                value={form.transcriptionApiKey}
                onChange={(e) => setForm({ ...form, transcriptionApiKey: e.target.value })}
                placeholder={
                  hasStoredApiKey
                    ? '•••••••••••••••• (sparad — lämna tomt för att behålla)'
                    : 'Klistra in API-nyckel...'
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
              />
              {hasStoredApiKey && (
                <div className="mt-1.5 inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  API-nyckel är sparad säkert på servern.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] transition-colors cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Sparar...' : 'Spara ändringar'}
          </button>
        </div>
      </form>
    </div>
  );
};

