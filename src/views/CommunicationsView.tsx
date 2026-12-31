import { useCallback, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { timestampToMillis } from '../components/social/textFormat';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS, MEDIA_PRESETS } from '../lib/assets';
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from '../lib/firebase';
import {
  isQuotaExceededError,
  isQuotaExceededRecently,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCacheStale,
  writeCache,
} from '../lib/readCache';
import {
  notifyLocalRecordDeleted,
  readSqliteCollection,
  syncSqliteCollection,
} from '../lib/sqliteDb';
import { pullSqlSnapshotToSqlite, upsertSqlRecord } from '../lib/sqlSync';
import type { AnnouncementItem } from '../lib/types';

function sortAnnouncements(list: AnnouncementItem[]): AnnouncementItem[] {
  return [...list].sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
}

export function getAnnouncementKindLabel(kind: string | undefined, lang: string): string {
  const k = (kind || 'announcement').toLowerCase();
  const isFr = lang === 'fr';
  const isRn = lang === 'rn';
  switch (k) {
    case 'presidential':
      return isFr ? 'Présidentiel' : isRn ? 'Perezida' : 'Presidential';
    case 'urgent':
      return isFr ? 'Urgent' : isRn ? 'Vyihutirwa' : 'Urgent';
    case 'meeting':
      return isFr ? 'Réunion' : isRn ? 'Inama' : 'Meeting';
    case 'warning':
      return isFr ? 'Avertissement' : isRn ? 'Imburizi' : 'Warning';
    case 'news':
      return isFr ? 'Actualité' : isRn ? 'Amakuru' : 'News';
    case 'announcement':
    default:
      return isFr ? 'Communiqué' : isRn ? 'Itangazo' : 'Announcement';
  }
}

