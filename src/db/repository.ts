import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aboutMembers,
  announcements,
  appSettings,
  auditLogs,
  donations,
  events,
  finances,
  galleryItems,
  members,
  membershipRequests,
  posts,
  projects,
  users,
} from './schema.ts';

function sanitizeError(label: string, error: unknown): never {
  console.error(`SQL ${label} failed:`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v == null ? fallback : String(v);
}

function asNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

export async function upsertUser(uid: string, email: string, displayName = '', role = 'visitor') {
  try {
    const [row] = await db
      .insert(users)
      .values({ uid, email, displayName, role, status: 'active', updatedAt: new Date() })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: displayName || undefined, updatedAt: new Date() },
      })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertUser', error);
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    sanitizeError('getUserByUid', error);
  }
}

export async function upsertMember(raw: Record<string, unknown>) {
  const uid = asString(raw.uid || raw.id).trim();
  if (!uid) return null;
  try {
    const roleSlugs = asStringArray(raw.roleSlugs);
    const values = {
      uid,
      email: asString(raw.email),
      displayName: asString(raw.displayName, 'Member'),
      username: asString(raw.username),
      role: asString(raw.role, roleSlugs[0] || 'visitor'),
      roleSlugs,
      status: asString(raw.status, 'pending'),
      department: asString(raw.department),
      discipline: asString(raw.discipline),
      bio: asString(raw.bio),
      photoUrl: asString(raw.photoUrl),
      coverPhotoUrl: asString(raw.coverPhotoUrl),
      isArtist: Boolean(raw.isArtist),
      achievements: asStringArray(raw.achievements),
      followersCount: asNumber(raw.followersCount),
      memberCode: asString(raw.memberCode),
      privacyProfile: asString(raw.privacyProfile, 'public'),
      lastLoginAt: asString(raw.lastLoginAt),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(members)
      .values(values)
      .onConflictDoUpdate({ target: members.uid, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertMember', error);
  }
}

export async function listMembers(includeAll: boolean, maxRows = 100) {
  try {
    const rows = includeAll
      ? await db.select().from(members).orderBy(desc(members.updatedAt)).limit(maxRows)
      : await db
          .select()
          .from(members)
          .where(eq(members.status, 'active'))
          .orderBy(desc(members.updatedAt))
          .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.uid, uid: r.uid }));
  } catch (error) {
    sanitizeError('listMembers', error);
  }
}

