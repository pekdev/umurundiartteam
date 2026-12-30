import { BRAND_ASSETS } from './assets';
import { readCacheStale } from './readCache';
import type { AppView, EventItem, MemberPublic, NotificationItem, PostItem } from './types';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export type NotificationSoundId = 'chime' | 'marimba' | 'pulse' | 'soft_bell' | 'youtube';

export interface NotificationSoundPreset {
  id: NotificationSoundId;
  label: { en: string; fr: string; rn: string };
  description: { en: string; fr: string; rn: string };
}

export const NOTIFICATION_SOUND_PRESETS: NotificationSoundPreset[] = [
  {
    id: 'chime',
    label: { en: 'Classic Chime', fr: 'Carillon classique', rn: 'Inzogera isanzwe' },
    description: {
      en: 'Warm two-tone message chime (offline)',
      fr: 'Double carillon clair façon messagerie (hors ligne)',
      rn: 'Inzogera ibiri yoroshe (nta internet)',
    },
  },
  {
    id: 'marimba',
    label: { en: 'African Marimba', fr: 'Marimba africain', rn: 'Marimba y’Afurika' },
    description: {
      en: 'Bright wooden percussion motif (offline)',
      fr: 'Mélodie chaleureuse en bois (hors ligne)',
      rn: 'Umudiho w’ibiti urtyoshe (nta internet)',
    },
  },
  {
    id: 'pulse',
    label: { en: 'Modern Ping', fr: 'Ping moderne', rn: 'Ijwi rishasha' },
    description: {
      en: 'Crisp subtle alert tone (offline)',
      fr: 'Alerte courte et nette (hors ligne)',
      rn: 'Ijwi rigufi kandi ryiza (nta internet)',
    },
  },
  {
    id: 'soft_bell',
    label: { en: 'Soft Bell', fr: 'Cloche douce', rn: 'Inzogera ituje' },
    description: {
      en: 'Gentle ascending bell chord (offline)',
      fr: 'Accord doux ascendant (hors ligne)',
      rn: 'Ijwi ritujuje ry’inzogera (nta internet)',
    },
  },
  {
    id: 'youtube',
    label: { en: 'YouTube Song / Audio', fr: 'Chanson / Audio YouTube', rn: 'Indirimbo ya YouTube' },
    description: {
      en: 'Play a snippet from any YouTube link',
      fr: 'Jouer un extrait depuis un lien YouTube',
      rn: 'Vuza agace k’indirimbo yo kuri YouTube',
    },
  },
];

export const YOUTUBE_PLAY_EVENT = 'umurundi:play-youtube-sound';
export const YOUTUBE_STOP_EVENT = 'umurundi:stop-youtube-sound';

export interface YouTubeSoundEventDetail {
  videoId: string;
  volume: number;
  durationSec: number;
  url: string;
  isPreview?: boolean;
}

const PUSH_PREF_KEY = 'umurundi_push_enabled_v1';
const PUSH_SOUND_KEY = 'umurundi_push_sound_v1';
const PUSH_VOLUME_KEY = 'umurundi_push_volume_v1';
const PUSH_SOUND_ID_KEY = 'umurundi_push_sound_id_v1';
const PUSH_YT_URL_KEY = 'umurundi_push_yt_url_v1';
const PUSH_YT_DURATION_KEY = 'umurundi_push_yt_dur_v1';
const PUSH_AUTO_PROMPT_KEY = 'umurundi_push_auto_prompted_v1';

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

/**
 * Automatic by default: returns true unless the user explicitly paused notifications.
 */
export function isPushEnabledPreference(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(PUSH_PREF_KEY) !== 'false';
}

export function setPushEnabledPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUSH_PREF_KEY, enabled ? 'true' : 'false');
}

export function hasAutoRequestedPushThisSession(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(PUSH_AUTO_PROMPT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markAutoRequestedPushThisSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PUSH_AUTO_PROMPT_KEY, 'true');
  } catch {
    // ignore storage quota/privacy errors
  }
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

export function getNotificationSoundId(): NotificationSoundId {
  if (typeof window === 'undefined') return 'chime';
  const raw = window.localStorage.getItem(PUSH_SOUND_ID_KEY);
  if (
    raw === 'chime' ||
    raw === 'marimba' ||
    raw === 'pulse' ||
    raw === 'soft_bell' ||
    raw === 'youtube'
  ) {
    return raw;
  }
  return 'chime';
}

export function setNotificationSoundId(soundId: NotificationSoundId): NotificationSoundId {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PUSH_SOUND_ID_KEY, soundId);
  }
  return soundId;
}

export function getNotificationYoutubeUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(PUSH_YT_URL_KEY) || '';
}

