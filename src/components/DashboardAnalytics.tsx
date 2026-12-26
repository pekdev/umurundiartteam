import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Heart,
  MessageSquare,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import type { DashboardAnalytics as AnalyticsData } from '../lib/sqliteDb';
import type { AppView } from '../lib/types';

interface DashboardAnalyticsProps {
  analytics: AnalyticsData | null;
  loading: boolean;
  syncing: boolean;
  isSignedIn: boolean;
  isOnline: boolean;
  onSync: () => void;
  onNavigate: (view: AppView) => void;
}

type AnalyticsTab = 'engagement' | 'activities';
type EngagementSeriesKey = 'likes' | 'comments' | 'shares';

const STATUS_COLORS: Record<string, string> = {
  upcoming: '#D97706',
  ongoing: '#168447',
  completed: '#52525B',
  cancelled: '#C92335',
};

const SERIES_COLORS: Record<EngagementSeriesKey, string> = {
  likes: '#C92335',
  comments: '#168447',
  shares: '#64748B',
};

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-white dark:bg-[#16181B] border border-neutral-200 dark:border-[#2A2D32] px-3 py-2 shadow-lg text-xs">
      {label && (
        <p className="font-semibold text-neutral-900 dark:text-white mb-1">{label}</p>
      )}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#168447' }}
              />
              {entry.name}
            </span>
            <span className="font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">
              {entry.value ?? 0}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardAnalytics({
  analytics,
  loading,
  syncing,
  isSignedIn,
  isOnline,
  onSync,
  onNavigate,
}: DashboardAnalyticsProps) {
  const { language } = useApp();
  const [tab, setTab] = useState<AnalyticsTab>('engagement');
  const [activeSeries, setActiveSeries] = useState<Record<EngagementSeriesKey, boolean>>({
    likes: true,
    comments: true,
    shares: true,
  });

  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const pick = (en: string, fr: string, rn: string) => (isFr ? fr : isRn ? rn : en);

  const statusLabel = (key: string) => {
    switch (key) {
      case 'upcoming':
        return pick('Upcoming', 'À venir', 'Biri imbere');
      case 'ongoing':
        return pick('Ongoing', 'En cours', 'Biriko biraba');
      case 'completed':
        return pick('Completed', 'Terminé', 'Vyaheze');
      case 'cancelled':
        return pick('Cancelled', 'Annulé', 'Vyahagaritswe');
      case 'planning':
        return pick('Planning', 'Planification', 'Gutegura');
      case 'in_progress':
        return pick('In progress', 'En cours', 'Biriko birakorwa');
      case 'recording':
        return pick('Recording', 'Enregistrement', 'Gufata amajwi');
      case 'mixing':
        return pick('Mixing', 'Mixage', 'Kuvanga amajwi');
      case 'review':
        return pick('Review', 'Revue', 'Gusuzuma');
      default:
        return key;
    }
  };

  const eventTypeLabel = (key: string) => {
    switch (key) {
      case 'event':
        return pick('Event', 'Événement', 'Igikorwa');
      case 'festival':
        return pick('Festival', 'Festival', 'Iserukiramuco');
      case 'meeting':
        return pick('Meeting', 'Réunion', 'Inama');
      case 'rehearsal':
        return pick('Rehearsal', 'Répétition', 'Imyimenyerezo');
      case 'workshop':
        return pick('Workshop', 'Atelier', 'Inyigisho');
      default:
        return key;
    }
  };

  const seriesMeta: Array<{ key: EngagementSeriesKey; label: string }> = [
    { key: 'likes', label: pick('Likes', 'J’aime', 'Vyishimiwe') },
    { key: 'comments', label: pick('Comments', 'Commentaires', 'Ivyiyumviro') },
    { key: 'shares', label: pick('Shares', 'Partages', 'Vyasangiwe') },
  ];

  const toggleSeries = (key: EngagementSeriesKey) => {
    setActiveSeries((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && enabledCount === 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const lastSyncFormatted = useMemo(() => {
    if (!analytics?.lastSyncedAt) return null;
    const locale = isFr ? 'fr-FR' : isRn ? 'fr-BI' : 'en-US';
    return new Date(analytics.lastSyncedAt).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [analytics?.lastSyncedAt, isFr, isRn]);

  const totalEvents = useMemo(
    () => (analytics?.eventStatusBreakdown || []).reduce((acc, s) => acc + s.count, 0),
    [analytics?.eventStatusBreakdown]
  );

  const totalMembers = useMemo(
    () => (analytics?.departmentStats || []).reduce((acc, d) => acc + d.members, 0),
    [analytics?.departmentStats]
  );

  const engagementScoreTotal =
    (analytics?.totalLikes || 0) +
    (analytics?.totalComments || 0) * 2 +
    (analytics?.totalShares || 0) * 2;

  const eventStatusChartData = useMemo(
    () =>
      (analytics?.eventStatusBreakdown || []).map((row) => ({
        ...row,
        name: statusLabel(row.key),
        color: STATUS_COLORS[row.key] || '#64748B',
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analytics?.eventStatusBreakdown, language]
  );

  const eventTypeChartData = useMemo(
    () =>
      (analytics?.eventTypeBreakdown || []).map((row) => ({
        ...row,
        name: eventTypeLabel(row.key),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analytics?.eventTypeBreakdown, language]
  );

  return (
    <section className="rounded-2xl bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-200 dark:border-[#222427]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#C92335] shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-semibold text-neutral-900 dark:text-white tracking-tight">
              {pick(
                'Engagement & Ongoing Activities',
                'Engagement & activités en cours',
                'Uruhara rw’abahinga n’ibikorwa'
              )}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            {isOnline
              ? pick(
                  'Firebase data stored locally in SQLite for offline PWA analytics',
                  'Données Firebase synchronisées en local (SQLite PWA)',
                  'Amakuru ya Firebase abitswe muri SQLite kugira akore nta murongo'
                )
              : pick(
                  'Offline mode — reading local SQLite database',
                  'Mode hors ligne — lecture locale SQLite',
                  'Nta murongo — gusoma amakuru abitswe muri SQLite'
                )}
            {lastSyncFormatted && (
              <span>
                {' '}
                · {pick('Updated', 'Mis à jour', 'Vyavuguruwe')} {lastSyncFormatted}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            className="inline-flex rounded-lg bg-neutral-100 dark:bg-[#1A1C1F] p-1 border border-neutral-200/80 dark:border-[#26292E]"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'engagement'}
              onClick={() => setTab('engagement')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'engagement'
                  ? 'bg-white dark:bg-[#0E1012] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {pick('Artist Engagement', 'Engagement artistes', 'Uruhara rw’abahinga')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'activities'}
              onClick={() => setTab('activities')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'activities'
                  ? 'bg-white dark:bg-[#0E1012] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {pick('Ongoing Activities', 'Activités en cours', 'Ibikorwa biriko biraba')}
            </button>
          </div>

          <button
            type="button"
            onClick={onSync}
            disabled={syncing || !isOnline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-medium border border-neutral-200 dark:border-[#2A2D32] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#181A1D] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            title={pick('Sync Firebase to local SQLite', 'Synchroniser Firebase vers SQLite', 'Huza na Firebase')}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
            {pick('Sync', 'Synchroniser', 'Huza')}
          </button>
        </div>
      </div>

      {/* Inline Metric Strip */}
      {tab === 'engagement' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-neutral-200 dark:bg-[#222427] border-b border-neutral-200 dark:border-[#222427]">
          {[
            {
              label: pick('Likes', 'J’aime', 'Vyishimiwe'),
              value: analytics?.totalLikes ?? 0,
              icon: Heart,
              color: 'text-[#C92335]',
            },
            {
              label: pick('Comments', 'Commentaires', 'Ivyiyumviro'),
              value: analytics?.totalComments ?? 0,
              icon: MessageSquare,
              color: 'text-[#168447]',
            },
            {
              label: pick('Shares', 'Partages', 'Vyasangiwe'),
              value: analytics?.totalShares ?? 0,
              icon: Share2,
              color: 'text-neutral-600 dark:text-neutral-300',
            },
            {
              label: pick('Engagement Index', 'Indice d’engagement', 'Igipimo c’uruhara'),
              value: engagementScoreTotal,
              icon: Sparkles,
              color: 'text-amber-600 dark:text-amber-500',
            },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.label} className="bg-white dark:bg-[#121314] px-4 py-3.5 sm:px-5">
                <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${m.color}`} />
                  <span className="truncate">{m.label}</span>
                </p>
                <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-neutral-900 dark:text-white">
                  {loading ? '—' : m.value}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-neutral-200 dark:bg-[#222427] border-b border-neutral-200 dark:border-[#222427]">
          {[
            {
              label: pick('Upcoming Events', 'Événements à venir', 'Ibirori biri imbere'),
              value: analytics?.upcomingEventsCount ?? 0,
              suffix: '',
            },
            {
              label: pick('In Progress', 'En cours', 'Biriko biraba'),
              value: analytics?.activeEventsCount ?? 0,
              suffix: '',
            },
            {
              label: pick('Completed', 'Terminés', 'Vyaheze'),
              value: analytics?.completedEventsCount ?? 0,
              suffix: '',
            },
            {
              label: isSignedIn
                ? pick('Avg Project Progress', 'Avancement moyen', 'Igipimo c’imigambi')
                : pick('Total Members', 'Total membres', 'Abanywanyi bose'),
              value: isSignedIn ? analytics?.avgProjectProgress ?? 0 : totalMembers,
              suffix: isSignedIn ? '%' : '',
            },
          ].map((m) => (
            <div key={m.label} className="bg-white dark:bg-[#121314] px-4 py-3.5 sm:px-5">
              <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {m.label}
              </p>
              <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-neutral-900 dark:text-white">
                {loading ? '—' : `${m.value}${m.suffix}`}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Charts Body */}
      <div className="p-5 sm:p-6">
        {loading ? (
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 h-[260px] rounded-xl bg-neutral-100 dark:bg-neutral-800/40 animate-pulse" />
            <div className="lg:col-span-5 h-[260px] rounded-xl bg-neutral-100 dark:bg-neutral-800/40 animate-pulse" />
          </div>
        ) : tab === 'engagement' ? (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              {/* Engagement by Discipline / Category */}
              <div className="lg:col-span-7 min-w-0 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                      {pick(
                        'Engagement by discipline',
                        'Engagement par discipline',
                        'Uruhara ku bisata'
                      )}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {pick(
                        'Toggle metrics below to compare interactions',
                        'Cliquez sur une mesure pour filtrer la courbe',
                        'Fyonda ku gipimo kugira ugereranye'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {seriesMeta.map((s) => {
                      const on = activeSeries[s.key];
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => toggleSeries(s.key)}
                          className={`inline-flex items-center gap-1.5 text-xs font-medium transition-opacity whitespace-nowrap ${
                            on
                              ? 'text-neutral-900 dark:text-neutral-100'
                              : 'text-neutral-400 dark:text-neutral-600 line-through'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{
                              backgroundColor: SERIES_COLORS[s.key],
                              opacity: on ? 1 : 0.35,
                            }}
                          />
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {!analytics?.categoryEngagement.length ? (
                  <div className="h-[240px] flex items-center justify-center rounded-xl border border-dashed border-neutral-200 dark:border-[#26292E] text-xs text-neutral-500">
                    {pick(
                      'No publication engagement recorded yet.',
                      'Aucune donnée d’engagement pour le moment.',
                      'Nta makuru y’uruhara araboneka.'
                    )}
                  </div>
                ) : (
                  <div className="h-[240px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.categoryEngagement}
                        margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                        <XAxis
                          dataKey="category"
                          tick={{ fontSize: 11, fill: '#9CA3AF' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#9CA3AF' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        {activeSeries.likes && (
                          <Bar
                            dataKey="likes"
                            name={pick('Likes', 'J’aime', 'Vyishimiwe')}
                            fill={SERIES_COLORS.likes}
                            radius={[4, 4, 0, 0]}
                          />
                        )}
                        {activeSeries.comments && (
                          <Bar
                            dataKey="comments"
                            name={pick('Comments', 'Commentaires', 'Ivyiyumviro')}
                            fill={SERIES_COLORS.comments}
                            radius={[4, 4, 0, 0]}
                          />
                        )}
                        {activeSeries.shares && (
                          <Bar
                            dataKey="shares"
                            name={pick('Shares', 'Partages', 'Vyasangiwe')}
                            fill={SERIES_COLORS.shares}
                            radius={[4, 4, 0, 0]}
                          />
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Top Engaged Artists */}
              <div className="lg:col-span-5 min-w-0 flex flex-col border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-[#222427] pt-5 lg:pt-0 lg:pl-6">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                      {pick(
                        'Most active artists',
                        'Artistes les plus engagés',
                        'Abahinga bakora cane'
                      )}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {pick(
                        'Weighted score (likes + comments×2 + shares×2)',
                        'Score pondéré (j’aime + comm.×2 + partages×2)',
                        'Igipimo c’uruhara rw’ibikorwa'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('artists')}
                    className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
                  >
                    {pick('Directory', 'Annuaire', 'Urutonde')}
                  </button>
                </div>

                {!analytics?.artistEngagement.length ? (
                  <div className="h-[240px] flex items-center justify-center rounded-xl border border-dashed border-neutral-200 dark:border-[#26292E] text-xs text-neutral-500">
                    {pick(
                      'No artist activity ranked yet.',
                      'Aucun classement disponible.',
                      'Nta rutonde ruraboneka.'
                    )}
                  </div>
                ) : (
                  <div className="h-[240px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.artistEngagement.map((a) => ({
                          ...a,
                          shortName: a.authorName.split(' ')[0].slice(0, 14),
                        }))}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                          stroke="rgba(148,163,184,0.16)"
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#9CA3AF' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="shortName"
                          width={74}
                          tick={{ fontSize: 11, fill: '#9CA3AF' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar
                          dataKey="score"
                          name={pick('Score', 'Score', 'Igipimo')}
                          fill="#168447"
                          radius={[0, 4, 4, 0]}
                          barSize={18}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Engagement Timeline Area Chart (shown when multiple dated points exist) */}
            {analytics && analytics.timelineTrend.length >= 2 && (
              <div className="pt-5 border-t border-neutral-200 dark:border-[#222427]">
                <div className="mb-3">
                  <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                    {pick(
                      'Engagement trend',
                      'Évolution de l’engagement',
                      'Ingene uruhara ruhindagurika'
                    )}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {pick(
                      'Recent interactions aggregated from synced SQLite posts',
                      'Interactions récentes calculées depuis SQLite',
                      'Ivyakozwe vuba biharurwa muri SQLite'
                    )}
                  </p>
                </div>
                <div className="h-[190px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={analytics.timelineTrend}
                      margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="uatLikesGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#C92335" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#C92335" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="uatCommentsGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#168447" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#168447" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis
                        dataKey="period"
                        tick={{ fontSize: 11, fill: '#9CA3AF' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#9CA3AF' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="likes"
                        name={pick('Likes', 'J’aime', 'Vyishimiwe')}
                        stroke="#C92335"
                        strokeWidth={2}
                        fill="url(#uatLikesGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="comments"
                        name={pick('Comments', 'Commentaires', 'Ivyiyumviro')}
                        stroke="#168447"
                        strokeWidth={2}
                        fill="url(#uatCommentsGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              {/* Project Progress (signed-in) OR Event Types (visitors) */}
              <div className="lg:col-span-7 min-w-0 flex flex-col">
                {isSignedIn && analytics && analytics.projectProgress.length > 0 ? (
                  <>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                          <Activity className="w-4 h-4 text-[#168447]" />
                          {pick(
                            'Project completion progress',
                            'Avancement des projets en cours',
                            'Intambwe y’imigambi iriko irakorwa'
                          )}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {pick(
                            'Live milestones synced from Firebase into SQLite',
                            'Progression synchronisée depuis Firebase vers SQLite',
                            'Amakuru y’imigambi avuye kuri Firebase'
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('projects')}
                        className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
                      >
                        {pick('View all', 'Tout voir', 'Raba vyose')}
                      </button>
                    </div>
                    <div className="space-y-3.5">
                      {analytics.projectProgress.slice(0, 5).map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => onNavigate('projects')}
                          className="w-full text-left group"
                        >
                          <div className="flex items-baseline justify-between gap-3 mb-1.5">
                            <span className="text-xs sm:text-sm font-medium text-neutral-900 dark:text-neutral-100 group-hover:text-[#C92335] transition-colors truncate">
                              {pr.title}
                            </span>
                            <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
                              {statusLabel(pr.status)} · {pr.progress}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-neutral-100 dark:bg-[#1E2024] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.max(4, Math.min(100, pr.progress))}%`,
                                backgroundColor:
                                  pr.progress >= 80
                                    ? '#168447'
                                    : pr.progress >= 40
                                      ? '#D97706'
                                      : '#C92335',
                              }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                          {pick(
                            'Activities by format',
                            'Activités par type',
                            'Ibikorwa ku bwoko'
                          )}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {pick(
                            'Festivals, stage events, workshops, and rehearsals',
                            'Festivals, spectacles, ateliers et répétitions',
                            'Iserukiramuco, ibirori, inyigisho n’imyimenyerezo'
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('activities')}
                        className="text-xs font-medium text-[#C92335] hover:underline whitespace-nowrap shrink-0"
                      >
                        {pick('Calendar', 'Agenda', 'Ikirangamisi')}
                      </button>
                    </div>
                    {eventTypeChartData.length === 0 ? (
                      <div className="h-[220px] flex items-center justify-center rounded-xl border border-dashed border-neutral-200 dark:border-[#26292E] text-xs text-neutral-500">
                        {pick(
                          'No activities recorded yet.',
                          'Aucune activité enregistrée.',
                          'Nta bikorwa birandikwa.'
                        )}
                      </div>
                    ) : (
                      <div className="h-[220px] w-full min-w-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={eventTypeChartData}
                            margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                            <XAxis
                              dataKey="name"
                              tick={{ fontSize: 11, fill: '#9CA3AF' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 11, fill: '#9CA3AF' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip content={<ChartTooltip />} />
                            <Bar
                              dataKey="count"
                              name={pick('Activities', 'Activités', 'Ibikorwa')}
                              fill="#C92335"
                              radius={[4, 4, 0, 0]}
                              barSize={36}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Event Status Donut */}
              <div className="lg:col-span-5 min-w-0 flex flex-col border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-[#222427] pt-5 lg:pt-0 lg:pl-6">
                <div className="mb-3">
                  <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                    {pick(
                      'Activity status',
                      'Statut des activités',
                      'Ingene ibikorwa bimeze'
                    )}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {pick(
                      'Distribution of scheduled events',
                      'Répartition des événements programmés',
                      'Urutonde rw’ibirori vyategekanijwe'
                    )}
                  </p>
                </div>
                {eventStatusChartData.length === 0 ? (
                  <div className="h-[210px] flex items-center justify-center rounded-xl border border-dashed border-neutral-200 dark:border-[#26292E] text-xs text-neutral-500">
                    {pick(
                      'No events scheduled yet.',
                      'Aucun événement programmé.',
                      'Nta birori birategekanwa.'
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
                    <div className="relative h-[180px] w-[180px] shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={eventStatusChartData}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={52}
                            outerRadius={76}
                            paddingAngle={3}
                            strokeWidth={0}
                          >
                            {eventStatusChartData.map((entry) => (
                              <Cell key={entry.key} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip content={<ChartTooltip />} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="font-mono text-2xl font-semibold tabular-nums text-neutral-900 dark:text-white leading-none">
                          {totalEvents}
                        </span>
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                          {pick('events', 'activités', 'ibikorwa')}
                        </span>
                      </div>
                    </div>
                    <div className="flex-1 w-full space-y-2">
                      {eventStatusChartData.map((s) => (
                        <div key={s.key} className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.name}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">
                            {s.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Department Members vs Artists Breakdown */}
            {analytics && analytics.departmentStats.length > 0 && (
              <div className="pt-5 border-t border-neutral-200 dark:border-[#222427]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm sm:text-[15px] font-semibold text-neutral-900 dark:text-white">
                      {pick(
                        'Members & artists by department',
                        'Membres & artistes par département',
                        'Abanywanyi n’abahinga ku bisata'
                      )}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {pick(
                        'Aggregated directly from local SQLite records',
                        'Calculé directement depuis la base locale SQLite',
                        'Biharurwa muri SQLite iri ku gikoresho'
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-neutral-600 dark:text-neutral-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#168447]" />
                      {pick('Members', 'Membres', 'Abanywanyi')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#C92335]" />
                      {pick('Artists', 'Artistes', 'Abahinga')}
                    </span>
                  </div>
                </div>
                <div className="h-[200px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.departmentStats}
                      margin={{ top: 6, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis
                        dataKey="shortName"
                        tick={{ fontSize: 11, fill: '#9CA3AF' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#9CA3AF' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar
                        dataKey="members"
                        name={pick('Members', 'Membres', 'Abanywanyi')}
                        fill="#168447"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="artists"
                        name={pick('Artists', 'Artistes', 'Abahinga')}
                        fill="#C92335"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