export async function upsertPost(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      authorUid: asString(raw.authorUid),
      authorName: asString(raw.authorName),
      authorPhotoUrl: asString(raw.authorPhotoUrl),
      content: asString(raw.content),
      category: asString(raw.category, 'general'),
      visibility: asString(raw.visibility, 'public'),
      imageUrl: asString(raw.imageUrl),
      mediaUrls: asStringArray(raw.mediaUrls),
      likesCount: asNumber(raw.likesCount),
      commentsCount: asNumber(raw.commentsCount),
      tags: asStringArray(raw.tags),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(posts)
      .values(values)
      .onConflictDoUpdate({ target: posts.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertPost', error);
  }
}

export async function listPosts(includeMembersOnly: boolean, maxRows = 50) {
  try {
    const rows = includeMembersOnly
      ? await db.select().from(posts).orderBy(desc(posts.updatedAt)).limit(maxRows)
      : await db
          .select()
          .from(posts)
          .where(eq(posts.visibility, 'public'))
          .orderBy(desc(posts.updatedAt))
          .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listPosts', error);
  }
}

export async function upsertEvent(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      title: asString(raw.title),
      type: asString(raw.type, 'event'),
      date: asString(raw.date),
      time: asString(raw.time),
      location: asString(raw.location),
      description: asString(raw.description),
      coverUrl: asString(raw.coverUrl),
      visibility: asString(raw.visibility, 'public'),
      status: asString(raw.status, 'upcoming'),
      budgetFbu: asNumber(raw.budgetFbu),
      attendeesCount: asNumber(raw.attendeesCount),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(events)
      .values(values)
      .onConflictDoUpdate({ target: events.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertEvent', error);
  }
}

export async function listEvents(includeMembersOnly: boolean, maxRows = 50) {
  try {
    const rows = includeMembersOnly
      ? await db.select().from(events).orderBy(desc(events.updatedAt)).limit(maxRows)
      : await db
          .select()
          .from(events)
          .where(eq(events.visibility, 'public'))
          .orderBy(desc(events.updatedAt))
          .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listEvents', error);
  }
}

export async function upsertAnnouncement(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      title: asString(raw.title),
      body: asString(raw.body),
      kind: asString(raw.kind, 'news'),
      audience: asString(raw.audience, 'public'),
      authorUid: asString(raw.authorUid),
      authorName: asString(raw.authorName),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(announcements)
      .values(values)
      .onConflictDoUpdate({ target: announcements.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertAnnouncement', error);
  }
}

export async function listAnnouncements(includeMembersOnly: boolean, maxRows = 30) {
  try {
    const rows = includeMembersOnly
      ? await db.select().from(announcements).orderBy(desc(announcements.updatedAt)).limit(maxRows)
      : await db
          .select()
          .from(announcements)
          .where(eq(announcements.audience, 'public'))
          .orderBy(desc(announcements.updatedAt))
          .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listAnnouncements', error);
  }
}

export async function upsertProject(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      title: asString(raw.title),
      mode: asString(raw.mode, 'project'),
      status: asString(raw.status, 'active'),
      department: asString(raw.department),
      description: asString(raw.description),
      coverUrl: asString(raw.coverUrl),
      budgetFbu: asNumber(raw.budgetFbu),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(projects)
      .values(values)
      .onConflictDoUpdate({ target: projects.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertProject', error);
  }
}

export async function listProjects(maxRows = 50) {
  try {
    const rows = await db.select().from(projects).orderBy(desc(projects.updatedAt)).limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listProjects', error);
  }
}

export async function upsertGalleryItem(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      title: asString(raw.title),
      album: asString(raw.album),
      category: asString(raw.category),
      mediaUrl: asString(raw.mediaUrl),
      caption: asString(raw.caption),
      authorUid: asString(raw.authorUid),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(galleryItems)
      .values(values)
      .onConflictDoUpdate({ target: galleryItems.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertGalleryItem', error);
  }
}

export async function listGalleryItems(maxRows = 60) {
  try {
    const rows = await db
      .select()
      .from(galleryItems)
      .orderBy(desc(galleryItems.updatedAt))
      .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listGalleryItems', error);
  }
}

export async function upsertAboutMember(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      name: asString(raw.name),
      role: asString(raw.role),
      department: asString(raw.department),
      bio: asString(raw.bio),
      contact: asString(raw.contact),
      photoUrl: asString(raw.photoUrl),
      displayOrder: asNumber(raw.displayOrder),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(aboutMembers)
      .values(values)
      .onConflictDoUpdate({ target: aboutMembers.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertAboutMember', error);
  }
}

export async function listAboutMembers(maxRows = 60) {
  try {
    const rows = await db
      .select()
      .from(aboutMembers)
      .orderBy(aboutMembers.displayOrder)
      .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listAboutMembers', error);
  }
}

export async function upsertMembershipRequest(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      applicantUid: asString(raw.applicantUid),
      applicantName: asString(raw.applicantName),
      department: asString(raw.department),
      discipline: asString(raw.discipline),
      motivation: asString(raw.motivation),
      status: asString(raw.status, 'pending'),
      reviewedBy: asString(raw.reviewedBy),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(membershipRequests)
      .values(values)
      .onConflictDoUpdate({ target: membershipRequests.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertMembershipRequest', error);
  }
}

export async function listMembershipRequests(
  applicantUid?: string,
  maxRows = 60
) {
  try {
    const rows = applicantUid
      ? await db
          .select()
          .from(membershipRequests)
          .where(eq(membershipRequests.applicantUid, applicantUid))
          .orderBy(desc(membershipRequests.updatedAt))
          .limit(maxRows)
      : await db
          .select()
          .from(membershipRequests)
          .orderBy(desc(membershipRequests.updatedAt))
          .limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listMembershipRequests', error);
  }
}

export async function upsertSetting(key: string, value: Record<string, unknown>, updatedBy = '') {
  try {
    const [row] = await db
      .insert(appSettings)
      .values({ key, value, updatedBy, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedBy, updatedAt: new Date() },
      })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertSetting', error);
  }
}

export async function getSetting(key: string): Promise<Record<string, unknown> | null> {
  try {
    const rows = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    sanitizeError('getSetting', error);
  }
}

export async function listAllSettings(): Promise<Record<string, Record<string, unknown>>> {
  try {
    const rows = await db.select().from(appSettings);
    const map: Record<string, Record<string, unknown>> = {};
    for (const r of rows) map[r.key] = r.value;
    return map;
  } catch (error) {
    sanitizeError('listAllSettings', error);
  }
}

export async function upsertDonation(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      donorUid: asString(raw.donorUid),
      donorName: asString(raw.donorName),
      method: asString(raw.method, 'lumicash'),
      amountFbu: asNumber(raw.amountFbu),
      amountSats: asNumber(raw.amountSats),
      status: asString(raw.status, 'pending'),
      reference: asString(raw.reference),
      project: asString(raw.project),
      data: asRecord(raw),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(donations)
      .values(values)
      .onConflictDoUpdate({ target: donations.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertDonation', error);
  }
}

export async function listDonations(maxRows = 100) {
  try {
    const rows = await db.select().from(donations).orderBy(desc(donations.updatedAt)).limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listDonations', error);
  }
}

export async function upsertFinance(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      type: asString(raw.type, 'income'),
      amountFbu: asNumber(raw.amountFbu),
      category: asString(raw.category),
      description: asString(raw.description),
      counterparty: asString(raw.counterparty),
      date: asString(raw.date),
      recordedBy: asString(raw.recordedBy),
      data: asRecord(raw),
    };
    const [row] = await db
      .insert(finances)
      .values(values)
      .onConflictDoUpdate({ target: finances.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertFinance', error);
  }
}

export async function listFinances(maxRows = 100) {
  try {
    const rows = await db.select().from(finances).orderBy(desc(finances.createdAt)).limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listFinances', error);
  }
}

export async function upsertAuditLog(raw: Record<string, unknown>) {
  const id = asString(raw.id).trim();
  if (!id) return null;
  try {
    const values = {
      id,
      actorUid: asString(raw.actorUid),
      actorName: asString(raw.actorName),
      action: asString(raw.action),
      targetType: asString(raw.targetType),
      targetLabel: asString(raw.targetLabel),
      previousRole: asString(raw.previousRole),
      newRole: asString(raw.newRole),
      reason: asString(raw.reason),
      data: asRecord(raw),
    };
    const [row] = await db
      .insert(auditLogs)
      .values(values)
      .onConflictDoUpdate({ target: auditLogs.id, set: values })
      .returning();
    return row;
  } catch (error) {
    sanitizeError('upsertAuditLog', error);
  }
}

export async function listAuditLogs(maxRows = 80) {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(maxRows);
    return rows.map((r) => ({ ...r.data, id: r.id }));
  } catch (error) {
    sanitizeError('listAuditLogs', error);
  }
}

export type SqlCollectionName =
  | 'members'
  | 'posts'
  | 'events'
  | 'announcements'
  | 'projects'
  | 'gallery'
  | 'about_members'
  | 'membership_requests'
  | 'donations'
  | 'finances'
  | 'audit_logs';

export async function deleteById(collection: SqlCollectionName, id: string) {
  try {
    switch (collection) {
      case 'members':
        await db.delete(members).where(eq(members.uid, id));
        break;
      case 'posts':
        await db.delete(posts).where(eq(posts.id, id));
        break;
      case 'events':
        await db.delete(events).where(eq(events.id, id));
        break;
      case 'announcements':
        await db.delete(announcements).where(eq(announcements.id, id));
        break;
      case 'projects':
        await db.delete(projects).where(eq(projects.id, id));
        break;
      case 'gallery':
        await db.delete(galleryItems).where(eq(galleryItems.id, id));
        break;
      case 'about_members':
        await db.delete(aboutMembers).where(eq(aboutMembers.id, id));
        break;
      case 'membership_requests':
        await db.delete(membershipRequests).where(eq(membershipRequests.id, id));
        break;
      case 'donations':
        await db.delete(donations).where(eq(donations.id, id));
        break;
      case 'finances':
        await db.delete(finances).where(eq(finances.id, id));
        break;
      case 'audit_logs':
        await db.delete(auditLogs).where(eq(auditLogs.id, id));
        break;
    }
  } catch (error) {
    sanitizeError(`delete:${collection}`, error);
  }
}
