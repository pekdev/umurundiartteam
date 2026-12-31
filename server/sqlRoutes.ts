import type { Express, Response } from 'express';
import {
  deleteById,
  getSetting,
  listAboutMembers,
  listAllSettings,
  listAnnouncements,
  listAuditLogs,
  listDonations,
  listEvents,
  listFinances,
  listGalleryItems,
  listMembers,
  listMembershipRequests,
  listPosts,
  listProjects,
  type SqlCollectionName,
  upsertAboutMember,
  upsertAnnouncement,
  upsertAuditLog,
  upsertDonation,
  upsertEvent,
  upsertFinance,
  upsertGalleryItem,
  upsertMember,
  upsertMembershipRequest,
  upsertPost,
  upsertProject,
  upsertSetting,
  upsertUser,
} from '../src/db/repository.ts';
import {
  optionalSqlAuth,
  requireSqlAuth,
  type SqlAuthRequest,
} from '../src/middleware/auth.ts';
import { ensureSqlSeededOnce } from './sqlSeed.ts';

const SUPER_ADMIN_EMAIL = 'pequenakiduga1@gmail.com';
const ALLOWED_COLLECTIONS = new Set<SqlCollectionName>([
  'members',
  'posts',
  'events',
  'announcements',
  'projects',
  'gallery',
  'about_members',
  'membership_requests',
  'donations',
  'finances',
  'audit_logs',
]);

const ADMIN_ONLY_WRITE = new Set<SqlCollectionName>([
  'events',
  'announcements',
  'projects',
  'gallery',
  'about_members',
  'donations',
  'finances',
  'audit_logs',
]);

