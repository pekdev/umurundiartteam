import { useEffect, useRef, useState } from 'react';
import { EmailAuthProvider, linkWithCredential } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  BellOff,
  BellRing,
  Camera,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  KeyRound,
  Layers,
  LogOut,
  Mail,
  MapPin,
  Moon,
  RotateCcw,
  Send,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { MediaImage } from '../components/MediaImage';
import { NotificationSoundPicker } from '../components/NotificationSoundPicker';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { UserProfile } from '../components/social/UserProfile';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS } from '../lib/assets';
import { resetCacheAndSyncFirebase } from '../lib/cacheReset';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/mediaUpload';
import { buildGoogleMapsUrl, buildMemberDirectUrl } from '../lib/qrLinks';
import {
  isQuotaExceededError,
  markFirestoreHealthy,
  markQuotaExceeded,
  readCacheStale,
} from '../lib/readCache';
import { getRoleDisplayName, PERMISSION_CATALOG } from '../lib/rbac';
import { DEPARTMENTS, DISCIPLINES, type PostItem } from '../lib/types';

export function ProfileSettingsView() {
  const {
    user,
    profile,
    privateContact,
    roles,
    userRoles,
    effectivePermissions,
    isSuspended,
    branding,
    theme,
    toggleTheme,
    language,
    changeLanguage,
    drafts,
    removeOfflineDraft,
    removeDuplicateDrafts,
    clearAllDrafts,
    openComposer,
    pushPermission,
    pushEnabled,
    pushSoundEnabled,
    pushVolume,
    setPushVolumeValue,
    togglePushSound,
    enablePushNotifications,
    disablePushNotifications,
    sendTestPushNotification,
    refreshProfile,
    patchProfileLocal,
    openAuthModal,
    resetPasswordEmail,
    signOutUser,
    isAdmin,
    toast,
  } = useApp();
  const isFr = language === 'fr';

  const avatarRef = useRef<HTMLInputElement | null>(null);
  const coverRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [department, setDepartment] = useState('Slam & Poetry');
  const [discipline, setDiscipline] = useState('Slam');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState('');
  const [achievementsRaw, setAchievementsRaw] = useState('');
  const [privacyProfile, setPrivacyProfile] = useState<'public' | 'members'>('public');
  const [isArtist, setIsArtist] = useState(false);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resettingCache, setResettingCache] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [linkingPassword, setLinkingPassword] = useState(false);
  const [sendingResetLink, setSendingResetLink] = useState(false);
  const [passwordLinkedLocal, setPasswordLinkedLocal] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setUsername(profile.username || '');
      setDepartment(profile.department || 'Slam & Poetry');
      setDiscipline(profile.discipline || 'Slam');
      setBio(profile.bio || '');
      setPhotoUrl(profile.photoUrl || '');
      setCoverPhotoUrl(profile.coverPhotoUrl || '');
      setAchievementsRaw((profile.achievements || []).join('\n'));
      setPrivacyProfile(profile.privacyProfile || 'public');
      setIsArtist(Boolean(profile.isArtist));
    }
    if (privateContact) {
      setPhone(privateContact.phone || '');
      setAddress(privateContact.address || '');
    }
  }, [profile, privateContact]);

  if (!user) {
    return (
      <div className="py-16 text-center max-w-md mx-auto space-y-4">
        <img
          src={branding.logoUrl || BRAND_ASSETS.logo}
          alt={branding.orgName}
          className="w-16 h-16 mx-auto rounded-xl object-cover"
        />
        <h2 className="font-display text-xl font-semibold">Profile & Settings</h2>
        <p className="text-sm text-neutral-500">
          Sign in or create an account to manage your artistic profile, digital membership card, and preferences.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="px-5 py-2.5 rounded-lg text-sm font-medium bg-[#C92335] text-white"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => openAuthModal('register')}
            className="px-5 py-2.5 rounded-lg text-sm font-medium border border-neutral-300 dark:border-neutral-700"
          >
            Create Account
          </button>
        </div>
      </div>
    );
  }

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageFile(
        file,
        target === 'cover' ? 1080 : 480,
        target === 'cover' ? 160000 : 120000
      );
      const patch = target === 'cover' ? { coverPhotoUrl: compressed } : { photoUrl: compressed };
      if (target === 'cover') setCoverPhotoUrl(compressed);
      else setPhotoUrl(compressed);
      patchProfileLocal(patch);
      await updateDoc(doc(db, 'members', user.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      markFirestoreHealthy();
      toast(
        target === 'cover'
          ? isFr
            ? 'Photo de couverture enregistrée automatiquement !'
            : 'Cover photo saved automatically!'
          : isFr
            ? 'Photo de profil enregistrée automatiquement !'
            : 'Profile photo saved automatically!',
        'success'
      );
    } catch (err) {
      if (isQuotaExceededError(err)) {
        markQuotaExceeded();
        toast(
          isFr
            ? 'Base momentanément limitée — réessayez dans un instant.'
            : 'Database temporarily throttled — retry shortly.',
          'error'
        );
      } else {
        toast(err instanceof Error ? err.message : 'Unable to save image', 'error');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = async (target: 'avatar' | 'cover') => {
    const nextVal = target === 'cover' ? '' : BRAND_ASSETS.logo;
    const patch = target === 'cover' ? { coverPhotoUrl: nextVal } : { photoUrl: nextVal };
    if (target === 'cover') setCoverPhotoUrl(nextVal);
    else setPhotoUrl(nextVal);
    patchProfileLocal(patch);
    try {
      await updateDoc(doc(db, 'members', user.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      markFirestoreHealthy();
      toast(
        target === 'cover'
          ? isFr
            ? 'Photo de couverture retirée'
            : 'Cover photo removed'
          : isFr
            ? 'Photo de profil réinitialisée'
            : 'Profile photo reset',
        'success'
      );
    } catch (err) {
      if (isQuotaExceededError(err)) markQuotaExceeded();
      toast(isFr ? 'Échec de mise à jour' : 'Could not update photo', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanUsername = username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, '')
        .slice(0, 32);
      const achievements = achievementsRaw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 16);

      const memberPatch = {
        displayName: displayName.trim().slice(0, 100),
        username: cleanUsername,
        department,
        discipline,
        bio: bio.trim().slice(0, 600),
        photoUrl: photoUrl || profile?.photoUrl || BRAND_ASSETS.logo,
        coverPhotoUrl: coverPhotoUrl || '',
        achievements,
        privacyProfile,
        isArtist,
      };
      patchProfileLocal(memberPatch);
      await updateDoc(doc(db, 'members', user.uid), {
        ...memberPatch,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'members', user.uid, 'private', 'contact'), {
        uid: user.uid,
        email: user.email || '',
        phone: phone.trim().slice(0, 40),
        address: address.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      markFirestoreHealthy();
      await refreshProfile();
      toast(isFr ? 'Profil et paramètres enregistrés' : 'Profile & contact settings saved', 'success');
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        toast(
          isFr
            ? 'Base momentanément limitée. Réessayez dans un instant.'
            : 'Database temporarily throttled. Retry shortly.',
          'info'
        );
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `members/${user.uid}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const duplicateDraftsCount = (() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const d of drafts) {
      const k = `${d.category}::${(d.content || '').trim().toLowerCase()}`;
      if (seen.has(k)) dups += 1;
      else seen.add(k);
    }
    return dups;
  })();

  const handleExportProfileJson = () => {
    try {
      const cachedPosts = (readCacheStale<PostItem[]>('community_posts_v1') || []).filter(
        (p) => p.authorUid === user.uid
      );
      const payload = {
        exportedAt: new Date().toISOString(),
        profile: {
          uid: user.uid,
          email: user.email || '',
          displayName,
          username,
          department,
          discipline,
          bio,
          achievements: achievementsRaw
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
          privacyProfile,
          isArtist,
          memberCode: profile?.memberCode || '',
          phone,
          address,
        },
        cachedPostsCount: cachedPosts.length,
        offlineDrafts: drafts,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `umurundi-profile-${profile?.memberCode || user.uid.slice(0, 6)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(isFr ? 'Profil exporté en JSON' : 'Profile exported as JSON', 'success');
    } catch {
      toast(isFr ? 'Échec de l’export' : 'Export failed', 'error');
    }
  };

  const handleClearLocalCache = async () => {
    setResettingCache(true);
    const result = await resetCacheAndSyncFirebase({
      hasUser: Boolean(user),
      isAdmin,
    });
    setResettingCache(false);
    if (result.status === 'synced') {
      toast(
        isFr
          ? 'Cache réinitialisé et synchronisé avec Firebase !'
          : 'Cache reset and synced with Firebase!',
        'success'
      );
    } else if (result.status === 'offline') {
      toast(
        isFr
          ? 'Hors ligne — données locales conservées en sécurité.'
          : 'Offline — local storage preserved safely.',
        'info'
      );
    } else {
      toast(
        isFr
          ? 'Synchronisation indisponible — cache hors ligne restauré.'
          : 'Sync unavailable — offline cache restored.',
        'info'
      );
    }
  };

  const handleResetForm = () => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setUsername(profile.username || '');
      setDepartment(profile.department || 'Slam & Poetry');
      setDiscipline(profile.discipline || 'Slam');
      setBio(profile.bio || '');
      setPhotoUrl(profile.photoUrl || '');
      setCoverPhotoUrl(profile.coverPhotoUrl || '');
      setAchievementsRaw((profile.achievements || []).join('\n'));
      setPrivacyProfile(profile.privacyProfile || 'public');
      setIsArtist(Boolean(profile.isArtist));
    }
    if (privateContact) {
      setPhone(privateContact.phone || '');
      setAddress(privateContact.address || '');
    }
    toast(isFr ? 'Modifications annulées' : 'Unsaved changes reset', 'info');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Live Social Profile Preview with Tabs (Publications / Media / Achievements) */}
      {profile && <UserProfile member={profile} />}

      <div className="grid lg:grid-cols-12 gap-5 lg:gap-6">
        {/* Left: Digital Membership Card & App Preferences */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <div className="rounded-xl bg-[#080909] text-white p-4 sm:p-5 border border-[#2A2D32] space-y-4 overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={branding.logoUrl || BRAND_ASSETS.logo}
                  alt={branding.orgName}
                  className="w-9 h-9 rounded-md object-cover"
                />
                <div>
                  <p className="font-display text-sm font-bold">{branding.orgName}</p>
                  <p className="text-[11px] text-neutral-400">Digital Membership Card</p>
                </div>
              </div>
              <span className="font-mono text-xs text-[#44B878] tabular-nums">
                {profile?.memberCode || 'PENDING'}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <MediaImage
                src={profile?.photoUrl || BRAND_ASSETS.logo}
                alt={profile?.displayName || 'User'}
                className="w-16 h-16 rounded-lg object-cover border border-white/15 shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold truncate">
                  {profile?.displayName || user.displayName}
                </p>
                <p className="text-xs text-neutral-300">
                  {profile?.discipline} · {profile?.department}
                </p>
                <p className="text-xs text-neutral-400 mt-0.5 truncate">
                  {userRoles.map((r) => getRoleDisplayName(r, roles)).join(', ')} ·{' '}
                  <span className="capitalize">{profile?.status || 'pending'}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center justify-between gap-3 pt-3 border-t border-white/10">
              <div className="text-[11px] text-neutral-400 space-y-0.5 min-w-0 pr-2">
                <p>Joined: {profile?.joinedDate || '2026'}</p>
                <a
                  href={buildGoogleMapsUrl(privateContact?.address || 'Ngozi, Burundi')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-neutral-300 hover:text-white hover:underline"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{privateContact?.address || 'Ngozi, Burundi'}</span>
                </a>
              </div>
              <div className="p-2 bg-white rounded-md shrink-0">
                <QRCodeSVG
                  value={buildMemberDirectUrl(user.uid, profile?.memberCode)}
                  size={72}
                />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-white/10">
              <span className="text-[10px] font-mono text-neutral-400 truncate flex-1 select-all">
                {buildMemberDirectUrl(user.uid, profile?.memberCode)}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(buildMemberDirectUrl(user.uid, profile?.memberCode));
                    toast('Direct member card link copied', 'success');
                  } catch {
                    toast('Could not copy link', 'error');
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-medium text-white shrink-0"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
              <a
                href={buildMemberDirectUrl(user.uid, profile?.memberCode)}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-white shrink-0"
                title="Open direct link"
              >
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Language & Theme */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">App Preferences</h2>
            <div className="flex items-center justify-between">
              <span className="text-sm text-neutral-600 dark:text-neutral-300">Theme</span>
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-neutral-600 dark:text-neutral-300">Language</span>
              <div className="flex items-center gap-1 bg-neutral-100 dark:bg-[#191B1E] rounded-md p-0.5">
                {([
                  { id: 'en', label: 'EN' },
                  { id: 'fr', label: 'FR' },
                  { id: 'rn', label: 'RN' },
                ] as const).map((lng) => (
                  <button
                    key={lng.id}
                    type="button"
                    onClick={() => changeLanguage(lng.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded ${
                      language === lng.id
                        ? 'bg-white dark:bg-[#2A2D32] text-neutral-900 dark:text-white'
                        : 'text-neutral-500'
                    }`}
                  >
                    {lng.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-100 dark:border-[#1E2125]">
              <div className="flex items-center gap-2 min-w-0">
                {pushEnabled ? (
                  <BellRing className="w-4 h-4 text-[#168447] shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 text-neutral-400 shrink-0" />
                )}
                <span className="text-sm text-neutral-600 dark:text-neutral-300 truncate">
                  {isFr ? 'Notifications externes' : 'External Notifications'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pushPermission === 'unsupported' ? (
                  <span className="text-[11px] text-neutral-400">
                    {isFr ? 'In-app seul' : 'In-app'}
                  </span>
                ) : pushPermission === 'denied' ? (
                  <span className="text-[11px] text-[#C92335]">
                    {isFr ? 'Bloqué' : 'Blocked'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      pushEnabled ? disablePushNotifications() : void enablePushNotifications()
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      pushEnabled
                        ? 'border-[#168447]/40 bg-[#168447]/10 text-[#168447] dark:text-[#44B878]'
                        : 'border-[#25D366]/60 bg-[#25D366]/10 text-[#168447] dark:text-[#25D366]'
                    }`}
                  >
                    {pushEnabled
                      ? isFr
                        ? 'Auto · Actives'
                        : 'Auto · ON'
                      : isFr
                        ? 'Autoriser'
                        : 'Authorize'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void sendTestPushNotification()}
                  title={isFr ? 'Tester son & notification photo' : 'Test sound & photo alert'}
                  className="p-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#191B1E]"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {pushSoundEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#25D366] shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-neutral-400 shrink-0" />
                  )}
                  <span className="text-sm text-neutral-600 dark:text-neutral-300 truncate">
                    {isFr ? 'Son notification' : 'Notification Sound'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={togglePushSound}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    pushSoundEnabled
                      ? 'border-[#25D366]/50 bg-[#25D366]/10 text-[#168447] dark:text-[#25D366]'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-500'
                  }`}
                >
                  {pushSoundEnabled ? (isFr ? 'Activé' : 'ON') : isFr ? 'Muet' : 'OFF'}
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-neutral-500 shrink-0">
                  {isFr ? 'Volume' : 'Volume'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(pushVolume * 100)}
                  onChange={(e) => setPushVolumeValue(Number(e.target.value) / 100)}
                  aria-label="Notification alert volume"
                  className="flex-1 accent-[#25D366] h-1.5 cursor-pointer"
                />
                <span className="font-mono text-xs text-neutral-500 w-9 text-right tabular-nums">
                  {Math.round(pushVolume * 100)}%
                </span>
              </div>
              <NotificationSoundPicker />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-neutral-100 dark:border-[#1E2125]">
              <button
                type="button"
                onClick={handleExportProfileJson}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#191B1E]"
              >
                <Download className="w-3.5 h-3.5" />
                {isFr ? 'Exporter JSON' : 'Export JSON'}
              </button>
              <button
                type="button"
                disabled={resettingCache}
                onClick={() => void handleClearLocalCache()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#191B1E] disabled:opacity-50"
              >
                <Database className={`w-3.5 h-3.5 ${resettingCache ? 'animate-spin' : ''}`} />
                {resettingCache
                  ? isFr
                    ? 'Sync...'
                    : 'Syncing...'
                  : isFr
                    ? 'Réinitialiser & Sync'
                    : 'Reset & Sync'}
              </button>
            </div>
            <div className="flex justify-end">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-[#C92335] border border-[#C92335]/30 hover:bg-[#C92335]/10"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>

          {/* Access Roles Summary */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">My Access & Roles</h2>
              <span className="font-mono text-xs text-[#168447] dark:text-[#44B878] tabular-nums">
                {effectivePermissions.size} perms
              </span>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              Assigned roles: <strong>{userRoles.map((r) => getRoleDisplayName(r, roles)).join(', ')}</strong>
            </p>
            {isSuspended ? (
              <p className="text-xs text-[#C92335]">
                Your account is currently suspended. All active permissions are paused until reactivated by administration.
              </p>
            ) : (
              <div className="max-h-28 overflow-y-auto grid grid-cols-1 gap-1 text-[11px] text-neutral-500 pt-1">
                {Array.from(effectivePermissions)
                  .sort()
                  .map((slug) => (
                    <span key={slug} className="truncate">
                      · {PERMISSION_CATALOG.find((p) => p.slug === slug)?.name || slug}
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Security: Set a personal password for Google accounts */}
          <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#C92335]" />
              <h2 className="font-display text-base font-semibold">
                {isFr ? 'Sécurité & Mot de passe' : 'Security & Password'}
              </h2>
            </div>
            {(() => {
              const hasPasswordProvider =
                passwordLinkedLocal ||
                user.providerData.some((p) => p.providerId === 'password');
              const isGoogleAccount = user.providerData.some(
                (p) => p.providerId === 'google.com'
              );
              const handleLinkPassword = async (e: React.FormEvent) => {
                e.preventDefault();
                if (!user.email) {
                  toast(
                    isFr
                      ? 'Aucune adresse e-mail associée à ce compte.'
                      : 'No email address is linked to this account.',
                    'error'
                  );
                  return;
                }
                if (newPassword.length < 6) {
                  toast(
                    isFr
                      ? 'Le mot de passe doit contenir au moins 6 caractères.'
                      : 'Password must be at least 6 characters long.',
                    'error'
                  );
                  return;
                }
                if (newPassword !== confirmPassword) {
                  toast(
                    isFr
                      ? 'Les deux mots de passe ne correspondent pas.'
                      : 'Passwords do not match.',
                    'error'
                  );
                  return;
                }
                setLinkingPassword(true);
                try {
                  const credential = EmailAuthProvider.credential(user.email, newPassword);
                  await linkWithCredential(user, credential);
                  setPasswordLinkedLocal(true);
                  setNewPassword('');
                  setConfirmPassword('');
                  toast(
                    isFr
                      ? 'Mot de passe ajouté ! Vous pouvez maintenant vous connecter par e-mail et mot de passe.'
                      : 'Password added! You can now sign in with your email and password.',
                    'success'
                  );
                } catch (err) {
                  const msg = err instanceof Error ? err.message : '';
                  if (msg.includes('provider-already-linked')) {
                    setPasswordLinkedLocal(true);
                    toast(
                      isFr
                        ? 'Un mot de passe est déjà associé à ce compte. Utilisez le lien de réinitialisation pour le modifier.'
                        : 'A password is already linked. Use the reset link below to change it.',
                      'info'
                    );
                  } else if (msg.includes('requires-recent-login')) {
                    toast(
                      isFr
                        ? 'Par sécurité, reconnectez-vous avec Google ou utilisez « Envoyer un lien par e-mail ».'
                        : 'For security, sign in again with Google or use “Send reset link by email”.',
                      'info'
                    );
                  } else if (msg.includes('weak-password')) {
                    toast(
                      isFr
                        ? 'Mot de passe trop faible (minimum 6 caractères).'
                        : 'Password is too weak (minimum 6 characters).',
                      'error'
                    );
                  } else {
                    toast(
                      isFr
                        ? 'Impossible d’ajouter le mot de passe pour le moment.'
                        : 'Could not add password right now.',
                      'error'
                    );
                  }
                } finally {
                  setLinkingPassword(false);
                }
              };

              const handleSendResetLink = async () => {
                if (!user.email) return;
                setSendingResetLink(true);
                try {
                  await resetPasswordEmail(user.email);
                } finally {
                  setSendingResetLink(false);
                }
              };

              if (hasPasswordProvider) {
                return (
                  <div className="space-y-3">
                    <p className="text-xs text-neutral-500">
                      {isFr
                        ? 'Un mot de passe personnel est déjà configuré pour votre compte. Pour des raisons de sécurité, aucun mot de passe par défaut n’est utilisé.'
                        : 'A personal password is already configured for your account. For security, no default password is used.'}
                    </p>
                    <button
                      type="button"
                      disabled={sendingResetLink || !user.email}
                      onClick={() => void handleSendResetLink()}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#191B1E] disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {sendingResetLink
                        ? isFr
                          ? 'Envoi...'
                          : 'Sending...'
                        : isFr
                          ? 'Envoyer un lien de modification par e-mail'
                          : 'Send password reset link by email'}
                    </button>
                  </div>
                );
              }

              return (
                <form onSubmit={(e) => void handleLinkPassword(e)} className="space-y-3">
                  <p className="text-xs text-neutral-500 leading-relaxed">
                    {isGoogleAccount
                      ? isFr
                        ? 'Vous êtes connecté avec Google. Pour des raisons de sécurité, aucun mot de passe par défaut n’est appliqué : choisissez votre propre mot de passe ci-dessous pour pouvoir aussi vous connecter par e-mail.'
                        : 'You are signed in with Google. For security, no default password is used — choose your own password below to also sign in with email.'
                      : isFr
                        ? 'Définissez un mot de passe personnel (minimum 6 caractères) pour sécuriser votre connexion par e-mail.'
                        : 'Set a personal password (at least 6 characters) to enable email sign-in.'}
                  </p>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={isFr ? 'Nouveau mot de passe (min 6 car.)' : 'New password (min 6 chars)'}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={isFr ? 'Confirmer le mot de passe' : 'Confirm password'}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={linkingPassword}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {linkingPassword
                      ? isFr
                        ? 'Enregistrement...'
                        : 'Saving...'
                      : isFr
                        ? 'Ajouter mon mot de passe'
                        : 'Add My Password'}
                  </button>
                  <button
                    type="button"
                    disabled={sendingResetLink || !user.email}
                    onClick={() => void handleSendResetLink()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#191B1E] disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {sendingResetLink
                      ? isFr
                        ? 'Envoi...'
                        : 'Sending...'
                      : isFr
                        ? 'Ou recevoir un lien par e-mail'
                        : 'Or receive a link by email'}
                  </button>
                </form>
              );
            })()}
          </div>

          {/* Offline Drafts Queue CRUD */}
          {drafts.length > 0 && (
            <div className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-display text-base font-semibold">
                  {isFr ? `Brouillons hors ligne (${drafts.length})` : `Offline Drafts (${drafts.length})`}
                </h2>
                <div className="flex items-center gap-2">
                  {duplicateDraftsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => removeDuplicateDrafts()}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      <Layers className="w-3 h-3" />
                      {isFr
                        ? `Retirer doublons (${duplicateDraftsCount})`
                        : `Deduplicate (${duplicateDraftsCount})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearAllDrafts}
                    className="text-[11px] font-medium text-[#C92335] hover:underline"
                  >
                    {isFr ? 'Tout vider' : 'Clear all'}
                  </button>
                </div>
              </div>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {drafts.map((d) => (
                  <div key={d.localId} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{d.content}</p>
                      <p className="text-[11px] text-neutral-500">
                        {d.category} · {d.syncState === 'failed' ? (isFr ? 'Échec sync' : 'Sync failed') : (isFr ? 'En attente' : 'Pending sync')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openComposer({ initialDraft: d })}
                        title={isFr ? 'Modifier / Publier' : 'Edit & Publish'}
                        className="p-1 text-neutral-400 hover:text-[#168447]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeOfflineDraft(d.localId)}
                        title={isFr ? 'Supprimer brouillon' : 'Delete draft'}
                        className="p-1 text-neutral-400 hover:text-[#C92335]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Edit Profile & Privacy Settings */}
        <form
          onSubmit={(e) => void handleSave(e)}
          className="lg:col-span-7 min-w-0 bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-4 sm:p-6 space-y-5 h-fit"
        >
          <div>
            <h2 className="font-display text-lg font-semibold">Edit Profile & Privacy</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Update your public artistic identity, photos, achievements, and private contact record.
            </p>
          </div>

          {/* Photo Uploads */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-[#17191C] border border-neutral-200 dark:border-[#24272B]">
              <MediaImage
                src={photoUrl || profile?.photoUrl || BRAND_ASSETS.logo}
                alt="Profile"
                className="w-12 h-12 rounded-full object-cover shrink-0"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <input ref={avatarRef} type="file" accept="image/*" onChange={(e) => void handleUploadImage(e, 'avatar')} className="hidden" />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => avatarRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#168447] hover:underline"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {isFr ? 'Photo profil' : 'Profile Photo'}
                </button>
                {photoUrl && photoUrl !== BRAND_ASSETS.logo && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePhoto('avatar')}
                    title={isFr ? 'Réinitialiser photo' : 'Reset photo'}
                    className="inline-flex items-center gap-0.5 text-[11px] text-neutral-400 hover:text-[#C92335]"
                  >
                    <X className="w-3 h-3" />
                    {isFr ? 'Retirer' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-[#17191C] border border-neutral-200 dark:border-[#24272B]">
              <MediaImage
                src={coverPhotoUrl || profile?.coverPhotoUrl || BRAND_ASSETS.heroStage}
                alt="Cover"
                className="w-16 h-12 rounded-md object-cover shrink-0"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <input ref={coverRef} type="file" accept="image/*" onChange={(e) => void handleUploadImage(e, 'cover')} className="hidden" />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => coverRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#168447] hover:underline"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {isFr ? 'Couverture' : 'Cover Photo'}
                </button>
                {coverPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePhoto('cover')}
                    title={isFr ? 'Retirer couverture' : 'Remove cover'}
                    className="inline-flex items-center gap-0.5 text-[11px] text-neutral-400 hover:text-[#C92335]"
                  >
                    <X className="w-3 h-3" />
                    {isFr ? 'Retirer' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. jean_slam"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
                >
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Artistic Discipline</label>
                <select
                  value={discipline}
                  onChange={(e) => setDiscipline(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
                >
                  {DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Artistic Biography</label>
              <textarea
                rows={3}
                maxLength={600}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">
                Achievements & Performances (one per line)
              </label>
              <textarea
                rows={3}
                value={achievementsRaw}
                onChange={(e) => setAchievementsRaw(e.target.value)}
                placeholder={'2026 National Slam Finalist\nBujumbura Cultural Festival Lead Performer'}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Profile Visibility</label>
                <select
                  value={privacyProfile}
                  onChange={(e) => setPrivacyProfile(e.target.value as 'public' | 'members')}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                >
                  <option value="public">Public Showcase</option>
                  <option value="members">Approved Members Only</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer pt-5">
                <input
                  type="checkbox"
                  checked={isArtist}
                  onChange={(e) => setIsArtist(e.target.checked)}
                  className="accent-[#C92335] w-4 h-4"
                />
                List in Artists & Talents
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-[#222427] space-y-4">
            <h3 className="text-sm font-semibold">Private Contact Information</h3>
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Email</label>
              <input
                type="text"
                disabled
                value={user.email || ''}
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#151719] px-3 py-2 text-sm text-neutral-500"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+257 ..."
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Location / Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ngozi, Burundi"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleResetForm}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#191B1E]"
            >
              <RotateCcw className="w-4 h-4" />
              {isFr ? 'Annuler' : 'Reset'}
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-6 py-2.5 rounded-lg text-sm font-medium bg-[#168447] hover:bg-[#176B42] text-white disabled:opacity-50"
            >
              {saving
                ? isFr
                  ? 'Enregistrement...'
                  : 'Saving...'
                : isFr
                  ? 'Enregistrer'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
