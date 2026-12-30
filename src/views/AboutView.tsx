import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Camera,
  Edit3,
  Mail,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_ABOUT_SETTINGS,
  GALLERY_FILTER_CATEGORIES,
  setGalleryPresetFilter,
} from '../lib/aboutData';
import { BRAND_ASSETS, MEDIA_PRESETS } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/mediaUpload';
import {
  isQuotaExceededError,
  isQuotaExceededRecently,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCache,
  readCacheStale,
  writeCache,
} from '../lib/readCache';
import {
  readSqliteCollection,
  readSqliteSetting,
  syncSqliteCollection,
  writeSqliteSetting,
} from '../lib/sqliteDb';
import {
  DEPARTMENTS,
  type AboutMember,
  type AboutPhilosophyItem,
  type AboutSettings,
  type AboutShowcaseItem,
} from '../lib/types';

type EditableAbout = Omit<AboutSettings, 'updatedBy' | 'updatedAt'>;

export function AboutView() {
  const { user, isAdmin, openLightbox, setActiveView, toast } = useApp();

  const [about, setAbout] = useState<EditableAbout>(() => {
    const cached = readCacheStale<EditableAbout>('about_settings_v1');
    return cached ? { ...DEFAULT_ABOUT_SETTINGS, ...cached } : DEFAULT_ABOUT_SETTINGS;
  });
  const [team, setTeam] = useState<AboutMember[]>(() =>
    readCacheStale<AboutMember[]>('about_members_v1') || []
  );
  const [loadingTeam, setLoadingTeam] = useState(
    () => !readCacheStale<AboutMember[]>('about_members_v1')
  );

  // Admin: Edit About Us modal state
  const [editAboutOpen, setEditAboutOpen] = useState(false);
  const [draft, setDraft] = useState<EditableAbout>(DEFAULT_ABOUT_SETTINGS);
  const [savingAbout, setSavingAbout] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [uploadingShowcaseIdx, setUploadingShowcaseIdx] = useState<number | null>(null);
  const heroFileRef = useRef<HTMLInputElement | null>(null);

  // Admin: Manual Member Add/Edit modal state
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<AboutMember | null>(null);
  const [mName, setMName] = useState('');
  const [mRole, setMRole] = useState('');
  const [mDepartment, setMDepartment] = useState<string>('Administration');
  const [mBio, setMBio] = useState('');
  const [mContact, setMContact] = useState('');
  const [mPhoto, setMPhoto] = useState<string>(BRAND_ASSETS.logo);
  const [mOrder, setMOrder] = useState('1');
  const [uploadingMemberPhoto, setUploadingMemberPhoto] = useState(false);
  const [savingMember, setSavingMember] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const memberFileRef = useRef<HTMLInputElement | null>(null);

  const loadAbout = async (force = false) => {
    if (!force) {
      const fresh = readCache<EditableAbout>('about_settings_v1', 30 * 60 * 1000);
      if (fresh) {
        setAbout({ ...DEFAULT_ABOUT_SETTINGS, ...fresh });
        return;
      }
      const fromSqlite = await readSqliteSetting<EditableAbout>('about');
      if (fromSqlite) {
        setAbout({ ...DEFAULT_ABOUT_SETTINGS, ...fromSqlite });
      }
    }
    if (isQuotaExceededRecently()) return;
    try {
      const snap = await getDoc(doc(db, 'settings', 'about'));
      if (snap.exists()) {
        const raw = snap.data() as Partial<AboutSettings>;
        const merged: EditableAbout = {
          orgName: raw.orgName || DEFAULT_ABOUT_SETTINGS.orgName,
          locationLabel: raw.locationLabel ?? DEFAULT_ABOUT_SETTINGS.locationLabel,
          tagline: raw.tagline ?? DEFAULT_ABOUT_SETTINGS.tagline,
          heroImageUrl: raw.heroImageUrl || DEFAULT_ABOUT_SETTINGS.heroImageUrl,
          logoUrl:
            !raw.logoUrl || raw.logoUrl.includes('umurundi_logo_1798126829742.jpg')
              ? BRAND_ASSETS.logo
              : raw.logoUrl,
          missionTitle: raw.missionTitle || DEFAULT_ABOUT_SETTINGS.missionTitle,
          missionBody: raw.missionBody ?? DEFAULT_ABOUT_SETTINGS.missionBody,
          philosophyTitle: raw.philosophyTitle || DEFAULT_ABOUT_SETTINGS.philosophyTitle,
          philosophyItems:
            Array.isArray(raw.philosophyItems) && raw.philosophyItems.length > 0
              ? raw.philosophyItems
              : DEFAULT_ABOUT_SETTINGS.philosophyItems,
          showcaseItems:
            Array.isArray(raw.showcaseItems) && raw.showcaseItems.length > 0
              ? raw.showcaseItems
              : DEFAULT_ABOUT_SETTINGS.showcaseItems,
          footerNote: raw.footerNote ?? DEFAULT_ABOUT_SETTINGS.footerNote,
        };
        setAbout(merged);
        writeCache('about_settings_v1', merged);
        void writeSqliteSetting('about', merged);
      }
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
    }
  };

  const loadTeam = async (force = false) => {
    if (!force) {
      const fresh = readCache<AboutMember[]>('about_members_v1', 30 * 60 * 1000);
      if (fresh) {
        setTeam(fresh);
        setLoadingTeam(false);
        return;
      }
      const fromSqlite = await readSqliteCollection<AboutMember>('about_members');
      if (fromSqlite.length > 0) {
        setTeam(fromSqlite);
        setLoadingTeam(false);
      }
    }
    if (isQuotaExceededRecently()) {
      setLoadingTeam(false);
      return;
    }
    setLoadingTeam(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'about_members'), orderBy('displayOrder', 'asc'), limit(30))
      );
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AboutMember, 'id'>) }));
      setTeam(list);
      writeCache('about_members_v1', list);
      void syncSqliteCollection('about_members', list);
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
      else console.warn('About team load warning:', err);
    } finally {
      setLoadingTeam(false);
    }
  };

  useEffect(() => {
    void loadAbout();
    void loadTeam();
    const onBrandingUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ orgName?: string; tagline?: string; logoUrl?: string }>).detail;
      if (detail?.logoUrl) {
        setAbout((prev) => ({
          ...prev,
          logoUrl: detail.logoUrl || prev.logoUrl,
        }));
      }
    };
    window.addEventListener('umurundi:branding-updated', onBrandingUpdated);
    return () => window.removeEventListener('umurundi:branding-updated', onBrandingUpdated);
  }, []);

  const openEditAbout = () => {
    setDraft({
      ...about,
      philosophyItems: about.philosophyItems.map((p) => ({ ...p })),
      showcaseItems: about.showcaseItems.map((s) => ({ ...s })),
    });
    setEditAboutOpen(true);
  };

  const handleHeroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingHero(true);
    try {
      const compressed = await compressImageFile(file, 1080, 140000);
      const nextAbout: EditableAbout = { ...about, heroImageUrl: compressed };
      setDraft((prev) => ({ ...prev, heroImageUrl: compressed }));
      if (user && isAdmin) {
        setAbout(nextAbout);
        writeCache('about_settings_v1', nextAbout);
        window.dispatchEvent(new CustomEvent('umurundi:about-updated', { detail: nextAbout }));
        await setDoc(doc(db, 'settings', 'about'), {
          ...nextAbout,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
        markFirestoreHealthy();
        toast('Cover photo updated everywhere!', 'success');
      }
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
      toast(err instanceof Error ? err.message : 'Unable to save cover photo', 'error');
    } finally {
      setUploadingHero(false);
      e.target.value = '';
    }
  };

  const handleShowcasePhotoUpload = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingShowcaseIdx(idx);
    try {
      const compressed = await compressImageFile(file, 720, 105000);
      setDraft((prev) => {
        const next = [...prev.showcaseItems];
        next[idx] = { ...next[idx], imageUrl: compressed };
        return { ...prev, showcaseItems: next };
      });
      toast('Collection photo ready', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load image', 'error');
    } finally {
      setUploadingShowcaseIdx(null);
      e.target.value = '';
    }
  };

  const handleSaveAbout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSavingAbout(true);
    try {
      const cleanedPhilosophy: AboutPhilosophyItem[] = draft.philosophyItems
        .map((p) => ({ title: p.title.trim().slice(0, 60), description: p.description.trim().slice(0, 220) }))
        .filter((p) => p.title.length > 0)
        .slice(0, 12);
      const cleanedShowcase: AboutShowcaseItem[] = draft.showcaseItems
        .map((s) => ({
          label: s.label.trim().slice(0, 80),
          category: (s.category || s.label).trim().slice(0, 80),
          imageUrl: s.imageUrl.trim(),
          caption: (s.caption || '').trim().slice(0, 220),
        }))
        .filter((s) => s.label.length > 0 && s.imageUrl.length > 0)
        .slice(0, 8);

      const payload: EditableAbout = {
        orgName: draft.orgName.trim().slice(0, 120) || DEFAULT_ABOUT_SETTINGS.orgName,
        locationLabel: draft.locationLabel.trim().slice(0, 140),
        tagline: draft.tagline.trim().slice(0, 220),
        heroImageUrl: draft.heroImageUrl.trim() || BRAND_ASSETS.heroStage,
        logoUrl: draft.logoUrl.trim() || BRAND_ASSETS.logo,
        missionTitle: draft.missionTitle.trim().slice(0, 100) || 'Our Mission',
        missionBody: draft.missionBody.trim().slice(0, 4000),
        philosophyTitle: draft.philosophyTitle.trim().slice(0, 100) || 'Core Philosophy',
        philosophyItems: cleanedPhilosophy,
        showcaseItems: cleanedShowcase,
        footerNote: draft.footerNote.trim().slice(0, 220),
      };

      await setDoc(doc(db, 'settings', 'about'), {
        ...payload,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      markFirestoreHealthy();
      setAbout(payload);
      writeCache('about_settings_v1', payload);
      void writeSqliteSetting('about', payload);
      window.dispatchEvent(new CustomEvent('umurundi:about-updated', { detail: payload }));
      setEditAboutOpen(false);
      toast('About Us page updated successfully', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/about');
      toast('Failed to save About Us changes', 'error');
    } finally {
      setSavingAbout(false);
    }
  };

  const openAddMember = () => {
    setEditingMember(null);
    setMName('');
    setMRole('');
    setMDepartment('Administration');
    setMBio('');
    setMContact('');
    setMPhoto(BRAND_ASSETS.logo);
    setMOrder(String(team.length + 1));
    setMemberModalOpen(true);
  };

  const openEditMember = (m: AboutMember) => {
    setEditingMember(m);
    setMName(m.fullName);
    setMRole(m.roleTitle);
    setMDepartment(m.department || 'Administration');
    setMBio(m.bio || '');
    setMContact(m.contactInfo || '');
    setMPhoto(m.photoUrl || BRAND_ASSETS.logo);
    setMOrder(String(m.displayOrder ?? 1));
    setMemberModalOpen(true);
  };

  const handleMemberPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMemberPhoto(true);
    try {
      const compressed = await compressImageFile(file, 640, 145000);
      setMPhoto(compressed);
      toast('Member photo uploaded and ready', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setUploadingMemberPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !mName.trim() || !mRole.trim()) return;
    setSavingMember(true);
    const parsedOrder = Math.max(0, Math.min(10000, Math.round(Number(mOrder) || 0)));
    try {
      if (editingMember) {
        await updateDoc(doc(db, 'about_members', editingMember.id), {
          fullName: mName.trim().slice(0, 120),
          roleTitle: mRole.trim().slice(0, 100),
          department: mDepartment.trim().slice(0, 80),
          bio: mBio.trim().slice(0, 800),
          photoUrl: mPhoto.trim(),
          contactInfo: mContact.trim().slice(0, 160),
          displayOrder: parsedOrder,
          updatedAt: serverTimestamp(),
        });
        toast('Member updated', 'success');
      } else {
        await addDoc(collection(db, 'about_members'), {
          fullName: mName.trim().slice(0, 120),
          roleTitle: mRole.trim().slice(0, 100),
          department: mDepartment.trim().slice(0, 80),
          bio: mBio.trim().slice(0, 800),
          photoUrl: mPhoto.trim(),
          contactInfo: mContact.trim().slice(0, 160),
          displayOrder: parsedOrder,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        toast('Member added to About Us', 'success');
      }
      setMemberModalOpen(false);
      await loadTeam(true);
    } catch (error) {
      handleFirestoreError(
        error,
        editingMember ? OperationType.UPDATE : OperationType.CREATE,
        editingMember ? `about_members/${editingMember.id}` : 'about_members'
      );
      toast('Could not save member', 'error');
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'about_members', id));
      setConfirmDeleteId(null);
      setTeam((prev) => {
        const next = prev.filter((x) => x.id !== id);
        writeCache('about_members_v1', next);
        return next;
      });
      toast('Member removed from About Us', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `about_members/${id}`);
      toast('Could not delete member', 'error');
    }
  };

  const missionParagraphs = about.missionBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden min-h-[260px] sm:min-h-[290px] flex items-end border border-neutral-200 dark:border-[#222427] bg-neutral-900">
        <MediaImage
          src={about.heroImageUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
        <div className="relative z-10 p-5 sm:p-8 lg:p-10 flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-5 w-full">
          <MediaImage
            src={about.logoUrl}
            alt=""
            className="w-16 h-16 lg:w-20 lg:h-20 rounded-xl border border-white/20 object-cover shrink-0 bg-black/40"
          />
          <div className="text-white min-w-0 flex-1">
            {about.locationLabel && (
              <p className="text-xs text-neutral-300 mb-1">{about.locationLabel}</p>
            )}
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
              {about.orgName}
            </h1>
            {about.tagline && (
              <p className="text-xs sm:text-sm text-neutral-200 mt-1 max-w-2xl">
                {about.tagline}
              </p>
            )}
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={heroFileRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleHeroUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingHero}
                onClick={() => heroFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-black/70 hover:bg-black/85 text-white border border-white/20 backdrop-blur-sm transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingHero ? 'Saving...' : 'Change Cover'}
              </button>
              <button
                type="button"
                onClick={openEditAbout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/95 hover:bg-white text-neutral-900 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit About Us
              </button>
              <button
                type="button"
                onClick={openAddMember}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#C92335] hover:bg-[#B51F2C] text-white transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Member
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Mission & Core Philosophy */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] space-y-3">
          <h2 className="font-display text-xl font-semibold">{about.missionTitle}</h2>
          {missionParagraphs.map((para, i) => (
            <p
              key={i}
              className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed whitespace-pre-line"
            >
              {para}
            </p>
          ))}
        </div>
        <div className="p-6 rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] space-y-3">
          <h2 className="font-display text-xl font-semibold">{about.philosophyTitle}</h2>
          <ul className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
            {about.philosophyItems.map((item, idx) => (
              <li key={idx}>
                <strong>{item.title}</strong>
                {item.description ? ` — ${item.description}` : ''}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 4 Featured Discipline Showcase Cards — linked directly to Gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Artistic Disciplines & Gallery</h2>
          <button
            type="button"
            onClick={() => setActiveView('gallery')}
            className="text-xs font-medium text-[#168447] hover:underline"
          >
            Open Gallery
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {about.showcaseItems.map((item, idx) => (
            <button
              key={`${item.label}-${idx}`}
              type="button"
              onClick={() => {
                setGalleryPresetFilter(item.category || item.label);
                setActiveView('gallery');
              }}
              className="relative aspect-[4/3] rounded-xl overflow-hidden text-left group bg-neutral-900 border border-neutral-200 dark:border-[#222427]"
            >
              <MediaImage
                src={item.imageUrl}
                alt=""
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
              <span className="absolute bottom-3 left-3 right-3 text-xs sm:text-sm font-medium text-white leading-tight">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Manually Curated Leadership & Team Members */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold flex items-center gap-2">
              <Users className="w-5 h-5 text-[#C92335]" />
              Our Team & Members
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Meet the artists, leaders, and contributors building Umurundi Art Team.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddMember}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#168447] hover:bg-[#176B42] text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Member Manually
            </button>
          )}
        </div>

        {loadingTeam ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] animate-pulse"
              />
            ))}
          </div>
        ) : team.length === 0 ? (
          <div className="p-10 rounded-xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] text-center space-y-3">
            <Users className="w-7 h-7 mx-auto text-neutral-400" />
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {isAdmin
                ? 'No team members added yet. Click "Add Member Manually" to import photos, names, and roles.'
                : 'Team profiles will appear here soon.'}
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {team.map((m) => (
              <article
                key={m.id}
                className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-neutral-900 overflow-hidden relative">
                  <MediaImage
                    src={m.photoUrl || BRAND_ASSETS.logo}
                    alt={m.fullName}
                    className="w-full h-full object-cover object-top"
                    onClick={() => openLightbox(m.photoUrl || BRAND_ASSETS.logo, `${m.fullName} — ${m.roleTitle}`)}
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold truncate">{m.fullName}</h3>
                      <p className="text-xs font-medium text-[#C92335] truncate">{m.roleTitle}</p>
                      {m.department && (
                        <p className="text-[11px] text-neutral-500 truncate mt-0.5">{m.department}</p>
                      )}
                    </div>
                  </div>
                  {m.bio && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed line-clamp-3 flex-1">
                      {m.bio}
                    </p>
                  )}
                  {m.contactInfo && (
                    <p className="text-[11px] text-neutral-500 inline-flex items-center gap-1.5 truncate pt-1">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{m.contactInfo}</span>
                    </p>
                  )}
                  {isAdmin && (
                    <div className="pt-2.5 mt-auto border-t border-neutral-100 dark:border-[#1E2125] flex items-center justify-end gap-2">
                      {confirmDeleteId === m.id ? (
                        <>
                          <span className="text-[11px] text-[#C92335] mr-auto font-medium">
                            Remove member?
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-md text-[11px] border border-neutral-300 dark:border-neutral-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteMember(m.id)}
                            className="px-2.5 py-1 rounded-md text-[11px] bg-[#C92335] text-white font-semibold"
                          >
                            Confirm
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditMember(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-neutral-200 dark:border-neutral-700 hover:border-[#168447] text-neutral-700 dark:text-neutral-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#C92335] hover:bg-[#C92335]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="pt-4 border-t border-neutral-200 dark:border-[#222427] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-neutral-500">
        <span>{about.footerNote}</span>
        <span>Software engineered by PEKDEV</span>
      </div>

      {/* Admin Modal: Edit About Us Page */}
      {isAdmin && (
        <Modal
          open={editAboutOpen}
          onClose={() => setEditAboutOpen(false)}
          title="Edit About Us Page"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={(e) => void handleSaveAbout(e)} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
            {/* Header & Hero */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Header & Hero Banner
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={draft.orgName}
                  onChange={(e) => setDraft((d) => ({ ...d, orgName: e.target.value }))}
                  placeholder="Organization name"
                  className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={draft.locationLabel}
                  onChange={(e) => setDraft((d) => ({ ...d, locationLabel: e.target.value }))}
                  placeholder="Location / subtitle"
                  className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                />
              </div>
              <input
                type="text"
                value={draft.tagline}
                onChange={(e) => setDraft((d) => ({ ...d, tagline: e.target.value }))}
                placeholder="Tagline"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-500">Hero Banner Photo</span>
                  <button
                    type="button"
                    disabled={uploadingHero}
                    onClick={() => heroFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#168447] hover:underline"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingHero ? 'Compressing...' : 'Import Photo'}
                  </button>
                </div>
                <div className="aspect-[16/6] rounded-lg overflow-hidden bg-neutral-900">
                  <MediaImage src={draft.heroImageUrl} alt="" className="w-full h-full object-cover" />
                </div>
              </div>
            </div>

            {/* Mission */}
            <div className="space-y-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Mission</p>
              <input
                type="text"
                required
                value={draft.missionTitle}
                onChange={(e) => setDraft((d) => ({ ...d, missionTitle: e.target.value }))}
                placeholder="Mission title"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
              <textarea
                rows={4}
                value={draft.missionBody}
                onChange={(e) => setDraft((d) => ({ ...d, missionBody: e.target.value }))}
                placeholder="Mission text (separate paragraphs with a blank line)"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
              />
            </div>

            {/* Core Philosophy */}
            <div className="space-y-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Core Philosophy
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      philosophyItems: [...d.philosophyItems, { title: '', description: '' }],
                    }))
                  }
                  className="text-xs font-medium text-[#168447] hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Value
                </button>
              </div>
              <input
                type="text"
                required
                value={draft.philosophyTitle}
                onChange={(e) => setDraft((d) => ({ ...d, philosophyTitle: e.target.value }))}
                placeholder="Philosophy heading"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
              <div className="space-y-2">
                {draft.philosophyItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        setDraft((d) => {
                          const next = [...d.philosophyItems];
                          next[idx] = { ...next[idx], title: e.target.value };
                          return { ...d, philosophyItems: next };
                        })
                      }
                      placeholder="Title"
                      className="col-span-4 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        setDraft((d) => {
                          const next = [...d.philosophyItems];
                          next[idx] = { ...next[idx], description: e.target.value };
                          return { ...d, philosophyItems: next };
                        })
                      }
                      placeholder="Description"
                      className="col-span-7 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          philosophyItems: d.philosophyItems.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 flex justify-center text-neutral-400 hover:text-[#C92335]"
                      aria-label="Remove value"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 4 Showcase Cards (shared with Gallery) */}
            <div className="space-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Gallery Showcase Cards (Slam, Dance, Music, Exhibitions)
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                {draft.showcaseItems.map((sc, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2"
                  >
                    <div className="aspect-[16/9] rounded-lg overflow-hidden bg-neutral-900 relative">
                      <MediaImage src={sc.imageUrl} alt="" className="w-full h-full object-cover" />
                    </div>
                    <input
                      type="text"
                      value={sc.label}
                      onChange={(e) =>
                        setDraft((d) => {
                          const next = [...d.showcaseItems];
                          next[idx] = { ...next[idx], label: e.target.value };
                          return { ...d, showcaseItems: next };
                        })
                      }
                      placeholder="Card title"
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={sc.category}
                      onChange={(e) =>
                        setDraft((d) => {
                          const next = [...d.showcaseItems];
                          next[idx] = { ...next[idx], category: e.target.value };
                          return { ...d, showcaseItems: next };
                        })
                      }
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-1.5 text-xs"
                    >
                      {GALLERY_FILTER_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#168447] cursor-pointer hover:underline">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingShowcaseIdx === idx ? 'Compressing...' : 'Import Card Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleShowcasePhotoUpload(idx, e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer Note */}
            <div className="space-y-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Footer Note
              </p>
              <input
                type="text"
                value={draft.footerNote}
                onChange={(e) => setDraft((d) => ({ ...d, footerNote: e.target.value }))}
                placeholder="Footer note"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 sticky bottom-0 bg-white dark:bg-[#121314] py-2">
              <button
                type="button"
                onClick={() => setEditAboutOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAbout || uploadingHero || uploadingShowcaseIdx !== null}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-[#C92335] hover:bg-[#B51F2C] text-white disabled:opacity-50"
              >
                {savingAbout ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Modal: Add / Edit Manual Member */}
      {isAdmin && (
        <Modal
          open={memberModalOpen}
          onClose={() => setMemberModalOpen(false)}
          title={editingMember ? 'Edit Team Member' : 'Add Team Member'}
          maxWidthClass="max-w-lg"
        >
          <form onSubmit={(e) => void handleSaveMember(e)} className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-neutral-900 border border-neutral-200 dark:border-neutral-700 shrink-0">
                <MediaImage src={mPhoto} alt="" className="w-full h-full object-cover object-top" />
              </div>
              <div className="space-y-2 flex-1 min-w-0">
                <input
                  ref={memberFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleMemberPhotoUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMemberPhoto}
                  onClick={() => memberFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingMemberPhoto ? 'Compressing...' : 'Import Member Photo'}
                </button>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {MEDIA_PRESETS.slice(0, 4).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setMPhoto(p.url)}
                      className={`w-7 h-7 rounded overflow-hidden border-2 shrink-0 ${
                        mPhoto === p.url ? 'border-[#C92335]' : 'border-transparent'
                      }`}
                    >
                      <img src={p.url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="Full name *"
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={mRole}
                onChange={(e) => setMRole(e.target.value)}
                placeholder="Role / Title (e.g. President) *"
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <select
                value={mDepartment}
                onChange={(e) => setMDepartment(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={10000}
                value={mOrder}
                onChange={(e) => setMOrder(e.target.value)}
                placeholder="Order"
                title="Display order (lower appears first)"
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm font-mono"
              />
            </div>

            <input
              type="text"
              value={mContact}
              onChange={(e) => setMContact(e.target.value)}
              placeholder="Phone, email or social handle (optional)"
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            />

            <textarea
              rows={3}
              value={mBio}
              onChange={(e) => setMBio(e.target.value)}
              placeholder="Short bio, artistic background, or responsibilities..."
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMember || uploadingMemberPhoto}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-[#C92335] hover:bg-[#B51F2C] text-white disabled:opacity-50"
              >
                {savingMember ? 'Saving...' : editingMember ? 'Update Member' : 'Add Member'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