function isAdminUser(req: SqlAuthRequest): boolean {
  const email = (req.authUser?.email || '').toLowerCase();
  if (req.authUser?.email_verified && email === SUPER_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const roleSlugs = req.principal?.roleSlugs || [];
  return (
    Boolean(req.principal?.isSuperAdmin) ||
    roleSlugs.some((r) => ['super_admin', 'admin', 'president'].includes(r))
  );
}

function handleRouteError(res: Response, label: string, error: unknown) {
  console.error(`SQL route ${label} error:`, error);
  res.status(500).json({ error: 'Database request failed. Please try again later.' });
}

export function registerSqlRoutes(app: Express): void {
  void ensureSqlSeededOnce();

  // Full authorized snapshot in one round-trip for SQLite offline hydration
  app.get('/api/v1/sql/sync/snapshot', optionalSqlAuth, async (req: SqlAuthRequest, res) => {
    try {
      await ensureSqlSeededOnce();
      const hasUser = Boolean(req.authUser);
      const admin = isAdminUser(req);
      if (req.authUser) {
        await upsertUser(
          req.authUser.uid,
          req.authUser.email || '',
          req.authUser.name || '',
          admin ? 'admin' : 'member'
        ).catch(() => {});
      }
      const [
        members,
        posts,
        events,
        announcements,
        projects,
        gallery,
        aboutMembers,
        membershipRequests,
        settings,
      ] = await Promise.all([
        listMembers(admin, 100),
        listPosts(hasUser, 50),
        listEvents(hasUser, 50),
        listAnnouncements(hasUser, 30),
        hasUser ? listProjects(50) : Promise.resolve([]),
        listGalleryItems(60),
        listAboutMembers(60),
        hasUser
          ? listMembershipRequests(admin ? undefined : req.authUser!.uid, 50)
          : Promise.resolve([]),
        listAllSettings(),
      ]);

      res.json({
        syncedAt: Date.now(),
        members,
        posts,
        events,
        announcements,
        projects,
        gallery,
        about_members: aboutMembers,
        membership_requests: membershipRequests,
        settings: {
          branding: settings.branding || null,
          about: settings.about || null,
        },
      });
    } catch (error) {
      handleRouteError(res, 'snapshot', error);
    }
  });

  // Read single collection
  app.get('/api/v1/sql/collection/:name', optionalSqlAuth, async (req: SqlAuthRequest, res) => {
    const name = req.params.name as SqlCollectionName;
    if (!ALLOWED_COLLECTIONS.has(name)) {
      res.status(400).json({ error: 'Unknown collection.' });
      return;
    }
    try {
      const hasUser = Boolean(req.authUser);
      const admin = isAdminUser(req);

      switch (name) {
        case 'members':
          res.json({ items: await listMembers(admin, 100) });
          return;
        case 'posts':
          res.json({ items: await listPosts(hasUser, 50) });
          return;
        case 'events':
          res.json({ items: await listEvents(hasUser, 50) });
          return;
        case 'announcements':
          res.json({ items: await listAnnouncements(hasUser, 30) });
          return;
        case 'projects':
          res.json({ items: hasUser ? await listProjects(50) : [] });
          return;
        case 'gallery':
          res.json({ items: await listGalleryItems(60) });
          return;
        case 'about_members':
          res.json({ items: await listAboutMembers(60) });
          return;
        case 'membership_requests':
          if (!hasUser) {
            res.status(401).json({ error: 'Authentication required.' });
            return;
          }
          res.json({
            items: await listMembershipRequests(admin ? undefined : req.authUser!.uid, 60),
          });
          return;
        case 'donations':
        case 'finances':
        case 'audit_logs':
          if (!admin) {
            res.status(403).json({ error: 'Administrator access required.' });
            return;
          }
          res.json({
            items:
              name === 'donations'
                ? await listDonations(100)
                : name === 'finances'
                  ? await listFinances(100)
                  : await listAuditLogs(80),
          });
          return;
      }
    } catch (error) {
      handleRouteError(res, `list:${name}`, error);
    }
  });

  // Upsert item in collection
  app.put('/api/v1/sql/collection/:name/:id', requireSqlAuth, async (req: SqlAuthRequest, res) => {
    const name = req.params.name as SqlCollectionName;
    const id = String(req.params.id || '').trim().slice(0, 128);
    if (!ALLOWED_COLLECTIONS.has(name) || !id) {
      res.status(400).json({ error: 'Invalid collection or record ID.' });
      return;
    }
    const admin = isAdminUser(req);
    const uid = req.authUser!.uid;
    const payload: Record<string, unknown> = {
      ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
      id,
    };

    if (ADMIN_ONLY_WRITE.has(name) && !admin) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    if (name === 'members' && id !== uid && !admin) {
      res.status(403).json({ error: 'Cannot modify another member profile.' });
      return;
    }
    if (name === 'posts' && !admin && payload.authorUid && payload.authorUid !== uid) {
      res.status(403).json({ error: 'Cannot modify another author post.' });
      return;
    }

    try {
      await upsertUser(uid, req.authUser!.email || '', req.authUser!.name || '');
      switch (name) {
        case 'members':
          await upsertMember({ ...payload, uid: id });
          break;
        case 'posts':
          await upsertPost({ ...payload, authorUid: admin ? payload.authorUid || uid : uid });
          break;
        case 'events':
          await upsertEvent(payload);
          break;
        case 'announcements':
          await upsertAnnouncement(payload);
          break;
        case 'projects':
          await upsertProject(payload);
          break;
        case 'gallery':
          await upsertGalleryItem(payload);
          break;
        case 'about_members':
          await upsertAboutMember(payload);
          break;
        case 'membership_requests':
          await upsertMembershipRequest({
            ...payload,
            applicantUid: admin ? payload.applicantUid || uid : uid,
          });
          break;
        case 'donations':
          await upsertDonation(payload);
          break;
        case 'finances':
          await upsertFinance(payload);
          break;
        case 'audit_logs':
          await upsertAuditLog(payload);
          break;
      }
      res.json({ ok: true, id });
    } catch (error) {
      handleRouteError(res, `upsert:${name}`, error);
    }
  });

  // Delete item
  app.delete('/api/v1/sql/collection/:name/:id', requireSqlAuth, async (req: SqlAuthRequest, res) => {
    const name = req.params.name as SqlCollectionName;
    const id = String(req.params.id || '').trim().slice(0, 128);
    if (!ALLOWED_COLLECTIONS.has(name) || !id) {
      res.status(400).json({ error: 'Invalid collection or record ID.' });
      return;
    }
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    try {
      await deleteById(name, id);
      res.json({ ok: true, deleted: id });
    } catch (error) {
      handleRouteError(res, `delete:${name}`, error);
    }
  });

  // Settings (branding, about)
  app.get('/api/v1/sql/settings/:key', async (req, res) => {
    const key = String(req.params.key || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!key || !['branding', 'about'].includes(key)) {
      res.status(400).json({ error: 'Invalid setting key.' });
      return;
    }
    try {
      const value = await getSetting(key);
      res.json({ key, value });
    } catch (error) {
      handleRouteError(res, `getSetting:${key}`, error);
    }
  });

  app.put('/api/v1/sql/settings/:key', requireSqlAuth, async (req: SqlAuthRequest, res) => {
    const key = String(req.params.key || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!key || !['branding', 'about'].includes(key)) {
      res.status(400).json({ error: 'Invalid setting key.' });
      return;
    }
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    try {
      const val =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      await upsertSetting(key, val, req.authUser!.uid);
      res.json({ ok: true, key });
    } catch (error) {
      handleRouteError(res, `setSetting:${key}`, error);
    }
  });

  // Batch sync (used by offline SQLite -> Cloud SQL PostgreSQL push)
  app.post('/api/v1/sql/sync/batch', requireSqlAuth, async (req: SqlAuthRequest, res) => {
    const admin = isAdminUser(req);
    const uid = req.authUser!.uid;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      await upsertUser(uid, req.authUser!.email || '', req.authUser!.name || '');
      let written = 0;

      const pushList = async (
        key: string,
        fn: (item: Record<string, unknown>) => Promise<unknown>,
        requireAdmin: boolean
      ) => {
        if (requireAdmin && !admin) return;
        const arr = Array.isArray(body[key]) ? (body[key] as Record<string, unknown>[]) : [];
        for (const item of arr.slice(0, 100)) {
          if (item && typeof item === 'object') {
            await fn(item);
            written += 1;
          }
        }
      };

      // Self profile always allowed; other members only by admin
      if (Array.isArray(body.members)) {
        for (const m of (body.members as Record<string, unknown>[]).slice(0, 100)) {
          const mUid = String(m.uid || m.id || '');
          if (admin || mUid === uid) {
            await upsertMember(m);
            written += 1;
          }
        }
      }

      await pushList('posts', upsertPost, !admin);
      await pushList('events', upsertEvent, true);
      await pushList('announcements', upsertAnnouncement, true);
      await pushList('projects', upsertProject, true);
      await pushList('gallery', upsertGalleryItem, true);
      await pushList('about_members', upsertAboutMember, true);
      await pushList('donations', upsertDonation, true);
      await pushList('finances', upsertFinance, true);
      await pushList('audit_logs', upsertAuditLog, true);

      if (admin && body.settings && typeof body.settings === 'object') {
        const s = body.settings as Record<string, unknown>;
        if (s.branding && typeof s.branding === 'object') {
          await upsertSetting('branding', s.branding as Record<string, unknown>, uid);
          written += 1;
        }
        if (s.about && typeof s.about === 'object') {
          await upsertSetting('about', s.about as Record<string, unknown>, uid);
          written += 1;
        }
      }

      res.json({ ok: true, written, syncedAt: Date.now() });
    } catch (error) {
      handleRouteError(res, 'batch', error);
    }
  });
}
