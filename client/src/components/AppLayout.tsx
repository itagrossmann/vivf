import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  ExternalLink,
  FileText,
  Globe,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  ShieldCheck,
  Users,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api';
import { ORG_TYPE_LABELS, ROLE_LABELS } from '../types';

const VIVF_TEST_ACCOUNTS = [
  { label: 'Ordförande / Systemadmin (Håkan)', email: 'styrelsen@vivf.se' },
  { label: 'Vice ordförande (Christoffer)', email: 'vice@vivf.se' },
  { label: 'Vägfogde / Sekr. (Claes)', email: 'vagfogde@vivf.se' },
  { label: 'Ledamot (Ita)', email: 'ledamot@vivf.se' },
  { label: 'Revisor (Jan)', email: 'revisor@vivf.se' },
];

export const AppLayout: React.FC = () => {
  const { user, hasPermission, logout, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!user) return null;

  const navItems = [
    {
      to: '/app',
      label: 'Översikt',
      icon: LayoutDashboard,
      end: true,
      visible: true,
    },
    {
      to: '/app/submissions',
      label: 'Inkomna ärenden',
      icon: Inbox,
      end: false,
      visible: hasPermission('website:manage'),
    },
    {
      to: '/app/meetings',
      label: 'Styrelsemöten & Protokoll',
      icon: CalendarDays,
      end: false,
      visible: hasPermission('meetings:view'),
    },
    {
      to: '/app/website',
      label: 'Föreningens hemsida',
      icon: Globe,
      end: false,
      visible: hasPermission('website:manage'),
    },
    {
      to: '/app/chat',
      label: 'Fråge chatt',
      icon: MessageSquareText,
      end: false,
      visible: true,
    },
    {
      to: '/app/users',
      label: 'Användare & Rättigheter',
      icon: Users,
      end: false,
      visible: hasPermission('users:view'),
    },
    {
      to: '/app/settings',
      label: 'Föreningsinställningar',
      icon: Settings,
      end: false,
      visible: hasPermission('org:manage'),
    },
  ].filter((item) => item.visible);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleSwitchDemoRole = async (email: string) => {
    setSwitchingRole(true);
    try {
      await demoLogin(email);
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 5) {
      setPwdFeedback({ type: 'err', text: 'Lösenordet måste vara minst 5 tecken.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'err', text: 'Lösenorden matchar inte.' });
      return;
    }
    setPwdSaving(true);
    setPwdFeedback(null);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setPwdFeedback({ type: 'ok', text: 'Ditt lösenord har uppdaterats!' });
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setShowPwdModal(false);
        setPwdFeedback(null);
      }, 1200);
    } catch (err) {
      setPwdFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kunde inte byta lösenord.',
      });
    } finally {
      setPwdSaving(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0D2C2B] text-white">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <Link to="/app" className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display font-bold text-sm tracking-tight leading-tight">
              Digitalt Styrelserum
            </div>
            <div className="text-[11px] text-emerald-200/70 mt-0.5">Styrelseportal</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-white/70 hover:bg-white/10"
          aria-label="Stäng meny"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Organization card */}
      <div className="mx-3 mt-4 rounded-xl bg-white/[0.06] border border-white/10 p-3.5">
        <div className="flex items-start gap-2.5">
          <Building2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{user.orgName}</div>
            <div className="text-[11px] text-white/60 truncate">
              {ORG_TYPE_LABELS[user.orgType] || user.orgType}
            </div>
            {user.orgNumber && (
              <div className="text-[11px] text-emerald-200/60 mt-0.5">
                Org.nr {user.orgNumber}
              </div>
            )}
            <Link
              to="/"
              target="_blank"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-white transition-colors"
            >
              Öppna publik hemsida
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-500/20 text-white border border-emerald-400/25 shadow-sm'
                    : 'text-white/75 hover:text-white hover:bg-white/[0.06]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Quick role switcher for testing VIVF permissions */}
      <div className="mx-3 mb-3 rounded-xl bg-amber-500/10 border border-amber-400/25 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200 uppercase tracking-wider mb-1.5">
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Byt vy & testa behörighet
        </div>
        <select
          value={user.email}
          disabled={switchingRole}
          onChange={(e) => handleSwitchDemoRole(e.target.value)}
          className="w-full rounded-lg bg-[#09201F] border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          {VIVF_TEST_ACCOUNTS.map((acc) => (
            <option key={acc.email} value={acc.email}>
              {acc.label}
            </option>
          ))}
        </select>
      </div>

      {/* User Footer */}
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-200 text-sm font-bold shrink-0">
            {user.name
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{user.name}</div>
            <div className="flex items-center gap-1 text-[11px] text-emerald-200/75 truncate">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {ROLE_LABELS[user.role]}
                {user.isSystemAdmin ? ' · Systemadmin' : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewPassword('');
              setConfirmPassword('');
              setPwdFeedback(null);
              setShowPwdModal(true);
            }}
            title="Byt lösenord"
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <KeyRound className="h-4 w-4" />
          </button>
          <button
            onClick={handleLogout}
            title="Logga ut"
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7F5]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 fixed inset-y-0 left-0 z-30 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Mobile Topbar */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between bg-white border-b border-slate-200 px-4 py-3 no-print">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Öppna meny"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display font-bold text-slate-900">{user.orgName}</span>
          <span className="text-xs px-2 py-1 rounded-full bg-emerald-50 text-emerald-800 font-medium">
            {ROLE_LABELS[user.role]}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {showPwdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-emerald-700" />
                Byt lösenord
              </h2>
              <button
                type="button"
                onClick={() => setShowPwdModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPassword} className="p-6 space-y-4">
              {pwdFeedback && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                    pwdFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {pwdFeedback.text}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nytt lösenord (minst 5 tecken) *
                </label>
                <input
                  type="password"
                  required
                  minLength={5}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Bekräfta nytt lösenord *
                </label>
                <input
                  type="password"
                  required
                  minLength={5}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPwdModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] disabled:opacity-50 cursor-pointer"
                >
                  {pwdSaving ? 'Sparar...' : 'Spara lösenord'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

