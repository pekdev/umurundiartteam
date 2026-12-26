import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCog,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS } from '../lib/assets';
import { logAccountStatusHistory, logAdminAction } from '../lib/audit';
import { CACHE_SYNCED_EVENT } from '../lib/cacheReset';
import { db } from '../lib/firebase';
import {
  getRoleDisplayName,
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
} from '../lib/rbac';
import {
  isQuotaExceededError,
  isQuotaExceededRecently,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCache,
  readCacheStale,
  writeCache,
} from '../lib/readCache';
import { readSqliteCollection, syncSqliteCollection } from '../lib/sqliteDb';
import type { MemberPrivate, MemberPublic, MemberStatus } from '../lib/types';

const PAGE_SIZE = 10;

function formatTs(ts?: { toDate?: () => Date } | string): string {
  if (!ts) return '—';
  if (typeof ts === 'string') return ts;
  if (typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

function memberRoleSlugs(m: MemberPublic): string[] {
  if (Array.isArray(m.roleSlugs) && m.roleSlugs.length > 0) return m.roleSlugs;
  return [m.role || 'visitor'];
}

function toMillis(ts?: { toMillis?: () => number; toDate?: () => Date } | string): number {
  if (!ts) return 0;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  return 0;
}

function isRecentlyActive(ts?: { toMillis?: () => number; toDate?: () => Date } | string): boolean {
  const ms = toMillis(ts);
  return ms > 0 && Date.now() - ms < 24 * 60 * 60 * 1000;
}

function isVisitorAccount(m: MemberPublic): boolean {
  const slugs = memberRoleSlugs(m);
  return slugs.every((s) => s === 'visitor' || s === 'user');
}

function loadFallbackUsers(selfProfile: MemberPublic | null): MemberPublic[] {
  const byId = new Map<string, MemberPublic>();
  const addList = (list?: MemberPublic[] | null) => {
    if (!Array.isArray(list)) return;
    for (const m of list) {
      const key = m?.uid || m?.id;
      if (key && !byId.has(key)) byId.set(key, m);
    }
  };
  addList(readCacheStale<MemberPublic[]>('admin_users_v1'));
  addList(readCacheStale<MemberPublic[]>('members_all_v1'));
  addList(readCacheStale<MemberPublic[]>('members_public_v1'));
  addList(readCacheStale<{ members?: MemberPublic[] }>('dashboard_admin')?.members);
  addList(readCacheStale<{ members?: MemberPublic[] }>('dashboard_user')?.members);
  addList(readCacheStale<{ members?: MemberPublic[] }>('dashboard_public')?.members);
  if (selfProfile?.uid && !byId.has(selfProfile.uid)) {
    byId.set(selfProfile.uid, selfProfile);
  }
  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    const diff = toMillis(b.lastLoginAt) - toMillis(a.lastLoginAt);
    return diff !== 0 ? diff : (a.displayName || '').localeCompare(b.displayName || '');
  });
  return merged;
}

