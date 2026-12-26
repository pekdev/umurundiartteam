import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Copy, ExternalLink, MapPin, QrCode, Search, ShieldCheck, UserPlus, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS } from '../lib/assets';
import { logAccountStatusHistory, logAdminAction, pushNotification } from '../lib/audit';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { buildGoogleMapsUrl, buildMemberDirectUrl } from '../lib/qrLinks';
import { getRoleDisplayName } from '../lib/rbac';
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
import {
  DEPARTMENTS,
  DISCIPLINES,
  type MemberPublic,
  type MembershipRequest,
} from '../lib/types';

export function MembersView() {
  const {
    user,
    profile,
    roles,
    branding,
    language,
    can,
    isAdmin,
    isSuperAdmin,
    getIdToken,
    openAuthModal,
    toast,
  } = useApp();

  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);

  const canReadAllUsers = can('users.read');
  const canApprove = can('users.approve');
  const canManageRoles = can('users.manage_roles');
  const actorName = profile?.displayName || user?.displayName || 'Administrator';

  const [members, setMembers] = useState<MemberPublic[]>([]);
  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [tab, setTab] = useState<'directory' | 'requests'>('directory');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  const [selectedMember, setSelectedMember] = useState<MemberPublic | null>(null);
  const [selectedRoleSlugs, setSelectedRoleSlugs] = useState<string[]>([]);
  const [roleReason, setRoleReason] = useState('');
  const [savingRoles, setSavingRoles] = useState(false);

  const [applyOpen, setApplyOpen] = useState(false);
  const [appName, setAppName] = useState('');
  const [appDept, setAppDept] = useState<string>('Slam & Poetry');
  const [appDisc, setAppDisc] = useState<string>('Slam');
  const [appMotivation, setAppMotivation] = useState('');

  const [submittingApp, setSubmittingApp] = useState(false);

  const loadData = async (force = false) => {
    const membersCacheKey = canReadAllUsers ? 'members_all_v1' : 'members_public_v1';
    const freshMembers = !force ? readCache<MemberPublic[]>(membersCacheKey, 5 * 60 * 1000) : null;
    const staleMembers = freshMembers || readCacheStale<MemberPublic[]>(membersCacheKey);

    if (staleMembers && staleMembers.length > 0) {
      setMembers(staleMembers);
      setLoading(false);
    }

    if (!staleMembers) {
      const fromSqlite = await readSqliteCollection<MemberPublic>('members');
      if (fromSqlite.length > 0) {
        const visible = canReadAllUsers
          ? fromSqlite
          : fromSqlite.filter((m) => m.status === 'active');
        if (visible.length > 0) {
          setMembers(visible);
          setLoading(false);
        }
      }
      if (user) {
        const sqReqs = await readSqliteCollection<MembershipRequest>('membership_requests');
        if (sqReqs.length > 0) {
          setRequests(
            canApprove ? sqReqs : sqReqs.filter((r) => r.applicantUid === user.uid)
          );
        }
      }
    }

    if (isQuotaExceededRecently()) {
      setLoading(false);
      return;
    }

    if (!staleMembers) setLoading(true);
    try {
      if (!freshMembers) {
        const mQuery = canReadAllUsers
          ? query(collection(db, 'members'), limit(120))
          : query(collection(db, 'members'), where('status', '==', 'active'), limit(120));
        const mSnap = await getDocs(mQuery);
        markFirestoreHealthy();
        const loadedMembers = mSnap.docs.map((d) => ({ id: d.id, ...(d.data() as MemberPublic) }));
        setMembers(loadedMembers);
        writeCache(membersCacheKey, loadedMembers);
        void syncSqliteCollection('members', loadedMembers);
      }

      if (user) {
        const rQuery = canApprove
          ? query(collection(db, 'membershipRequests'), limit(60))
          : query(
              collection(db, 'membershipRequests'),
              where('applicantUid', '==', user.uid),
              limit(15)
            );
        const rSnap = await getDocs(rQuery);
        markFirestoreHealthy();
        const loadedReqs = rSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MembershipRequest, 'id'>),
        }));
        setRequests(loadedReqs);
        void syncSqliteCollection('membership_requests', loadedReqs);
      } else {
        setRequests([]);
      }
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        if (isAdmin) {
          toast(
            pick(
              'Daily database quota reached — showing cached members.',
              'Quota quotidien atteint — affichage des membres en cache.',
              'Quota yaheze — abanywanyi babitswe baraboneka.'
            ),
            'info'
          );
        }
      } else {
        console.warn('Members load warning:', error);
        if (!staleMembers) {
          toast(
            pick(
              'Unable to load members right now.',
              'Impossible de charger les membres pour le moment.',
              'Ntibishoboka kugaragaza abanywanyi ubu.'
            ),
            'error'
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user, canReadAllUsers, canApprove]);

  // React instantly when a member updates their cover photo, avatar, or profile details
  useEffect(() => {
    const onProfileUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<MemberPublic>).detail;
      if (!detail?.uid) return;
      setMembers((prev) =>
        prev.map((m) => (m.uid === detail.uid || m.id === detail.uid ? { ...m, ...detail } : m))
      );
      setSelectedMember((prev) =>
        prev && (prev.uid === detail.uid || prev.id === detail.uid) ? { ...prev, ...detail } : prev
      );
    };
    window.addEventListener('umurundi:profile-updated', onProfileUpdated);
    return () => window.removeEventListener('umurundi:profile-updated', onProfileUpdated);
  }, []);

  const openMemberCard = (member: MemberPublic) => {
    setSelectedMember(member);
    const current =
      Array.isArray(member.roleSlugs) && member.roleSlugs.length > 0
        ? member.roleSlugs
        : [member.role || 'visitor'];
    setSelectedRoleSlugs(current);
    setRoleReason('');
  };

  // Auto-open member pass when arriving from a scanned QR code direct link
  useEffect(() => {
    if (members.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetUid = params.get('member');
    const targetCode = params.get('code');
    if (!targetUid && !targetCode) return;
    const found = members.find(
      (m) =>
        (targetUid && m.uid === targetUid) ||
        (targetCode && m.memberCode.toLowerCase() === targetCode.toLowerCase())
    );
    if (found) openMemberCard(found);
  }, [members]);

  const myPendingRequest = user
    ? requests.find((r) => r.applicantUid === user.uid && r.status === 'pending')
    : undefined;

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal(
        'register',
        pick(
          'Create an account to submit your official membership application.',
          'Créez un compte pour soumettre votre demande d’adhésion officielle.',
          'Iyandikishe kugira usabe kwinjira mu banywanyi b’umuhari.'
        )
      );
      return;
    }
    if (myPendingRequest) {
      toast(
        pick(
          'You already have a pending membership application under review.',
          'Vous avez déjà une demande d’adhésion en cours d’examen.',
          'Usanzwe ufise ubusabe burindiriye gusuzumwa.'
        ),
        'info'
      );
      setApplyOpen(false);
      return;
    }
    const cleanName = (appName.trim() || profile?.displayName || user.displayName || 'Applicant').slice(0, 100);
    const cleanMotivation = appMotivation.trim().slice(0, 1000);
    if (cleanName.length < 2) {
      toast(pick('Please enter your full name.', 'Veuillez saisir votre nom complet.', 'Andika amazina yawe.'), 'info');
      return;
    }
    if (cleanMotivation.length < 10) {
      toast(
        pick(
          'Please share at least a short motivation (10+ characters).',
          'Veuillez écrire une courte motivation (10 caractères minimum).',
          'Andika imvo n’imvano (indome 10 canke zirenga).'
        ),
        'info'
      );
      return;
    }
    if (isQuotaExceededRecently()) {
      toast(
        isAdmin
          ? pick(
              'Daily database quota reached — please retry after reset.',
              'Quota quotidien atteint — veuillez réessayer après réinitialisation.',
              'Quota yaheze — subira ugerageze hanyuma.'
            )
          : pick(
              'Service temporarily busy — please try again shortly.',
              'Service momentanément occupé — veuillez réessayer dans un instant.',
              'Subira ugerageze mu mwanya muto.'
            ),
        'info'
      );
      return;
    }
    setSubmittingApp(true);
    try {
      await addDoc(collection(db, 'membershipRequests'), {
        applicantUid: user.uid,
        fullName: cleanName,
        department: appDept,
        discipline: appDisc,
        motivation: cleanMotivation,
        status: 'pending',
        reviewNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setApplyOpen(false);
      setAppMotivation('');
      setTab('requests');
      toast(
        pick(
          'Membership application submitted for review',
          'Demande d’adhésion envoyée pour examen',
          'Ubusabe bwawe bwarungitswe gusuzumwa'
        ),
        'success'
      );
      await loadData(true);
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        toast(
          isAdmin
            ? pick(
                'Daily database quota reached — please retry after reset.',
                'Quota quotidien atteint — réessayez après réinitialisation.',
                'Quota yaheze — subira ugerageze hanyuma.'
              )
            : pick(
                'Could not submit right now — please try again shortly.',
                'Envoi impossible pour le moment — réessayez dans un instant.',
                'Subira ugerageze mu mwanya muto.'
              ),
          'info'
        );
      } else {
        console.warn('Membership application error:', error);
        toast(
          pick(
            'Could not submit your application right now.',
            'Impossible d’envoyer la demande pour le moment.',
            'Ntivyashobotse kurungika ubusabe ubu.'
          ),
          'error'
        );
      }
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleReviewRequest = async (req: MembershipRequest, status: 'approved' | 'rejected') => {
    if (!user || !canApprove) return;
    try {
      await updateDoc(doc(db, 'membershipRequests', req.id), {
        status,
        reviewNote: status === 'approved' ? 'Approved by administration' : 'Reviewed and declined',
        updatedAt: serverTimestamp(),
      });
      if (status === 'approved') {
        await updateDoc(doc(db, 'members', req.applicantUid), {
          status: 'active',
          role: 'member',
          roleSlugs: ['member'],
          department: req.department,
          discipline: req.discipline,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'user_roles', req.applicantUid), {
          uid: req.applicantUid,
          roleSlugs: ['member'],
          assignedBy: user.uid,
          assignedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await logAccountStatusHistory({
          targetUid: req.applicantUid,
          targetName: req.fullName,
          actorUid: user.uid,
          actorName,
          changeType: 'status_change',
          previousValue: 'pending (user)',
          newValue: 'active (member)',
          reason: 'Membership application approved',
        }).catch(() => {});
      }
      await logAdminAction(
        user.uid,
        actorName,
        `${status === 'approved' ? 'Approved' : 'Rejected'} membership application`,
        'membership',
        req.fullName,
        {
          targetUid: req.applicantUid,
          previousRole: 'user',
          newRole: status === 'approved' ? 'member' : 'user',
        }
      ).catch(() => {});
      await pushNotification({
        recipientUid: req.applicantUid,
        actorName,
        type: 'membership',
        title: status === 'approved' ? 'Membership approved!' : 'Membership application reviewed',
        body:
          status === 'approved'
            ? `Welcome to ${branding.orgName}. Your account now has full member access.`
            : 'Your membership request was reviewed by administration.',
        targetView: 'profile',
      }).catch(() => {});
      setRequests((prev) =>
        prev.map((r) =>
          r.id === req.id
            ? {
                ...r,
                status,
                reviewNote:
                  status === 'approved' ? 'Approved by administration' : 'Reviewed and declined',
              }
            : r
        )
      );
      toast(
        status === 'approved'
          ? pick('Application approved', 'Demande approuvée', 'Ubusabe bwemejwe')
          : pick('Application rejected', 'Demande refusée', 'Ubusabe bwanzwe'),
        'success'
      );
      await loadData(true);
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        toast(
          pick('Daily quota reached — retry after reset.', 'Quota atteint — réessayez plus tard.', 'Quota yaheze.'),
          'info'
        );
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `membershipRequests/${req.id}`);
      }
    }
  };

  const toggleRoleSlug = (slug: string) => {
    setSelectedRoleSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const handleSaveRoles = async () => {
    if (!selectedMember || !canManageRoles) return;
    if (selectedRoleSlugs.length === 0) {
      toast('Select at least one role.', 'info');
      return;
    }
    setSavingRoles(true);
    try {
      const token = await getIdToken();
      if (!token) {
        toast('Please sign in again to update roles.', 'error');
        return;
      }
      const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(selectedMember.uid)}/roles`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roleSlugs: selectedRoleSlugs,
          reason: roleReason.trim() || 'Updated from Members Directory',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; primaryRole?: string };
      if (!res.ok) {
        toast(data.error || `Failed to update roles (HTTP ${res.status})`, 'error');
        return;
      }
      const updatedMember: MemberPublic = {
        ...selectedMember,
        role: data.primaryRole || selectedRoleSlugs[0],
        roleSlugs: selectedRoleSlugs,
        status: selectedRoleSlugs[0] === 'visitor' ? selectedMember.status : 'active',
      };
      setSelectedMember(updatedMember);
      setRoleReason('');
      toast('Member roles updated', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to reach server.', 'error');
    } finally {
      setSavingRoles(false);
    }
  };

  const filtered = members.filter((m) => {
    const matchesSearch =
      m.displayName.toLowerCase().includes(search.toLowerCase()) ||
      m.discipline.toLowerCase().includes(search.toLowerCase()) ||
      m.memberCode.toLowerCase().includes(search.toLowerCase());
    const matchesDept = deptFilter === 'All' || m.department === deptFilter;
    return matchesSearch && matchesDept;
  });

  const activeRolesList = roles.filter((r) => r.isActive);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {pick('Our Members', 'Nos Membres', 'Abanywanyi bacu')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {pick(
              'Directory, commissions, digital QR membership cards, and membership applications.',
              'Annuaire, commissions, cartes numériques QR et demandes d’adhésion.',
              'Urutonde, ibisata, amakarata QR n’ubusabe bwo kwinjira.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!user) {
              openAuthModal(
                'register',
                pick(
                  'Create an account to submit your official membership application.',
                  'Créez un compte pour déposer une demande d’adhésion officielle.',
                  'Iyandikishe kugira usabe kwinjira mu banywanyi b’umuhari.'
                )
              );
              return;
            }
            if (myPendingRequest) {
              setTab('requests');
              toast(
                pick(
                  'Your application is currently pending review.',
                  'Votre demande est déjà en attente de validation.',
                  'Ubusabe bwawe burindiriye gusuzumwa.'
                ),
                'info'
              );
              return;
            }
            setAppName(profile?.displayName || user.displayName || '');
            setAppDept(profile?.department || 'Slam & Poetry');
            setAppDisc(profile?.discipline || 'Slam');
            setApplyOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#168447] hover:bg-[#176B42] text-white whitespace-nowrap shrink-0 transition-colors"
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          {myPendingRequest
            ? pick('Application Pending', 'Demande en attente', 'Ubusabe burindiriye')
            : pick('Membership Application', 'Devenir membre', 'Saba kwinjira')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-[#222427]">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'directory'
              ? 'border-[#C92335] text-neutral-900 dark:text-white'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          Directory ({members.length})
        </button>
        {user && (
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === 'requests'
                ? 'border-[#C92335] text-neutral-900 dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Applications ({requests.filter((r) => r.status === 'pending').length})
          </button>
        )}
      </div>

      {tab === 'directory' ? (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, discipline, or ID code..."
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-200 dark:border-[#262729] bg-white dark:bg-[#121314] text-sm"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-[#262729] bg-white dark:bg-[#121314] text-sm"
            >
              <option value="All">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-36 rounded-xl bg-white dark:bg-[#121314] animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-neutral-500">No members match your filter.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((m) => {
                const roleList =
                  Array.isArray(m.roleSlugs) && m.roleSlugs.length > 0 ? m.roleSlugs : [m.role];
                return (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() => openMemberCard(m)}
                    className="text-left p-5 rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] hover:border-[#C92335]/60 transition-colors flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-3.5">
                      <MediaImage
                        src={m.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                        alt={m.displayName}
                        className="w-12 h-12 rounded-full object-cover shrink-0 border border-neutral-200 dark:border-neutral-800"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold truncate">{m.displayName}</h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {m.discipline} · {m.department}
                        </p>
                        <p className="font-mono text-[11px] text-[#168447] dark:text-[#44B878] mt-0.5 tabular-nums">
                          {m.memberCode}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                      {m.bio}
                    </p>
                    <div className="pt-2 border-t border-neutral-200 dark:border-[#222427] flex items-center justify-between text-[11px] text-neutral-500 gap-2">
                      <span className="truncate">
                        {roleList.map((r) => getRoleDisplayName(r, roles)).join(', ')} ·{' '}
                        <span className="capitalize">{m.status}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-neutral-700 dark:text-neutral-300 shrink-0">
                        <QrCode className="w-3.5 h-3.5" />
                        Card
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl divide-y divide-neutral-200 dark:divide-[#222427]">
          {requests.length === 0 ? (
            <p className="py-12 text-center text-sm text-neutral-500">No membership applications found.</p>
          ) : (
            requests.map((req) => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <p className="text-xs text-neutral-500">
                    {req.department} · {req.discipline} · <span className="capitalize font-medium">{req.status}</span>
                  </p>
                  <h3 className="text-sm font-semibold">{req.fullName}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">{req.motivation}</p>
                </div>
                {canApprove && req.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleReviewRequest(req, 'approved')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#168447] text-white"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReviewRequest(req, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-[#C92335]"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Member Detail + Digital QR Membership Card */}
      <Modal
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title="Digital Membership Card"
        maxWidthClass="max-w-md"
      >
        {selectedMember && (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#080909] text-white p-5 border border-[#2A2D32] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src={branding.logoUrl || BRAND_ASSETS.logo}
                    alt={branding.orgName}
                    className="w-9 h-9 rounded-md object-cover"
                  />
                  <div>
                    <p className="font-display text-sm font-bold tracking-tight">{branding.orgName}</p>
                    <p className="text-[11px] text-neutral-400">Official Member Pass</p>
                  </div>
                </div>
                <span className="font-mono text-xs text-[#44B878] tabular-nums">
                  {selectedMember.memberCode}
                </span>
              </div>
              <div className="flex items-center gap-4">
                <MediaImage
                  src={selectedMember.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                  alt={selectedMember.displayName}
                  className="w-16 h-16 rounded-lg object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold truncate">{selectedMember.displayName}</p>
                  <p className="text-xs text-neutral-300">{selectedMember.discipline} · {selectedMember.department}</p>
                  <p className="text-xs text-neutral-400 mt-0.5 truncate">
                    {(Array.isArray(selectedMember.roleSlugs) && selectedMember.roleSlugs.length > 0
                      ? selectedMember.roleSlugs
                      : [selectedMember.role]
                    )
                      .map((r) => getRoleDisplayName(r, roles))
                      .join(', ')}{' '}
                    · <span className="capitalize">{selectedMember.status}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <div className="text-[11px] text-neutral-400 space-y-0.5 min-w-0 pr-3">
                  <p>Joined: {selectedMember.joinedDate || '2026'}</p>
                  <a
                    href={buildGoogleMapsUrl('UMURUNDI ART TEAM, Ngozi, Burundi')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-neutral-300 hover:text-white hover:underline"
                  >
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>UMURUNDI ART TEAM, Ngozi, Burundi</span>
                  </a>
                </div>
                <div className="p-2 bg-white rounded-md shrink-0">
                  <QRCodeSVG
                    value={buildMemberDirectUrl(selectedMember.uid, selectedMember.memberCode)}
                    size={72}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                <span className="text-[10px] font-mono text-neutral-400 truncate flex-1 select-all">
                  {buildMemberDirectUrl(selectedMember.uid, selectedMember.memberCode)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        buildMemberDirectUrl(selectedMember.uid, selectedMember.memberCode)
                      );
                      toast('Direct link copied', 'success');
                    } catch {
                      toast('Could not copy link', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-medium text-white shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  Copy
                </button>
                <a
                  href={buildMemberDirectUrl(selectedMember.uid, selectedMember.memberCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 rounded bg-white/10 hover:bg-white/20 text-white shrink-0"
                  title="Open direct link"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <p className="text-sm text-neutral-600 dark:text-neutral-300">{selectedMember.bio}</p>

            {canManageRoles && (
              <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#168447]" />
                  Assign Dynamic Roles
                </p>
                <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                  {activeRolesList.map((role) => {
                    const lockedSuper = role.slug === 'super_admin' && !isSuperAdmin;
                    const checked = selectedRoleSlugs.includes(role.slug);
                    return (
                      <label
                        key={role.slug}
                        className={`flex items-center gap-2 text-xs rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#168447] bg-[#168447]/10 text-neutral-900 dark:text-white'
                            : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                        } ${lockedSuper ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={lockedSuper}
                          onChange={() => toggleRoleSlug(role.slug)}
                          className="accent-[#168447]"
                        />
                        <span className="truncate">{role.name}</span>
                      </label>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={roleReason}
                  onChange={(e) => setRoleReason(e.target.value)}
                  placeholder="Optional reason for role update..."
                  maxLength={200}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingRoles}
                    onClick={() => void handleSaveRoles()}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
                  >
                    {savingRoles ? 'Saving...' : 'Save Roles'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Membership Application Modal */}
      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Membership Application">
        <form onSubmit={(e) => void handleSubmitApplication(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Department</label>
              <select
                value={appDept}
                onChange={(e) => setAppDept(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              >
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Discipline</label>
              <select
                value={appDisc}
                onChange={(e) => setAppDisc(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              >
                {DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-500 mb-1">Artistic Motivation</label>
            <textarea
              required
              rows={4}
              minLength={10}
              maxLength={1000}
              value={appMotivation}
              onChange={(e) => setAppMotivation(e.target.value)}
              placeholder="Tell us about your artistic talent, experience, and why you want to join UMURUNDI ART TEAM..."
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApplyOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700">
              {pick('Cancel', 'Annuler', 'Hagarika')}
            </button>
            <button
              type="submit"
              disabled={submittingApp}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
            >
              {submittingApp
                ? pick('Submitting...', 'Envoi...', 'Biriko birarungikwa...')
                : pick('Submit Application', 'Envoyer la demande', 'Rungika ubusabe')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
