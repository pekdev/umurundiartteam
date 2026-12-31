import type { Timestamp } from 'firebase/firestore';
import type { ReactNode } from 'react';

export function timestampToMillis(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === 'object') {
    const obj = raw as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().getTime();
      } catch {
        return 0;
      }
    }
    const sec = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof sec === 'number') {
      return sec * 1000 + Math.round((obj.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function formatRelativeDate(ts?: Timestamp | unknown, lang = 'en'): string {
  const ms = timestampToMillis(ts);
  if (!ms) {
    return lang === 'fr' ? 'Récemment' : lang === 'rn' ? 'Vuba' : 'Recently';
  }
  const date = new Date(ms);
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) {
    return lang === 'fr' ? 'À l’instant' : lang === 'rn' ? 'Ubu' : 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'fr' ? `Il y a ${diffMin} min` : lang === 'rn' ? `Haheze iminota ${diffMin}` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'fr' ? `Il y a ${diffHr} h` : lang === 'rn' ? `Haheze amasaha ${diffHr}` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) {
    return lang === 'fr' ? `Il y a ${diffDay} j` : lang === 'rn' ? `Haheze imisi ${diffDay}` : `${diffDay}d ago`;
  }
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'rn' ? 'fr-BI' : 'en-US';
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function extractHashtags(text: string, manualRaw = ''): string[] {
  const found = new Set<string>();
  const matches = text.match(/#[a-zA-Z0-9_]{2,36}/g) || [];
  for (const m of matches) found.add(m.slice(1));
  for (const part of manualRaw.split(/[,\s]+/)) {
    const clean = part.replace(/^#+/, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 36);
    if (clean.length >= 2) found.add(clean);
  }
  return Array.from(found).slice(0, 10);
}

export function extractMentions(text: string): string[] {
  const found = new Set<string>();
  const matches = text.match(/@[a-zA-Z0-9_.-]{2,36}/g) || [];
  for (const m of matches) {
    found.add(m.slice(1).toLowerCase());
  }
  return Array.from(found).slice(0, 12);
}

export function getSafeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getYouTubeEmbedUrl(raw?: string): string | null {
  const safe = getSafeExternalUrl(raw);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, '');
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = url.pathname.slice(1).split('/')[0];
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (url.pathname === '/watch') {
        videoId = url.searchParams.get('v') || '';
      } else if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/')) {
        videoId = url.pathname.split('/')[2] || '';
      }
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function renderRichPostText(
  text: string,
  onHashtagClick?: (tag: string) => void
): ReactNode[] {
  const parts = text.split(/(#[a-zA-Z0-9_]{2,36}|@[a-zA-Z0-9_.-]{2,36})/g);
  return parts.map((part, idx) => {
    if (part.startsWith('#') && part.length > 2) {
      const tag = part.slice(1);
      return (
        <button
          key={`tag-${idx}`}
          type="button"
          onClick={() => onHashtagClick?.(tag)}
          className="text-[#168447] dark:text-[#44B878] hover:underline font-medium"
        >
          {part}
        </button>
      );
    }
    if (part.startsWith('@') && part.length > 2) {
      return (
        <span
          key={`men-${idx}`}
          className="text-[#C92335] dark:text-[#F06C7A] font-medium"
        >
          {part}
        </span>
      );
    }
    return <span key={`txt-${idx}`}>{part}</span>;
  });
}
