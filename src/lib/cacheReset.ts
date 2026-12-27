import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  clearAppCache,
  clearQuotaExceeded,
  isQuotaExceededError,
  markFirestoreHealthy,
  markQuotaExceeded,
  writeCache,
} from './readCache';
import {
  clearSqliteLocalData,
  syncDashboardSnapshotToSqlite,
  syncSqliteCollection,
  writeSqliteSetting,
} from './sqliteDb';
import { pullSqlSnapshotToSqlite, pushSqliteToCloudSql } from './sqlSync';
import type {
  AboutMember,
  AboutSettings,
  AnnouncementItem,
  EventItem,
  GalleryItem,
  MemberPublic,
  PostItem,
  ProjectItem,
} from './types';

export const CACHE_SYNCED_EVENT = 'umurundi:cache-synced';

export interface ResetSyncResult {
  status: 'synced' | 'offline' | 'fallback';
  counts?: {
    members: number;
    posts: number;
    events: number;
    announcements: number;
    projects: number;
  };
  error?: unknown;
}

const BACKUP_PREFIXES = ['umurundi_cache_v1_', 'umurundi_likes_v1_'];

function snapshotLocalCache(): Map<string, string> {
  const backup = new Map<string, string>();
  if (typeof window === 'undefined') return backup;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && BACKUP_PREFIXES.some((p) => k.startsWith(p))) {
        const val = window.localStorage.getItem(k);
        if (val !== null) backup.set(k, val);
      }
    }
  } catch {
    // ignore storage errors
  }
  return backup;
}

