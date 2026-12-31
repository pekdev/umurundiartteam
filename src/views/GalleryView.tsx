import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { PostCard } from '../components/social/PostCard';
import { useApp } from '../context/AppContext';
import {
  consumeGalleryPresetFilter,
  DEFAULT_SHOWCASE_ITEMS,
  GALLERY_FILTER_CATEGORIES,
  matchesGalleryCategory,
} from '../lib/aboutData';
import { BRAND_ASSETS, MEDIA_PRESETS } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/mediaUpload';
import {
  getCachedLikedIds,
  isQuotaExceededError,
  isQuotaExceededRecently,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCache,
  readCacheStale,
  setCachedLikedIds,
  writeCache,
} from '../lib/readCache';
import { readSqliteCollection, notifyLocalRecordDeleted, syncSqliteCollection } from '../lib/sqliteDb';
import { pullSqlSnapshotToSqlite, upsertSqlRecord } from '../lib/sqlSync';
import { timestampToMillis } from '../components/social/textFormat';
import type { AboutSettings, AboutShowcaseItem, GalleryItem, PostItem } from '../lib/types';

function dedupePosts(list: PostItem[]): PostItem[] {
  const sorted = [...list].sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
  const seen = new Set<string>();
  const out: PostItem[] = [];
  for (const p of sorted) {
    const key = `${p.authorUid || ''}::${p.category || ''}::${(p.content || '').trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function GalleryView() {
  const { t } = useTranslation();
  const { user, isAdmin, language, openLightbox, openComposer, openAuthModal, setActiveView, toast } = useApp();
  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const checkedLikesRef = useRef<Set<string>>(new Set());
  const [items, setItems] = useState<GalleryItem[]>(() => readCacheStale<GalleryItem[]>('gallery_v1') || []);
  const [showcaseItems, setShowcaseItems] = useState<AboutShowcaseItem[]>(() => {
    const cachedAbout = readCacheStale<Partial<AboutSettings>>('about_settings_v1');
    return cachedAbout?.showcaseItems?.length ? cachedAbout.showcaseItems : DEFAULT_SHOWCASE_ITEMS;
  });
  const [feedPosts, setFeedPosts] = useState<PostItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(() =>
    user ? getCachedLikedIds(user.uid) : new Set()
  );
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [catFilter, setCatFilter] = useState<string>(() => consumeGalleryPresetFilter() || 'All');
  const [loading, setLoading] = useState(() => !readCacheStale<GalleryItem[]>('gallery_v1'));

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [album, setAlbum] = useState('Bujumbura Stage 2027');
  const [category, setCategory] = useState<string>('Slam & Spoken Word');
  const [mediaUrl, setMediaUrl] = useState<string>(BRAND_ASSETS.slamPoetry);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);

  const load = async (force = false) => {
    if (!force) {
      const fresh = readCache<GalleryItem[]>('gallery_v1', 5 * 60 * 1000);
      if (fresh && fresh.length > 0) {
        setItems(fresh);
        setLoading(false);
        return;
      }
      // Pull shared Cloud SQL snapshot first so visitors and admins see identical gallery items
      const scope = user ? (isAdmin ? 'admin' : 'user') : 'public';
      const sqlSnap = await pullSqlSnapshotToSqlite(scope);
      if (sqlSnap && Array.isArray(sqlSnap.gallery) && sqlSnap.gallery.length > 0) {
        setItems(sqlSnap.gallery);
        writeCache('gallery_v1', sqlSnap.gallery);
        setLoading(false);
        return;
      }
      const fromSqlite = await readSqliteCollection<GalleryItem>('gallery');
      if (fromSqlite.length > 0) {
        setItems(fromSqlite);
        setLoading(false);
      }
    }
    if (isQuotaExceededRecently()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'gallery'), orderBy('createdAt', 'desc'), limit(24))
      );
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }));
      markFirestoreHealthy();
      setItems(list);
      writeCache('gallery_v1', list);
      void syncSqliteCollection('gallery', list);
    } catch (error) {
      if (isQuotaExceededError(error)) markQuotaExceeded();
      else console.warn('Gallery load warning:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Pull custom showcase cards from settings/about if cached or available (30m TTL)
    const cachedAbout = readCache<Partial<AboutSettings>>('about_settings_v1', 30 * 60 * 1000);
    if (cachedAbout?.showcaseItems?.length) {
      setShowcaseItems(cachedAbout.showcaseItems);
    } else if (!isQuotaExceededRecently()) {
      void getDoc(doc(db, 'settings', 'about'))
        .then((snap) => {
          markFirestoreHealthy();
          if (snap.exists()) {
            const data = snap.data() as Partial<AboutSettings>;
            writeCache('about_settings_v1', data);
            if (Array.isArray(data.showcaseItems) && data.showcaseItems.length > 0) {
              setShowcaseItems(data.showcaseItems);
            }
          }
        })
        .catch(() => {});
    }

    const onAboutUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<AboutSettings>>).detail;
      if (Array.isArray(detail?.showcaseItems) && detail.showcaseItems.length > 0) {
        setShowcaseItems(detail.showcaseItems);
      }
    };
    window.addEventListener('umurundi:about-updated', onAboutUpdated);

    // Load featured photo posts from shared Cloud SQL snapshot first, then cache/SQLite/Firestore, always deduplicated
    let active = true;
    const loadFeaturedPosts = async () => {
      const filterMedia = (list: PostItem[]) =>
        dedupePosts(
          list.filter(
            (p) =>
              (!p.visibility || p.visibility === 'public') &&
              (Boolean(p.imageUrl) || (p.mediaUrls && p.mediaUrls.length > 0))
          )
        ).slice(0, 6);

      const scope = user ? (isAdmin ? 'admin' : 'user') : 'public';
      const sqlSnap = await pullSqlSnapshotToSqlite(scope);
      if (sqlSnap && Array.isArray(sqlSnap.posts) && sqlSnap.posts.length > 0) {
        const filtered = filterMedia(sqlSnap.posts);
        if (active) setFeedPosts(filtered);
        return;
      }

      const sqPosts = await readSqliteCollection<PostItem>('posts');
      if (sqPosts.length > 0) {
        if (active) setFeedPosts(filterMedia(sqPosts));
        return;
      }

      const cachedPosts = readCacheStale<PostItem[]>('community_posts_v1');
      if (cachedPosts && cachedPosts.length > 0) {
        if (active) setFeedPosts(filterMedia(cachedPosts));
        return;
      }

      if (isQuotaExceededRecently()) return;
      try {
        const snap = await getDocs(
          query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(20))
        );
        markFirestoreHealthy();
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostItem, 'id'>) }));
        if (active) setFeedPosts(filterMedia(list));
      } catch (err) {
        if (isQuotaExceededError(err)) markQuotaExceeded();
      }
    };
    void loadFeaturedPosts();

    return () => {
      active = false;
      window.removeEventListener('umurundi:about-updated', onAboutUpdated);
    };
  }, [user, isAdmin]);

  useEffect(() => {
    if (!user) {
      setBookmarkedIds(new Set());
      setLikedIds(new Set());
      checkedLikesRef.current.clear();
      return;
    }
    setLikedIds(getCachedLikedIds(user.uid));
    if (isQuotaExceededRecently()) return;
    const unsubBm = onSnapshot(
      query(collection(db, 'bookmarks'), where('userUid', '==', user.uid), limit(30)),
      (snap) => setBookmarkedIds(new Set(snap.docs.map((d) => String(d.data().postId || '')))),
      (err) => {
        if (isQuotaExceededError(err)) markQuotaExceeded();
      }
    );
    return unsubBm;
  }, [user]);

  const handleToggleLike = (postId: string, nextLiked: boolean) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (nextLiked) next.add(postId);
      else next.delete(postId);
      if (user) setCachedLikedIds(user.uid, next);
      return next;
    });
    setFeedPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, likesCount: Math.max(0, (p.likesCount || 0) + (nextLiked ? 1 : -1)) }
          : p
      )
    );
  };

  const handleToggleBookmark = async (postId: string) => {
    if (!user) {
      toast('Sign in to bookmark posts', 'info');
      openAuthModal('signin');
      return;
    }
    const ref = doc(db, 'bookmarks', `${user.uid}_${postId}`);
    const already = bookmarkedIds.has(postId);
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (already) next.delete(postId);
      else next.add(postId);
      return next;
    });
    try {
      if (already) await deleteDoc(ref);
      else await setDoc(ref, { userUid: user.uid, postId, createdAt: serverTimestamp() });
    } catch {
      toast('Could not update bookmark', 'error');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageFile(file, 960, 165000);
      setMediaUrl(compressed);
      toast('Photo compressed and ready', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !mediaUrl.trim()) return;
    try {
      const payload = {
        title: title.trim().slice(0, 120),
        album: album.trim().slice(0, 80),
        mediaType: 'photo' as const,
        category,
        mediaUrl: mediaUrl.trim(),
        caption: caption.trim().slice(0, 400),
        uploadedBy: user.uid,
      };
      const ref = await addDoc(collection(db, 'gallery'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      void upsertSqlRecord('gallery', ref.id, { id: ref.id, ...payload });
      setCreateOpen(false);
      setTitle('');
      setCaption('');
      toast(pick('Media added to gallery', 'Média ajouté à la galerie', 'Ifoto yongeweko'), 'success');
      await load(true);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'gallery');
    }
  };

  const filtered = items.filter((i) => matchesGalleryCategory(i.category, catFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t('nav.gallery')}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {pick(
              'Visual archive of stage performances, rehearsals, cultural festivals, and exhibitions.',
              'Archive visuelle des spectacles, répétitions, festivals culturels et expositions.',
              'Amafoto y’ibiteramo, imyimenyerezo, amasabukuru n’ivyerekanwa.'
            )}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openComposer({ defaultPostType: 'photo' })}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs sm:text-sm font-medium border border-neutral-300 dark:border-neutral-700 whitespace-nowrap"
            >
              {pick('Share Photo Post', 'Publier une photo', 'Shira ifoto')}
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-medium bg-[#C92335] hover:bg-[#B51F2C] text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {t('community.uploadPhoto')}
            </button>
          </div>
        )}
      </div>

      {/* Featured 4 Artistic Discipline Collections (Slam & Spoken Word, Heritage Dance, Music Production, Visual Exhibitions) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Featured gallery collections">
        {showcaseItems.slice(0, 4).map((sc) => {
          const active = catFilter === sc.category || catFilter === sc.label;
          return (
            <button
              key={sc.label}
              type="button"
              onClick={() => setCatFilter(active ? 'All' : sc.category || sc.label)}
              className={`relative aspect-[4/3] rounded-xl overflow-hidden text-left group border-2 transition-all bg-neutral-900 ${
                active ? 'border-[#C92335]' : 'border-transparent hover:border-neutral-400 dark:hover:border-neutral-600'
              }`}
            >
              <MediaImage
                src={sc.imageUrl}
                alt=""
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-3">
                <span className="block font-display text-xs sm:text-sm font-semibold text-white leading-tight">
                  {sc.label}
                </span>
                {sc.caption && (
                  <span className="hidden sm:block text-[11px] text-neutral-300 line-clamp-1 mt-0.5">
                    {sc.caption}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </section>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {GALLERY_FILTER_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              catFilter === c
                ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                : 'bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] text-neutral-600 dark:text-neutral-300 hover:border-neutral-400'
            }`}
          >
            {c === 'All' ? t('common.all') : c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => <div key={i} className="aspect-[4/3] rounded-xl bg-white dark:bg-[#121314] animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-500">{t('common.noData')}</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => (
            <figure
              key={item.id}
              className="group bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl overflow-hidden"
            >
              <div className="aspect-[4/3] overflow-hidden bg-black relative">
                <MediaImage
                  src={item.mediaUrl}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  onClick={() => openLightbox(item.mediaUrl, `${item.title} — ${item.caption}`)}
                />
              </div>
              <figcaption className="p-4 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {item.album} · {item.category}
                  </p>
                  <h3 className="text-sm font-semibold truncate mt-0.5">{item.title}</h3>
                  {item.caption && (
                    <p className="text-xs text-neutral-500 line-clamp-2 mt-1">{item.caption}</p>
                  )}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'gallery', item.id));
                      await notifyLocalRecordDeleted('gallery', item.id);
                      toast(pick('Removed from gallery', 'Supprimé de la galerie', 'Yasibwe'), 'info');
                      await load(true);
                    }}
                    aria-label={t('common.delete')}
                    className="text-neutral-400 hover:text-[#C92335] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {feedPosts.length > 0 && (
        <section className="space-y-4 pt-6 border-t border-neutral-200 dark:border-[#222427]">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">
              {pick('From Community Feed', 'Publications photo de la communauté', 'Bivuye mu kibano')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('community')}
              className="text-xs font-medium text-[#168447] hover:underline"
            >
              {pick('View News Feed', 'Voir le fil d’actualités', 'Raba amakuru')}
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-5">
            {feedPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                liked={likedIds.has(post.id)}
                bookmarked={bookmarkedIds.has(post.id)}
                onToggleLike={handleToggleLike}
                onToggleBookmark={(id) => void handleToggleBookmark(id)}
                onCommentCountChange={(postId, delta) =>
                  setFeedPosts((prev) =>
                    prev.map((p) =>
                      p.id === postId
                        ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 0) + delta) }
                        : p
                    )
                  )
                }
                onShareBump={(postId) =>
                  setFeedPosts((prev) =>
                    prev.map((p) =>
                      p.id === postId ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p
                    )
                  )
                }
                onEdit={isAdmin ? (p) => openComposer({ editingPost: p }) : undefined}
                onDeleted={(id) => setFeedPosts((prev) => prev.filter((x) => x.id !== id))}
              />
            ))}
          </div>
        </section>
      )}

      {isAdmin && (
        <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t('community.uploadPhoto')}>
          <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="text" value={album} onChange={(e) => setAlbum(e.target.value)} placeholder="Album" className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm" />
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm">
                {GALLERY_FILTER_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-neutral-500">Select photo</span>
              <input ref={fileRef} type="file" accept="image/*" onChange={(e) => void handleFile(e)} className="hidden" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#168447] hover:underline"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? t('common.loading') : t('community.uploadPhoto')}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {MEDIA_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => setMediaUrl(p.url)} className={`aspect-square rounded-md overflow-hidden border-2 ${mediaUrl === p.url ? 'border-[#C92335]' : 'border-transparent'}`}>
                  <img src={p.url} alt={p.label} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
            {mediaUrl && (
              <div className="aspect-[16/9] rounded-lg overflow-hidden bg-neutral-900">
                <MediaImage src={mediaUrl} alt="Preview" className="w-full h-full object-cover" />
              </div>
            )}
            <textarea rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption..." className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700">{t('common.cancel')}</button>
              <button type="submit" disabled={uploading} className="px-5 py-2 text-sm font-medium rounded-lg bg-[#C92335] text-white disabled:opacity-50">{t('common.save')}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
