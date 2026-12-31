import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileBarChart2,
  LayoutGrid,
  List,
  MapPin,
  Mic,
  Music2,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Theater,
  Trash2,
  Users,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { MediaImage } from '../components/MediaImage';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS, formatFbu, MEDIA_PRESETS } from '../lib/assets';
import {
  EVENT_CATEGORIES,
  EVENT_UPDATED_EVENT,
  type FilterableEventCategory,
  formatEventDate,
  getEventCategoryLabel,
  getEventStatusLabel,
  getEventTypeLabel,
  getTodayIsoDate,
  getWeekdayLabels,
  inferEventCategory,
  matchesEventCategory,
} from '../lib/eventUtils';
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from '../lib/firebase';
import { buildEventDirectUrl, buildGoogleMapsUrl } from '../lib/qrLinks';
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
  notifyLocalRecordDeleted,
  readSqliteCollection,
  syncSqliteCollection,
} from '../lib/sqliteDb';
import { pullSqlSnapshotToSqlite, upsertSqlRecord } from '../lib/sqlSync';
import type { AttendanceRecord, EventCategory, EventItem, EventReport } from '../lib/types';

function sortEventsByDate(list: EventItem[]): EventItem[] {
  return [...list].sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));
}

export function ActivitiesView() {
  const { t } = useTranslation();
  const { user, profile, isAdmin, can, toast, openLightbox, language } = useApp();
  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);
  const localeTag = isFr ? 'fr-FR' : isRn ? 'fr-BI' : 'en-US';

  const canCreateActivity = can('activities.create') || isAdmin;
  const canUpdateActivity = can('activities.update') || isAdmin;
  const canDeleteActivity = can('activities.delete') || isAdmin;
  const canManageReports = can('activities.report') || isAdmin;

  const [events, setEvents] = useState<EventItem[]>(() =>
    sortEventsByDate(readCacheStale<EventItem[]>('events_v1') || [])
  );
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FilterableEventCategory>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'calendar'>('cards');
  const [calCursor, setCalCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rsvpedIds, setRsvpedIds] = useState<Set<string>>(new Set());
  const deepLinkOpenedRef = useRef<string | null>(null);

  // Create / Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EventItem['type']>('event');
  const [category, setCategory] = useState<EventCategory>('other');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState(() => getTodayIsoDate());
  const [time, setTime] = useState('16:00');
  const [budgetFbu, setBudgetFbu] = useState('0');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(BRAND_ASSETS.heroStage);
  const [visibility, setVisibility] = useState<'public' | 'members'>('public');
  const [status, setStatus] = useState<EventItem['status']>('upcoming');

  const [detailEvent, setDetailEvent] = useState<EventItem | null>(null);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [reports, setReports] = useState<EventReport[]>([]);
  const [absenceNote, setAbsenceNote] = useState('');
  const [repSummary, setRepSummary] = useState('');
  const [repHighlights, setRepHighlights] = useState('');
  const [repAttendance, setRepAttendance] = useState('0');
  const [repExpense, setRepExpense] = useState('0');

  const persistEventsEverywhere = useCallback((nextList: EventItem[]) => {
    const sorted = sortEventsByDate(nextList);
    setEvents(sorted);
    writeCache('events_v1', sorted);
    void syncSqliteCollection('events', sorted);
    // Keep Dashboard caches consistent immediately
    for (const key of ['dashboard_public', 'dashboard_user', 'dashboard_admin'] as const) {
      const cached = readCacheStale<Record<string, unknown>>(key);
      if (cached && typeof cached === 'object') {
        const visibleEvents = sorted.filter((e) => !e.visibility || e.visibility === 'public');
        writeCache(key, { ...cached, events: visibleEvents });
      }
    }
  }, []);

  const loadEvents = useCallback(
    async (force = false) => {
      if (!force) {
        const fresh = readCache<EventItem[]>('events_v1', 5 * 60 * 1000);
        if (fresh && fresh.length > 0) {
          setEvents(sortEventsByDate(fresh));
          setLoading(false);
          return;
        }
      }
      if (force) setRefreshing(true);
      else setLoading(true);

      const hydrateFromSqlFallback = async (): Promise<boolean> => {
        try {
          const scope = user ? (isAdmin ? 'admin' : 'user') : 'public';
          const sqlSnap = await pullSqlSnapshotToSqlite(scope);
          if (sqlSnap && Array.isArray(sqlSnap.events)) {
            const sorted = sortEventsByDate(sqlSnap.events);
            setEvents(sorted);
            writeCache('events_v1', sorted);
            return true;
          }
        } catch {
          // ignore Cloud SQL error
        }
        try {
          const sq = await readSqliteCollection<EventItem>('events');
          if (sq.length > 0) {
            const sorted = sortEventsByDate(sq);
            setEvents(sorted);
            writeCache('events_v1', sorted);
            return true;
          }
        } catch {
          // ignore SQLite error
        }
        return false;
      };

      try {
        if (user) {
          const cachedRsvp = readCache<string[]>(`rsvp_ids_${user.uid}`, 7 * 24 * 60 * 60 * 1000);
          if (Array.isArray(cachedRsvp)) {
            setRsvpedIds(new Set(cachedRsvp));
          }
        }

        if (isQuotaExceededRecently() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          await hydrateFromSqlFallback();
          return;
        }

        const q = user
          ? query(collection(db, 'events'), orderBy('date', 'asc'), limit(40))
          : query(collection(db, 'events'), where('visibility', '==', 'public'), limit(40));
        const snap = await getDocs(q);
        markFirestoreHealthy();
        const list = sortEventsByDate(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EventItem, 'id'>),
          }))
        );
        setEvents(list);
        writeCache('events_v1', list);
        void syncSqliteCollection('events', list);
      } catch (error) {
        if (isQuotaExceededError(error)) {
          markQuotaExceeded();
          await hydrateFromSqlFallback();
        } else if (isFirestoreOfflineError(error)) {
          await hydrateFromSqlFallback();
        } else {
          const ok = await hydrateFromSqlFallback();
          if (!ok) {
            handleFirestoreError(error, OperationType.LIST, 'events');
          }
        }
      } finally {
        setLoading(false);
        if (force) setRefreshing(false);
      }
    },
    [isAdmin, user]
  );

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const openDetails = useCallback(
    async (ev: EventItem) => {
      setDetailEvent(ev);
      setConfirmDeleteId(null);
      setAttendanceList([]);
      setReports([]);
      if (!user) return;
      try {
        const repSnap = await getDocs(query(collection(db, 'events', ev.id, 'reports'), limit(10)));
        setReports(
          repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventReport, 'id'>) }))
        );
      } catch {
        // ignore
      }
      if (canManageReports) {
        try {
          const snap = await getDocs(query(collection(db, 'events', ev.id, 'attendance'), limit(60)));
          setAttendanceList(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
          );
        } catch {
          // ignore
        }
      }
    },
    [canManageReports, user]
  );

  // Auto-open event modal once when opened from a QR code or Dashboard direct link (?event=<id>)
  useEffect(() => {
    if (events.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetEventId = params.get('event');
    if (!targetEventId || deepLinkOpenedRef.current === targetEventId) return;
    const found = events.find((ev) => ev.id === targetEventId);
    if (found) {
      deepLinkOpenedRef.current = targetEventId;
      void openDetails(found);
      // Clear param so closing modal doesn't re-open it
      params.delete('event');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [events, openDetails]);

  const openCreateModal = () => {
    setEditingEvent(null);
    setTitle('');
    setType('event');
    setCategory(categoryFilter !== 'all' ? categoryFilter : 'other');
    setLocation('');
    setDate(getTodayIsoDate());
    setTime('16:00');
    setBudgetFbu('0');
    setDescription('');
    setCoverUrl(BRAND_ASSETS.heroStage);
    setVisibility('public');
    setStatus('upcoming');
    setFormOpen(true);
  };

  const openEditModal = (ev: EventItem) => {
    setEditingEvent(ev);
    setTitle(ev.title || '');
    setType(ev.type || 'event');
    setCategory(ev.category || inferEventCategory(ev) || 'other');
    setLocation(ev.location || '');
    setDate(ev.date || getTodayIsoDate());
    setTime(ev.time || '16:00');
    setBudgetFbu(String(ev.budgetFbu ?? 0));
    setDescription(ev.description || '');
    setCoverUrl(ev.coverUrl || BRAND_ASSETS.heroStage);
    setVisibility(ev.visibility || 'public');
    setStatus(ev.status || 'upcoming');
    setFormOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (editingEvent ? !(canUpdateActivity || editingEvent.createdBy === user.uid) : !canCreateActivity) {
      return;
    }
    const cleanTitle = title.trim().slice(0, 140);
    const cleanLocation = location.trim().slice(0, 140);
    const cleanDescription = description.trim().slice(0, 1500);
    const cleanBudget = Math.max(0, Number(budgetFbu) || 0);
    if (!cleanTitle || !cleanLocation) return;

    setSaving(true);
    try {
      if (editingEvent) {
        const patch = {
          title: cleanTitle,
          type,
          category,
          description: cleanDescription,
          location: cleanLocation,
          date,
          time,
          coverUrl,
          budgetFbu: cleanBudget,
          status,
          visibility,
        };
        await updateDoc(doc(db, 'events', editingEvent.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        const updated: EventItem = {
          ...editingEvent,
          ...patch,
        };
        persistEventsEverywhere(events.map((item) => (item.id === editingEvent.id ? updated : item)));
        void upsertSqlRecord('events', editingEvent.id, updated as unknown as Record<string, unknown>);
        window.dispatchEvent(new CustomEvent(EVENT_UPDATED_EVENT, { detail: { event: updated } }));
        if (detailEvent?.id === editingEvent.id) {
          setDetailEvent(updated);
        }
        setFormOpen(false);
        setEditingEvent(null);
        toast(
          pick('Event updated successfully', 'Événement mis à jour', 'Igikorwa cahinduwe'),
          'success'
        );
      } else {
        const payload = {
          title: cleanTitle,
          type,
          category,
          description: cleanDescription,
          location: cleanLocation,
          date,
          time,
          coverUrl,
          organizerName: profile?.displayName || user.displayName || 'Admin',
          budgetFbu: cleanBudget,
          attendeesCount: 0,
          status,
          visibility,
          createdBy: user.uid,
        };
        const ref = await addDoc(collection(db, 'events'), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const created: EventItem = {
          id: ref.id,
          ...payload,
        };
        persistEventsEverywhere([...events, created]);
        void upsertSqlRecord('events', ref.id, created as unknown as Record<string, unknown>);
        window.dispatchEvent(new CustomEvent(EVENT_UPDATED_EVENT, { detail: { event: created } }));
        setFormOpen(false);
        toast(
          pick('Event created successfully', 'Événement créé avec succès', 'Igikorwa cashizweko'),
          'success'
        );
      }
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        toast(
          pick(
            'Database quota reached — please try again shortly.',
            'Quota atteint — réessayez dans un instant.',
            'Quota yaheze — subira mukanya.'
          ),
          'error'
        );
      } else {
        handleFirestoreError(
          error,
          editingEvent ? OperationType.UPDATE : OperationType.CREATE,
          editingEvent ? `events/${editingEvent.id}` : 'events'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRsvp = async (ev: EventItem, method: 'rsvp' | 'qr' = 'rsvp') => {
    if (!user) {
      toast(
        pick(
          'Please sign in to register or check in',
          'Connectez-vous pour vous inscrire ou confirmer votre présence',
          'Injira kugira wiyandikishe canke wemeze ko uhari'
        ),
        'info'
      );
      return;
    }
    const already = rsvpedIds.has(ev.id);
    try {
      const batch = writeBatch(db);
      const attRef = doc(db, 'events', ev.id, 'attendance', user.uid);
      const evRef = doc(db, 'events', ev.id);

      if (already && method === 'rsvp') {
        batch.delete(attRef);
        batch.update(evRef, { attendeesCount: increment(-1), updatedAt: serverTimestamp() });
        await batch.commit();
        markFirestoreHealthy();
        setRsvpedIds((prev) => {
          const n = new Set(prev);
          n.delete(ev.id);
          writeCache(`rsvp_ids_${user.uid}`, Array.from(n));
          return n;
        });
        const nextList = events.map((item) =>
          item.id === ev.id
            ? { ...item, attendeesCount: Math.max(0, (item.attendeesCount || 0) - 1) }
            : item
        );
        persistEventsEverywhere(nextList);
        if (detailEvent?.id === ev.id) {
          setDetailEvent({
            ...detailEvent,
            attendeesCount: Math.max(0, (detailEvent.attendeesCount || 0) - 1),
          });
        }
        toast(pick('Registration cancelled', 'Inscription annulée', 'Kwiyandikisha kwahagaritswe'), 'info');
      } else {
        batch.set(attRef, {
          userUid: user.uid,
          memberName: profile?.displayName || user.displayName || 'Member',
          status: method === 'qr' ? 'present' : 'registered',
          method,
          note: '',
          updatedAt: serverTimestamp(),
        });
        if (!already) {
          batch.update(evRef, { attendeesCount: increment(1), updatedAt: serverTimestamp() });
        }
        await batch.commit();
        markFirestoreHealthy();
        setRsvpedIds((prev) => {
          const n = new Set(prev).add(ev.id);
          writeCache(`rsvp_ids_${user.uid}`, Array.from(n));
          return n;
        });
        if (!already) {
          const nextList = events.map((item) =>
            item.id === ev.id ? { ...item, attendeesCount: (item.attendeesCount || 0) + 1 } : item
          );
          persistEventsEverywhere(nextList);
          if (detailEvent?.id === ev.id) {
            setDetailEvent({
              ...detailEvent,
              attendeesCount: (detailEvent.attendeesCount || 0) + 1,
            });
          }
        }
        toast(
          method === 'qr'
            ? pick('Checked in as present!', 'Présence confirmée !', 'Vyemewe ko uhari!')
            : pick('Registered for event', 'Inscrit à l’événement', 'Wariyandikishije!'),
          'success'
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `events/${ev.id}/attendance/${user.uid}`);
    }
  };

  const handleSubmitAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !detailEvent || !absenceNote.trim()) return;
    try {
      await setDoc(doc(db, 'events', detailEvent.id, 'attendance', user.uid), {
        userUid: user.uid,
        memberName: profile?.displayName || user.displayName || 'Member',
        status: 'excused',
        method: 'manual',
        note: absenceNote.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      setAbsenceNote('');
      toast(
        pick('Absence justification recorded', 'Justificatif enregistré', 'Insiguro yabitswe'),
        'success'
      );
      await openDetails(detailEvent);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `events/${detailEvent.id}/attendance/${user.uid}`);
    }
  };

  const handleAddReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManageReports || !detailEvent || repSummary.trim().length < 5) return;
    try {
      await addDoc(collection(db, 'events', detailEvent.id, 'reports'), {
        authorUid: user.uid,
        authorName: profile?.displayName || user.displayName || 'Admin',
        summary: repSummary.trim().slice(0, 2000),
        highlights: repHighlights.trim().slice(0, 800),
        actualAttendance: Math.max(0, Number(repAttendance) || 0),
        actualExpenseFbu: Math.max(0, Number(repExpense) || 0),
        createdAt: serverTimestamp(),
      });
      setRepSummary('');
      setRepHighlights('');
      toast(pick('Outcome report saved', 'Rapport enregistré', 'Icegeranyo cabitswe'), 'success');
      await openDetails(detailEvent);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `events/${detailEvent.id}/reports`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'events', id));
      await notifyLocalRecordDeleted('events', id);
      window.dispatchEvent(new CustomEvent(EVENT_UPDATED_EVENT, { detail: { deletedId: id } }));
      const remaining = events.filter((item) => item.id !== id);
      setEvents(remaining);
      writeCache('events_v1', remaining);
      setConfirmDeleteId(null);
      if (detailEvent?.id === id) setDetailEvent(null);
      toast(pick('Event deleted', 'Événement supprimé', 'Igikorwa casibwe'), 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `events/${id}`);
    }
  };

  const typeFiltered = typeFilter === 'all' ? events : events.filter((e) => e.type === typeFilter);
  const filtered = typeFiltered.filter((e) => matchesEventCategory(e, categoryFilter));
  const hasActiveFilters = typeFilter !== 'all' || categoryFilter !== 'all';

  const categoryCounts: Record<'all' | FilterableEventCategory, number> = {
    all: typeFiltered.length,
    slam: typeFiltered.filter((e) => matchesEventCategory(e, 'slam')).length,
    dance: typeFiltered.filter((e) => matchesEventCategory(e, 'dance')).length,
    theatre: typeFiltered.filter((e) => matchesEventCategory(e, 'theatre')).length,
    music: typeFiltered.filter((e) => matchesEventCategory(e, 'music')).length,
  };

  const getCategoryIcon = (cat: 'all' | FilterableEventCategory) => {
    switch (cat) {
      case 'slam':
        return Mic;
      case 'dance':
        return Sparkles;
      case 'theatre':
        return Theater;
      case 'music':
        return Music2;
      case 'all':
      default:
        return LayoutGrid;
    }
  };

  // Calendar Grid Calculations
  const year = calCursor.getFullYear();
  const month = calCursor.getMonth();
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = calCursor.toLocaleDateString(localeTag, { month: 'long', year: 'numeric' });
  const pad = (n: number) => String(n).padStart(2, '0');
  const weekdays = getWeekdayLabels(language);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t('activities.title')}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t('activities.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427]">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                viewMode === 'cards'
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                  : 'text-neutral-500'
              }`}
            >
              <List className="w-3.5 h-3.5" /> {t('activities.listView')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                  : 'text-neutral-500'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> {t('activities.calendarView')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadEvents(true)}
            disabled={refreshing}
            title={pick('Refresh events', 'Actualiser les événements', 'Subira urabe')}
            className="inline-flex items-center justify-center p-2.5 rounded-lg border border-neutral-200 dark:border-[#222427] bg-white dark:bg-[#121314] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#191B1E] disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          {canCreateActivity && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#C92335] hover:bg-[#B51F2C] text-white whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {t('activities.createEvent')}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-3.5 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 shrink-0 sm:w-20">
            {pick('Category', 'Catégorie', 'Ubwoko')}
          </span>
          <div
            role="tablist"
            aria-label={pick('Filter events by category', 'Filtrer par catégorie', 'Hitamo ubwoko')}
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 flex-1"
          >
            {(['all', ...EVENT_CATEGORIES] as const).map((cat) => {
              const Icon = getCategoryIcon(cat);
              const active = categoryFilter === cat;
              const count = categoryCounts[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(cat)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-[#C92335] border-[#C92335] text-white shadow-xs'
                      : 'bg-neutral-50 dark:bg-[#181A1D] border-neutral-200 dark:border-[#26292D] text-neutral-700 dark:text-neutral-300 hover:border-[#C92335]/50 hover:text-[#C92335] dark:hover:text-[#E54B5C]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{getEventCategoryLabel(cat, language)}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-neutral-200/70 dark:bg-[#23262A] text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setCategoryFilter('all');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-500 hover:text-[#C92335] dark:text-neutral-400 dark:hover:text-[#E54B5C] whitespace-nowrap shrink-0 self-start sm:self-center transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {pick('Reset', 'Réinitialiser', 'Subiza')}
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 pt-2.5 border-t border-neutral-100 dark:border-[#1E2024]">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 shrink-0 sm:w-20">
            {pick('Format', 'Format', 'Imitunganyirize')}
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(['all', 'festival', 'event', 'workshop', 'rehearsal', 'meeting'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTypeFilter(tp)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  typeFilter === tp
                    ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                    : 'bg-neutral-50 dark:bg-[#181A1D] border border-neutral-200 dark:border-[#26292D] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#1F2226]'
                }`}
              >
                {tp === 'all' ? pick('All', 'Tout', 'Vyose') : getEventTypeLabel(tp, language)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <section className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold capitalize">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalCursor(new Date(year, month - 1, 1))}
                className="w-9 h-9 flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalCursor(new Date(year, month + 1, 1))}
                className="w-9 h-9 flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-neutral-500 pb-1">
            {weekdays.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstDayOffset }).map((_, i) => (
              <div key={`pad-${i}`} className="min-h-[68px]" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
              const dayEvents = filtered.filter((e) => e.date === iso);
              return (
                <div
                  key={iso}
                  className={`min-h-[76px] rounded-lg border p-1.5 flex flex-col gap-1 ${
                    dayEvents.length > 0
                      ? 'border-[#C92335]/60 bg-[#C92335]/5'
                      : 'border-neutral-200 dark:border-[#222427]'
                  }`}
                >
                  <span className="font-mono text-[11px] font-medium text-neutral-500 tabular-nums">
                    {day}
                  </span>
                  {dayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => void openDetails(ev)}
                      className="text-left text-[10px] font-medium leading-tight px-1.5 py-1 rounded bg-[#C92335] text-white truncate"
                    >
                      {ev.title}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      ) : loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-xl bg-white dark:bg-[#121314] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 px-4 text-center bg-white dark:bg-[#121314] border border-dashed border-neutral-200 dark:border-[#26292D] rounded-xl space-y-3">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {hasActiveFilters
              ? pick(
                  `No events match the selected filters${
                    categoryFilter !== 'all' ? ` (${getEventCategoryLabel(categoryFilter, language)})` : ''
                  }.`,
                  `Aucun événement ne correspond aux filtres sélectionnés${
                    categoryFilter !== 'all' ? ` (${getEventCategoryLabel(categoryFilter, language)})` : ''
                  }.`,
                  `Nta gikorwa gihura n’ivyo wahisemwo${
                    categoryFilter !== 'all' ? ` (${getEventCategoryLabel(categoryFilter, language)})` : ''
                  }.`
                )
              : t('activities.noEvents')}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setCategoryFilter('all');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {pick('Clear filters', 'Effacer les filtres', 'Futa amahitamo')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((ev) => {
            const joined = rsvpedIds.has(ev.id);
            const canEditThis = Boolean(user && (canUpdateActivity || ev.createdBy === user.uid));
            return (
              <article
                key={ev.id}
                className="bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[16/10] bg-neutral-900 overflow-hidden">
                  <MediaImage
                    src={ev.coverUrl || BRAND_ASSETS.heroStage}
                    alt={ev.title}
                    className="w-full h-full object-cover"
                    onClick={() => openLightbox(ev.coverUrl || BRAND_ASSETS.heroStage, ev.title)}
                  />
                  {(canEditThis || canDeleteActivity) && (
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      {canEditThis && (
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          title={pick('Edit event', 'Modifier', 'Hindura')}
                          className="p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white backdrop-blur-xs transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDeleteActivity && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(ev.id);
                            void openDetails(ev);
                          }}
                          title={pick('Delete event', 'Supprimer', 'Siba')}
                          className="p-1.5 rounded-lg bg-black/70 hover:bg-[#C92335] text-white backdrop-blur-xs transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="font-medium text-[#C92335] dark:text-[#E54B5C]">
                      {getEventTypeLabel(ev.type, language)}
                    </span>
                    {(() => {
                      const cat = inferEventCategory(ev);
                      return cat ? (
                        <>
                          {' '}
                          ·{' '}
                          <span className="font-medium text-[#168447] dark:text-[#44B878]">
                            {getEventCategoryLabel(cat, language)}
                          </span>
                        </>
                      ) : null;
                    })()}{' '}
                    · {formatEventDate(ev.date, language)} ·{' '}
                    {ev.time || pick('Time TBA', 'Heure à confirmer', 'Isaha ntiramenyekana')}
                  </p>
                  <h3 className="font-display text-lg font-semibold mt-1 line-clamp-2">{ev.title}</h3>
                  <p className="text-xs text-neutral-500 flex items-center gap-1.5 mt-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{ev.location}</span>
                  </p>
                  {ev.description && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 mt-2 mb-4 flex-1">
                      {ev.description}
                    </p>
                  )}
                  <div className="mt-auto pt-3 border-t border-neutral-200 dark:border-[#222427] flex items-center justify-between gap-2">
                    <span className="text-xs text-neutral-500 flex items-center gap-1 font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5" />
                      {ev.attendeesCount}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openDetails(ev)}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        {t('activities.detailsQr')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRsvp(ev, 'rsvp')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          joined ? 'bg-[#168447] text-white' : 'bg-[#C92335] hover:bg-[#B51F2C] text-white'
                        }`}
                      >
                        {joined ? t('activities.registered') : t('activities.rsvp')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Event Details + QR + Edit/Delete + Absence Note + Post-Event Report */}
      <Modal
        open={Boolean(detailEvent)}
        onClose={() => {
          setDetailEvent(null);
          setConfirmDeleteId(null);
        }}
        title={detailEvent?.title || pick('Event Details', 'Détails de l’événement', 'Amakuru y’igikorwa')}
        maxWidthClass="max-w-xl"
      >
        {detailEvent && (
          <div className="space-y-5">
            <MediaImage
              src={detailEvent.coverUrl || BRAND_ASSETS.heroStage}
              alt={detailEvent.title}
              className="w-full aspect-[16/9] object-cover rounded-lg"
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
              <span className="font-medium text-[#C92335] dark:text-[#E54B5C]">
                {getEventTypeLabel(detailEvent.type, language)}
                {(() => {
                  const cat = inferEventCategory(detailEvent);
                  return cat ? ` · ${getEventCategoryLabel(cat, language)}` : '';
                })()}{' '}
                · {getEventStatusLabel(detailEvent.status, language)}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                {formatEventDate(detailEvent.date, language)}{' '}
                {detailEvent.time || pick('Time TBA', 'Heure à confirmer', 'Isaha ntiramenyekana')}
              </span>
              <a
                href={buildGoogleMapsUrl(detailEvent.location)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#168447] hover:underline font-medium"
              >
                <MapPin className="w-3.5 h-3.5" />
                {detailEvent.location}
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="font-mono tabular-nums">
                {pick('Budget', 'Budget', 'Amafaranga')}: {formatFbu(detailEvent.budgetFbu)}
              </span>
            </div>
            {detailEvent.description && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                {detailEvent.description}
              </p>
            )}

            <div className="p-4 rounded-xl bg-neutral-100 dark:bg-[#181A1D] space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-4 justify-between">
                <div className="space-y-1 text-center sm:text-left min-w-0">
                  <p className="text-sm font-semibold flex items-center justify-center sm:justify-start gap-1.5">
                    <QrCode className="w-4 h-4 text-[#168447]" />{' '}
                    {pick('QR Attendance & Direct Link', 'Présence QR & lien direct', 'QR yo kwitaba n’ihuza')}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {pick(
                      'Scan to open this event directly and mark yourself present.',
                      'Scannez pour ouvrir cet événement et confirmer votre présence.',
                      'Sikana kugira wugurure iki gikorwa wemeze ko uhari.'
                    )}
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => void handleRsvp(detailEvent, 'qr')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#168447] text-white"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {t('activities.markPresent')}
                    </button>
                    <a
                      href={buildGoogleMapsUrl(detailEvent.location)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#C92335]" />
                      Google Maps
                    </a>
                  </div>
                </div>
                <div className="p-2.5 bg-white rounded-lg shrink-0 border border-neutral-200">
                  <QRCodeSVG value={buildEventDirectUrl(detailEvent.id)} size={96} />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                <span className="text-[11px] font-mono text-neutral-600 dark:text-neutral-300 truncate flex-1 select-all">
                  {buildEventDirectUrl(detailEvent.id)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(buildEventDirectUrl(detailEvent.id));
                      toast(pick('Direct event link copied', 'Lien copié', 'Ihuza ryakopwe'), 'success');
                    } catch {
                      toast(pick('Could not copy link', 'Impossible de copier', 'Ntivyashobotse'), 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-[11px] font-medium shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  {pick('Copy', 'Copier', 'Kopa')}
                </button>
              </div>
            </div>

            {user && (
              <form
                onSubmit={(e) => void handleSubmitAbsence(e)}
                className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5"
              >
                <h4 className="text-xs font-semibold text-neutral-500">
                  {t('activities.absenceTitle')}
                </h4>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={absenceNote}
                    onChange={(e) => setAbsenceNote(e.target.value)}
                    placeholder={t('activities.absencePlaceholder')}
                    className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-medium whitespace-nowrap"
                  >
                    {t('activities.submitAbsence')}
                  </button>
                </div>
              </form>
            )}

            {canManageReports && attendanceList.length > 0 && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <h4 className="text-xs font-semibold text-neutral-500 mb-2">
                  {pick('Attendance Sheet', 'Liste des présences', 'Urutonde rw’abaje')} (
                  {attendanceList.length})
                </h4>
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                  {attendanceList.map((a) => (
                    <div key={a.id} className="py-2 flex items-start justify-between gap-2">
                      <div>
                        <span className="font-medium">{a.memberName}</span>
                        {a.note && <p className="text-neutral-500 mt-0.5">{a.note}</p>}
                      </div>
                      <span
                        className={`capitalize shrink-0 font-medium ${
                          a.status === 'excused'
                            ? 'text-amber-500'
                            : 'text-[#168447] dark:text-[#44B878]'
                        }`}
                      >
                        {a.status} · {a.method}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Post-Event Reports */}
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <h4 className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
                <FileBarChart2 className="w-4 h-4" /> {t('activities.reportTitle')}
              </h4>
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-lg bg-neutral-50 dark:bg-[#181A1D] space-y-1.5 text-xs"
                >
                  <p className="font-mono text-neutral-500 tabular-nums">
                    {pick('Attendance', 'Présence', 'Abaje')}: {r.actualAttendance} ·{' '}
                    {pick('Expense', 'Dépense', 'Ayasohotse')}: {formatFbu(r.actualExpenseFbu)} ·{' '}
                    {r.authorName}
                  </p>
                  <p className="text-neutral-800 dark:text-neutral-200 text-sm">{r.summary}</p>
                  {r.highlights && <p className="text-neutral-500">{r.highlights}</p>}
                </div>
              ))}

              {canManageReports && (
                <form onSubmit={(e) => void handleAddReport(e)} className="space-y-2.5 pt-2">
                  <textarea
                    rows={2}
                    required
                    minLength={5}
                    value={repSummary}
                    onChange={(e) => setRepSummary(e.target.value)}
                    placeholder={t('activities.summary')}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-2.5 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={repAttendance}
                      onChange={(e) => setRepAttendance(e.target.value)}
                      placeholder={t('activities.actualAttendance')}
                      className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={repExpense}
                      onChange={(e) => setRepExpense(e.target.value)}
                      placeholder={t('activities.actualExpense')}
                      className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={repHighlights}
                    onChange={(e) => setRepHighlights(e.target.value)}
                    placeholder={t('activities.highlights')}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-2.5 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-[#168447] text-white text-xs font-medium"
                  >
                    {t('activities.addReport')}
                  </button>
                </form>
              )}
            </div>

            {(canUpdateActivity || canDeleteActivity || (user && detailEvent.createdBy === user.uid)) && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                {(canUpdateActivity || (user && detailEvent.createdBy === user.uid)) && (
                  <button
                    type="button"
                    onClick={() => openEditModal(detailEvent)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {pick('Edit', 'Modifier', 'Hindura')}
                  </button>
                )}
                {canDeleteActivity &&
                  (confirmDeleteId === detailEvent.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#C92335] font-medium">
                        {pick('Confirm?', 'Confirmer ?', 'Kwemeza?')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-neutral-300 dark:border-neutral-700"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(detailEvent.id)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C92335] text-white"
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(detailEvent.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#C92335] hover:bg-[#C92335]/10 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" /> {t('common.delete')}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Event Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingEvent(null);
        }}
        title={
          editingEvent
            ? pick('Edit Event', 'Modifier l’événement', 'Hindura igikorwa')
            : t('activities.createEvent')
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveEvent(e)} className="space-y-4">
          <input
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={pick(
              'Event or meeting title',
              'Titre de l’événement ou de la réunion',
              'Izina ry’igikorwa canke inama'
            )}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as EventItem['type'])}
              aria-label={pick('Event format', 'Format de l’événement', 'Imitunganyirize')}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            >
              {(['event', 'festival', 'workshop', 'rehearsal', 'meeting'] as const).map((tp) => (
                <option key={tp} value={tp}>
                  {getEventTypeLabel(tp, language)}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as EventCategory)}
              aria-label={pick('Artistic category', 'Catégorie artistique', 'Ubwoko bw’ubugeni')}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            >
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {getEventCategoryLabel(cat, language)}
                </option>
              ))}
              <option value="other">{getEventCategoryLabel('other', language)}</option>
            </select>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'public' | 'members')}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            >
              <option value="public">{t('common.public')}</option>
              <option value="members">{t('common.membersOnly')}</option>
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as EventItem['status'])}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            >
              {(['upcoming', 'ongoing', 'completed', 'cancelled'] as const).map((st) => (
                <option key={st} value={st}>
                  {getEventStatusLabel(st, language)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            />
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              maxLength={140}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={pick(
                'Location (e.g. Ngozi, Burundi)',
                'Lieu (ex. Ngozi, Burundi)',
                'Ikibanza (nka Ngozi, Burundi)'
              )}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              value={budgetFbu}
              onChange={(e) => setBudgetFbu(e.target.value)}
              placeholder="Budget (FBu)"
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3 py-2 text-sm font-mono"
            />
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
            rows={3}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={pick('Description...', 'Description...', 'Insiguro...')}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] p-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingEvent(null);
              }}
              className="px-4 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#C92335] hover:bg-[#B51F2C] text-white disabled:opacity-50"
            >
              {saving
                ? t('common.loading')
                : editingEvent
                  ? pick('Save Changes', 'Enregistrer', 'Bika impinduka')
                  : t('common.create')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

