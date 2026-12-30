import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Link2,
  Mail,
  Save,
  Send,
  Shield,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatDateSv, formatDateTimeSv } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  ROLE_LABELS,
  type ActivityItem,
  type InvitationItem,
  type OrgUser,
  type PermissionId,
  type PermissionMeta,
  type RoleId,
  type RoleMeta,
} from '../types';

interface UsersPayload {
  users: OrgUser[];
  invitations: InvitationItem[];
  roleMatrix: Record<RoleId, PermissionId[]>;
  roles: RoleMeta[];
  permissionsCatalog: PermissionMeta[];
  activity: ActivityItem[];
}

const ROLE_BADGE_CLS: Record<RoleId, string> = {
  admin: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  chair: 'bg-teal-100 text-teal-900 border-teal-200',
  secretary: 'bg-sky-100 text-sky-900 border-sky-200',
  treasurer: 'bg-amber-100 text-amber-900 border-amber-200',
  member: 'bg-slate-100 text-slate-800 border-slate-200',
  deputy: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  auditor: 'bg-violet-100 text-violet-900 border-violet-200',
};

export const UsersPage: React.FC = () => {
  const { user: currentUser, hasPermission, refreshMe } = useAuth();
  const canManage = hasPermission('users:manage');

  const [data, setData] = useState<UsersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'members' | 'matrix' | 'invites'>('members');
  const [userStatusFilter, setUserStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Invite / Add user modal
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteMode, setInviteMode] = useState<'invite' | 'direct'>('invite');
  const [inviteForm, setInviteForm] = useState({
    name: '',
    email: '',
    role: 'member' as RoleId,
    isSystemAdmin: false,
    title: '',
    phone: '',
    password: '',
  });
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [submittingInvite, setSubmittingInvite] = useState(false);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<OrgUser | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    email: string;
    role: RoleId;
    isSystemAdmin: boolean;
    title: string;
    phone: string;
    address: string;
    newPassword: string;
    isActive: boolean;
    canLogin: boolean;
    showEmailPublic: boolean;
    showTitlePublic: boolean;
    showPhonePublic: boolean;
    showAddressPublic: boolean;
    grant: PermissionId[];
    revoke: PermissionId[];
  } | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [togglingAdminId, setTogglingAdminId] = useState<string | null>(null);
  const [sendingInviteUserId, setSendingInviteUserId] = useState<string | null>(null);
  const [userInviteModal, setUserInviteModal] = useState<{
    name: string;
    email: string;
    url: string;
    expiresAt: string;
  } | null>(null);

  // Role matrix editable draft
  const [matrixDraft, setMatrixDraft] = useState<Record<RoleId, PermissionId[]> | null>(null);
  const [savingMatrix, setSavingMatrix] = useState(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<UsersPayload>('/api/users');
      setData(res);
      setMatrixDraft(res.roleMatrix);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte hämta användare.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingInvite(true);
    setCreatedInviteUrl(null);
    try {
      const res = await apiRequest<{ mode: string; invitePath?: string }>('/api/users/invite', {
        method: 'POST',
        body: JSON.stringify({ ...inviteForm, mode: inviteMode }),
      });
      await loadData();
      if (res.mode === 'invite' && res.invitePath) {
        const fullUrl = `${window.location.origin}${res.invitePath}`;
        setCreatedInviteUrl(fullUrl);
        notify('ok', 'Inbjudningslänk skapad! Kopiera och skicka länken till medlemmen.');
      } else {
        setShowInviteModal(false);
        setInviteForm({
          name: '',
          email: '',
          role: 'member',
          isSystemAdmin: false,
          title: '',
          phone: '',
          password: '',
        });
        notify('ok', 'Nytt användarkonto skapat.');
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte lägga till användare.');
    } finally {
      setSubmittingInvite(false);
    }
  };

  const openEditUser = (u: OrgUser) => {
    setEditingUser(u);
    setEditForm({
      name: u.name,
      email: u.email,
      role: u.role === 'admin' ? 'member' : u.role,
      isSystemAdmin: u.isSystemAdmin,
      title: u.title || '',
      phone: u.phone || '',
      address: u.address || '',
      newPassword: '',
      isActive: u.isActive,
      canLogin: u.canLogin ?? true,
      showEmailPublic: u.showEmailPublic ?? false,
      showTitlePublic: u.showTitlePublic ?? true,
      showPhonePublic: u.showPhonePublic ?? false,
      showAddressPublic: u.showAddressPublic ?? false,
      grant: [...u.customPermissions.grant],
      revoke: [...u.customPermissions.revoke],
    });
  };

  const handleCreateUserInviteLink = async (u: OrgUser) => {
    setSendingInviteUserId(u.id);
    try {
      const res = await apiRequest<{
        invitePath: string;
        email: string;
        name: string;
        expiresAt: string;
      }>(`/api/users/${u.id}/invite-link`, {
        method: 'POST',
      });
      const fullUrl = `${window.location.origin}${res.invitePath}`;
      setUserInviteModal({
        name: res.name,
        email: res.email,
        url: fullUrl,
        expiresAt: res.expiresAt,
      });
      await loadData();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte skapa inbjudningslänk.');
    } finally {
      setSendingInviteUserId(null);
    }
  };

  const handleToggleSystemAdmin = async (u: OrgUser) => {
    setTogglingAdminId(u.id);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          isSystemAdmin: !u.isSystemAdmin,
        }),
      });
      await loadData();
      await refreshMe();
      notify(
        'ok',
        !u.isSystemAdmin
          ? `${u.name} är nu Systemadmin och har full behörighet i systemet.`
          : `Systemadmin-behörigheten har tagits bort för ${u.name}.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ändra Systemadmin.');
    } finally {
      setTogglingAdminId(null);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editForm) return;
    setSavingUser(true);
    try {
      await apiRequest(`/api/users/${editingUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editForm.name,
          email: editForm.email,
          role: editForm.role,
          isSystemAdmin: editForm.isSystemAdmin,
          title: editForm.title,
          phone: editForm.phone,
          address: editForm.address,
          newPassword: editForm.newPassword.trim() || undefined,
          isActive: editForm.isActive,
          canLogin: editForm.canLogin,
          showEmailPublic: editForm.showEmailPublic,
          showTitlePublic: editForm.showTitlePublic,
          showPhonePublic: editForm.showPhonePublic,
          showAddressPublic: editForm.showAddressPublic,
          customPermissions: {
            grant: editForm.grant,
            revoke: editForm.revoke,
          },
        }),
      });
      setEditingUser(null);
      await loadData();
      await refreshMe();
      notify('ok', 'Användarens uppgifter och rättigheter har uppdaterats.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara användare.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: OrgUser) => {
    if (!window.confirm(`Vill du permanent ta bort användaren ${u.name}?`)) return;
    try {
      await apiRequest(`/api/users/${u.id}`, { method: 'DELETE' });
      await loadData();
      notify('ok', `${u.name} har tagits bort.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte ta bort användare.');
    }
  };

  const handleDeleteInvite = async (inviteId: string) => {
    await apiRequest(`/api/users/invitations/${inviteId}`, { method: 'DELETE' });
    await loadData();
    notify('ok', 'Inbjudan återkallad.');
  };

  const toggleMatrixPermission = (roleId: RoleId, permId: PermissionId) => {
    if (!canManage || roleId === 'admin' || roleId === 'chair' || !matrixDraft) return;
    setMatrixDraft((prev) => {
      if (!prev) return prev;
      const current = new Set(prev[roleId] || []);
      if (current.has(permId)) current.delete(permId);
      else current.add(permId);
      return { ...prev, [roleId]: Array.from(current) };
    });
  };

  const handleSaveMatrix = async () => {
    if (!matrixDraft) return;
    setSavingMatrix(true);
    try {
      await apiRequest('/api/users/roles/matrix', {
        method: 'PUT',
        body: JSON.stringify({ roleMatrix: matrixDraft }),
      });
      await loadData();
      await refreshMe();
      notify('ok', 'Föreningens rättighetsmatris har sparats och gäller direkt.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Kunde inte spara rättighetsmatrisen.');
    } finally {
      setSavingMatrix(false);
    }
  };

  if (loading || !data || !matrixDraft) {
    return <div className="text-sm text-slate-500 py-10">Laddar användare och rättigheter...</div>;
  }

  const permissionGroups = Array.from(
    new Set(data.permissionsCatalog.map((p) => p.group))
  );
  const boardRoles = data.roles.filter((r) => r.id !== 'admin');
  const activeSystemAdmins = data.users.filter((u) => u.isActive && u.canLogin && u.isSystemAdmin);
  const activeChairs = data.users.filter((u) => u.isActive && u.role === 'chair');
  const isOnlyActiveChair = (u: OrgUser) =>
    u.isActive && u.role === 'chair' && activeChairs.length <= 1;
  const isOnlyActiveSysAdmin = (u: OrgUser) =>
    u.isActive && u.canLogin && u.isSystemAdmin && activeSystemAdmins.length <= 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Användare & Rättigheter
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Administrera styrelsemedlemmar, roller, individuella undantag och behörighetsmatrisen.
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => {
              setCreatedInviteUrl(null);
              setShowInviteModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] transition-colors shadow-xs cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="h-4 w-4" />
            Bjud in / Lägg till användare
          </button>
        )}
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

      {/* Tabs */}
      <div className="border-b border-slate-200 flex overflow-x-auto gap-1">
        {[
          { id: 'members', label: `Styrelse & Användare (${data.users.length})`, icon: Users },
          { id: 'matrix', label: 'Rättighetsmatris (Roller)', icon: ShieldCheck },
          {
            id: 'invites',
            label: `Inbjudningar & Logg${data.invitations.length ? ` (${data.invitations.length})` : ''}`,
            icon: Activity,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#0D2C2B] text-[#0D2C2B]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MEMBERS TABLE */}
      {activeTab === 'members' && (() => {
        const activeCount = data.users.filter((u) => u.isActive).length;
        const inactiveCount = data.users.filter((u) => !u.isActive).length;
        const filteredUsers = [...data.users]
          .filter((u) => {
            if (userStatusFilter === 'active') return u.isActive;
            if (userStatusFilter === 'inactive') return !u.isActive;
            return true;
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'sv'));

        return (
        <div className="space-y-4">
          {/* Status filter bar (default: Aktivt) */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'active', label: 'Aktiva', count: activeCount },
              { id: 'inactive', label: 'Inaktiva', count: inactiveCount },
              { id: 'all', label: 'Alla', count: data.users.length },
            ].map((f) => {
              const selected = userStatusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUserStatusFilter(f.id as 'active' | 'inactive' | 'all')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#0D2C2B] text-white border-[#0D2C2B] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      selected
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-6">Namn & Kontakt</th>
                    <th className="py-3.5 px-4">Styrelseroll</th>
                    <th className="py-3.5 px-4">Systemadmin</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Senast inloggad</th>
                    {canManage && <th className="py-3.5 px-6 text-right">Åtgärder</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManage ? 6 : 5}
                        className="py-10 px-6 text-center text-sm text-slate-500"
                      >
                        Inga användare matchar valt filter.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/60">
                        <td className="py-4 px-6">
                          <div className="font-semibold text-slate-900 flex items-center gap-2">
                            {u.name}
                            {u.id === currentUser?.id && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold">
                                Du
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {u.title ? `${u.title} · ` : ''}
                            {u.email}
                            {u.phone ? ` · ${u.phone}` : ''}
                            {u.address ? ` · ${u.address}` : ''}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                              ROLE_BADGE_CLS[u.role]
                            }`}
                          >
                            <Shield className="h-3 w-3" />
                            {ROLE_LABELS[u.role]}
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          {canManage ? (
                            <button
                              type="button"
                              disabled={togglingAdminId === u.id}
                              onClick={() => handleToggleSystemAdmin(u)}
                              title={
                                u.isSystemAdmin
                                  ? 'Klicka för att ta bort Systemadmin'
                                  : 'Klicka för att utse till Systemadmin (kan göra allt)'
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                u.isSystemAdmin
                                  ? 'bg-[#0D2C2B] text-emerald-200 border-[#0D2C2B] hover:bg-[#144341]'
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-400 hover:text-emerald-900'
                              }`}
                            >
                              <Crown className="h-3 w-3" />
                              {u.isSystemAdmin ? 'Ja' : 'Nej'}
                            </button>
                          ) : u.isSystemAdmin ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#0D2C2B] text-emerald-200">
                              <Crown className="h-3 w-3" />
                              Ja
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Nej</span>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                u.isActive
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {u.isActive ? 'Aktiv' : 'Inaktiverad'}
                            </span>
                            {u.isActive && !u.canLogin && (
                              <span
                                title="Användaren är aktiv i föreningen men inloggning till Digitalt Styrelserum är avstängd"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
                              >
                                Inloggning av
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {u.lastLoginAt ? (
                            formatDateTimeSv(u.lastLoginAt)
                          ) : (
                            <span className="text-slate-400">Aldrig</span>
                          )}
                        </td>
                        {canManage && (
                          <td className="py-4 px-6 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={sendingInviteUserId === u.id}
                                onClick={() => handleCreateUserInviteLink(u)}
                                title="Skapa och skicka inbjudningslänk"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200/80 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Send className="h-3.5 w-3.5" />
                                Inbjudan
                              </button>
                              <button
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                              >
                                <UserCog className="h-3.5 w-3.5" />
                                Hantera
                              </button>
                              {u.id !== currentUser?.id &&
                              !isOnlyActiveChair(u) &&
                              !isOnlyActiveSysAdmin(u) ? (
                                <button
                                  onClick={() => handleDeleteUser(u)}
                                  title="Ta bort användare"
                                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              ) : (
                                <span className="w-7 h-7 inline-block shrink-0" aria-hidden="true" />
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}

      {/* TAB 2: ROLE PERMISSION MATRIX */}
      {activeTab === 'matrix' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Rättighetsmatris per föreningsroll
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {canManage
                  ? 'Klicka i rutorna för att anpassa vad varje styrelseroll har rätt att göra. Ordförande och Systemadmin har alltid full åtkomst till allt.'
                  : 'Översikt över behörigheterna som gäller för respektive roll i föreningen. Ordförande och Systemadmin har alltid full åtkomst.'}
              </p>
            </div>
            {canManage && (
              <button
                onClick={handleSaveMatrix}
                disabled={savingMatrix}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Save className="h-4 w-4" />
                {savingMatrix ? 'Sparar matris...' : 'Spara rättighetsmatris'}
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider text-slate-500 min-w-[260px]">
                      Rättighet
                    </th>
                    {boardRoles.map((r) => (
                      <th
                        key={r.id}
                        className="py-3.5 px-3 text-center text-xs font-bold text-slate-700 whitespace-nowrap"
                      >
                        <div>{r.label}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {permissionGroups.map((group) => (
                    <React.Fragment key={group}>
                      <tr className="bg-emerald-950/[0.03] border-y border-slate-100">
                        <td
                          colSpan={boardRoles.length + 1}
                          className="py-2 px-5 text-[11px] font-bold uppercase tracking-wider text-emerald-900"
                        >
                          {group}
                        </td>
                      </tr>
                      {data.permissionsCatalog
                        .filter((p) => p.group === group)
                        .map((perm) => (
                          <tr
                            key={perm.id}
                            className="border-b border-slate-100 hover:bg-slate-50/50"
                          >
                            <td className="py-3 px-5">
                              <div className="text-sm font-medium text-slate-900">{perm.label}</div>
                              <div className="text-[11px] text-slate-500">{perm.description}</div>
                            </td>
                            {boardRoles.map((r) => {
                              const checked =
                                r.id === 'chair' || (matrixDraft[r.id] || []).includes(perm.id);
                              const locked = r.id === 'chair' || !canManage;
                              return (
                                <td key={r.id} className="py-3 px-3 text-center">
                                  <button
                                    type="button"
                                    disabled={locked}
                                    onClick={() => toggleMatrixPermission(r.id, perm.id)}
                                    className={`h-6 w-6 rounded-md inline-flex items-center justify-center transition-colors ${
                                      checked
                                        ? r.id === 'chair'
                                          ? 'bg-emerald-700/70 text-white cursor-not-allowed'
                                          : 'bg-[#0D2C2B] text-white cursor-pointer hover:bg-[#144341]'
                                        : locked
                                          ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                                          : 'bg-slate-100 border border-slate-300 hover:border-slate-400 cursor-pointer'
                                    }`}
                                    title={
                                      r.id === 'chair'
                                        ? 'Ordförande har alltid full behörighet'
                                        : `${r.label}: ${perm.label}`
                                    }
                                  >
                                    {checked && <Check className="h-3.5 w-3.5" />}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: INVITATIONS & AUDIT LOG */}
      {activeTab === 'invites' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Pending Invites */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden h-fit">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-700" />
                Väntande inbjudningar
              </h2>
            </div>
            {!canManage ? (
              <div className="p-6 text-sm text-slate-500">
                Endast administratörer kan se och hantera inbjudningslänkar.
              </div>
            ) : data.invitations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Inga aktiva inbjudningslänkar just nu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.invitations.map((inv) => {
                  const fullUrl = `${window.location.origin}/invite/${inv.token}`;
                  return (
                    <div key={inv.id} className="p-5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-slate-900">
                            {inv.name || inv.email}
                          </div>
                          <div className="text-xs text-slate-500">
                            {inv.email} · Roll: <strong>{ROLE_LABELS[inv.role]}</strong> · Giltig t.o.m.{' '}
                            {formatDateSv(inv.expires_at)}
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteInvite(inv.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          title="Återkalla inbjudan"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={fullUrl}
                          className="flex-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-600"
                        />
                        <button
                          onClick={() => copyText(fullUrl, inv.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer shrink-0"
                        >
                          {copiedId === inv.id ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Kopierad
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Kopiera länk
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Audit / Activity Log */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden h-fit">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-700" />
                Aktivitets- & säkerhetslogg
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {data.activity.map((a) => (
                <div key={a.id} className="px-6 py-3.5 text-sm">
                  <div className="text-slate-800">
                    <span className="font-semibold">{a.user_name || 'System'}</span>{' '}
                    <span className="text-slate-600">{a.action}</span>
                  </div>
                  {a.details && <div className="text-xs text-slate-500 mt-0.5">{a.details}</div>}
                  <div className="text-[11px] text-slate-400 mt-1">
                    {formatDateTimeSv(a.created_at)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* INVITE / CREATE USER MODAL */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Lägg till styrelsemedlem / användare
              </h2>
              <button
                onClick={() => setShowInviteModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setInviteMode('invite')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    inviteMode === 'invite'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Skapa inbjudningslänk
                </button>
                <button
                  type="button"
                  onClick={() => setInviteMode('direct')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    inviteMode === 'direct'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Skapa konto direkt
                </button>
              </div>

              {createdInviteUrl ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-950">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      Inbjudningslänk klar!
                    </div>
                    <p className="text-xs text-emerald-800 mt-1">
                      Skicka länken nedan till medlemmen så kan hen själv välja lösenord och ansluta till föreningen.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={createdInviteUrl}
                        className="flex-1 text-xs font-mono bg-white border border-emerald-200 rounded-lg px-2.5 py-2"
                      />
                      <button
                        type="button"
                        onClick={() => copyText(createdInviteUrl, 'new-invite')}
                        className="px-3 py-2 rounded-lg bg-[#0D2C2B] text-white text-xs font-semibold cursor-pointer"
                      >
                        {copiedId === 'new-invite' ? 'Kopierad!' : 'Kopiera'}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={() => {
                        setCreatedInviteUrl(null);
                        setShowInviteModal(false);
                        setInviteForm({
                          name: '',
                          email: '',
                          role: 'member',
                          isSystemAdmin: false,
                          title: '',
                          phone: '',
                          password: '',
                        });
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold cursor-pointer"
                    >
                      Stäng
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleInviteSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Namn {inviteMode === 'direct' ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        required={inviteMode === 'direct'}
                        value={inviteForm.name}
                        onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                        placeholder="Lisa Svensson"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        E-postadress *
                      </label>
                      <input
                        type="email"
                        required
                        value={inviteForm.email}
                        onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                        placeholder="lisa@forening.se"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Föreningsroll *
                      </label>
                      <select
                        value={inviteForm.role}
                        onChange={(e) =>
                          setInviteForm({ ...inviteForm, role: e.target.value as RoleId })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        {boardRoles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Befattning / titel
                      </label>
                      <input
                        type="text"
                        value={inviteForm.title}
                        onChange={(e) => setInviteForm({ ...inviteForm, title: e.target.value })}
                        placeholder="t.ex. Ledamot - Fastighet"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inviteForm.isSystemAdmin}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, isSystemAdmin: e.target.checked })
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#0D2C2B]"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <Crown className="h-3.5 w-3.5 text-emerald-700" />
                        Systemadmin (kan göra allt i systemet)
                      </div>
                      <p className="text-emerald-900/80 mt-0.5">
                        Ger full behörighet till alla funktioner, användare, inställningar och
                        hemsida utöver styrelserollen.
                      </p>
                    </div>
                  </label>

                  {inviteMode === 'direct' && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Tillfälligt lösenord (minst 5 tecken) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={5}
                        value={inviteForm.password}
                        onChange={(e) =>
                          setInviteForm({ ...inviteForm, password: e.target.value })
                        }
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowInviteModal(false)}
                      className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Avbryt
                    </button>
                    <button
                      type="submit"
                      disabled={submittingInvite}
                      className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] cursor-pointer"
                    >
                      {submittingInvite
                        ? 'Sparar...'
                        : inviteMode === 'invite'
                          ? 'Skapa inbjudningslänk'
                          : 'Skapa användarkonto'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDIT USER + INDIVIDUAL PERMISSIONS MODAL */}
      {editingUser && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Hantera användare: {editingUser.name}
                </h2>
                <p className="text-xs text-slate-500">{editingUser.email}</p>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveUser}
              className="p-6 space-y-5 max-h-[78vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Namn</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-slate-700">
                      E-postadress
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editForm.showEmailPublic}
                        onChange={(e) =>
                          setEditForm({ ...editForm, showEmailPublic: e.target.checked })
                        }
                        className="rounded border-slate-300 text-[#0D2C2B]"
                      />
                      Visa på hemsidan
                    </label>
                  </div>
                  <input
                    type="email"
                    required
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Roll i föreningen
                  </label>
                  <select
                    value={editForm.role}
                    disabled={isOnlyActiveChair(editingUser)}
                    onChange={(e) =>
                      setEditForm({ ...editForm, role: e.target.value as RoleId })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {boardRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  {isOnlyActiveChair(editingUser) && (
                    <p className="text-[11px] text-amber-800 mt-1">
                      Föreningen måste alltid ha minst en aktiv ordförande. Utse en annan ordförande först.
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-slate-700">
                      Befattning
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editForm.showTitlePublic}
                        onChange={(e) =>
                          setEditForm({ ...editForm, showTitlePublic: e.target.checked })
                        }
                        className="rounded border-slate-300 text-[#0D2C2B]"
                      />
                      Visa på hemsidan
                    </label>
                  </div>
                  <input
                    type="text"
                    value={editForm.title}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-slate-700">Telefon</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editForm.showPhonePublic}
                        onChange={(e) =>
                          setEditForm({ ...editForm, showPhonePublic: e.target.checked })
                        }
                        className="rounded border-slate-300 text-[#0D2C2B]"
                      />
                      Visa på hemsidan
                    </label>
                  </div>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-slate-700">
                      Adress (valfritt)
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editForm.showAddressPublic}
                        onChange={(e) =>
                          setEditForm({ ...editForm, showAddressPublic: e.target.checked })
                        }
                        className="rounded border-slate-300 text-[#0D2C2B]"
                      />
                      Visa på hemsidan
                    </label>
                  </div>
                  <input
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                    placeholder="t.ex. Lillängsdalsvägen 105, 134 61 Ingarö"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nytt lösenord (valfritt — lämna tomt för att behålla nuvarande)
                  </label>
                  <input
                    type="password"
                    minLength={5}
                    value={editForm.newPassword}
                    onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                    placeholder="Ange minst 5 tecken för att byta lösenord..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.isSystemAdmin}
                  onChange={(e) =>
                    setEditForm({ ...editForm, isSystemAdmin: e.target.checked })
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0D2C2B]"
                />
                <div className="text-xs">
                  <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                    <Crown className="h-3.5 w-3.5 text-emerald-700" />
                    Systemadmin (kan göra allt i systemet)
                  </div>
                  <p className="text-emerald-900/80 mt-0.5">
                    En eller flera i styrelsen kan vara Systemadmin. Ger alltid alla{' '}
                    {data.permissionsCatalog.length} rättigheter oavsett styrelseroll.
                  </p>
                </div>
              </label>

              <div className="space-y-2.5">
                <label
                  className={`flex items-center gap-2.5 text-sm font-medium ${
                    isOnlyActiveChair(editingUser) || isOnlyActiveSysAdmin(editingUser)
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-700 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    disabled={isOnlyActiveChair(editingUser) || isOnlyActiveSysAdmin(editingUser)}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                    className="rounded border-slate-300 text-[#0D2C2B] disabled:opacity-50"
                  />
                  Aktiv i föreningen (visas på hemsidan och i aktiva listor)
                </label>

                <label
                  className={`flex items-center gap-2.5 text-sm font-medium ${
                    isOnlyActiveSysAdmin(editingUser)
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-700 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={editForm.canLogin}
                    disabled={isOnlyActiveSysAdmin(editingUser)}
                    onChange={(e) => setEditForm({ ...editForm, canLogin: e.target.checked })}
                    className="rounded border-slate-300 text-[#0D2C2B] disabled:opacity-50"
                  />
                  Tillåt inloggning i Digitalt Styrelserum (avmarkera för att stänga av inloggning utan att inaktivera användaren)
                </label>
              </div>

              {/* Individual Permission Overrides */}
              {!editForm.isSystemAdmin && editForm.role !== 'chair' && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900">
                      Individuella behörighetsundantag (valfritt)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Standard styrs av rollen ({ROLE_LABELS[editForm.role]}). Här kan du ge extra
                      rättighet eller dra in en enskild rättighet för just denna person.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.permissionsCatalog.map((perm) => {
                      const roleHas = (data.roleMatrix[editForm.role] || []).includes(perm.id);
                      const isGranted = editForm.grant.includes(perm.id);
                      const isRevoked = editForm.revoke.includes(perm.id);
                      const effective = isGranted || (roleHas && !isRevoked);

                      const handleToggle = () => {
                        const grant = new Set(editForm.grant);
                        const revoke = new Set(editForm.revoke);
                        if (effective) {
                          grant.delete(perm.id);
                          if (roleHas) revoke.add(perm.id);
                        } else {
                          revoke.delete(perm.id);
                          if (!roleHas) grant.add(perm.id);
                        }
                        setEditForm({
                          ...editForm,
                          grant: Array.from(grant),
                          revoke: Array.from(revoke),
                        });
                      };

                      return (
                        <label
                          key={perm.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer ${
                            isGranted
                              ? 'bg-emerald-50 border-emerald-300'
                              : isRevoked
                                ? 'bg-amber-50 border-amber-300'
                                : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{perm.label}</div>
                            {isGranted && (
                              <div className="text-[10px] text-emerald-700 font-semibold">
                                + Extra beviljad
                              </div>
                            )}
                            {isRevoked && (
                              <div className="text-[10px] text-amber-800 font-semibold">
                                − Indragen från roll
                              </div>
                            )}
                          </div>
                          <input
                            type="checkbox"
                            checked={effective}
                            onChange={handleToggle}
                            className="rounded border-slate-300 text-[#0D2C2B]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 rounded-xl bg-[#0D2C2B] text-white text-sm font-semibold hover:bg-[#144341] cursor-pointer"
                >
                  {savingUser ? 'Sparar...' : 'Spara ändringar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SEND INVITE LINK MODAL FOR EXISTING USER */}
      {userInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Inbjudningslänk klar
                </h2>
                <p className="text-xs text-slate-500">
                  {userInviteModal.name} · {userInviteModal.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUserInviteModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                <div className="font-semibold text-sm text-emerald-950 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  Personlig inbjudningslänk skapad
                </div>
                <p className="text-xs text-emerald-900/80 leading-relaxed">
                  Skicka länken till <strong>{userInviteModal.name}</strong> så kan personen själv
                  välja lösenord och logga in i Digitalt Styrelserum. Giltig t.o.m.{' '}
                  <strong>{formatDateSv(userInviteModal.expiresAt)}</strong>.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={userInviteModal.url}
                    className="flex-1 text-xs font-mono bg-white border border-emerald-200 rounded-lg px-2.5 py-2 text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(userInviteModal.url, 'user-invite-modal')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0D2C2B] text-white text-xs font-semibold hover:bg-[#144341] cursor-pointer shrink-0"
                  >
                    {copiedId === 'user-invite-modal' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Kopierad!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Kopiera länk
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <a
                  href={`mailto:${encodeURIComponent(userInviteModal.email)}?subject=${encodeURIComponent(
                    `Inbjudan till Digitalt Styrelserum — ${currentUser?.orgName || 'Västra Ingarö Vägförening'}`
                  )}&body=${encodeURIComponent(
                    `Hej ${userInviteModal.name},\n\nDu har blivit inbjuden till ${currentUser?.orgName || 'Västra Ingarö Vägförenings'} Digitalt Styrelserum.\n\nKlicka på länken nedan för att välja lösenord och logga in:\n${userInviteModal.url}\n\nVänliga hälsningar,\n${currentUser?.name || 'Styrelsen'}`
                  )}`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Skicka via e-post
                </a>
                <button
                  type="button"
                  onClick={() => setUserInviteModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Stäng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

