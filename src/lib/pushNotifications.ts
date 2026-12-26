import { BRAND_ASSETS } from './assets';
import { readCacheStale } from './readCache';
import type { AppView, EventItem, MemberPublic, NotificationItem, PostItem } from './types';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const PUSH_PREF_KEY = 'umurundi_push_enabled_v1';
const PUSH_SOUND_KEY = 'umurundi_push_sound_v1';
const PUSH_VOLUME_KEY = 'umurundi_push_volume_v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getPushPermissionState(): PushPermissionState {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function isPushEnabledPreference(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(PUSH_PREF_KEY) === 'true';
}

export function setPushEnabledPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUSH_PREF_KEY, enabled ? 'true' : 'false');
}

export function isPushSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(PUSH_SOUND_KEY);
  return raw !== 'false';
}

export function setPushSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUSH_SOUND_KEY, enabled ? 'true' : 'false');
}

export function getPushVolume(): number {
  if (typeof window === 'undefined') return 0.7;
  const raw = window.localStorage.getItem(PUSH_VOLUME_KEY);
  if (raw === null) return 0.7;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0.7;
  return Math.max(0, Math.min(1, parsed));
}

export function setPushVolume(volume: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PUSH_VOLUME_KEY, clamped.toFixed(2));
  }
  return clamped;
}

/**
 * Plays a warm, crisp two-tone chime inspired by messaging apps (original synthesis),
 * generated locally with Web Audio API so it works offline with zero audio assets.
 */
export function playWhatsAppStyleChime(volumeOverride?: number): void {
  try {
    const vol =
      typeof volumeOverride === 'number'
        ? Math.max(0, Math.min(1, volumeOverride))
        : getPushVolume();
    if (vol <= 0.001) return;

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;

    // First soft pop-tone (B5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(987.77, now);
    gain1.gain.setValueAtTime(0.0001, now);
    gain1.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.24 * vol), now + 0.015);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.21);

    // Second warm harmonic lift (E6)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1318.51, now + 0.095);
    gain2.gain.setValueAtTime(0.0001, now + 0.095);
    gain2.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.19 * vol), now + 0.115);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.095);
    osc2.stop(now + 0.44);
  } catch {
    // Browser autoplay policy may block audio before user gesture
  }
}

