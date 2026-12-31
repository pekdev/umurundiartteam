import {
  getSetting,
  listAnnouncements,
  listEvents,
  listMembers,
  listPosts,
  upsertAboutMember,
  upsertAnnouncement,
  upsertEvent,
  upsertGalleryItem,
  upsertMember,
  upsertPost,
  upsertProject,
  upsertSetting,
} from '../src/db/repository.ts';
import seedSnapshot from './seedSnapshot.json' with { type: 'json' };

let seededChecked = false;
let inFlightSeed: Promise<void> | null = null;

interface SeedSnapshot {
  members?: Record<string, unknown>[];
  posts?: Record<string, unknown>[];
  events?: Record<string, unknown>[];
  announcements?: Record<string, unknown>[];
  projects?: Record<string, unknown>[];
  gallery?: Record<string, unknown>[];
  about_members?: Record<string, unknown>[];
  settings?: {
    branding?: Record<string, unknown> | null;
    about?: Record<string, unknown> | null;
  };
}

/**
 * Idempotently bootstraps a brand-new, completely empty Cloud SQL database
 * (for example, the isolated database created on first publish) so visitors
 * and admins never land on an empty site when Firestore quota is exhausted.
 *
 * Strictly skips seeding once any core table has at least 1 record so
 * production edits and deletions are always preserved.
 */
export function ensureSqlSeededOnce(): Promise<void> {
  if (seededChecked) return Promise.resolve();
  if (inFlightSeed) return inFlightSeed;

  inFlightSeed = (async () => {
    try {
      const [existingMembers, existingPosts, existingEvents, existingAnnouncements] =
        await Promise.all([
          listMembers(true, 1),
          listPosts(true, 1),
          listEvents(true, 1),
          listAnnouncements(true, 1),
        ]);

      const isCompletelyEmpty =
        existingMembers.length === 0 &&
        existingPosts.length === 0 &&
        existingEvents.length === 0 &&
        existingAnnouncements.length === 0;

      if (!isCompletelyEmpty) {
        seededChecked = true;
        return;
      }

      const snap = seedSnapshot as SeedSnapshot;

      for (const m of snap.members || []) {
        await upsertMember(m);
      }
      for (const p of snap.posts || []) {
        await upsertPost(p);
      }
      for (const ev of snap.events || []) {
        await upsertEvent(ev);
      }
      for (const a of snap.announcements || []) {
        await upsertAnnouncement(a);
      }
      for (const pr of snap.projects || []) {
        await upsertProject(pr);
      }
      for (const g of snap.gallery || []) {
        await upsertGalleryItem(g);
      }
      for (const am of snap.about_members || []) {
        await upsertAboutMember(am);
      }

      if (snap.settings?.branding) {
        const existingBranding = await getSetting('branding').catch(() => null);
        if (!existingBranding) {
          await upsertSetting('branding', snap.settings.branding, 'system-seed');
        }
      }
      if (snap.settings?.about) {
        const existingAbout = await getSetting('about').catch(() => null);
        if (!existingAbout) {
          await upsertSetting('about', snap.settings.about, 'system-seed');
        }
      }

      console.info(
        `SQL bootstrap seed applied: ${(snap.members || []).length} members, ${(snap.posts || []).length} posts, ${(snap.events || []).length} events, ${(snap.announcements || []).length} announcements.`
      );
      seededChecked = true;
    } catch (err) {
      console.warn('SQL bootstrap seed skipped/failed:', err instanceof Error ? err.message : err);
    } finally {
      inFlightSeed = null;
    }
  })();

  return inFlightSeed;
}