export function CommunicationsView() {
  const { user, profile, isAdmin, can, language, toast, openLightbox } = useApp();
  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);

  const canCreateComm = can('communications.create') || isAdmin;
  const canDeleteComm = can('communications.delete') || isAdmin;
  const [items, setItems] = useState<AnnouncementItem[]>(() =>
    sortAnnouncements(readCacheStale<AnnouncementItem[]>('announcements_v1') || [])
  );
  const [kindFilter, setKindFilter] = useState('all');
  const [loading, setLoading] = useState(
    () => !(readCacheStale<AnnouncementItem[]>('announcements_v1') || []).length
  );
  const [refreshing, setRefreshing] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<AnnouncementItem['kind']>('announcement');
  const [priority, setPriority] = useState<AnnouncementItem['priority']>('normal');
  const [audience, setAudience] = useState<'public' | 'members'>('public');
  const [body, setBody] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(BRAND_ASSETS.heroStage);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else if (items.length === 0) setLoading(true);

      const hydrateFromLocal = async (): Promise<boolean> => {
        try {
          const scope = user ? (isAdmin ? 'admin' : 'user') : 'public';
          const sqlSnap = await pullSqlSnapshotToSqlite(scope);
          if (sqlSnap && Array.isArray(sqlSnap.announcements) && sqlSnap.announcements.length > 0) {
            const sorted = sortAnnouncements(sqlSnap.announcements);
            setItems(sorted);
            writeCache('announcements_v1', sorted);
            return true;
          }
        } catch {
          // ignore Cloud SQL error
        }
        try {
          const sq = await readSqliteCollection<AnnouncementItem>('announcements');
          if (sq.length > 0) {
            const sorted = sortAnnouncements(sq);
            setItems(sorted);
            writeCache('announcements_v1', sorted);
            return true;
          }
        } catch {
          // ignore SQLite error
        }
        const dashCached = readCacheStale<{ announcements?: AnnouncementItem[] }>(
          user ? (isAdmin ? 'dashboard_admin' : 'dashboard_user') : 'dashboard_public'
        );
        if (dashCached?.announcements?.length) {
          const sorted = sortAnnouncements(dashCached.announcements);
          setItems(sorted);
          writeCache('announcements_v1', sorted);
          return true;
        }
        return false;
      };

      try {
        if (!force) {
          const ok = await hydrateFromLocal();
          if (ok) {
            setLoading(false);
            setRefreshing(false);
            return;
          }
        }

        if (isQuotaExceededRecently() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          await hydrateFromLocal();
          return;
        }

        // Avoid requiring composite Firestore indexes by sorting deterministically on client
        const q = user
          ? query(collection(db, 'announcements'), limit(30))
          : query(collection(db, 'announcements'), where('audience', '==', 'public'), limit(30));
        const snap = await getDocs(q);
        markFirestoreHealthy();
        const list = sortAnnouncements(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AnnouncementItem, 'id'>),
          }))
        );
        setItems(list);
        writeCache('announcements_v1', list);
        void syncSqliteCollection('announcements', list);
      } catch (error) {
        if (isQuotaExceededError(error)) {
          markQuotaExceeded();
          await hydrateFromLocal();
        } else if (isFirestoreOfflineError(error)) {
          await hydrateFromLocal();
        } else {
          const ok = await hydrateFromLocal();
          if (!ok) {
            handleFirestoreError(error, OperationType.LIST, 'announcements');
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, user]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canCreateComm) return;
    try {
      const payload = {
        title: title.trim().slice(0, 160),
        kind,
        priority,
        body: body.trim().slice(0, 2500),
        coverUrl,
        authorUid: user.uid,
        authorName: profile?.displayName || user.displayName || 'Executive Office',
        audience,
      };
      const ref = await addDoc(collection(db, 'announcements'), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created: AnnouncementItem = { id: ref.id, ...payload };
      const next = [created, ...items];
      setItems(next);
      writeCache('announcements_v1', next);
      void syncSqliteCollection('announcements', next);
      void upsertSqlRecord('announcements', ref.id, created as unknown as Record<string, unknown>);
      setCreateOpen(false);
      setTitle('');
      setBody('');
      toast(
        pick('Announcement published', 'Communiqué publié', 'Itangazo ryashizwe ahabona'),
        'success'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'announcements');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'announcements', id));
      await notifyLocalRecordDeleted('announcements', id);
      const next = items.filter((item) => item.id !== id);
      setItems(next);
      writeCache('announcements_v1', next);
      toast(pick('Announcement removed', 'Communiqué supprimé', 'Itangazo ryasibwe'), 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
    }
  };

  const filtered = kindFilter === 'all' ? items : items.filter((i) => i.kind === kindFilter);

  const priorityLabel = (p: string) => {
    if (p === 'urgent') return pick('Urgent', 'Urgente', 'Vyihutirwa');
    if (p === 'high') return pick('High', 'Élevée', 'Hejuru');
    return pick('Normal', 'Normale', 'Isanzwe');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {pick(
              'Announcements & Cultural News',
              'Communiqués & Actualités Culturelles',
              'Amatangazo n’Amakuru'
            )}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {pick(
              'Official presidential communications, urgent notices, meeting calls, and editorial articles.',
              'Communications officielles, avis urgents, convocations aux réunions et articles culturels.',
              'Amatangazo yemewe, imburizi zihutirwa, ubutumire mu nama n’amakuru y’umuhari.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            title={pick('Refresh', 'Actualiser', 'Subira urabe')}
            className="inline-flex items-center justify-center p-2.5 rounded-lg border border-neutral-200 dark:border-[#222427] bg-white dark:bg-[#121314] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#191B1E] disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          {canCreateComm && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#C92335] text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {pick('New Announcement', 'Nouveau communiqué', 'Itangazo rishasha')}
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['all', 'presidential', 'announcement', 'urgent', 'meeting', 'news'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKindFilter(k)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              kindFilter === k
                ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                : 'bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {k === 'all' ? pick('All', 'Tout', 'Vyose') : getAnnouncementKindLabel(k, language)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-white dark:bg-[#121314] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-500">
          {pick(
            'No announcements published yet.',
            'Aucun communiqué publié pour le moment.',
            'Nta matangazo arashirwako.'
          )}
        </p>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="grid md:grid-cols-12 bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl overflow-hidden"
            >
              <div className="md:col-span-4 bg-neutral-900 min-h-[180px]">
                <MediaImage
                  src={item.coverUrl || BRAND_ASSETS.heroStage}
                  alt={item.title}
                  className="w-full h-full object-cover"
                  onClick={() => openLightbox(item.coverUrl || BRAND_ASSETS.heroStage, item.title)}
                />
              </div>
              <div className="md:col-span-8 p-6 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    <span
                      className={`font-medium ${
                        item.priority === 'urgent'
                          ? 'text-[#C92335]'
                          : 'text-[#168447] dark:text-[#44B878]'
                      }`}
                    >
                      {getAnnouncementKindLabel(item.kind, language)}
                    </span>
                    {' · '}
                    {pick('Priority', 'Priorité', 'Ikibanza')}: {priorityLabel(item.priority)}
                    {' · '}
                    {item.authorName}
                  </p>
                  {canDeleteComm && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      aria-label={pick('Delete', 'Supprimer', 'Siba')}
                      className="text-neutral-400 hover:text-[#C92335]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <h2 className="font-display text-xl font-bold mt-2 mb-3">{item.title}</h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed whitespace-pre-line flex-1">
                  {item.body}
                </p>
                <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-[#222427] flex items-center justify-between text-xs text-neutral-500">
                  <span>
                    {pick('Audience', 'Public', 'Abagenewe')}:{' '}
                    {item.audience === 'members'
                      ? pick('Members', 'Membres', 'Abanywanyi')
                      : pick('Public', 'Public', 'Bose')}
                  </span>
                  <span>
                    {pick(
                      'UMURUNDI ART TEAM Official Dispatch',
                      'Communiqué officiel UMURUNDI ART TEAM',
                      'Itangazo ryemewe rya UMURUNDI ART TEAM'
                    )}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={pick(
          'Publish Official Announcement',
          'Publier un communiqué officiel',
          'Shira ahabona itangazo'
        )}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={pick('Headline', 'Titre du communiqué', 'Umutwe w’itangazo')}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
          />
          <div className="grid grid-cols-3 gap-2.5">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as AnnouncementItem['kind'])}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs"
            >
              {(['announcement', 'presidential', 'urgent', 'meeting', 'warning', 'news'] as const).map(
                (k) => (
                  <option key={k} value={k}>
                    {getAnnouncementKindLabel(k, language)}
                  </option>
                )
              )}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as AnnouncementItem['priority'])}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs"
            >
              <option value="normal">{priorityLabel('normal')}</option>
              <option value="high">{priorityLabel('high')}</option>
              <option value="urgent">{priorityLabel('urgent')}</option>
            </select>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as 'public' | 'members')}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs"
            >
              <option value="public">{pick('Public', 'Public', 'Bose')}</option>
              <option value="members">{pick('Members', 'Membres', 'Abanywanyi')}</option>
            </select>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {MEDIA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCoverUrl(p.url)}
                className={`aspect-square rounded-md overflow-hidden border-2 ${
                  coverUrl === p.url ? 'border-[#C92335]' : 'border-transparent'
                }`}
              >
                <img src={p.url} alt={p.label} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
          <textarea
            required
            rows={5}
            minLength={5}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={pick(
              'Write the full official message or cultural magazine article...',
              'Rédigez le communiqué officiel complet...',
              'Andika ubutumwa bwose bw’itangazo...'
            )}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700"
            >
              {pick('Cancel', 'Annuler', 'Reka')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#C92335] text-white"
            >
              {pick('Publish', 'Publier', 'Shira ahabona')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