export async function requestPushPermission(): Promise<PushPermissionState> {
  if (!isPushSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setPushEnabledPreference(true);
    } else {
      setPushEnabledPreference(false);
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export interface RichPushAlert {
  id: string;
  title: string;
  actorName: string;
  body: string;
  imageUrl?: string;
  targetView?: string;
  type?: NotificationItem['type'] | 'test';
  createdAtMs: number;
  durationMs?: number;
}

export interface TestNotificationScenario {
  id:
    | 'new_post'
    | 'new_announcement'
    | 'new_event'
    | 'new_comment'
    | 'new_follower'
    | 'membership_approved'
    | 'role_changed'
    | 'content_approved'
    | 'content_rejected'
    | 'new_message'
    | 'task_assigned'
    | 'emergency';
  type: NotificationItem['type'];
  label: { en: string; fr: string; rn: string };
  actorName: string;
  title: { en: string; fr: string; rn: string };
  body: { en: string; fr: string; rn: string };
  imageUrl: string;
  targetView: AppView;
}

export const TEST_NOTIFICATION_SCENARIOS: TestNotificationScenario[] = [
  {
    id: 'new_post',
    type: 'mention',
    label: { en: 'New Post', fr: 'Nouvelle publication', rn: 'Ubutumwa bushasha' },
    actorName: 'Aline Niyonzima',
    title: { en: 'New Community Post', fr: 'Nouvelle publication', rn: 'Ifoto nshasha' },
    body: {
      en: 'New photo shared from the Slam & Poetry night in Ngozi.',
      fr: 'Nouvelle photo partagée depuis la soirée Slam & Poésie à Ngozi.',
      rn: 'Ifoto nshasha yashizweko ivuye mu giteramo ca Slam i Ngozi.',
    },
    imageUrl: BRAND_ASSETS.slamPoetry,
    targetView: 'community',
  },
  {
    id: 'new_announcement',
    type: 'announcement',
    label: { en: 'New Announcement', fr: 'Annonce officielle', rn: 'Itangazo rishasha' },
    actorName: 'Communication Office',
    title: { en: 'Official Announcement', fr: 'Annonce officielle', rn: 'Itangazo ryemewe' },
    body: {
      en: 'Highlights and official schedule for our upcoming cultural showcase are now live.',
      fr: 'Le programme officiel de notre prochain spectacle culturel est disponible.',
      rn: 'Urutonde rwemewe rw’igiteramo c’imico rwashizweko.',
    },
    imageUrl: BRAND_ASSETS.heroStage,
    targetView: 'communications',
  },
  {
    id: 'new_event',
    type: 'event',
    label: { en: 'New Event', fr: 'Nouvel événement', rn: 'Igikorwa gishasha' },
    actorName: 'Eric Habimana',
    title: { en: 'Upcoming Rehearsal & Event', fr: 'Nouvel événement', rn: 'Igiteramo gishasha' },
    body: {
      en: 'Traditional dance rehearsal tomorrow at 4:00 PM on the main stage.',
      fr: 'Répétition générale de danse traditionnelle demain à 16h00 sur la grande scène.',
      rn: 'Imyimenyerezo y’intambo y’akaranga ejo isaha cumi (16h00) ku kibuga.',
    },
    imageUrl: BRAND_ASSETS.danceTroupe,
    targetView: 'activities',
  },
  {
    id: 'new_comment',
    type: 'comment',
    label: { en: 'New Comment', fr: 'Nouveau commentaire', rn: 'Iciyumviro gishasha' },
    actorName: 'Clarisse Irakoze',
    title: { en: 'New Comment on Your Post', fr: 'Nouveau commentaire', rn: 'Iciyumviro ku butumwa' },
    body: {
      en: 'Loved the studio cut — the percussion transition sounds incredible!',
      fr: 'Superbe prise au studio — la transition de percussions est incroyable !',
      rn: 'Amajwi mashasha yafashwe muri studio araryoshe cane!',
    },
    imageUrl: BRAND_ASSETS.musicStudio,
    targetView: 'community',
  },
  {
    id: 'new_follower',
    type: 'follow',
    label: { en: 'New Follower', fr: 'Nouvel abonné', rn: 'Uwagukurikiye' },
    actorName: 'Jean-Paul Bizimana',
    title: { en: 'New Follower', fr: 'Nouvel abonné', rn: 'Uwugukurikira mushasha' },
    body: {
      en: 'Jean-Paul Bizimana started following your artistic profile.',
      fr: 'Jean-Paul Bizimana s’est abonné à votre profil artistique.',
      rn: 'Jean-Paul Bizimana yatangiye kugukurikira.',
    },
    imageUrl: BRAND_ASSETS.artGallery,
    targetView: 'profile',
  },
  {
    id: 'membership_approved',
    type: 'membership',
    label: { en: 'Membership Approved', fr: 'Adhésion approuvée', rn: 'Kwinjira kwemewe' },
    actorName: 'Secretary General',
    title: { en: 'Membership Approved', fr: 'Adhésion approuvée !', rn: 'Kwinjira kwemewe!' },
    body: {
      en: 'Congratulations! Your official UMURUNDI ART TEAM membership is now active.',
      fr: 'Félicitations ! Votre adhésion officielle est maintenant active.',
      rn: 'Tukwishimiye! Ubu uri umunyamuryango wemewe wa UMURUNDI ART TEAM.',
    },
    imageUrl: BRAND_ASSETS.heroStage,
    targetView: 'profile',
  },
  {
    id: 'role_changed',
    type: 'role_change',
    label: { en: 'Role Changed', fr: 'Rôle modifié', rn: 'Uruhara rwahinduwe' },
    actorName: 'Super Administrator',
    title: { en: 'Account Role Updated', fr: 'Rôle du compte mis à jour', rn: 'Uruhara rwahinduwe' },
    body: {
      en: 'Your access role has been updated by leadership. Check your new workspace.',
      fr: 'Votre rôle a été mis à jour par la direction. Découvrez vos nouveaux accès.',
      rn: 'Uruhara rwawe rwahinduwe n’ubuyobozi. Raba ibishasha ushobora gukora.',
    },
    imageUrl: BRAND_ASSETS.logo,
    targetView: 'dashboard',
  },
  {
    id: 'content_approved',
    type: 'content_approved',
    label: { en: 'Content Approved', fr: 'Contenu approuvé', rn: 'Ivyo warungitse vyemewe' },
    actorName: 'Moderation Team',
    title: { en: 'Submission Approved', fr: 'Publication approuvée', rn: 'Ubutumwa bwemewe' },
    body: {
      en: 'Your submitted artwork and story are now published in the main feed.',
      fr: 'Votre création soumise est maintenant publiée dans le fil principal.',
      rn: 'Igikorwa warungitse ubu kiraboneka ku rubuga nyamukuru.',
    },
    imageUrl: BRAND_ASSETS.artGallery,
    targetView: 'community',
  },
  {
    id: 'content_rejected',
    type: 'content_rejected',
    label: { en: 'Content Rejected', fr: 'Contenu refusé', rn: 'Ivyo warungitse vyasubijwe' },
    actorName: 'Moderation Team',
    title: { en: 'Submission Needs Revision', fr: 'Contenu à réviser', rn: 'Subira ubirabe' },
    body: {
      en: 'Your recent draft was declined. Add a clear photo or update details before resubmitting.',
      fr: 'Votre soumission a été refusée. Ajoutez une photo claire avant de renvoyer.',
      rn: 'Ubutumwa bwawe bwasubijwe. Wongeremwo ifoto nziza imbere yo gusubira.',
    },
    imageUrl: BRAND_ASSETS.slamPoetry,
    targetView: 'profile',
  },
  {
    id: 'new_message',
    type: 'reply',
    label: { en: 'New Private Message', fr: 'Nouveau message privé', rn: 'Ubutumwa bwihariye' },
    actorName: 'Artistic Director',
    title: { en: 'New Private Message', fr: 'Nouveau message privé', rn: 'Ubutumwa bushasha' },
    body: {
      en: 'Can you confirm your soundcheck slot for Friday evening?',
      fr: 'Pouvez-vous confirmer votre horaire de balance vendredi soir ?',
      rn: 'Wokwemeza isaha y’imyimenyerezo yawe ku wa gatanu ku mugoroba?',
    },
    imageUrl: BRAND_ASSETS.musicStudio,
    targetView: 'messages',
  },
  {
    id: 'task_assigned',
    type: 'task_assigned',
    label: { en: 'Task Assigned', fr: 'Tâche assignée', rn: 'Igikorwa wahawe' },
    actorName: 'Event Manager',
    title: { en: 'New Task Assigned', fr: 'Nouvelle tâche assignée', rn: 'Igikorwa gishasha' },
    body: {
      en: 'Stage lighting checklist assigned to you — due before Friday 2:00 PM.',
      fr: 'Vérification éclairage scène assignée — échéance vendredi 14h00.',
      rn: 'Urutonde rwo kugenzura amatara ya scene rwaguhawemwo uruhara.',
    },
    imageUrl: BRAND_ASSETS.danceTroupe,
    targetView: 'tasks',
  },
  {
    id: 'emergency',
    type: 'emergency',
    label: { en: 'Emergency Alert', fr: 'Alerte urgente', rn: 'Imburizi yihutirwa' },
    actorName: 'Presidency',
    title: { en: 'URGENT: Venue Update', fr: 'URGENT : Changement de salle', rn: 'VYIHUTIRWA: Ihinduka ry’ikibanza' },
    body: {
      en: 'Tonight’s performance moved indoors to the main cultural hall due to rain.',
      fr: 'Le spectacle de ce soir est déplacé à la grande salle culturelle (pluie).',
      rn: 'Igiteramo c’uno musi cimuriwe mu nzu nini y’imico kubera imvura.',
    },
    imageUrl: BRAND_ASSETS.heroStage,
    targetView: 'communications',
  },
];

export function buildTestAlertPayload(
  scenario: TestNotificationScenario,
  lang: string,
  orgName: string
): Omit<RichPushAlert, 'id' | 'createdAtMs'> {
  const key: 'en' | 'fr' | 'rn' = lang === 'fr' ? 'fr' : lang === 'rn' ? 'rn' : 'en';
  return {
    title: `${scenario.title[key]} · ${orgName}`,
    actorName: scenario.actorName,
    body: scenario.body[key],
    imageUrl: scenario.imageUrl,
    targetView: scenario.targetView,
    type: scenario.type,
    durationMs: scenario.id === 'emergency' ? 9000 : 6500,
  };
}

/**
 * Resolves a real content photo thumbnail from local caches (matching author, snippet,
 * or event) with rich domain artwork fallbacks when no specific media photo is cached.
 */
export function resolveNotificationMedia(
  notif: Pick<NotificationItem, 'actorName' | 'body' | 'title' | 'type' | 'targetView'>,
  fallbackLogoUrl?: string
): string {
  const actorLower = (notif.actorName || '').trim().toLowerCase();
  const bodySnippet = (notif.body || '').trim().toLowerCase().slice(0, 28);

  const cachedPosts = readCacheStale<PostItem[]>('community_posts_v1') || [];
  if (cachedPosts.length > 0) {
    const match = cachedPosts.find((p) => {
      const hasImg = Boolean(p.imageUrl || p.mediaUrls?.[0]);
      if (!hasImg) return false;
      const pContent = (p.content || '').toLowerCase();
      const pAuthor = (p.authorName || '').toLowerCase();
      return (
        (bodySnippet.length > 6 && pContent.includes(bodySnippet)) ||
        (actorLower.length > 2 && pAuthor.includes(actorLower))
      );
    });
    if (match) return match.imageUrl || match.mediaUrls?.[0] || fallbackLogoUrl || BRAND_ASSETS.logo;
  }

  const cachedSidebar = readCacheStale<{
    events?: EventItem[];
    members?: MemberPublic[];
  }>('community_sidebar_v1');

  if (notif.type === 'event' && cachedSidebar?.events?.length) {
    const ev = cachedSidebar.events.find(
      (e) =>
        e.coverUrl &&
        ((bodySnippet.length > 4 && e.title.toLowerCase().includes(bodySnippet)) || true)
    );
    if (ev?.coverUrl) return ev.coverUrl;
  }

  if (actorLower && cachedSidebar?.members?.length) {
    const member = cachedSidebar.members.find(
      (m) => m.photoUrl && m.displayName.toLowerCase().includes(actorLower)
    );
    if (member?.photoUrl) return member.photoUrl;
  }

  switch (notif.type) {
    case 'event':
      return BRAND_ASSETS.heroStage;
    case 'like':
    case 'comment':
    case 'reply':
    case 'mention':
      return cachedPosts.find((p) => p.imageUrl)?.imageUrl || BRAND_ASSETS.slamPoetry;
    case 'follow':
      return BRAND_ASSETS.danceTroupe;
    case 'announcement':
    case 'emergency':
      return BRAND_ASSETS.heroStage;
    case 'task_assigned':
      return BRAND_ASSETS.danceTroupe;
    case 'content_approved':
      return BRAND_ASSETS.artGallery;
    case 'content_rejected':
      return BRAND_ASSETS.slamPoetry;
    default:
      return fallbackLogoUrl || BRAND_ASSETS.logo;
  }
}

export interface NativeNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  targetView?: string;
  icon?: string;
  image?: string;
  silent?: boolean;
}

export interface NativeNotificationResult {
  ok: boolean;
  via?: 'sw' | 'window';
  reason?: 'unsupported' | 'denied' | 'default' | 'blocked_or_failed';
}

function toAbsoluteAssetUrl(url?: string): string | undefined {
  if (!url || typeof window === 'undefined') return undefined;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  if (url.startsWith('/')) {
    return `${window.location.origin}${url}`;
  }
  return undefined;
}

export async function showNativeNotification(
  payload: NativeNotificationPayload
): Promise<boolean> {
  const res = await showExternalNotificationDetailed(payload);
  return res.ok;
}

export async function showExternalNotificationDetailed(
  payload: NativeNotificationPayload
): Promise<NativeNotificationResult> {
  if (!isPushSupported()) return { ok: false, reason: 'unsupported' };
  if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };
  if (Notification.permission !== 'granted') return { ok: false, reason: 'default' };

  const icon = toAbsoluteAssetUrl(payload.icon) || `${window.location.origin}/pwa-192x192.png`;
  const image = toAbsoluteAssetUrl(payload.image);
  const badge = `${window.location.origin}/pwa-192x192.png`;
  const targetUrl = payload.targetView
    ? `${window.location.origin}/?view=${encodeURIComponent(payload.targetView)}`
    : window.location.origin;

  const options = {
    body: payload.body.slice(0, 220),
    icon,
    badge,
    tag: payload.tag || `umurundi-${Date.now()}`,
    renotify: true,
    silent: payload.silent ?? false,
    vibrate: [120, 60, 120],
    ...(image && !image.startsWith('data:') ? { image } : {}),
    data: { url: targetUrl, targetView: payload.targetView || 'dashboard' },
  } as NotificationOptions;

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, options);
        return { ok: true, via: 'sw' };
      }
    }
  } catch {
    // Fallback to direct Window Notification API below
  }

  try {
    const notification = new Notification(payload.title, options);
    notification.onclick = () => {
      window.focus();
      if (payload.targetView) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('view', payload.targetView);
        window.history.replaceState({}, '', nextUrl.toString());
        window.dispatchEvent(
          new CustomEvent('umurundi:navigate', { detail: payload.targetView })
        );
      }
      notification.close();
    };
    return { ok: true, via: 'window' };
  } catch {
    return { ok: false, reason: 'blocked_or_failed' };
  }
}