export function AdminUsersPanel({ onChanged }: { onChanged?: () => void }) {
  const { user, profile, roles, can, isSuperAdmin, branding, language, toast } = useApp();
  const isFr = language === 'fr';
  const canManageRoles = can('users.manage_roles');
  const canManageStatus = can('users.manage_status');
  const actorName = profile?.displayName || user?.displayName || 'Administrator';

  const [users, setUsers] = useState<MemberPublic[]>(() => loadFallbackUsers(profile));
  const [loading, setLoading] = useState(() => loadFallbackUsers(profile).length === 0);
  const [viewMode, setViewMode] = useState<'all' | 'visitors' | 'staff'>('all');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [quickRoleBusyUid, setQuickRoleBusyUid] = useState<string | null>(null);

  // User Details Modal
  const [detailUser, setDetailUser] = useState<MemberPublic | null>(null);
  const [detailContact, setDetailContact] = useState<MemberPrivate | null>(null);
  const [loadingContact, setLoadingContact] = useState(false);

  // Change Role Modal
  const [roleTarget, setRoleTarget] = useState<MemberPublic | null>(null);
  const [draftRoleSlugs, setDraftRoleSlugs] = useState<string[]>([]);
  const [roleReason, setRoleReason] = useState('');
  const [savingRole, setSavingRole] = useState(false);

  // Status Change Modal
  const [statusTarget, setStatusTarget] = useState<{
    member: MemberPublic;
    nextStatus: MemberStatus;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const [refreshing, setRefreshing] = useState(false);

  const loadDirectory = async (force = false) => {
    if (!force) {
      const fresh = readCache<MemberPublic[]>('admin_users_v1', 15 * 60 * 1000);
      if (fresh && fresh.length > 0) {
        setUsers(fresh);
        setLoading(false);
        return;
      }
      const fallback = loadFallbackUsers(profile);
      if (fallback.length > 0) {
        setUsers((prev) => (prev.length === 0 ? fallback : prev));
        setLoading(false);
      } else {
        const sqList = await readSqliteCollection<MemberPublic>('members');
        if (sqList.length > 0) {
          setUsers((prev) => (prev.length === 0 ? sqList : prev));
          setLoading(false);
        }
      }
    }
    if (isQuotaExceededRecently()) {
      setLoading(false);
      return;
    }
    if (force) setRefreshing(true);
    try {
      const snap = await getDocs(query(collection(db, 'members'), limit(50)));
      markFirestoreHealthy();
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as MemberPublic) }));
      list.sort((a, b) => {
        const diff = toMillis(b.lastLoginAt) - toMillis(a.lastLoginAt);
        return diff !== 0 ? diff : a.displayName.localeCompare(b.displayName);
      });
      setUsers(list);
      writeCache('admin_users_v1', list);
      void syncSqliteCollection('members', list);
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
      const fb = loadFallbackUsers(profile);
      if (fb.length > 0) setUsers(fb);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Load directory once from cache/SQLite/bounded Firestore read; reacts locally to profile & cache sync events
  useEffect(() => {
    void loadDirectory(false);

    const onProfileUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<MemberPublic>).detail;
      if (!detail?.uid) return;
      setUsers((prev) => {
        const exists = prev.some((u) => u.uid === detail.uid);
        return exists
          ? prev.map((u) => (u.uid === detail.uid ? { ...u, ...detail } : u))
          : [detail, ...prev];
      });
    };
    const onCacheSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ payload?: { members?: MemberPublic[] } }>).detail;
      const freshMembers = detail?.payload?.members;
      if (Array.isArray(freshMembers) && freshMembers.length > 0) {
        setUsers(freshMembers);
        writeCache('admin_users_v1', freshMembers);
        setLoading(false);
      }
    };
    window.addEventListener('umurundi:profile-updated', onProfileUpdated);
    window.addEventListener(CACHE_SYNCED_EVENT, onCacheSynced);
    return () => {
      window.removeEventListener('umurundi:profile-updated', onProfileUpdated);
      window.removeEventListener(CACHE_SYNCED_EVENT, onCacheSynced);
    };
  }, [profile?.uid]);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter, viewMode]);

  const counts = useMemo(() => {
    let visitors = 0;
    let recent = 0;
    let staff = 0;
    for (const u of users) {
      if (isVisitorAccount(u)) visitors += 1;
      else staff += 1;
      if (isRecentlyActive(u.lastLoginAt)) recent += 1;
    }
    return { all: users.length, visitors, recent, staff };
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const uRoles = memberRoleSlugs(u);
      const matchesMode =
        viewMode === 'all' ||
        (viewMode === 'visitors' && (isVisitorAccount(u) || isRecentlyActive(u.lastLoginAt))) ||
        (viewMode === 'staff' && !isVisitorAccount(u));
      const matchesSearch =
        !q ||
        u.displayName.toLowerCase().includes(q) ||
        u.memberCode.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.discipline.toLowerCase().includes(q);
      const matchesRole = roleFilter === 'all' || uRoles.includes(roleFilter);
      const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
      return matchesMode && matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter, viewMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openDetails = async (m: MemberPublic) => {
    setDetailUser(m);
    setDetailContact(null);
    setLoadingContact(true);
    try {
      const cSnap = await getDoc(doc(db, 'members', m.uid, 'private', 'contact'));
      if (cSnap.exists()) {
        setDetailContact(cSnap.data() as MemberPrivate);
      }
    } catch {
      setDetailContact(null);
    } finally {
      setLoadingContact(false);
    }
  };

  const openRoleDialog = (m: MemberPublic) => {
    setRoleTarget(m);
    setDraftRoleSlugs(memberRoleSlugs(m));
    setRoleReason('');
  };

  const toggleDraftRole = (slug: string) => {
    setDraftRoleSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const roleDiff = useMemo(() => {
    if (!roleTarget) return { added: [] as string[], removed: [] as string[], nextPerms: [] as string[] };
    const prevPerms = resolveEffectivePermissions(
      memberRoleSlugs(roleTarget),
      roles,
      roleTarget.status === 'suspended'
    );
    const nextPerms = resolveEffectivePermissions(draftRoleSlugs, roles, false);
    const added: string[] = [];
    const removed: string[] = [];
    for (const p of nextPerms) {
      if (!prevPerms.has(p)) added.push(p);
    }
    for (const p of prevPerms) {
      if (!nextPerms.has(p)) removed.push(p);
    }
    return {
      added: added.sort(),
      removed: removed.sort(),
      nextPerms: Array.from(nextPerms).sort(),
    };
  }, [roleTarget, draftRoleSlugs, roles]);

  const applyRoleUpdate = async (
    target: MemberPublic,
    nextSlugs: string[],
    reason: string
  ) => {
    if (!user || nextSlugs.length === 0) return false;
    const primaryRole = nextSlugs[0];
    if (primaryRole === 'super_admin' && !isSuperAdmin) {
      toast(isFr ? 'Réservé au Super Admin.' : 'Only Super Admin can assign super_admin.', 'error');
      return false;
    }
    const prevSlugs = memberRoleSlugs(target);
    try {
      // Optimistic local update for instant feedback
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, role: primaryRole, roleSlugs: nextSlugs } : u
        )
      );
      await updateDoc(doc(db, 'members', target.uid), {
        role: primaryRole,
        roleSlugs: nextSlugs,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'user_roles', target.uid), {
        uid: target.uid,
        roleSlugs: nextSlugs,
        assignedBy: user.uid,
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      await logAdminAction(
        user.uid,
        actorName,
        `Updated roles for ${target.displayName}`,
        'role',
        target.displayName,
        {
          targetUid: target.uid,
          previousRole: prevSlugs.join(', '),
          newRole: nextSlugs.join(', '),
          reason,
        }
      ).catch(() => {});
      await logAccountStatusHistory({
        targetUid: target.uid,
        targetName: target.displayName,
        actorUid: user.uid,
        actorName,
        changeType: 'role_change',
        previousValue: prevSlugs.join(', '),
        newValue: nextSlugs.join(', '),
        reason: reason || 'Updated in Admin Panel',
      }).catch(() => {});
      markFirestoreHealthy();
      toast(
        isFr
          ? `Rôle mis à jour pour ${target.displayName}`
          : `Roles updated for ${target.displayName}`,
        'success'
      );
      onChanged?.();
      return true;
    } catch (err) {
      // Revert optimistic update on failure
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, role: target.role, roleSlugs: prevSlugs } : u
        )
      );
      if (isQuotaExceededError(err)) markQuotaExceeded();
      toast(
        isFr
          ? 'Impossible de modifier ce rôle (vérifiez vos permissions).'
          : 'Could not update role (check permissions).',
        'error'
      );
      return false;
    }
  };

  const handleQuickRoleSelect = async (m: MemberPublic, nextSlug: string) => {
    if (!canManageRoles || !nextSlug) return;
    setQuickRoleBusyUid(m.uid);
    await applyRoleUpdate(m, [nextSlug], isFr ? 'Changement rapide depuis le tableau' : 'Quick change from table');
    setQuickRoleBusyUid(null);
  };

  const submitRoleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTarget || draftRoleSlugs.length === 0) {
      toast(isFr ? 'Sélectionnez au moins un rôle.' : 'Select at least one role.', 'info');
      return;
    }
    setSavingRole(true);
    const ok = await applyRoleUpdate(roleTarget, draftRoleSlugs, roleReason.trim());
    setSavingRole(false);
    if (ok) setRoleTarget(null);
  };

  const submitStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget || !user) return;
    setSavingStatus(true);
    try {
      const target = statusTarget.member;
      const prevStatus = target.status;
      const nextStatus = statusTarget.nextStatus;
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, status: nextStatus } : u))
      );
      await updateDoc(doc(db, 'members', target.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAccountStatusHistory({
        targetUid: target.uid,
        targetName: target.displayName,
        actorUid: user.uid,
        actorName,
        changeType: 'status_change',
        previousValue: prevStatus,
        newValue: nextStatus,
        reason: statusReason.trim() || 'Updated in Admin Panel',
      }).catch(() => {});
      await logAdminAction(
        user.uid,
        actorName,
        `Changed account status to ${nextStatus}`,
        'status',
        target.displayName,
        {
          targetUid: target.uid,
          reason: statusReason.trim(),
        }
      ).catch(() => {});
      markFirestoreHealthy();
      toast(
        isFr
          ? `${target.displayName} marqué comme ${nextStatus}`
          : `${target.displayName} marked ${nextStatus}`,
        'success'
      );
      setStatusTarget(null);
      onChanged?.();
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
      toast(isFr ? 'Échec de mise à jour du statut.' : 'Status update failed.', 'error');
    } finally {
      setSavingStatus(false);
    }
  };

  const permName = (slug: string) =>
    PERMISSION_CATALOG.find((p) => p.slug === slug)?.name || slug;

  const statusTextClass = (status: string) => {
    if (status === 'active') return 'text-[#168447] dark:text-[#44B878]';
    if (status === 'suspended' || status === 'rejected') return 'text-[#C92335]';
    if (status === 'pending') return 'text-amber-600 dark:text-amber-400';
    return 'text-neutral-500';
  };

  return (
    <div className="space-y-4">
      {/* Connected Visitors / Audience Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#17191C] border border-neutral-200 dark:border-[#24272B]">
          {([
            { id: 'all', label: isFr ? `Tous (${counts.all})` : `All (${counts.all})` },
            {
              id: 'visitors',
              label: isFr
                ? `Visiteurs connectés (${counts.visitors})`
                : `Connected Visitors (${counts.visitors})`,
            },
            {
              id: 'staff',
              label: isFr ? `Membres & Équipe (${counts.staff})` : `Members & Staff (${counts.staff})`,
            },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewMode(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === item.id
                  ? 'bg-white dark:bg-[#24272B] text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-neutral-500 inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#168447]" />
          <span className="tabular-nums">
            {isFr
              ? `${counts.recent} actif(s) ces dernières 24h`
              : `${counts.recent} active in last 24h`}
          </span>
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isFr
                ? 'Rechercher visiteur ou membre par nom, code, département...'
                : 'Search users by name, code, department, or discipline...'
            }
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-200 dark:border-[#262729] bg-white dark:bg-[#121314] text-sm"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-[#262729] bg-white dark:bg-[#121314] text-sm"
        >
          <option value="all">{isFr ? 'Tous les rôles' : 'All Roles'}</option>
          {roles.map((r) => (
            <option key={r.slug} value={r.slug}>{r.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-[#262729] bg-white dark:bg-[#121314] text-sm"
        >
          <option value="all">{isFr ? 'Tous les statuts' : 'All Statuses'}</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="suspended">Suspended</option>
          <option value="inactive">Inactive</option>
          <option value="rejected">Rejected</option>
        </select>
        <button
          type="button"
          onClick={() => void loadDirectory(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#121314] text-sm hover:bg-neutral-50 dark:hover:bg-[#191B1E] disabled:opacity-50"
          title={isFr ? 'Actualiser la liste' : 'Refresh directory'}
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isFr ? 'Actualiser' : 'Refresh'}</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            {isFr ? 'Chargement des comptes...' : 'Loading users...'}
          </div>
        ) : paginated.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            {isFr ? 'Aucun compte ne correspond aux filtres.' : 'No users match your filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222427] text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">{isFr ? 'Utilisateur / Visiteur' : 'User / Visitor'}</th>
                  <th className="py-3 px-4">{isFr ? 'Rôle (modification directe)' : 'Role (quick change)'}</th>
                  <th className="py-3 px-4">{isFr ? 'Statut' : 'Status'}</th>
                  <th className="py-3 px-4">{isFr ? 'Dernière connexion' : 'Last Login'}</th>
                  <th className="py-3 px-4 text-right">{isFr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-[#222427]">
                {paginated.map((m) => {
                  const uRoles = memberRoleSlugs(m);
                  const primaryRole = uRoles[0] || 'visitor';
                  const isSuspended = m.status === 'suspended';
                  const activeRecent = isRecentlyActive(m.lastLoginAt);
                  const lockedRow = primaryRole === 'super_admin' && !isSuperAdmin;
                  return (
                    <tr key={m.uid} className="hover:bg-neutral-50 dark:hover:bg-[#17191C]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="relative shrink-0">
                            <MediaImage
                              src={m.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                              alt={m.displayName}
                              className="w-9 h-9 rounded-full object-cover border border-neutral-200 dark:border-neutral-800"
                            />
                            {activeRecent && (
                              <span
                                title={isFr ? 'Connecté récemment (24h)' : 'Recently active (24h)'}
                                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#168447] ring-2 ring-white dark:ring-[#121314]"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-neutral-900 dark:text-white truncate">
                              {m.displayName}
                            </p>
                            <p className="text-xs text-neutral-500 font-mono tabular-nums truncate">
                              {m.memberCode} · {m.department}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {canManageRoles && !lockedRow ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={primaryRole}
                              disabled={quickRoleBusyUid === m.uid}
                              onChange={(e) => void handleQuickRoleSelect(m, e.target.value)}
                              className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2 py-1 text-xs font-medium text-neutral-900 dark:text-white max-w-[180px] disabled:opacity-50"
                            >
                              {roles
                                .filter((r) => r.isActive && (r.slug !== 'super_admin' || isSuperAdmin))
                                .map((r) => (
                                  <option key={r.slug} value={r.slug}>
                                    {r.name}
                                  </option>
                                ))}
                            </select>
                            {uRoles.length > 1 && (
                              <span className="text-[10px] font-mono text-neutral-500">
                                +{uRoles.length - 1}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-neutral-700 dark:text-neutral-300 max-w-[200px] truncate">
                            {uRoles.map((r) => getRoleDisplayName(r, roles)).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-medium capitalize ${statusTextClass(m.status)}`}>
                          {m.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                        {m.lastLoginAt ? formatTs(m.lastLoginAt) : m.joinedDate || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openDetails(m)}
                            title={isFr ? 'Voir les détails' : 'View Details'}
                            className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canManageRoles && (
                            <button
                              type="button"
                              onClick={() => openRoleDialog(m)}
                              title={isFr ? 'Multi-rôles' : 'Change Roles'}
                              className="p-2 rounded-lg text-[#168447] hover:bg-[#168447]/10"
                            >
                              <UserCog className="w-4 h-4" />
                            </button>
                          )}
                          {canManageStatus && (
                            <button
                              type="button"
                              onClick={() => {
                                setStatusReason('');
                                setStatusTarget({
                                  member: m,
                                  nextStatus: isSuspended ? 'active' : 'suspended',
                                });
                              }}
                              title={isSuspended ? 'Reactivate Account' : 'Suspend Account'}
                              className={`p-2 rounded-lg ${
                                isSuspended
                                  ? 'text-[#168447] hover:bg-[#168447]/10'
                                  : 'text-[#C92335] hover:bg-[#C92335]/10'
                              }`}
                            >
                              {isSuspended ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <Ban className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-neutral-200 dark:border-[#222427] flex items-center justify-between text-xs text-neutral-500">
          <span className="tabular-nums">
            Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-mono tabular-nums">
              {page}/{totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* User Details Modal */}
      <Modal
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        title="User Account Details"
        maxWidthClass="max-w-lg"
      >
        {detailUser && (() => {
          const uRoles = memberRoleSlugs(detailUser);
          const effPerms = Array.from(
            resolveEffectivePermissions(uRoles, roles, detailUser.status === 'suspended')
          ).sort();
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <MediaImage
                  src={detailUser.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                  alt={detailUser.displayName}
                  className="w-16 h-16 rounded-xl object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold truncate">
                    {detailUser.displayName}
                  </h3>
                  <p className="text-xs text-neutral-500 font-mono tabular-nums">
                    {detailUser.memberCode} · {detailUser.discipline}
                  </p>
                  <p className={`text-xs font-medium capitalize mt-0.5 ${statusTextClass(detailUser.status)}`}>
                    Account Status: {detailUser.status}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-y border-neutral-200 dark:border-neutral-800 py-3">
                <div>
                  <p className="text-neutral-500">Email</p>
                  <p className="font-medium break-all mt-0.5">
                    {loadingContact ? 'Loading...' : detailContact?.email || 'Hidden / unavailable'}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500">Phone</p>
                  <p className="font-medium mt-0.5">
                    {loadingContact ? 'Loading...' : detailContact?.phone || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500">Joined Date</p>
                  <p className="font-mono tabular-nums mt-0.5">{detailUser.joinedDate || '—'}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Last Login</p>
                  <p className="font-mono tabular-nums mt-0.5">{formatTs(detailUser.lastLoginAt)}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-neutral-500">Assigned Roles</p>
                  <p className="font-medium mt-0.5">
                    {uRoles.map((r) => getRoleDisplayName(r, roles)).join(', ')}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200 mb-2">
                  Effective Permissions ({effPerms.length})
                </p>
                {effPerms.length === 0 ? (
                  <p className="text-xs text-[#C92335]">
                    No active permissions (account suspended or unassigned).
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-300">
                    {effPerms.map((p) => (
                      <div key={p} className="truncate py-0.5">
                        · {permName(p)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Change Role Confirmation Modal */}
      <Modal
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        title="Change User Roles"
        maxWidthClass="max-w-lg"
      >
        {roleTarget && (
          <form onSubmit={(e) => void submitRoleChange(e)} className="space-y-4">
            <div className="text-xs text-neutral-500">
              Updating access roles for{' '}
              <span className="font-semibold text-neutral-900 dark:text-white">
                {roleTarget.displayName}
              </span>{' '}
              ({roleTarget.memberCode}).
            </div>

            <div className="grid sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
              {roles
                .filter((r) => r.isActive)
                .map((role) => {
                  const lockedSuper = role.slug === 'super_admin' && !isSuperAdmin;
                  const checked = draftRoleSlugs.includes(role.slug);
                  return (
                    <label
                      key={role.slug}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#168447] bg-[#168447]/10'
                          : 'border-neutral-200 dark:border-neutral-800'
                      } ${lockedSuper ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedSuper}
                        onChange={() => toggleDraftRole(role.slug)}
                        className="accent-[#168447] mt-0.5"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-neutral-900 dark:text-white truncate">
                          {role.name}
                        </p>
                        <p className="text-[11px] text-neutral-500 tabular-nums">
                          {role.permissions.length} permissions
                        </p>
                      </div>
                    </label>
                  );
                })}
            </div>

            {/* Live Impact Preview */}
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#17191C] p-3 space-y-2 text-xs">
              <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                Access Change Preview ({roleDiff.nextPerms.length} total effective permissions)
              </p>
              {roleDiff.added.length === 0 && roleDiff.removed.length === 0 ? (
                <p className="text-neutral-500">No net permission change from current roles.</p>
              ) : (
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {roleDiff.added.length > 0 && (
                    <p className="text-[#168447] dark:text-[#44B878]">
                      + Added ({roleDiff.added.length}):{' '}
                      {roleDiff.added.slice(0, 8).map(permName).join(', ')}
                      {roleDiff.added.length > 8 ? '...' : ''}
                    </p>
                  )}
                  {roleDiff.removed.length > 0 && (
                    <p className="text-[#C92335]">
                      − Removed ({roleDiff.removed.length}):{' '}
                      {roleDiff.removed.slice(0, 8).map(permName).join(', ')}
                      {roleDiff.removed.length > 8 ? '...' : ''}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">
                Reason for Change (recorded in Audit Log)
              </label>
              <input
                type="text"
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                maxLength={300}
                placeholder="e.g. Elected Treasurer for 2027 committee..."
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleTarget(null)}
                className="px-4 py-2 rounded-lg text-sm border border-neutral-300 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRole || draftRoleSlugs.length === 0}
                className="px-5 py-2 rounded-lg text-sm font-medium bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
              >
                {savingRole ? 'Confirming...' : 'Confirm Role Change'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Activate / Suspend Account Modal */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget?.nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account'}
        maxWidthClass="max-w-md"
      >
        {statusTarget && (
          <form onSubmit={(e) => void submitStatusChange(e)} className="space-y-4">
            <div className="flex items-start gap-3 text-sm">
              <ShieldAlert
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  statusTarget.nextStatus === 'suspended' ? 'text-[#C92335]' : 'text-[#168447]'
                }`}
              />
              <p className="text-neutral-600 dark:text-neutral-300">
                {statusTarget.nextStatus === 'suspended' ? (
                  <>
                    Suspending <strong>{statusTarget.member.displayName}</strong> immediately
                    revokes all active permissions until reactivated.
                  </>
                ) : (
                  <>
                    Reactivating <strong>{statusTarget.member.displayName}</strong> restores
                    access granted by their assigned roles.
                  </>
                )}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">
                Reason (recorded in Access History)
              </label>
              <textarea
                rows={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                maxLength={300}
                placeholder="Explain the reason for this account status change..."
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-4 py-2 rounded-lg text-sm border border-neutral-300 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStatus}
                className={`px-5 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 ${
                  statusTarget.nextStatus === 'suspended' ? 'bg-[#C92335]' : 'bg-[#168447]'
                }`}
              >
                {savingStatus
                  ? 'Updating...'
                  : statusTarget.nextStatus === 'suspended'
                  ? 'Suspend Account'
                  : 'Reactivate Account'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
