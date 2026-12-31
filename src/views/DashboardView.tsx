import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Compass,
  Heart,
  MapPin,
  Megaphone,
  Plus,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DashboardAnalytics } from '../components/DashboardAnalytics';
import { MediaImage } from '../components/MediaImage';
import { useApp } from '../context/AppContext';
import { DEFAULT_SHOWCASE_ITEMS, setGalleryPresetFilter } from '../lib/aboutData';
import { BRAND_ASSETS } from '../lib/assets';
import { CACHE_SYNCED_EVENT } from '../lib/cacheReset';
import {
  EVENT_UPDATED_EVENT,
  formatEventDate,
  getEventTypeLabel,
  navigateToEvent,
} from '../lib/eventUtils';
import { getAnnouncementKindLabel } from './CommunicationsView';
import { db } from '../lib/firebase';
import {
  isQuotaExceededError,
  isQuotaExceededRecently,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCache,
  readCacheStale,
  writeCache,
} from '../lib/readCache';
import { getRoleDisplayName, type DashboardPersona } from '../lib/rbac';
import {
  computeDashboardAnalyticsFallback,
  getDashboardAnalyticsFromSqlite,
  LOCAL_RECORD_DELETED_EVENT,
  readDashboardSnapshotFromSqlite,
  syncDashboardSnapshotToSqlite,
  type DashboardAnalytics as AnalyticsData,
} from '../lib/sqliteDb';
import { pullSqlSnapshotToSqlite, pushSqliteToCloudSql } from '../lib/sqlSync';
import {
  DEPARTMENTS,
  type AboutSettings,
  type AnnouncementItem,
  type EventItem,
  type MemberPublic,
  type PostItem,
  type ProjectItem,
} from '../lib/types';

interface DashboardCachePayload {
  members: MemberPublic[];
  events: EventItem[];
  posts: PostItem[];
  announcements: AnnouncementItem[];
  projects?: ProjectItem[];
  projectsCount: number;
  partnersCount: number;
}

function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof value === 'object') {
    const obj = value as {
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    const sec = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof sec === 'number') {
      return sec * 1000 + Math.round((obj.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

function normalizeDashboardPayload(payload: DashboardCachePayload): DashboardCachePayload {
  const members = [...(payload.members || [])]
    .filter((m) => !m.status || m.status === 'active')
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));

  const events = [...(payload.events || [])]
    .filter((e) => !e.visibility || e.visibility === 'public')
    .sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));

  const sortedPosts = [...(payload.posts || [])]
    .filter((p) => !p.visibility || p.visibility === 'public')
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  const seenPostKeys = new Set<string>();
  const posts: PostItem[] = [];
  for (const p of sortedPosts) {
    const key = `${p.authorUid || ''}::${p.category || ''}::${(p.content || '').trim().toLowerCase()}`;
    if (seenPostKeys.has(key)) continue;
    seenPostKeys.add(key);
    posts.push(p);
  }

  const announcements = [...(payload.announcements || [])]
    .filter((a) => !a.audience || a.audience === 'public')
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  return {
    ...payload,
    members,
    events,
    posts,
    announcements,
  };
}

