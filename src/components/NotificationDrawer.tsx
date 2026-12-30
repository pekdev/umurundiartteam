import { useState } from 'react';
import { doc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Play,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import {
  resolveNotificationMedia,
  TEST_NOTIFICATION_SCENARIOS,
} from '../lib/pushNotifications';
import type { AppView, NotificationItem } from '../lib/types';
import { MediaImage } from './MediaImage';
import { Modal } from './Modal';
import { NotificationSoundPicker } from './NotificationSoundPicker';

const SOCIAL_TYPES = new Set(['like', 'comment', 'reply', 'mention', 'follow', 'department']);

export function NotificationDrawer({
  open,
  onClose,
  notifications,
}: {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
}) {
  const { t } = useTranslation();
  const {
    setActiveView,
    language,
    branding,
    pushPermission,
    pushEnabled,
    pushSoundEnabled,
    pushVolume,
    setPushVolumeValue,
    togglePushSound,
    simulatedNotifications,
    markSimulatedNotificationsRead,
    clearSimulatedNotifications,
    enablePushNotifications,
    disablePushNotifications,
    sendTestPushNotification,
  } = useApp();
  const [filter, setFilter] = useState<'all' | 'social' | 'org'>('all');
  const [selectedScenario, setSelectedScenario] = useState<string>(
    TEST_NOTIFICATION_SCENARIOS[0].id
  );
  const [simulating, setSimulating] = useState(false);
  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const langKey: 'en' | 'fr' | 'rn' = isFr ? 'fr' : isRn ? 'rn' : 'en';

  const unread = notifications.filter((n) => !n.isRead);
  const unreadSimulated = simulatedNotifications.filter((n) => !n.isRead);
  const filtered = notifications.filter((n) => {
    if (filter === 'social') return SOCIAL_TYPES.has(n.type);
    if (filter === 'org') return !SOCIAL_TYPES.has(n.type);
    return true;
  });

  const handleSimulatePush = async (scenarioId?: string) => {
    setSimulating(true);
    try {
      await sendTestPushNotification(scenarioId);
    } finally {
      window.setTimeout(() => setSimulating(false), 300);
    }
  };

  const handleOpen = async (n: NotificationItem) => {
    if (!n.isRead) {
      try {
        await updateDoc(doc(db, 'notifications', n.id), { isRead: true });
      } catch {
        // non-fatal
      }
    }
    if (n.targetView) {
      setActiveView(n.targetView as AppView);
    }
    onClose();
  };

  const markAllRead = async () => {
    if (unreadSimulated.length > 0) {
      markSimulatedNotificationsRead();
    }
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const n of unread) {
        batch.update(doc(db, 'notifications', n.id), { isRead: true });
      }
      await batch.commit();
    } catch {
      // non-fatal
    }
  };

  const pushLabel =
    pushPermission === 'unsupported'
      ? isFr
        ? 'Notifications externes non prises en charge sur ce navigateur (aperçu interne actif).'
        : isRn
          ? 'Amakuru yo hanze ntiyemewe kuri iyi navigateur.'
          : 'External OS notifications are unsupported in this browser (in-app preview active).'
      : pushPermission === 'denied'
        ? isFr
          ? 'Notifications externes bloquées — cliquez sur l’icône cadenas de l’URL → Notifications → Autoriser.'
          : isRn
            ? 'Amakuru yaranse — kanda ku gikoresho c’urufunguzo → Notifications → Emera.'
            : 'External notifications blocked — click the browser lock icon → Notifications → Allow.'
        : pushEnabled
          ? isFr
            ? 'Notifications automatiques actives (navigateur + in-app).'
            : isRn
              ? 'Amakuru yikora arakora (hanze na imbere).'
              : 'Automatic notifications active (browser & in-app).'
          : isFr
            ? 'Activation automatique au prochain clic — ou cliquez sur Autoriser.'
            : isRn
              ? 'Biza kwikora — canke kanda kuri Emera.'
              : 'Auto-enables on your next click — or click Authorize now.';

  return (
    <Modal open={open} onClose={onClose} title={t('notifications.title')} maxWidthClass="max-w-md">
      <div className="space-y-4">
        {/* Push Notifications Permission & Volume */}
        <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#17191C] border border-neutral-200 dark:border-[#24272B] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {pushEnabled ? (
                <BellRing className="w-4 h-4 text-[#168447] shrink-0" />
              ) : (
                <BellOff className="w-4 h-4 text-neutral-400 shrink-0" />
              )}
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-200 leading-snug">
                {pushLabel}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {pushPermission !== 'unsupported' && pushPermission !== 'denied' && (
                <button
                  type="button"
                  onClick={() =>
                    pushEnabled ? disablePushNotifications() : void enablePushNotifications()
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    pushEnabled
                      ? 'border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200'
                      : 'bg-[#168447] hover:bg-[#176B42] text-white'
                  }`}
                >
                  {pushEnabled
                    ? isFr
                      ? 'Désactiver'
                      : isRn
                        ? 'Hagarika'
                        : 'Pause'
                    : isFr
                      ? 'Autoriser'
                      : isRn
                        ? 'Emera'
                        : 'Authorize'}
                </button>
              )}
              <button
                type="button"
                onClick={togglePushSound}
                title={
                  pushSoundEnabled
                    ? isFr
                      ? 'Couper le son'
                      : 'Mute notification sound'
                    : isFr
                      ? 'Activer le son'
                      : 'Enable notification sound'
                }
                className={`p-1.5 rounded-lg border transition-colors ${
                  pushSoundEnabled
                    ? 'border-[#25D366]/50 bg-[#25D366]/10 text-[#168447] dark:text-[#25D366]'
                    : 'border-neutral-300 dark:border-neutral-700 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-[#23262B]'
                }`}
              >
                {pushSoundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-neutral-500 shrink-0">
              {isFr ? 'Volume' : isRn ? 'Ijwi' : 'Volume'}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(pushVolume * 100)}
              onChange={(e) => setPushVolumeValue(Number(e.target.value) / 100)}
              aria-label="Notification volume"
              className="flex-1 accent-[#25D366] h-1.5 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-neutral-500 w-8 text-right tabular-nums">
              {Math.round(pushVolume * 100)}%
            </span>
          </div>

          <div className="pt-2 border-t border-neutral-200 dark:border-[#24272B]">
            <NotificationSoundPicker compact />
          </div>
        </div>

        {/* WhatsApp-style Push Alert Simulator with 12 Scenarios */}
        <div className="p-3 rounded-xl bg-[#111B21] text-white border border-[#25D366]/30 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                {isFr
                  ? 'Simulateur d’alerte (12 scénarios)'
                  : isRn
                    ? 'Igerageza ry’ubutumwa (12)'
                    : 'Alert Simulator (12 Scenarios)'}
              </p>
              <p className="text-[11px] text-neutral-300/90 leading-snug">
                {pushSoundEnabled
                  ? isFr
                    ? 'Bannière empilable, barre de progression, photo et son prêts.'
                    : isRn
                      ? 'Ikarata, ifoto n’ijwi birakora.'
                      : 'Stacked banner, progress bar, thumbnail, and audio chime ready.'
                  : isFr
                    ? 'Son muet — activez le haut-parleur pour l’audio.'
                    : isRn
                      ? 'Ijwi rirazimye — kanda ku kirangururajwi.'
                      : 'Sound is muted — toggle speaker above to hear the chime.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSimulatePush()}
              title={isFr ? 'Cycle rapide' : 'Quick random preview'}
              className="p-1.5 rounded-lg border border-white/15 text-neutral-200 hover:bg-white/10 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={selectedScenario}
              onChange={(e) => setSelectedScenario(e.target.value)}
              aria-label={isFr ? 'Scénario de test' : 'Test notification scenario'}
              className="flex-1 rounded-lg bg-[#1A262D] border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#25D366]"
            >
              {TEST_NOTIFICATION_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label[langKey]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleSimulatePush(selectedScenario)}
              disabled={simulating}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-[#081C15] text-xs font-bold transition-colors shrink-0 disabled:opacity-75 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {isFr ? 'Tester' : isRn ? 'Gerageza' : 'Test Notification'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-[#191B1E] p-0.5 rounded-lg">
            {([
              { id: 'all', label: isFr ? 'Tout' : isRn ? 'Vyose' : 'All' },
              { id: 'social', label: isFr ? 'Social' : isRn ? 'Ikibano' : 'Social' },
              { id: 'org', label: isFr ? 'Club & Système' : isRn ? 'Umugwi' : 'Club & System' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  filter === tab.id
                    ? 'bg-white dark:bg-[#2A2D32] text-neutral-900 dark:text-white'
                    : 'text-neutral-500'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {(unread.length > 0 || unreadSimulated.length > 0) && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#168447] hover:underline shrink-0"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              {t('notifications.markAllRead')}
            </button>
          )}
        </div>

        {simulatedNotifications.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#168447] dark:text-[#25D366]">
                {isFr
                  ? `Aperçus simulés (${simulatedNotifications.length})`
                  : isRn
                    ? `Ibigeragejwe (${simulatedNotifications.length})`
                    : `Simulated Previews (${simulatedNotifications.length})`}
              </span>
              <button
                type="button"
                onClick={clearSimulatedNotifications}
                className="text-neutral-500 hover:text-[#C92335] hover:underline"
              >
                {isFr ? 'Effacer' : isRn ? 'Siba' : 'Clear'}
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {simulatedNotifications.map((sim) => (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => {
                    markSimulatedNotificationsRead();
                    if (sim.targetView) setActiveView(sim.targetView as AppView);
                    onClose();
                  }}
                  className={`w-full p-2.5 text-left transition-colors flex items-start gap-3 rounded-xl border ${
                    sim.type === 'emergency'
                      ? 'bg-[#C92335]/8 border-[#C92335]/35 hover:border-[#C92335]/70'
                      : 'bg-[#25D366]/8 border-[#25D366]/25 hover:border-[#25D366]/55'
                  } ${sim.isRead ? 'opacity-70' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                        {sim.title}
                      </p>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          sim.type === 'emergency' ? 'text-[#C92335]' : 'text-[#25D366]'
                        }`}
                      >
                        {sim.isRead
                          ? isFr
                            ? 'Lu'
                            : 'Read'
                          : isFr
                            ? 'Test'
                            : isRn
                              ? 'Igerageza'
                              : 'New'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5 line-clamp-2">
                      {sim.body}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                      {sim.actorName} · {isFr ? 'À l’instant' : isRn ? 'Ubu' : 'Just now'}
                    </p>
                  </div>
                  {sim.imageUrl && (
                    <div className="w-12 h-12 rounded-lg overflow-hidden bg-black shrink-0 border border-white/15">
                      <MediaImage
                        src={sim.imageUrl}
                        alt={sim.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          simulatedNotifications.length === 0 && (
            <div className="py-10 text-center text-neutral-500 space-y-2">
              <Bell className="w-6 h-6 mx-auto opacity-50" />
              <p className="text-sm">{t('notifications.empty')}</p>
            </div>
          )
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 max-h-[50vh] overflow-y-auto">
            {filtered.map((n) => {
              const thumbUrl = resolveNotificationMedia(n, branding.logoUrl);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleOpen(n)}
                  className={`w-full py-3 text-left transition-colors flex items-start gap-3 hover:bg-neutral-50 dark:hover:bg-[#17191C] px-1 rounded-lg ${
                    n.isRead ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                        {n.title}
                      </p>
                      {!n.isRead && (
                        <span className="text-[10px] font-semibold text-[#25D366] shrink-0">
                          {t('notifications.new')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-2">
                      {n.body}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                      <span className="capitalize">{n.type.replace('_', ' ')}</span> · {n.actorName}
                      {n.createdAt?.toDate
                        ? ` · ${n.createdAt.toDate().toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-black shrink-0 border border-neutral-200 dark:border-[#24272B]">
                    <MediaImage
                      src={thumbUrl}
                      alt={n.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