function restoreLocalCache(backup: Map<string, string>): void {
  if (typeof window === 'undefined' || backup.size === 0) return;
  try {
    for (const [k, v] of backup.entries()) {
      window.localStorage.setItem(k, v);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * One-click cache reset syncing Cloud SQL (PostgreSQL) with local SQLite offline storage.
 * Falls back cleanly to existing cached data if offline or unreachable.
 */
export async function resetCacheAndSyncFirebase(opts?: {
  hasUser?: boolean;
  isAdmin?: boolean;
}): Promise<ResetSyncResult> {
  const hasUser = Boolean(opts?.hasUser);
  const isAdmin = Boolean(opts?.isAdmin);
  const scope: 'public' | 'user' | 'admin' = hasUser ? (isAdmin ? 'admin' : 'user') : 'public';

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' };
  }

  const backup = snapshotLocalCache();
  clearQuotaExceeded();

  try {
    // 1. Sync from Cloud SQL (PostgreSQL) -> local SQLite first (0 Firestore reads)
    const sqlSnap = await pullSqlSnapshotToSqlite(scope);
    const sqlHasData =
      sqlSnap &&
      (sqlSnap.members.length > 0 ||
        sqlSnap.posts.length > 0 ||
        sqlSnap.events.length > 0 ||
        sqlSnap.announcements.length > 0 ||
        sqlSnap.projects.length > 0 ||
        sqlSnap.gallery.length > 0);

    if (sqlSnap && sqlHasData) {
      const payload = {
        members: sqlSnap.members,
        events: sqlSnap.events,
        posts: sqlSnap.posts,
        announcements: sqlSnap.announcements,
        projects: sqlSnap.projects,
        projectsCount: sqlSnap.projects.length,
        partnersCount: 0,
      };
      writeCache(`dashboard_${scope}`, payload);
      if (sqlSnap.gallery.length > 0) writeCache('gallery_v1', sqlSnap.gallery);
      if (sqlSnap.about_members.length > 0) writeCache('about_members_v1', sqlSnap.about_members);
      if (sqlSnap.settings.branding) writeCache('branding_v1', sqlSnap.settings.branding);
      if (sqlSnap.settings.about) writeCache('about_settings_v1', sqlSnap.settings.about);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(CACHE_SYNCED_EVENT, {
            detail: { scope, payload, syncedAt: sqlSnap.syncedAt },
          })
        );
      }

      return {
        status: 'synced',
        counts: {
          members: sqlSnap.members.length,
          posts: sqlSnap.posts.length,
          events: sqlSnap.events.length,
          announcements: sqlSnap.announcements.length,
          projects: sqlSnap.projects.length,
        },
      };
    }

    // Seed Cloud SQL from existing local SQLite offline data when signed in
    if (hasUser) {
      await pushSqliteToCloudSql();
    }

    // 2. Secondary fallback to Firestore to hydrate Cloud SQL + local SQLite
    const membersQ = isAdmin
      ? query(collection(db, 'members'), limit(40))
      : query(collection(db, 'members'), where('status', '==', 'active'), limit(40));

    const eventsQ = hasUser
      ? query(collection(db, 'events'), orderBy('date', 'asc'), limit(20))
      : query(collection(db, 'events'), where('visibility', '==', 'public'), limit(20));

    const postsQ = hasUser
      ? query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(24))
      : query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(24));

    const annQ = hasUser
      ? query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(4))
      : query(collection(db, 'announcements'), where('audience', '==', 'public'), limit(4));

    const [mSnap, eSnap, pSnap, aSnap, gSnap, amSnap, brandSnap, aboutSnap] = await Promise.all([
      getDocs(membersQ),
      getDocs(eventsQ),
      getDocs(postsQ),
      getDocs(annQ),
      getDocs(query(collection(db, 'gallery'), orderBy('createdAt', 'desc'), limit(36))).catch(() => null),
      getDocs(query(collection(db, 'about_members'), orderBy('displayOrder', 'asc'), limit(60))).catch(() => null),
      getDoc(doc(db, 'settings', 'branding')).catch(() => null),
      getDoc(doc(db, 'settings', 'about')).catch(() => null),
    ]);

    let projects: ProjectItem[] = [];
    let partnersCount = 0;
    if (hasUser) {
      const [prSnap, ptCnt] = await Promise.all([
        getDocs(query(collection(db, 'projects'), limit(20))).catch(() => null),
        getCountFromServer(collection(db, 'partners')).catch(() => null),
      ]);
      if (prSnap) {
        projects = prSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProjectItem, 'id'>),
        }));
      }
      partnersCount = ptCnt?.data().count || 0;
    }

    const members: MemberPublic[] = mSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<MemberPublic, 'id'>),
    }));
    const events: EventItem[] = eSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EventItem, 'id'>),
    }));
    const posts: PostItem[] = pSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PostItem, 'id'>),
    }));
    const announcements: AnnouncementItem[] = aSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AnnouncementItem, 'id'>),
    }));
    const galleryItems: GalleryItem[] = gSnap
      ? gSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }))
      : [];
    const aboutMembers: AboutMember[] = amSnap
      ? amSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AboutMember, 'id'>) }))
      : [];

    // Safe to swap now that fresh Firebase data succeeded
    clearAppCache();
    await clearSqliteLocalData();

    const payload = {
      members,
      events,
      posts,
      announcements,
      projects,
      projectsCount: projects.length,
      partnersCount,
    };
    writeCache(`dashboard_${scope}`, payload);
    if (galleryItems.length > 0) writeCache('gallery_v1', galleryItems);
    if (aboutMembers.length > 0) writeCache('about_members_v1', aboutMembers);
    if (brandSnap?.exists()) {
      const bData = brandSnap.data();
      writeCache('branding_v1', bData);
      await writeSqliteSetting('branding', bData);
    }
    if (aboutSnap?.exists()) {
      const abData = aboutSnap.data() as Partial<AboutSettings>;
      writeCache('about_settings_v1', abData);
      await writeSqliteSetting('about', abData);
    }

    const syncedAt = await syncDashboardSnapshotToSqlite({
      members,
      events,
      posts,
      announcements,
      projects,
      partnersCount,
      scope,
    });
    if (galleryItems.length > 0) await syncSqliteCollection('gallery', galleryItems);
    if (aboutMembers.length > 0) await syncSqliteCollection('about_members', aboutMembers);
    if (hasUser) {
      void pushSqliteToCloudSql();
    }

    markFirestoreHealthy();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(CACHE_SYNCED_EVENT, {
          detail: { scope, payload, syncedAt },
        })
      );
    }

    return {
      status: 'synced',
      counts: {
        members: members.length,
        posts: posts.length,
        events: events.length,
        announcements: announcements.length,
        projects: projects.length,
      },
    };
  } catch (error) {
    // Restore previous local cache so offline storage stays robust
    restoreLocalCache(backup);
    if (isQuotaExceededError(error)) {
      markQuotaExceeded();
    }
    return { status: 'fallback', error };
  }
}
