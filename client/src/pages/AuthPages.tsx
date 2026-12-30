import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api';
import { ROLE_LABELS, type RoleId } from '../types';

export const LoginPage: React.FC = () => {
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte logga in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickLogin = async () => {
    setError('');
    setSubmitting(true);
    try {
      await demoLogin();
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte logga in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link to="/" className="flex items-center justify-center gap-2.5 mb-6">
          <div className="h-10 w-10 rounded-xl bg-[#0D2C2B] text-emerald-300 flex items-center justify-center">
            <FileText className="h-5 w-5" />
          </div>
          <div className="text-left">
            <div className="font-display font-bold text-lg text-slate-900 leading-tight">
              Västra Ingarö Vägförening
            </div>
            <div className="text-xs font-semibold text-emerald-800">Digitalt Styrelserum</div>
          </div>
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Logga in i Digitalt Styrelserum
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Inloggning för styrelse, revisorer och funktionärer i Västra Ingarö Vägförening.
          </p>

          {error && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                E-postadress
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="namn@vivf.se"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Lösenord
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0D2C2B] text-white font-semibold text-sm hover:bg-[#144341] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Loggar in...' : 'Logga in'}
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-slate-200">
            <button
              type="button"
              onClick={handleQuickLogin}
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium text-sm hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              Snabbinloggning: Ordförande (Håkan Jonsson)
            </button>
          </div>

          <p className="mt-5 text-center text-xs text-slate-500 leading-relaxed">
            Saknar du inloggning? Kontakta styrelsen så skickar vi en personlig inbjudningslänk.
          </p>

          <div className="mt-4 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Tillbaka till vivf.se
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export const InviteAcceptPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const { refreshMe } = useAuth();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<{
    email: string;
    name: string | null;
    role: RoleId;
    title: string | null;
    orgName: string;
  } | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiRequest<{
      email: string;
      name: string | null;
      role: RoleId;
      title: string | null;
      orgName: string;
    }>(`/api/auth/invite/${token}`)
      .then((data) => {
        setInvite(data);
        if (data.name) setName(data.name);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Ogiltig inbjudan.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError('');
    setSubmitting(true);
    try {
      await apiRequest(`/api/auth/invite/${token}/accept`, {
        method: 'POST',
        body: JSON.stringify({ name, password, phone }),
      });
      await refreshMe();
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte acceptera inbjudan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold uppercase tracking-wider mb-2">
          <UserPlus className="h-4 w-4" />
          Inbjudan till Digitalt Styrelserum
        </div>

        {loading ? (
          <p className="text-sm text-slate-600 py-8 text-center">Kontrollerar inbjudan...</p>
        ) : !invite ? (
          <div className="space-y-4">
            <h1 className="font-display text-xl font-bold text-slate-900">Ogiltig inbjudan</h1>
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {error}
            </p>
            <Link to="/login" className="text-sm font-semibold text-[#0D2C2B] hover:underline">
              Gå till inloggning
            </Link>
          </div>
        ) : (
          <>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Välkommen till {invite.orgName}
            </h1>
            <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200/80 p-3.5 text-sm text-emerald-950 space-y-1">
              <div>
                <span className="text-emerald-800">E-post:</span> <strong>{invite.email}</strong>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                <span>Tilldelad roll:</span>{' '}
                <strong>{ROLE_LABELS[invite.role] || invite.role}</strong>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleAccept} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Ditt namn *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Telefon (valfritt)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Välj lösenord (minst 5 tecken) *
                </label>
                <input
                  type="password"
                  required
                  minLength={5}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2C2B]/25 focus:border-[#0D2C2B]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0D2C2B] text-white font-semibold text-sm hover:bg-[#144341] transition-colors cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Aktiverar konto...' : 'Aktivera mitt konto'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
