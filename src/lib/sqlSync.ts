import { auth } from './firebase';
import {
  readSqliteCollection,
  readSqliteSetting,
  syncDashboardSnapshotToSqlite,
  syncSqliteCollection,
  writeSqliteSetting,
} from './sqliteDb';
import type {
  AboutMember,
  AboutSettings,
  AnnouncementItem,
  EventItem,
  GalleryItem,
  MemberPublic,
  MembershipRequest,
  PostItem,
  ProjectItem,
} from './types';

export interface SqlSnapshot {
  syncedAt: number;
  members: MemberPublic[];
  posts: PostItem[];
  events: EventItem[];
  announcements: AnnouncementItem[];
  projects: ProjectItem[];
  gallery: GalleryItem[];
  about_members: AboutMember[];
  membership_requests: MembershipRequest[];
  settings: {
    branding: Record<string, unknown> | null;
    about: Partial<AboutSettings> | null;
  };
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // continue unauthenticated for public endpoints
    }
  }
  return headers;
}

/** Pulls the latest relational snapshot from Cloud SQL PostgreSQL and updates local SQLite. */
export async function pullSqlSnapshotToSqlite(
  scope: 'public' | 'user' | 'admin'
): Promise<SqlSnapshot | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/v1/sql/sync/snapshot', { headers });
    if (!res.ok) return null;
    const snap = (await res.json()) as SqlSnapshot;

    const hasAny =
      snap.members.length > 0 ||
      snap.posts.length > 0 ||
      snap.events.length > 0 ||
      snap.announcements.length > 0 ||
      snap.projects.length > 0 ||
      snap.gallery.length > 0 ||
      snap.about_members.length > 0 ||
      Boolean(snap.settings?.branding) ||
      Boolean(snap.settings?.about);

    if (hasAny) {
      await syncDashboardSnapshotToSqlite({
        members: snap.members || [],
        events: snap.events || [],
        posts: snap.posts || [],
        announcements: snap.announcements || [],
        projects: snap.projects || [],
        partnersCount: 0,
        scope,
      });
      if (snap.gallery?.length) await syncSqliteCollection('gallery', snap.gallery);
      if (snap.about_members?.length) {
        await syncSqliteCollection('about_members', snap.about_members);
      }
      if (snap.membership_requests?.length) {
        await syncSqliteCollection('membership_requests', snap.membership_requests);
      }
      if (snap.settings?.branding) await writeSqliteSetting('branding', snap.settings.branding);
      if (snap.settings?.about) await writeSqliteSetting('about', snap.settings.about);
    }
    return snap;
  } catch {
    return null;
  }
}

/** Pushes local SQLite records up to Cloud SQL PostgreSQL for cloud persistence. */
export async function pushSqliteToCloudSql(): Promise<{ ok: boolean; written: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, written: 0 };
  }
  const user = auth.currentUser;
  if (!user) return { ok: false, written: 0 };
  try {
    const [members, posts, events, announcements, projects, gallery, about_members, branding, about] =
      await Promise.all([
        readSqliteCollection<MemberPublic>('members'),
        readSqliteCollection<PostItem>('posts'),
        readSqliteCollection<EventItem>('events'),
        readSqliteCollection<AnnouncementItem>('announcements'),
        readSqliteCollection<ProjectItem>('projects'),
        readSqliteCollection<GalleryItem>('gallery'),
        readSqliteCollection<AboutMember>('about_members'),
        readSqliteSetting<Record<string, unknown>>('branding'),
        readSqliteSetting<Record<string, unknown>>('about'),
      ]);

    const headers = await getAuthHeaders();
    const res = await fetch('/api/v1/sql/sync/batch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        members,
        posts,
        events,
        announcements,
        projects,
        gallery,
        about_members,
        settings: { branding, about },
      }),
    });
    if (!res.ok) return { ok: false, written: 0 };
    const data = (await res.json()) as { written?: number };
    return { ok: true, written: data.written || 0 };
  } catch {
    return { ok: false, written: 0 };
  }
}

/** Writes one record directly to Cloud SQL PostgreSQL (non-fatal offline fallback). */
export async function upsertSqlRecord(
  collection: string,
  id: string,
  data: Record<string, unknown>
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser) return false;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(
      `/api/v1/sql/collection/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify(data),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/** Saves an app setting (branding / about) to Cloud SQL PostgreSQL. */
export async function saveSqlSetting(
  key: 'branding' | 'about',
  value: Record<string, unknown>
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser) return false;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/v1/sql/settings/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(value),
    });
    return res.ok;
  } catch {
    return false;
  }
}
