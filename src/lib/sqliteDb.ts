import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { removeItemFromLocalCaches, type CachedEntityType } from './readCache';
import type {
  AnnouncementItem,
  EventItem,
  MemberPublic,
  PostItem,
  ProjectItem,
} from './types';

const IDB_NAME = 'umurundi_sqlite_pwa_v1';
const IDB_STORE = 'databases';
const IDB_KEY = 'main_db_v1';
const SCHEMA_VERSION = '2';

export interface DashboardSqliteSnapshot {
  members: MemberPublic[];
  events: EventItem[];
  posts: PostItem[];
  announcements: AnnouncementItem[];
  projects: ProjectItem[];
  partnersCount: number;
  lastSyncedAt: number | null;
  scope: 'public' | 'user' | 'admin';
}

export interface CategoryEngagementRow {
  category: string;
  posts: number;
  likes: number;
  comments: number;
  shares: number;
  score: number;
}

export interface ArtistEngagementRow {
  authorName: string;
  posts: number;
  likes: number;
  comments: number;
  shares: number;
  score: number;
}

export interface ActivityBreakdownRow {
  key: string;
  label: string;
  count: number;
}

export interface EngagementTimelineRow {
  period: string;
  likes: number;
  comments: number;
  shares: number;
  posts: number;
}

export interface ProjectProgressRow {
  id: string;
  title: string;
  department: string;
  status: string;
  progress: number;
}

export interface DepartmentStatRow {
  department: string;
  shortName: string;
  members: number;
  artists: number;
}

export interface DashboardAnalytics {
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalPosts: number;
  avgProjectProgress: number;
  activeEventsCount: number;
  upcomingEventsCount: number;
  completedEventsCount: number;
  categoryEngagement: CategoryEngagementRow[];
  artistEngagement: ArtistEngagementRow[];
  eventStatusBreakdown: ActivityBreakdownRow[];
  eventTypeBreakdown: ActivityBreakdownRow[];
  timelineTrend: EngagementTimelineRow[];
  projectProgress: ProjectProgressRow[];
  departmentStats: DepartmentStatRow[];
  lastSyncedAt: number | null;
}

let dbPromise: Promise<Database | null> | null = null;
let cachedDb: Database | null = null;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function readBinaryFromIdb(): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  try {
    const idb = await openIdb();
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        const res = getReq.result;
        if (res instanceof Uint8Array) resolve(res);
        else if (res instanceof ArrayBuffer) resolve(new Uint8Array(res));
        else resolve(null);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => idb.close();
    });
  } catch {
    return null;
  }
}

async function writeBinaryToIdb(bytes: Uint8Array): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      // Copy buffer cleanly so structured clone never sees a detached WASM view
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      store.put(copy, IDB_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        reject(tx.error);
      };
    });
  } catch (err) {
    console.warn('SQLite IndexedDB persistence warning:', err);
  }
}

function ensureSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      uid TEXT,
      display_name TEXT,
      role TEXT,
      status TEXT,
      department TEXT,
      discipline TEXT,
      is_artist INTEGER DEFAULT 0,
      is_featured INTEGER DEFAULT 0,
      followers_count INTEGER DEFAULT 0,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT,
      type TEXT,
      status TEXT,
      location TEXT,
      event_date TEXT,
      event_time TEXT,
      attendees_count INTEGER DEFAULT 0,
      budget_fbu INTEGER DEFAULT 0,
      visibility TEXT,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      author_uid TEXT,
      author_name TEXT,
      category TEXT,
      post_type TEXT,
      visibility TEXT,
      likes_count INTEGER DEFAULT 0,
      comments_count INTEGER DEFAULT 0,
      shares_count INTEGER DEFAULT 0,
      created_at_ms INTEGER DEFAULT 0,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT,
      kind TEXT,
      priority TEXT,
      audience TEXT,
      author_name TEXT,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      title TEXT,
      category TEXT,
      department TEXT,
      status TEXT,
      progress INTEGER DEFAULT 0,
      deadline TEXT,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS gallery (
      id TEXT PRIMARY KEY,
      title TEXT,
      category TEXT,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS about_members (
      id TEXT PRIMARY KEY,
      name TEXT,
      role TEXT,
      department TEXT,
      display_order INTEGER DEFAULT 0,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS membership_requests (
      id TEXT PRIMARY KEY,
      applicant_uid TEXT,
      status TEXT,
      payload_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS settings_kv (
      key TEXT PRIMARY KEY,
      value_json TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category);
    CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_name);
    CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);
    CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
    CREATE INDEX IF NOT EXISTS idx_members_department ON members(department);
    CREATE INDEX IF NOT EXISTS idx_gallery_category ON gallery(category);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON membership_requests(status);
  `);

  db.run(
    'INSERT OR REPLACE INTO sync_meta (key, value, updated_at) VALUES (?, ?, ?)',
    ['schema_version', SCHEMA_VERSION, Date.now()]
  );
}

/**
 * Converts Firestore Timestamps or plain objects into JSON-safe values
 * while preserving seconds/nanoseconds so date formatting continues to work offline.
 */
function safeSerialize(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && typeof (v as { toMillis?: () => number }).toMillis === 'function') {
      const ts = v as { seconds?: number; nanoseconds?: number; toMillis: () => number };
      return { __tsMillis: ts.toMillis(), seconds: ts.seconds ?? 0, nanoseconds: ts.nanoseconds ?? 0 };
    }
    return v;
  });
}

function getTimestampMillis(item: { createdAt?: unknown }): number {
  const ts = item.createdAt;
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; __tsMillis?: number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.__tsMillis === 'number') return obj.__tsMillis;
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

function safeParseJson<T>(raw: SqlValue): T | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function resolveInitSqlJs(): typeof initSqlJs | null {
  const candidate = initSqlJs as unknown;
  if (typeof candidate === 'function') return candidate as typeof initSqlJs;
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof (candidate as { default?: unknown }).default === 'function'
  ) {
    return (candidate as { default: typeof initSqlJs }).default;
  }
  return null;
}

async function fetchWasmBinary(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch('/sql-wasm-browser.wasm', {
      credentials: 'same-origin',
      cache: 'force-cache',
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 8) return null;
    // Verify WASM magic header: 0x00 0x61 0x73 0x6d ("\0asm")
    const head = new Uint8Array(buf, 0, 4);
    if (head[0] !== 0x00 || head[1] !== 0x61 || head[2] !== 0x73 || head[3] !== 0x6d) {
      return null;
    }
    return buf;
  } catch {
    return null;
  }
}

export function isSqliteReady(): boolean {
  return cachedDb !== null;
}

export async function initSqliteDb(): Promise<Database | null> {
  if (typeof window === 'undefined') return null;
  if (cachedDb) return cachedDb;
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        const initFn = resolveInitSqlJs();
        if (!initFn) {
          throw new Error('sql.js initializer export not found');
        }
        const wasmBinary = await fetchWasmBinary();
        const SQL = await initFn(
          wasmBinary
            ? { wasmBinary }
            : { locateFile: () => '/sql-wasm-browser.wasm' }
        );
        const existingBytes = await readBinaryFromIdb();
        let db: Database;
        if (existingBytes && existingBytes.byteLength >= 100) {
          try {
            db = new SQL.Database(existingBytes);
            ensureSchema(db);
          } catch {
            // Recover gracefully if stored IndexedDB binary is corrupted
            db = new SQL.Database();
            ensureSchema(db);
          }
        } else {
          db = new SQL.Database();
          ensureSchema(db);
        }
        cachedDb = db;
        return db;
      } catch (err) {
        console.warn('Local SQLite PWA engine unavailable, using fallback cache:', err);
        dbPromise = null;
        return null;
      }
    })();
  }
  return dbPromise;
}

function getMetaValue(db: Database, key: string): string | null {
  const res = db.exec('SELECT value FROM sync_meta WHERE key = ? LIMIT 1', [key]);
  const val = res[0]?.values?.[0]?.[0];
  return typeof val === 'string' ? val : null;
}

export async function readDashboardSnapshotFromSqlite(
  expectedScope?: 'public' | 'user' | 'admin'
): Promise<DashboardSqliteSnapshot | null> {
  const db = await initSqliteDb();
  if (!db) return null;

  try {
    const savedScope = (getMetaValue(db, 'dashboard_scope') || 'public') as
      | 'public'
      | 'user'
      | 'admin';

    // If an unauthenticated visitor opens the app after an admin logged out,
    // never leak private admin/user rows stored previously.
    if (expectedScope === 'public' && savedScope !== 'public') {
      return null;
    }

    const lastSyncedRaw = getMetaValue(db, 'last_firebase_sync');
    const lastSyncedAt = lastSyncedRaw ? Number(lastSyncedRaw) || null : null;
    const partnersCount = Number(getMetaValue(db, 'partners_count') || 0);

    const readTable = <T,>(sql: string): T[] => {
      const res = db.exec(sql);
      if (!res[0]) return [];
      const rows: T[] = [];
      for (const row of res[0].values) {
        const parsed = safeParseJson<T>(row[0]);
        if (parsed) rows.push(parsed);
      }
      return rows;
    };

    const members = readTable<MemberPublic>('SELECT payload_json FROM members ORDER BY display_name ASC');
    const events = readTable<EventItem>('SELECT payload_json FROM events ORDER BY event_date ASC');
    const posts = readTable<PostItem>('SELECT payload_json FROM posts ORDER BY created_at_ms DESC');
    const announcements = readTable<AnnouncementItem>(
      'SELECT payload_json FROM announcements ORDER BY updated_at DESC'
    );
    const projects =
      expectedScope === 'public'
        ? []
        : readTable<ProjectItem>('SELECT payload_json FROM projects ORDER BY progress DESC');

    if (
      members.length === 0 &&
      events.length === 0 &&
      posts.length === 0 &&
      announcements.length === 0 &&
      projects.length === 0 &&
      !lastSyncedAt
    ) {
      return null;
    }

    return {
      members,
      events,
      posts,
      announcements,
      projects,
      partnersCount: expectedScope === 'public' ? 0 : partnersCount,
      lastSyncedAt,
      scope: savedScope,
    };
  } catch (err) {
    console.warn('SQLite snapshot read failed:', err);
    return null;
  }
}

export async function syncDashboardSnapshotToSqlite(payload: {
  members: MemberPublic[];
  events: EventItem[];
  posts: PostItem[];
  announcements: AnnouncementItem[];
  projects: ProjectItem[];
  partnersCount: number;
  scope: 'public' | 'user' | 'admin';
}): Promise<number | null> {
  const db = await initSqliteDb();
  if (!db) return null;

  const now = Date.now();
  try {
    db.run('BEGIN TRANSACTION');

    db.run('DELETE FROM members');
    const memberStmt = db.prepare(`
      INSERT OR REPLACE INTO members
      (id, uid, display_name, role, status, department, discipline, is_artist, is_featured, followers_count, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of payload.members) {
      const id = m.id || m.uid;
      memberStmt.run([
        id,
        m.uid || id,
        m.displayName || '',
        m.role || 'user',
        m.status || 'active',
        m.department || 'General',
        m.discipline || '',
        m.isArtist ? 1 : 0,
        m.isFeatured ? 1 : 0,
        Number(m.followersCount || 0),
        safeSerialize({ ...m, id }),
        now,
      ]);
    }
    memberStmt.free();

    db.run('DELETE FROM events');
    const eventStmt = db.prepare(`
      INSERT OR REPLACE INTO events
      (id, title, type, status, location, event_date, event_time, attendees_count, budget_fbu, visibility, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of payload.events) {
      eventStmt.run([
        e.id,
        e.title || '',
        e.type || 'event',
        e.status || 'upcoming',
        e.location || '',
        e.date || '',
        e.time || '',
        Number(e.attendeesCount || 0),
        Number(e.budgetFbu || 0),
        e.visibility || 'public',
        safeSerialize(e),
        now,
      ]);
    }
    eventStmt.free();

    db.run('DELETE FROM posts');
    const postStmt = db.prepare(`
      INSERT OR REPLACE INTO posts
      (id, author_uid, author_name, category, post_type, visibility, likes_count, comments_count, shares_count, created_at_ms, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of payload.posts) {
      postStmt.run([
        p.id,
        p.authorUid || '',
        p.authorName || 'Member',
        p.category || 'Community',
        p.postType || 'post',
        p.visibility || 'public',
        Number(p.likesCount || 0),
        Number(p.commentsCount || 0),
        Number(p.sharesCount || 0),
        getTimestampMillis(p),
        safeSerialize(p),
        now,
      ]);
    }
    postStmt.free();

    db.run('DELETE FROM announcements');
    const annStmt = db.prepare(`
      INSERT OR REPLACE INTO announcements
      (id, title, kind, priority, audience, author_name, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of payload.announcements) {
      annStmt.run([
        a.id,
        a.title || '',
        a.kind || 'announcement',
        a.priority || 'normal',
        a.audience || 'public',
        a.authorName || '',
        safeSerialize(a),
        now,
      ]);
    }
    annStmt.free();

    db.run('DELETE FROM projects');
    if (payload.projects.length > 0) {
      const projStmt = db.prepare(`
        INSERT OR REPLACE INTO projects
        (id, title, category, department, status, progress, deadline, payload_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const pr of payload.projects) {
        projStmt.run([
          pr.id,
          pr.title || '',
          pr.category || 'project',
          pr.department || 'General',
          pr.status || 'planning',
          Math.max(0, Math.min(100, Number(pr.progress || 0))),
          pr.deadline || '',
          safeSerialize(pr),
          now,
        ]);
      }
      projStmt.free();
    }

    db.run(
      'INSERT OR REPLACE INTO sync_meta (key, value, updated_at) VALUES (?, ?, ?)',
      ['last_firebase_sync', String(now), now]
    );
    db.run(
      'INSERT OR REPLACE INTO sync_meta (key, value, updated_at) VALUES (?, ?, ?)',
      ['dashboard_scope', payload.scope, now]
    );
    db.run(
      'INSERT OR REPLACE INTO sync_meta (key, value, updated_at) VALUES (?, ?, ?)',
      ['partners_count', String(payload.partnersCount || 0), now]
    );

    db.run('COMMIT');

    const exported = db.export();
    await writeBinaryToIdb(exported);
    return now;
  } catch (err) {
    try {
      db.run('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    console.warn('SQLite sync write failed:', err);
    return null;
  }
}

export async function clearSqliteLocalData(): Promise<void> {
  const db = await initSqliteDb();
  if (!db) return;
  try {
    db.run('BEGIN TRANSACTION');
    db.run('DELETE FROM members');
    db.run('DELETE FROM events');
    db.run('DELETE FROM posts');
    db.run('DELETE FROM announcements');
    db.run('DELETE FROM projects');
    db.run('DELETE FROM gallery');
    db.run('DELETE FROM about_members');
    db.run('DELETE FROM membership_requests');
    db.run('DELETE FROM settings_kv');
    db.run("DELETE FROM sync_meta WHERE key != 'schema_version'");
    db.run('COMMIT');
    await writeBinaryToIdb(db.export());
  } catch (err) {
    console.warn('SQLite clear failed:', err);
  }
}

export type SqliteCollectionTable =
  | 'members'
  | 'events'
  | 'posts'
  | 'announcements'
  | 'projects'
  | 'gallery'
  | 'about_members'
  | 'membership_requests';

export async function syncSqliteCollection<T extends { id?: string; uid?: string }>(
  table: SqliteCollectionTable,
  items: T[]
): Promise<void> {
  const db = await initSqliteDb();
  if (!db) return;
  const now = Date.now();
  try {
    db.run('BEGIN TRANSACTION');
    db.run(`DELETE FROM ${table}`);
    for (const item of items) {
      const id = String(item.id || item.uid || '');
      if (!id) continue;
      const payload = safeSerialize(item);
      if (table === 'gallery') {
        const rec = item as unknown as { title?: string; category?: string };
        db.run(
          'INSERT OR REPLACE INTO gallery (id, title, category, payload_json, updated_at) VALUES (?, ?, ?, ?, ?)',
          [id, rec.title || '', rec.category || '', payload, now]
        );
      } else if (table === 'about_members') {
        const rec = item as unknown as {
          name?: string;
          role?: string;
          department?: string;
          displayOrder?: number;
        };
        db.run(
          'INSERT OR REPLACE INTO about_members (id, name, role, department, display_order, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            id,
            rec.name || '',
            rec.role || '',
            rec.department || '',
            Number(rec.displayOrder || 0),
            payload,
            now,
          ]
        );
      } else if (table === 'membership_requests') {
        const rec = item as unknown as { applicantUid?: string; status?: string };
        db.run(
          'INSERT OR REPLACE INTO membership_requests (id, applicant_uid, status, payload_json, updated_at) VALUES (?, ?, ?, ?, ?)',
          [id, rec.applicantUid || '', rec.status || 'pending', payload, now]
        );
      } else if (table === 'members') {
        const rec = item as unknown as MemberPublic;
        db.run(
          'INSERT OR REPLACE INTO members (id, uid, display_name, role, status, department, discipline, is_artist, is_featured, followers_count, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            id,
            rec.uid || id,
            rec.displayName || '',
            rec.role || 'visitor',
            rec.status || 'active',
            rec.department || '',
            rec.discipline || '',
            rec.isArtist ? 1 : 0,
            rec.isFeatured ? 1 : 0,
            Number(rec.followersCount || 0),
            payload,
            now,
          ]
        );
      } else {
        db.run(
          `INSERT OR REPLACE INTO ${table} (id, payload_json, updated_at) VALUES (?, ?, ?)`,
          [id, payload, now]
        );
      }
    }
    db.run('COMMIT');
    await writeBinaryToIdb(db.export());
  } catch (err) {
    try {
      db.run('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    console.warn(`SQLite sync (${table}) warning:`, err);
  }
}

export async function readSqliteCollection<T>(table: SqliteCollectionTable): Promise<T[]> {
  const db = await initSqliteDb();
  if (!db) return [];
  try {
    const orderClause = table === 'about_members' ? ' ORDER BY display_order ASC' : '';
    const res = db.exec(`SELECT payload_json FROM ${table}${orderClause}`);
    const rows = res[0]?.values || [];
    const out: T[] = [];
    for (const row of rows) {
      const raw = row[0];
      if (typeof raw === 'string') {
        out.push(JSON.parse(raw) as T);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function writeSqliteSetting(key: string, value: unknown): Promise<void> {
  const db = await initSqliteDb();
  if (!db) return;
  try {
    db.run(
      'INSERT OR REPLACE INTO settings_kv (key, value_json, updated_at) VALUES (?, ?, ?)',
      [key, safeSerialize(value), Date.now()]
    );
    await writeBinaryToIdb(db.export());
  } catch (err) {
    console.warn('SQLite setting write warning:', err);
  }
}

export async function readSqliteSetting<T>(key: string): Promise<T | null> {
  const db = await initSqliteDb();
  if (!db) return null;
  try {
    const res = db.exec('SELECT value_json FROM settings_kv WHERE key = ?', [key]);
    const raw = res[0]?.values?.[0]?.[0];
    if (typeof raw !== 'string') return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Executes real SQLite aggregate queries against the synced local database
 * to power dynamic engagement and activity charts on the homepage.
 */
export async function getDashboardAnalyticsFromSqlite(
  localeTag = 'fr-FR'
): Promise<DashboardAnalytics | null> {
  const db = await initSqliteDb();
  if (!db) return null;

  try {
    const totalsRes = db.exec(`
      SELECT
        COUNT(*) AS total_posts,
        COALESCE(SUM(likes_count), 0) AS total_likes,
        COALESCE(SUM(comments_count), 0) AS total_comments,
        COALESCE(SUM(shares_count), 0) AS total_shares
      FROM posts
    `);
    const tRow = totalsRes[0]?.values?.[0] || [0, 0, 0, 0];

    const projAvgRes = db.exec('SELECT COALESCE(AVG(progress), 0) FROM projects');
    const avgProjectProgress = Math.round(Number(projAvgRes[0]?.values?.[0]?.[0] || 0));

    const catRes = db.exec(`
      SELECT
        category,
        COUNT(*) AS posts,
        COALESCE(SUM(likes_count), 0) AS likes,
        COALESCE(SUM(comments_count), 0) AS comments,
        COALESCE(SUM(shares_count), 0) AS shares
      FROM posts
      GROUP BY category
      ORDER BY (likes + comments * 2 + shares * 2) DESC, posts DESC
      LIMIT 7
    `);
    const categoryEngagement: CategoryEngagementRow[] = (catRes[0]?.values || []).map((r) => {
      const likes = Number(r[2] || 0);
      const comments = Number(r[3] || 0);
      const shares = Number(r[4] || 0);
      return {
        category: String(r[0] || 'Other'),
        posts: Number(r[1] || 0),
        likes,
        comments,
        shares,
        score: likes + comments * 2 + shares * 2,
      };
    });

    const artistRes = db.exec(`
      SELECT
        author_name,
        COUNT(*) AS posts,
        COALESCE(SUM(likes_count), 0) AS likes,
        COALESCE(SUM(comments_count), 0) AS comments,
        COALESCE(SUM(shares_count), 0) AS shares
      FROM posts
      WHERE author_name != ''
      GROUP BY author_name
      ORDER BY (likes + comments * 2 + shares * 2) DESC, posts DESC
      LIMIT 6
    `);
    const artistEngagement: ArtistEngagementRow[] = (artistRes[0]?.values || []).map((r) => {
      const likes = Number(r[2] || 0);
      const comments = Number(r[3] || 0);
      const shares = Number(r[4] || 0);
      return {
        authorName: String(r[0] || 'Artist'),
        posts: Number(r[1] || 0),
        likes,
        comments,
        shares,
        score: likes + comments * 2 + shares * 2,
      };
    });

    const evStatusRes = db.exec(`
      SELECT status, COUNT(*) AS cnt
      FROM events
      GROUP BY status
      ORDER BY cnt DESC
    `);
    const eventStatusBreakdown: ActivityBreakdownRow[] = (evStatusRes[0]?.values || []).map((r) => {
      const key = String(r[0] || 'upcoming');
      return { key, label: key, count: Number(r[1] || 0) };
    });

    const upcomingEventsCount =
      eventStatusBreakdown.find((s) => s.key === 'upcoming')?.count || 0;
    const activeEventsCount =
      eventStatusBreakdown.find((s) => s.key === 'ongoing')?.count || 0;
    const completedEventsCount =
      eventStatusBreakdown.find((s) => s.key === 'completed')?.count || 0;

    const evTypeRes = db.exec(`
      SELECT type, COUNT(*) AS cnt
      FROM events
      GROUP BY type
      ORDER BY cnt DESC
      LIMIT 6
    `);
    const eventTypeBreakdown: ActivityBreakdownRow[] = (evTypeRes[0]?.values || []).map((r) => {
      const key = String(r[0] || 'event');
      return { key, label: key, count: Number(r[1] || 0) };
    });

    const postTimeRes = db.exec(`
      SELECT created_at_ms, likes_count, comments_count, shares_count
      FROM posts
      WHERE created_at_ms > 0
      ORDER BY created_at_ms ASC
    `);
    const bucketMap = new Map<string, EngagementTimelineRow>();
    for (const r of postTimeRes[0]?.values || []) {
      const ms = Number(r[0] || 0);
      if (!ms) continue;
      const d = new Date(ms);
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString(localeTag, { month: 'short', day: 'numeric' });
      const prev = bucketMap.get(sortKey) || {
        period: label,
        likes: 0,
        comments: 0,
        shares: 0,
        posts: 0,
      };
      prev.likes += Number(r[1] || 0);
      prev.comments += Number(r[2] || 0);
      prev.shares += Number(r[3] || 0);
      prev.posts += 1;
      bucketMap.set(sortKey, prev);
    }
    const timelineTrend = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([, row]) => row);

    const projRes = db.exec(`
      SELECT id, title, department, status, progress
      FROM projects
      ORDER BY progress DESC, title ASC
      LIMIT 8
    `);
    const projectProgress: ProjectProgressRow[] = (projRes[0]?.values || []).map((r) => ({
      id: String(r[0] || ''),
      title: String(r[1] || 'Project'),
      department: String(r[2] || 'General'),
      status: String(r[3] || 'planning'),
      progress: Number(r[4] || 0),
    }));

    const deptRes = db.exec(`
      SELECT
        department,
        COUNT(*) AS members,
        COALESCE(SUM(is_artist), 0) AS artists
      FROM members
      WHERE department != ''
      GROUP BY department
      ORDER BY members DESC, department ASC
      LIMIT 8
    `);
    const departmentStats: DepartmentStatRow[] = (deptRes[0]?.values || []).map((r) => {
      const dept = String(r[0] || 'Other');
      return {
        department: dept,
        shortName: dept.split(' ')[0],
        members: Number(r[1] || 0),
        artists: Number(r[2] || 0),
      };
    });

    const lastSyncedRaw = getMetaValue(db, 'last_firebase_sync');
    return {
      totalPosts: Number(tRow[0] || 0),
      totalLikes: Number(tRow[1] || 0),
      totalComments: Number(tRow[2] || 0),
      totalShares: Number(tRow[3] || 0),
      avgProjectProgress,
      activeEventsCount,
      upcomingEventsCount,
      completedEventsCount,
      categoryEngagement,
      artistEngagement,
      eventStatusBreakdown,
      eventTypeBreakdown,
      timelineTrend,
      projectProgress,
      departmentStats,
      lastSyncedAt: lastSyncedRaw ? Number(lastSyncedRaw) || null : null,
    };
  } catch (err) {
    console.warn('SQLite analytics query failed:', err);
    return null;
  }
}

/**
 * Pure in-memory fallback aggregator matching the SQLite analytics shape
 * in case a restricted browser blocks IndexedDB or WebAssembly.
 */
export function computeDashboardAnalyticsFallback(
  input: {
    members: MemberPublic[];
    events: EventItem[];
    posts: PostItem[];
    projects: ProjectItem[];
  },
  localeTag = 'fr-FR'
): DashboardAnalytics {
  const totalLikes = input.posts.reduce((s, p) => s + Number(p.likesCount || 0), 0);
  const totalComments = input.posts.reduce((s, p) => s + Number(p.commentsCount || 0), 0);
  const totalShares = input.posts.reduce((s, p) => s + Number(p.sharesCount || 0), 0);
  const avgProjectProgress = input.projects.length
    ? Math.round(
        input.projects.reduce((s, pr) => s + Number(pr.progress || 0), 0) / input.projects.length
      )
    : 0;

  const catMap = new Map<string, CategoryEngagementRow>();
  const artistMap = new Map<string, ArtistEngagementRow>();
  const bucketMap = new Map<string, EngagementTimelineRow>();

  for (const p of input.posts) {
    const likes = Number(p.likesCount || 0);
    const comments = Number(p.commentsCount || 0);
    const shares = Number(p.sharesCount || 0);
    const score = likes + comments * 2 + shares * 2;

    const cat = p.category || 'Community';
    const prevCat = catMap.get(cat) || { category: cat, posts: 0, likes: 0, comments: 0, shares: 0, score: 0 };
    prevCat.posts += 1;
    prevCat.likes += likes;
    prevCat.comments += comments;
    prevCat.shares += shares;
    prevCat.score += score;
    catMap.set(cat, prevCat);

    if (p.authorName) {
      const prevA = artistMap.get(p.authorName) || {
        authorName: p.authorName,
        posts: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        score: 0,
      };
      prevA.posts += 1;
      prevA.likes += likes;
      prevA.comments += comments;
      prevA.shares += shares;
      prevA.score += score;
      artistMap.set(p.authorName, prevA);
    }

    const ms = getTimestampMillis(p);
    if (ms > 0) {
      const d = new Date(ms);
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString(localeTag, { month: 'short', day: 'numeric' });
      const prevB = bucketMap.get(sortKey) || { period: label, likes: 0, comments: 0, shares: 0, posts: 0 };
      prevB.likes += likes;
      prevB.comments += comments;
      prevB.shares += shares;
      prevB.posts += 1;
      bucketMap.set(sortKey, prevB);
    }
  }

  const evStatusMap = new Map<string, number>();
  const evTypeMap = new Map<string, number>();
  for (const e of input.events) {
    evStatusMap.set(e.status || 'upcoming', (evStatusMap.get(e.status || 'upcoming') || 0) + 1);
    evTypeMap.set(e.type || 'event', (evTypeMap.get(e.type || 'event') || 0) + 1);
  }

  const deptMap = new Map<string, DepartmentStatRow>();
  for (const m of input.members) {
    const dept = m.department || 'General';
    const prevD = deptMap.get(dept) || {
      department: dept,
      shortName: dept.split(' ')[0],
      members: 0,
      artists: 0,
    };
    prevD.members += 1;
    if (m.isArtist) prevD.artists += 1;
    deptMap.set(dept, prevD);
  }

  return {
    totalPosts: input.posts.length,
    totalLikes,
    totalComments,
    totalShares,
    avgProjectProgress,
    activeEventsCount: evStatusMap.get('ongoing') || 0,
    upcomingEventsCount: evStatusMap.get('upcoming') || 0,
    completedEventsCount: evStatusMap.get('completed') || 0,
    categoryEngagement: Array.from(catMap.values()).sort((a, b) => b.score - a.score).slice(0, 7),
    artistEngagement: Array.from(artistMap.values()).sort((a, b) => b.score - a.score).slice(0, 6),
    eventStatusBreakdown: Array.from(evStatusMap.entries()).map(([key, count]) => ({
      key,
      label: key,
      count,
    })),
    eventTypeBreakdown: Array.from(evTypeMap.entries()).map(([key, count]) => ({
      key,
      label: key,
      count,
    })),
    timelineTrend: Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([, row]) => row),
    projectProgress: [...input.projects]
      .sort((a, b) => Number(b.progress || 0) - Number(a.progress || 0))
      .slice(0, 8)
      .map((pr) => ({
        id: pr.id,
        title: pr.title,
        department: pr.department,
        status: pr.status,
        progress: Number(pr.progress || 0),
      })),
    departmentStats: Array.from(deptMap.values()).sort((a, b) => b.members - a.members).slice(0, 8),
    lastSyncedAt: null,
  };
}

export const LOCAL_RECORD_DELETED_EVENT = 'umurundi:record-deleted';

/**
 * Purges deleted record ID(s) from localStorage caches, local SQLite (IndexedDB),
 * and notifies active views so deleted items never reappear on the homepage.
 */
type SqlDeleteHandler = (entity: CachedEntityType, id: string) => void;
let sqlDeleteHandler: SqlDeleteHandler | null = null;

export function registerSqlDeleteHandler(handler: SqlDeleteHandler): void {
  sqlDeleteHandler = handler;
}

export async function notifyLocalRecordDeleted(
  entity: CachedEntityType,
  idOrIds: string | string[]
): Promise<void> {
  const ids = (Array.isArray(idOrIds) ? idOrIds : [idOrIds]).filter(Boolean);
  if (ids.length === 0) return;

  removeItemFromLocalCaches(entity, ids);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(LOCAL_RECORD_DELETED_EVENT, { detail: { entity, ids } })
    );
    if (sqlDeleteHandler) {
      for (const id of ids) {
        sqlDeleteHandler(entity, id);
      }
    }
  }

  const db = await initSqliteDb();
  if (!db) return;

  try {
    db.run('BEGIN TRANSACTION');
    const stmt = db.prepare(`DELETE FROM ${entity} WHERE id = ?`);
    for (const id of ids) {
      stmt.run([id]);
    }
    stmt.free();
    db.run('COMMIT');
    await writeBinaryToIdb(db.export());
  } catch (err) {
    try {
      db.run('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    console.warn('SQLite delete sync warning:', err);
  }
}
