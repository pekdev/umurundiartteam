import type { AppView } from './types';

export function getEventTypeLabel(type: string | undefined, lang: string): string {
  const key = (type || 'event').toLowerCase();
  const isFr = lang === 'fr';
  const isRn = lang === 'rn';
  switch (key) {
    case 'festival':
      return isFr ? 'Festival' : isRn ? 'Isabukuru' : 'Festival';
    case 'workshop':
      return isFr ? 'Atelier' : isRn ? 'Inyigisho' : 'Workshop';
    case 'rehearsal':
      return isFr ? 'Répétition' : isRn ? 'Imyimenyerezo' : 'Rehearsal';
    case 'meeting':
      return isFr ? 'Réunion' : isRn ? 'Inama' : 'Meeting';
    case 'event':
    default:
      return isFr ? 'Événement' : isRn ? 'Igikorwa' : 'Event';
  }
}

export function getEventStatusLabel(status: string | undefined, lang: string): string {
  const key = (status || 'upcoming').toLowerCase();
  const isFr = lang === 'fr';
  const isRn = lang === 'rn';
  switch (key) {
    case 'ongoing':
      return isFr ? 'En cours' : isRn ? 'Biriko biraba' : 'Ongoing';
    case 'completed':
      return isFr ? 'Terminé' : isRn ? 'Vyaraheze' : 'Completed';
    case 'cancelled':
      return isFr ? 'Annulé' : isRn ? 'Vyahagaritswe' : 'Cancelled';
    case 'upcoming':
    default:
      return isFr ? 'À venir' : isRn ? 'Biri imbere' : 'Upcoming';
  }
}

export function getEventMonthShort(isoDate: string | undefined, lang: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return '--';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return isoDate.slice(5, 7) || '--';
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'rn' ? 'fr-BI' : 'en-US';
  return dt.toLocaleDateString(locale, { month: 'short' }).replace('.', '');
}

export function formatEventDate(isoDate: string | undefined, lang: string): string {
  if (!isoDate) return '';
  if (!/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return isoDate;
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'rn' ? 'fr-BI' : 'en-US';
  return dt.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getWeekdayLabels(lang: string): string[] {
  if (lang === 'fr') return ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  if (lang === 'rn') return ['Iyum', 'Mbe', 'Kab', 'Gat', 'Kan', 'Gatan', 'Gatand'];
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function navigateToEvent(
  eventId: string,
  setActiveView: (view: AppView) => void
): void {
  if (typeof window !== 'undefined' && eventId) {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'activities');
    url.searchParams.set('event', eventId);
    window.history.replaceState({}, '', url.toString());
  }
  setActiveView('activities');
}

export const EVENT_UPDATED_EVENT = 'umurundi:events-updated';