export function setNotificationYoutubeUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (typeof window !== 'undefined') {
    if (trimmed) {
      window.localStorage.setItem(PUSH_YT_URL_KEY, trimmed);
    } else {
      window.localStorage.removeItem(PUSH_YT_URL_KEY);
    }
  }
  return trimmed;
}

export function getNotificationYoutubeDurationSec(): number {
  if (typeof window === 'undefined') return 8;
  const raw = Number(window.localStorage.getItem(PUSH_YT_DURATION_KEY) || 8);
  if (!Number.isFinite(raw)) return 8;
  return Math.max(3, Math.min(20, Math.round(raw)));
}

export function setNotificationYoutubeDurationSec(sec: number): number {
  const clamped = Math.max(3, Math.min(20, Math.round(Number.isFinite(sec) ? sec : 8)));
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PUSH_YT_DURATION_KEY, String(clamped));
  }
  return clamped;
}

/**
 * Extracts an 11-character YouTube video ID from standard, short, music, embed, or raw ID strings.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    // Fallback regex extraction below
  }

  const fallback = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return fallback ? fallback[1] : null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  peak: number,
  type: OscillatorType = 'sine'
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * volume), now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

function playBuiltinPreset(soundId: Exclude<NotificationSoundId, 'youtube'>, vol: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }

  switch (soundId) {
    case 'marimba': {
      // Warm upbeat pentatonic marimba motif (C5 - E5 - G5 - C6)
      playTone(ctx, 523.25, 0, 0.22, vol, 0.24, 'triangle');
      playTone(ctx, 659.25, 0.09, 0.24, vol, 0.22, 'triangle');
      playTone(ctx, 783.99, 0.18, 0.28, vol, 0.2, 'triangle');
      playTone(ctx, 1046.5, 0.27, 0.42, vol, 0.18, 'sine');
      return;
    }
    case 'pulse': {
      // Crisp short modern ping (A5 -> E6)
      playTone(ctx, 880, 0, 0.13, vol, 0.22, 'sine');
      playTone(ctx, 1318.51, 0.075, 0.24, vol, 0.14, 'sine');
      return;
    }
    case 'soft_bell': {
      // Gentle ascending harmonic bell chord (F5 - A5 - C6)
      playTone(ctx, 698.46, 0, 0.55, vol, 0.16, 'sine');
      playTone(ctx, 880.0, 0.08, 0.62, vol, 0.14, 'triangle');
      playTone(ctx, 1046.5, 0.16, 0.72, vol, 0.13, 'sine');
      return;
    }
    case 'chime':
    default: {
      // Warm classic two-tone message chime (B5 -> E6)
      playTone(ctx, 987.77, 0, 0.19, vol, 0.24, 'sine');
      playTone(ctx, 1318.51, 0.095, 0.34, vol, 0.19, 'triangle');
    }
  }
}

/**
 * Plays a warm, crisp two-tone chime (kept exported for compatibility).
 */
export function playWhatsAppStyleChime(volumeOverride?: number): void {
  try {
    const vol =
      typeof volumeOverride === 'number'
        ? Math.max(0, Math.min(1, volumeOverride))
        : getPushVolume();
    if (vol <= 0.001) return;
    playBuiltinPreset('chime', vol);
  } catch {
    // Browser autoplay policy may block audio before user gesture
  }
}

export function stopNotificationSound(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(YOUTUBE_STOP_EVENT));
}

/**
 * Plays the user's chosen notification sound (built-in Web Audio preset or YouTube audio link).
 * Falls back cleanly to the classic chime if offline or if no valid YouTube link is configured.
 */
export function playNotificationSound(options?: {
  soundId?: NotificationSoundId;
  youtubeUrl?: string;
  durationSec?: number;
  volume?: number;
  isPreview?: boolean;
}): void {
  try {
    const vol =
      typeof options?.volume === 'number'
        ? Math.max(0, Math.min(1, options.volume))
        : getPushVolume();
    if (vol <= 0.001) return;

    const soundId = options?.soundId || getNotificationSoundId();
    if (soundId === 'youtube') {
      const url = (options?.youtubeUrl ?? getNotificationYoutubeUrl()).trim();
      const videoId = extractYouTubeVideoId(url);
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (videoId && isOnline && typeof window !== 'undefined') {
        const durationSec = Math.max(
          3,
          Math.min(20, Math.round(options?.durationSec ?? getNotificationYoutubeDurationSec()))
        );
        window.dispatchEvent(
          new CustomEvent<YouTubeSoundEventDetail>(YOUTUBE_PLAY_EVENT, {
            detail: {
              videoId,
              volume: vol,
              durationSec,
              url,
              isPreview: Boolean(options?.isPreview),
            },
          })
        );
        return;
      }
      // Graceful offline / invalid URL fallback so alerts are still audible
      playBuiltinPreset('chime', vol);
      return;
    }

    playBuiltinPreset(soundId, vol);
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
    } else if (result === 'denied') {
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