export function DashboardView() {
  const { t } = useTranslation();
  const {
    user,
    profile,
    roles,
    userRoles,
    isAdmin,
    dashboardPersona,
    branding,
    language,
    isOnline,
    toast,
    setActiveView,
    openAuthModal,
    openComposer,
    openLightbox,
  } = useApp();

  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);
  const localeTag = isFr ? 'fr-FR' : isRn ? 'fr-BI' : 'en-US';

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [members, setMembers] = useState<MemberPublic[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [projectsCount, setProjectsCount] = useState(0);
  const [partnersCount, setPartnersCount] = useState(0);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);

  // Reuse cached About Us settings and react immediately to live cover/info edits
  const [cachedAbout, setCachedAbout] = useState<Partial<AboutSettings> | null>(() =>
    readCacheStale<Partial<AboutSettings>>('about_settings_v1')
  );

  useEffect(() => {
    const onAboutUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<AboutSettings>>).detail;
      if (detail) setCachedAbout(detail);
    };
    const onProfileUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<MemberPublic>).detail;
      if (!detail?.uid) return;
      setMembers((prev) =>
        prev.map((m) => (m.uid === detail.uid || m.id === detail.uid ? { ...m, ...detail } : m))
      );
    };
    window.addEventListener('umurundi:about-updated', onAboutUpdated);
    window.addEventListener('umurundi:profile-updated', onProfileUpdated);
    return () => {
      window.removeEventListener('umurundi:about-updated', onAboutUpdated);
      window.removeEventListener('umurundi:profile-updated', onProfileUpdated);
    };
  }, []);

  const heroImageUrl = cachedAbout?.heroImageUrl || BRAND_ASSETS.heroStage;
  const locationLabel = cachedAbout?.locationLabel || 'Ngozi, Burundi';
  const showcaseItems = useMemo(() => {
    const items = cachedAbout?.showcaseItems;
    if (Array.isArray(items) && items.length >= 4) return items.slice(0, 4);
    return DEFAULT_SHOWCASE_ITEMS;
  }, [cachedAbout]);

  const currentScope: 'public' | 'user' | 'admin' = user
    ? isAdmin
      ? 'admin'
      : 'user'
    : 'public';

  const refreshAnalyticsFromLocal = useCallback(
    async (
      fallbackInput: {
        members: MemberPublic[];
        events: EventItem[];
        posts: PostItem[];
        projects: ProjectItem[];
      },
      syncedAt?: number | null
    ) => {
      const hasFallbackData =
        fallbackInput.members.length > 0 ||
        fallbackInput.events.length > 0 ||
        fallbackInput.posts.length > 0 ||
        fallbackInput.projects.length > 0;

      const fromSqlite = await getDashboardAnalyticsFromSqlite(localeTag);
      const sqliteHasData = Boolean(
        fromSqlite &&
          (fromSqlite.totalPosts > 0 ||
            fromSqlite.eventStatusBreakdown.length > 0 ||
            fromSqlite.departmentStats.length > 0 ||
            fromSqlite.projectProgress.length > 0)
      );

      if (fromSqlite && (sqliteHasData || !hasFallbackData)) {
        setAnalytics(syncedAt ? { ...fromSqlite, lastSyncedAt: syncedAt } : fromSqlite);
      } else {
        const fb = computeDashboardAnalyticsFallback(fallbackInput, localeTag);
        setAnalytics({ ...fb, lastSyncedAt: syncedAt ?? fromSqlite?.lastSyncedAt ?? null });
      }
    },
    [localeTag]
  );

  const syncFromFirebase = useCallback(
    async (opts?: { manual?: boolean; isMounted?: () => boolean }) => {
      const alive = () => (opts?.isMounted ? opts.isMounted() : true);
      if (!isOnline) {
        if (opts?.manual) {
          toast(
            pick(
              'Offline mode — showing local SQLite data.',
              'Hors ligne — affichage des données locales SQLite.',
              'Nta murongo — amakuru abitswe muri SQLite.'
            ),
            'info'
          );
        }
        return;
      }
      if (opts?.manual) setSyncing(true);
      const cacheKey = `dashboard_${currentScope}`;

      try {
        // 1. Always try Cloud SQL PostgreSQL first (shared source of truth, 0 Firestore reads).
        // Even if Firestore is over quota, Cloud SQL keeps the dashboard populated.
        const skipSqlFirst = Boolean(opts?.manual && user && isAdmin && !isQuotaExceededRecently());
        const sqlSnap = skipSqlFirst ? null : await pullSqlSnapshotToSqlite(currentScope);
        const sqlHasData = Boolean(
          sqlSnap &&
            (sqlSnap.members.length > 0 ||
              sqlSnap.events.length > 0 ||
              sqlSnap.posts.length > 0 ||
              sqlSnap.announcements.length > 0)
        );

        if (sqlSnap && sqlHasData && alive()) {
          const normalized = normalizeDashboardPayload({
            members: sqlSnap.members || [],
            events: sqlSnap.events || [],
            posts: sqlSnap.posts || [],
            announcements: sqlSnap.announcements || [],
            projects: user ? sqlSnap.projects || [] : [],
            projectsCount: user ? (sqlSnap.projects || []).length : 0,
            partnersCount: 0,
          });

          setMembers(normalized.members);
          setEvents(normalized.events);
          setPosts(normalized.posts);
          setAnnouncements(normalized.announcements);
          setProjects(normalized.projects || []);
          setProjectsCount(normalized.projectsCount);
          setPartnersCount(normalized.partnersCount);
          writeCache(cacheKey, normalized);
          writeCache('dashboard_public', {
            ...normalized,
            projects: [],
            projectsCount: 0,
            partnersCount: 0,
          });

          await refreshAnalyticsFromLocal(
            {
              members: normalized.members,
              events: normalized.events,
              posts: normalized.posts,
              projects: normalized.projects || [],
            },
            sqlSnap.syncedAt
          );
          if (opts?.manual) {
            toast(
              pick(
                'Synced shared data from database to local SQLite.',
                'Données partagées synchronisées dans SQLite local.',
                'Amakuru yasangiwe yabitswe muri SQLite.'
              ),
              'success'
            );
          }
          return;
        }

        if (isQuotaExceededRecently()) {
          if (opts?.manual && isAdmin) {
            toast(
              pick(
                'Database quota reached — using local SQLite snapshot.',
                'Quota atteint — utilisation de la copie locale SQLite.',
                'Quota yaheze — dukoresha amakuru ya SQLite.'
              ),
              'info'
            );
          }
          return;
        }

        // 2. Fallback to Firestore using IDENTICAL public queries & deterministic sorting for ALL users
        const membersQ = query(collection(db, 'members'), where('status', '==', 'active'), limit(30));
        const eventsQ = query(collection(db, 'events'), where('visibility', '==', 'public'), limit(24));
        const postsQ = query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(30));
        const annQ = query(collection(db, 'announcements'), where('audience', '==', 'public'), limit(10));

        const [mSnap, eSnap, pSnap, aSnap] = await Promise.all([
          getDocs(membersQ),
          getDocs(eventsQ),
          getDocs(postsQ),
          getDocs(annQ),
        ]);
        markFirestoreHealthy();

        let fetchedProjects: ProjectItem[] = [];
        let prCount = 0;
        let ptCount = 0;
        if (user) {
          const [prSnap, ptCnt] = await Promise.all([
            getDocs(query(collection(db, 'projects'), limit(12))).catch(() => null),
            getCountFromServer(collection(db, 'partners')).catch(() => null),
          ]);
          if (prSnap) {
            fetchedProjects = prSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ProjectItem, 'id'>),
            }));
            prCount = fetchedProjects.length;
          }
          ptCount = ptCnt?.data().count || 0;
        }

        if (!alive()) return;

        const payload = normalizeDashboardPayload({
          members: mSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MemberPublic, 'id'>),
          })),
          events: eSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EventItem, 'id'>),
          })),
          posts: pSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PostItem, 'id'>),
          })),
          announcements: aSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AnnouncementItem, 'id'>),
          })),
          projects: fetchedProjects,
          projectsCount: prCount,
          partnersCount: ptCount,
        });

        setMembers(payload.members);
        setEvents(payload.events);
        setPosts(payload.posts);
        setAnnouncements(payload.announcements);
        setProjects(fetchedProjects);
        setProjectsCount(payload.projectsCount);
        setPartnersCount(payload.partnersCount);
        writeCache(cacheKey, payload);
        writeCache('dashboard_public', {
          ...payload,
          projects: [],
          projectsCount: 0,
          partnersCount: 0,
        });

        // Persist relational snapshot to local PWA SQLite (IndexedDB-backed)
        const syncedAt = await syncDashboardSnapshotToSqlite({
          members: payload.members,
          events: payload.events,
          posts: payload.posts,
          announcements: payload.announcements,
          projects: fetchedProjects,
          partnersCount: ptCount,
          scope: currentScope,
        });

        // Automatically seed Cloud SQL PostgreSQL from admin session so all visitors share the exact same data
        if (user && isAdmin) {
          void pushSqliteToCloudSql();
        }

        if (alive()) {
          await refreshAnalyticsFromLocal(
            {
              members: payload.members,
              events: payload.events,
              posts: payload.posts,
              projects: fetchedProjects,
            },
            syncedAt
          );
          if (opts?.manual) {
            toast(
              pick(
                'Synced data to local SQLite and cloud database.',
                'Données synchronisées dans SQLite local et la base cloud.',
                'Amakuru yabitswe muri SQLite no mu bubiko.'
              ),
              'success'
            );
          }
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          markQuotaExceeded();
          if (opts?.manual && isAdmin) {
            toast(
              pick(
                'Daily database quota reached — using local SQLite data.',
                'Quota quotidien atteint — lecture locale SQLite active.',
                'Quota y’uyu musi yaheze — dukoresha SQLite.'
              ),
              'info'
            );
          }
        } else {
          console.warn('Dashboard sync warning:', err);
          if (opts?.manual) {
            toast(
              pick(
                'Could not sync right now — keeping local data.',
                'Synchronisation impossible — données locales conservées.',
                'Guhuza ntivyashobotse — amakuru abitswe agumaho.'
              ),
              'error'
            );
          }
        }
      } finally {
        if (alive()) {
          setLoading(false);
          if (opts?.manual) setSyncing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentScope, isAdmin, isOnline, language, refreshAnalyticsFromLocal, toast, user]
  );

  useEffect(() => {
    let active = true;
    const cacheKey = `dashboard_${currentScope}`;

    async function hydrateAndSync() {
      // 1. Read instant offline-first snapshot from local PWA SQLite database
      const sqliteSnap = await readDashboardSnapshotFromSqlite(currentScope);
      const fresh = readCache<DashboardCachePayload>(cacheKey, 5 * 60 * 1000);
      const stale = fresh || readCacheStale<DashboardCachePayload>(cacheKey);

      if (!active) return;

      if (sqliteSnap) {
        const normalizedSqlite = normalizeDashboardPayload({
          members: sqliteSnap.members,
          events: sqliteSnap.events,
          posts: sqliteSnap.posts,
          announcements: sqliteSnap.announcements,
          projects: sqliteSnap.projects,
          projectsCount: sqliteSnap.projects.length,
          partnersCount: sqliteSnap.partnersCount,
        });
        setMembers(normalizedSqlite.members);
        setEvents(normalizedSqlite.events);
        setPosts(normalizedSqlite.posts);
        setAnnouncements(normalizedSqlite.announcements);
        setProjects(normalizedSqlite.projects || []);
        setProjectsCount(normalizedSqlite.projectsCount);
        setPartnersCount(normalizedSqlite.partnersCount);
        await refreshAnalyticsFromLocal(
          {
            members: normalizedSqlite.members,
            events: normalizedSqlite.events,
            posts: normalizedSqlite.posts,
            projects: normalizedSqlite.projects || [],
          },
          sqliteSnap.lastSyncedAt
        );
        setLoading(false);
      } else if (stale) {
        const normalizedStale = normalizeDashboardPayload({
          members: stale.members || [],
          events: stale.events || [],
          posts: stale.posts || [],
          announcements: stale.announcements || [],
          projects: stale.projects || [],
          projectsCount: stale.projectsCount || (stale.projects || []).length,
          partnersCount: stale.partnersCount || 0,
        });

        setMembers(normalizedStale.members);
        setEvents(normalizedStale.events);
        setPosts(normalizedStale.posts);
        setAnnouncements(normalizedStale.announcements);
        setProjects(normalizedStale.projects || []);
        setProjectsCount(normalizedStale.projectsCount);
        setPartnersCount(normalizedStale.partnersCount);

        // Immediately hydrate local SQLite from existing cached snapshot (0 Firestore reads)
        const seededAt = await syncDashboardSnapshotToSqlite({
          members: normalizedStale.members,
          events: normalizedStale.events,
          posts: normalizedStale.posts,
          announcements: normalizedStale.announcements,
          projects: normalizedStale.projects || [],
          partnersCount: normalizedStale.partnersCount,
          scope: currentScope,
        });

        await refreshAnalyticsFromLocal(
          {
            members: normalizedStale.members,
            events: normalizedStale.events,
            posts: normalizedStale.posts,
            projects: normalizedStale.projects || [],
          },
          seededAt
        );
        setLoading(false);
      }

      const sqliteIsFresh =
        sqliteSnap?.lastSyncedAt && Date.now() - sqliteSnap.lastSyncedAt < 5 * 60 * 1000;

      // Always keep offline cache fresh without spamming Firestore when quota is cooled
      if (sqliteIsFresh || !isOnline || isQuotaExceededRecently()) {
        if (active) setLoading(false);
        return;
      }

      await syncFromFirebase({ isMounted: () => active });
    }

    void hydrateAndSync();
    return () => {
      active = false;
    };
  }, [currentScope, isOnline, refreshAnalyticsFromLocal, syncFromFirebase]);

  // Re-localize chart labels if user switches language while on homepage
  useEffect(() => {
    if (members.length === 0 && events.length === 0 && posts.length === 0 && projects.length === 0) {
      return;
    }
    void refreshAnalyticsFromLocal({ members, events, posts, projects }, analytics?.lastSyncedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localeTag]);

  // Remove deleted items immediately when deleted anywhere else in the app
  useEffect(() => {
    const onDeleted = (ev: Event) => {
      const detail = (ev as CustomEvent<{ entity: string; ids: string[] }>).detail;
      if (!detail || !Array.isArray(detail.ids) || detail.ids.length === 0) return;
      const idSet = new Set(detail.ids);
      if (detail.entity === 'posts') {
        setPosts((prev) => {
          const next = prev.filter((p) => !idSet.has(p.id));
          void refreshAnalyticsFromLocal({ members, events, posts: next, projects }, analytics?.lastSyncedAt);
          return next;
        });
      } else if (detail.entity === 'events') {
        setEvents((prev) => {
          const next = prev.filter((e) => !idSet.has(e.id));
          void refreshAnalyticsFromLocal({ members, events: next, posts, projects }, analytics?.lastSyncedAt);
          return next;
        });
      } else if (detail.entity === 'announcements') {
        setAnnouncements((prev) => prev.filter((a) => !idSet.has(a.id)));
      } else if (detail.entity === 'projects') {
        setProjects((prev) => {
          const next = prev.filter((pr) => !idSet.has(pr.id));
          setProjectsCount(next.length);
          void refreshAnalyticsFromLocal({ members, events, posts, projects: next }, analytics?.lastSyncedAt);
          return next;
        });
      }
    };
    const onCacheSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ payload?: DashboardCachePayload; syncedAt?: number }>).detail;
      const p = detail?.payload;
      if (!p) return;
      setMembers(p.members || []);
      setEvents(p.events || []);
      setPosts(p.posts || []);
      setAnnouncements(p.announcements || []);
      setProjects(p.projects || []);
      setProjectsCount(p.projectsCount || (p.projects || []).length);
      setPartnersCount(p.partnersCount || 0);
      void refreshAnalyticsFromLocal(
        {
          members: p.members || [],
          events: p.events || [],
          posts: p.posts || [],
          projects: p.projects || [],
        },
        detail.syncedAt
      );
    };
    const onEventsUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ event?: EventItem; deletedId?: string }>).detail;
      if (!detail) return;
      if (detail.deletedId) {
        setEvents((prev) => prev.filter((e) => e.id !== detail.deletedId));
      } else if (detail.event?.id) {
        setEvents((prev) => {
          const exists = prev.some((e) => e.id === detail.event!.id);
          const next =
            !detail.event!.visibility || detail.event!.visibility === 'public'
              ? exists
                ? prev.map((e) => (e.id === detail.event!.id ? { ...e, ...detail.event! } : e))
                : [...prev, detail.event!]
              : prev.filter((e) => e.id !== detail.event!.id);
          return next.sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));
        });
      }
    };
    window.addEventListener(LOCAL_RECORD_DELETED_EVENT, onDeleted);
    window.addEventListener(CACHE_SYNCED_EVENT, onCacheSynced);
    window.addEventListener(EVENT_UPDATED_EVENT, onEventsUpdated);
    return () => {
      window.removeEventListener(LOCAL_RECORD_DELETED_EVENT, onDeleted);
      window.removeEventListener(CACHE_SYNCED_EVENT, onCacheSynced);
      window.removeEventListener(EVENT_UPDATED_EVENT, onEventsUpdated);
    };
  }, [analytics?.lastSyncedAt, events, members, posts, projects, refreshAnalyticsFromLocal]);

  const artistCount = members.filter((m) => m.isArtist).length;
  const featuredArtists = members.filter((m) => m.isFeatured || m.isArtist).slice(0, 4);

  // Avoid showing un-fetched internal zero counts to public visitors
  const stats = user
    ? [
        { label: t('home.totalMembers'), value: members.length, target: 'members' as const },
        { label: t('home.activeArtists'), value: artistCount, target: 'artists' as const },
        { label: t('home.ongoingProjects'), value: projectsCount, target: 'projects' as const },
        { label: t('home.upcomingEvents'), value: events.length, target: 'activities' as const },
        { label: t('home.departments'), value: DEPARTMENTS.length, target: 'departments' as const },
        { label: t('home.partners'), value: partnersCount, target: 'partners' as const },
      ]
    : [
        { label: t('home.totalMembers'), value: members.length, target: 'members' as const },
        { label: t('home.activeArtists'), value: artistCount, target: 'artists' as const },
        { label: t('home.upcomingEvents'), value: events.length, target: 'activities' as const },
        { label: t('home.departments'), value: DEPARTMENTS.length, target: 'departments' as const },
      ];

  const todayStr = new Date().toLocaleDateString(localeTag, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const personaMeta: Record<
    DashboardPersona,
    { label: string; desc: string; ctaLabel: string; ctaAction: () => void }
  > = {
    visitor: {
      label: pick('Public Visitor', 'Visiteur public', 'Umushitsi'),
      desc: pick(
        'Explore artists, events, gallery, and studio releases freely. Create an account to follow, save, and join the community.',
        'Explorez librement les artistes, événements, galerie et productions musicales. Créez un compte pour interagir et suivre le collectif.',
        'Raba abahinga, ibirori, amafoto n’umuziki. Iyandikishe kugira ukurikire ibishasha mu muhari.'
      ),
      ctaLabel: pick('Create Account', 'Créer un compte', 'Iyandikishe'),
      ctaAction: () =>
        openAuthModal(
          'register',
          pick(
            'Join the community to like, comment, and save works.',
            'Rejoignez la communauté pour interagir et enregistrer vos favoris.',
            'Injira mu muhari kugira usangire kandi ubike ibigushimisha.'
          )
        ),
    },
    user: {
      label: pick('Member Account', 'Compte connecté', 'Konti yinjijwe'),
      desc: pick(
        'Like, comment, follow artists, and browse publications. Apply for official membership from your profile.',
        'Aimez, commentez, suivez les artistes et consultez les œuvres. Demandez le statut de membre depuis votre profil.',
        'Kunda, andika ivyiyumviro, ukurikire abahinga. Saba kwinjira mu banywanyi b’umuhari.'
      ),
      ctaLabel: pick('My Profile', 'Mon profil', 'Umwirondoro'),
      ctaAction: () => setActiveView('profile'),
    },
    artist: {
      label: pick('Artist Space', 'Espace Artiste', 'Ikibanza c’Umuhinga'),
      desc: pick(
        'Browse showcases, manage your portfolio, and connect with upcoming events and studio schedules.',
        'Consultez les expositions, gérez votre portfolio et suivez les événements et sorties du studio.',
        'Raba ibikorwa, tunganya umwirondoro wawe w’ubuhinga kandi ukurikire ibirori.'
      ),
      ctaLabel: pick('Open Gallery', 'Ouvrir la galerie', 'Raba amafoto'),
      ctaAction: () => setActiveView('gallery'),
    },
    member: {
      label: pick('Official Member', 'Membre officiel', 'Umunywanyi wemewe'),
      desc: pick(
        'Access internal documents, event attendance, team messaging, and departmental schedules.',
        'Accédez aux documents internes, présences aux événements, messagerie et agendas des départements.',
        'Raba inyandiko z’imbere, ubutumwa bw’umurwi n’urutonde rw’ibikorwa.'
      ),
      ctaLabel: pick('Team Messages', 'Messages équipe', 'Ubutumwa'),
      ctaAction: () => setActiveView('messages'),
    },
    moderator: {
      label: pick('Moderation Desk', 'Modération', 'Gucungera amakuru'),
      desc: pick(
        'Review flagged items and oversee official community publications and approvals.',
        'Examinez les signalements et supervisez la validation des publications officielles.',
        'Suzuma ibyasabwe kandi ucungere amakuru yashizwe ahabona.'
      ),
      ctaLabel: pick('Open Console', 'Console Admin', 'Ubuyobozi'),
      ctaAction: () => setActiveView('admin'),
    },
    manager: {
      label: pick('Department Workspace', 'Espace Département', 'Ubuyobozi bw’igisata'),
      desc: pick(
        'Coordinate assigned events, tasks, studio sessions, and departmental notices.',
        'Coordonnez les événements, tâches, sessions studio et annonces de votre département.',
        'Tunganya ibikorwa, ibirori n’amatangazo vy’igisata cawe.'
      ),
      ctaLabel: pick('View Tasks', 'Voir les tâches', 'Raba ibikorwa'),
      ctaAction: () => setActiveView('tasks'),
    },
    executive: {
      label: pick('Executive Leadership', 'Direction exécutive', 'Ubuyobozi bukuru'),
      desc: pick(
        'Oversee memberships, approvals, finances, official notices, and strategic operations.',
        'Supervisez les adhésions, validations, finances, communiqués et opérations stratégiques.',
        'Kurikirana abanywanyi, ubutunzi, amatangazo n’imigambi y’umuhari.'
      ),
      ctaLabel: pick('Admin Console', 'Console Admin', 'Ubuyobozi'),
      ctaAction: () => setActiveView('admin'),
    },
    super_admin: {
      label: pick('Super Administrator', 'Super Administrateur', 'Umuyobozi mukuru'),
      desc: pick(
        'Full control over roles, About Us, gallery, music releases, publications, and platform settings.',
        'Contrôle complet : rôles, page À propos, galerie, studio musical, publications et paramètres.',
        'Ububasha bwose ku mwirondoro, amafoto, umuziki, amakuru n’amabwirizwa.'
      ),
      ctaLabel: pick('Admin Console', 'Administration', 'Ubuyobozi'),
      ctaAction: () => setActiveView('admin'),
    },
    suspended: {
      label: pick('Account Suspended', 'Compte suspendu', 'Konti yahagaritswe'),
      desc: pick(
        'Protected actions are temporarily paused. Contact organization leadership for review.',
        'Les actions protégées sont suspendues. Contactez la direction pour réexamen.',
        'Ibikorwa bikingiwe vyabaye bihagaritswe. Baza ubuyobozi bw’umuhari.'
      ),
      ctaLabel: pick('My Profile', 'Mon profil', 'Umwirondoro'),
      ctaAction: () => setActiveView('profile'),
    },
  };

  const activePersona = personaMeta[dashboardPersona];
  const roleLabelList = userRoles.map((slug) => getRoleDisplayName(slug, roles)).join(', ');

  const leadPost = posts[0];
  const secondaryPosts = posts.slice(1, 4);

  const openDisciplineInGallery = (category: string) => {
    setGalleryPresetFilter(category);
    setActiveView('gallery');
  };

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0">
      {/* 1. Editorial Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-neutral-200 dark:border-[#222427] min-h-[290px] sm:min-h-[360px] lg:min-h-[410px] flex items-end bg-[#0E1012]">
        <MediaImage
          src={heroImageUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center cursor-zoom-in"
          onClick={() => openLightbox(heroImageUrl, `${branding.orgName} — ${locationLabel}`)}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/48 to-black/15 pointer-events-none" />
        <div className="relative z-10 w-full p-5 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl min-w-0">
            <p className="text-xs font-medium text-neutral-200/90 mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="capitalize">{todayStr}</span>
              <span aria-hidden="true" className="text-neutral-400">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                {locationLabel}
              </span>
            </p>
            <h1 className="font-display text-2xl sm:text-4xl lg:text-[2.75rem] font-bold text-white tracking-tight leading-[1.08] text-balance">
              {profile ? `${profile.displayName.split(' ')[0]} — ${branding.orgName}` : t('home.welcome')}
            </h1>
            <p className="mt-3 text-sm sm:text-[15px] text-neutral-200 leading-relaxed max-w-xl">
              {cachedAbout?.tagline || t('home.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => openComposer()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg text-sm font-semibold bg-[#C92335] hover:bg-[#B51F2C] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                {t('home.newPost')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('community')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg text-sm font-semibold bg-[#C92335] hover:bg-[#B51F2C] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Compass className="w-4 h-4 shrink-0" />
                {pick('Explore Community', 'Explorer la communauté', 'Raba ikibano')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveView('activities')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg text-sm font-medium bg-white/15 hover:bg-white/25 text-white backdrop-blur-xs border border-white/15 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              {pick('Events', 'Événements', 'Ibirori')}
            </button>
          </div>
        </div>
      </section>

      {/* 2. Unified Role Utility Ribbon & Hairline KPI Strip */}
      <section className="rounded-2xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#168447]/10 text-[#168447] dark:text-[#44B878] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  {activePersona.label}
                </p>
                {roleLabelList && (
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    · {roleLabelList}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-[13px] text-neutral-600 dark:text-neutral-400 leading-relaxed mt-0.5 max-w-2xl">
                {activePersona.desc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={activePersona.ctaAction}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90 transition-opacity shrink-0 whitespace-nowrap"
          >
            {activePersona.ctaLabel}
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        <div
          className={`grid gap-px bg-neutral-200 dark:bg-[#222427] border-t border-neutral-200 dark:border-[#222427] ${
            user ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {stats.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setActiveView(s.target)}
              className="text-left px-4 py-3.5 sm:px-5 sm:py-4 bg-white dark:bg-[#121314] hover:bg-neutral-50 dark:hover:bg-[#181A1D] transition-colors min-w-0 group"
            >
              <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 truncate group-hover:text-neutral-800 dark:group-hover:text-neutral-200 transition-colors">
                {s.label}
              </p>
              <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-neutral-900 dark:text-white">
                {loading ? '—' : s.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Dynamic Engagement & Activities Analytics (signed-in members & staff only) */}
      {user && (
        <DashboardAnalytics
          analytics={analytics}
          loading={loading}
          syncing={syncing}
          isSignedIn={Boolean(user)}
          isOnline={isOnline}
          onSync={() => void syncFromFirebase({ manual: true })}
          onNavigate={setActiveView}
        />
      )}

      {/* 4. Curated Artistic Disciplines Showcase (links directly to filtered Gallery) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 border-b border-neutral-200 dark:border-[#222427] pb-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-neutral-900 dark:text-white tracking-tight">
              {pick('Artistic Disciplines', 'Disciplines artistiques', 'Ibisata vy’ubuhinga')}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              {pick(
                'Explore our gallery across stage, sound, movement, and visual arts.',
                'Explorez la galerie entre scène, musique, danse et arts visuels.',
                'Raba amafoto y’ibirori, umuziki, intambo n’ubugeni.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('gallery')}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
          >
            {pick('Explore Gallery', 'Voir la galerie', 'Raba amafoto')}
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4">
          {showcaseItems.map((item) => (
            <button
              key={item.category}
              type="button"
              onClick={() => openDisciplineInGallery(item.category)}
              className="text-left group rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] overflow-hidden hover:border-neutral-400 dark:hover:border-neutral-600 transition-colors flex flex-col min-w-0"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-[#1A1C1F]">
                <MediaImage
                  src={item.imageUrl}
                  alt=""
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-1.5">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-white group-hover:text-[#C92335] transition-colors truncate">
                      {item.label}
                    </h3>
                    <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-[#C92335] shrink-0 transition-colors" />
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2 mt-1 leading-relaxed">
                    {item.caption}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Asymmetric Editorial Two-Column Grid */}
      <section className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Events & Publications */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {/* Upcoming Events */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-200 dark:border-[#222427]">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-neutral-900 dark:text-white">
                {t('home.upcomingEvents')}
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('activities')}
                className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
              >
                {t('home.viewAll')}
              </button>
            </div>
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-lg bg-neutral-100 dark:bg-neutral-800/50 animate-pulse"
                  />
                ))}
              </div>
            ) : events.length === 0 ? (
              <div className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
                <p>
                  {pick(
                    'No upcoming events scheduled yet.',
                    'Aucun événement à venir pour le moment.',
                    'Nta birori birategekanwa muri iki gihe.'
                  )}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveView('admin')}
                    className="mt-3 px-4 py-2 text-xs font-semibold rounded-lg bg-[#168447] hover:bg-[#126D3A] text-white transition-colors"
                  >
                    {t('home.loadSampleAdmin')}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-[#222427]">
                {events.slice(0, 4).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => navigateToEvent(ev.id, setActiveView)}
                    className="w-full text-left py-4 first:pt-0 last:pb-0 flex items-center gap-3.5 sm:gap-4 group min-w-0"
                  >
                    <div className="w-20 h-16 sm:w-24 sm:h-[72px] rounded-lg overflow-hidden bg-neutral-100 dark:bg-[#1A1C1F] shrink-0">
                      <MediaImage
                        src={ev.coverUrl || BRAND_ASSETS.heroStage}
                        alt={ev.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-medium text-[#C92335] dark:text-[#E54B5C]">
                          {getEventTypeLabel(ev.type, language)}
                        </span>{' '}
                        · {formatEventDate(ev.date, language)} ·{' '}
                        {ev.time || pick('Time TBA', 'Heure à confirmer', 'Isaha ntiramenyekana')}
                      </p>
                      <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white group-hover:text-[#C92335] transition-colors truncate mt-0.5">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0 opacity-70" />
                        <span className="truncate">{ev.location}</span>
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-neutral-300 dark:text-neutral-600 group-hover:text-[#C92335] shrink-0 hidden sm:block transition-colors" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Community Publications (Lead + Secondary editorial hierarchy) */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-200 dark:border-[#222427]">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-neutral-900 dark:text-white">
                {t('home.recentPosts')}
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('community')}
                className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
              >
                {t('home.openFeed')}
              </button>
            </div>
            {posts.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 py-8 text-center">
                {t('common.noData')}
              </p>
            ) : (
              <div className="space-y-5">
                {leadPost && (
                  <article
                    onClick={() => setActiveView('community')}
                    className="cursor-pointer group"
                  >
                    <div className="aspect-[16/9] rounded-xl overflow-hidden bg-neutral-100 dark:bg-[#1A1C1F] mb-3">
                      <MediaImage
                        src={leadPost.imageUrl || BRAND_ASSETS.slamPoetry}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {leadPost.category} · {leadPost.authorName}
                    </p>
                    <p className="text-sm sm:text-base font-medium text-neutral-900 dark:text-neutral-100 group-hover:text-[#C92335] transition-colors line-clamp-3 mt-1 leading-relaxed">
                      {leadPost.content}
                    </p>
                  </article>
                )}

                {secondaryPosts.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-neutral-200 dark:border-[#222427]">
                    {secondaryPosts.map((post) => (
                      <article
                        key={post.id}
                        onClick={() => setActiveView('community')}
                        className="cursor-pointer group min-w-0"
                      >
                        <div className="aspect-[4/3] rounded-lg overflow-hidden mb-2 bg-neutral-100 dark:bg-[#1A1C1F]">
                          <MediaImage
                            src={post.imageUrl || BRAND_ASSETS.slamPoetry}
                            alt=""
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        </div>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                          {post.category} · {post.authorName}
                        </p>
                        <p className="text-xs sm:text-[13px] text-neutral-800 dark:text-neutral-200 group-hover:text-[#C92335] transition-colors line-clamp-2 mt-1 leading-snug">
                          {post.content}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Announcements, Featured Artists, Department Chart */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          {/* Latest Announcements */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-200 dark:border-[#222427]">
              <h2 className="font-display text-lg font-semibold flex items-center gap-2 text-neutral-900 dark:text-white">
                <Megaphone className="w-4 h-4 text-[#C92335] shrink-0" />
                {t('home.latestNews')}
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('communications')}
                className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
              >
                {t('common.all')}
              </button>
            </div>
            {announcements.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 py-5 text-center">
                {t('common.noData')}
              </p>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-[#222427]">
                {announcements.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setActiveView('communications')}
                    className="w-full text-left py-3.5 first:pt-0 last:pb-0 group"
                  >
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      <span
                        className={
                          a.priority === 'urgent' ? 'text-[#C92335] font-semibold' : 'font-medium text-[#168447] dark:text-[#44B878]'
                        }
                      >
                        {getAnnouncementKindLabel(a.kind, language)}
                      </span>{' '}
                      · {a.authorName}
                    </p>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-white group-hover:text-[#C92335] transition-colors mt-0.5">
                      {a.title}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2 mt-1 leading-relaxed">
                      {a.body}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Featured Artists */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-200 dark:border-[#222427]">
              <h2 className="font-display text-lg font-semibold text-neutral-900 dark:text-white">
                {t('home.featuredArtists')}
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('artists')}
                className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
              >
                {t('home.directory')}
              </button>
            </div>
            {featuredArtists.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 py-5 text-center">
                {t('common.noData')}
              </p>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-[#222427]">
                {featuredArtists.map((artist) => (
                  <button
                    key={artist.uid}
                    type="button"
                    onClick={() => setActiveView('artists')}
                    className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-center gap-3 group min-w-0"
                  >
                    <MediaImage
                      src={artist.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                      alt=""
                      className="w-11 h-11 rounded-full object-cover shrink-0 border border-neutral-200 dark:border-neutral-800"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate group-hover:text-[#C92335] transition-colors">
                        {artist.displayName}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {artist.discipline} · {artist.department}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. Quiet Mission & Support Section */}
      <section className="rounded-2xl bg-[#0E1012] text-white border border-[#222427] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0 max-w-xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300">
            <Heart className="w-3.5 h-3.5 text-[#C92335] shrink-0" />
            {branding.orgName}
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white text-balance">
            {pick(
              'Support our artistic mission',
              'Soutenir notre mission artistique',
              'Shigikira umugambi wacu w’ubuhinga'
            )}
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
            {pick(
              'Contribute via Lumicash (FBu) or Bitcoin Lightning (sats) to mentor young talents and preserve Burundian culture.',
              'Contribuez via Lumicash (FBu) ou Bitcoin Lightning (sats) pour accompagner les jeunes talents et préserver la culture burundaise.',
              'Terera biciye kuri Lumicash (FBu) canke Bitcoin Lightning (sats) kugira duteze imbere impano z’urwaruka n’imico y’Uburundi.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveView('support')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg text-sm font-semibold bg-[#C92335] hover:bg-[#B51F2C] text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          <Zap className="w-4 h-4 shrink-0" />
          {pick('Support Us', 'Nous soutenir', 'Dushigikire')}
        </button>
      </section>
    </div>
  );
}
