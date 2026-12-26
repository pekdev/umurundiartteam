import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, BellRing, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { RichPushAlert } from '../lib/pushNotifications';
import type { AppView } from '../lib/types';
import { MediaImage } from './MediaImage';

function SingleAlertCard({
  alert,
  onDismiss,
  onOpen,
  logoUrl,
  orgName,
  nowLabel,
  dismissLabel,
}: {
  alert: RichPushAlert;
  onDismiss: (id: string) => void;
  onOpen: (alert: RichPushAlert) => void;
  logoUrl: string;
  orgName: string;
  nowLabel: string;
  dismissLabel: string;
}) {
  const durationMs = alert.durationMs || 6500;
  const [hovered, setHovered] = useState(false);
  const [progress, setProgress] = useState(100);
  const remainingRef = useRef(durationMs);
  const lastTickRef = useRef(Date.now());

  useEffect(() => {
    lastTickRef.current = Date.now();
    if (hovered) return;

    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - delta);
      const pct = (remainingRef.current / durationMs) * 100;
      setProgress(pct);
      if (remainingRef.current <= 0) {
        window.clearInterval(interval);
        onDismiss(alert.id);
      }
    }, 60);

    return () => window.clearInterval(interval);
  }, [alert.id, durationMs, hovered, onDismiss]);

  const isEmergency = alert.type === 'emergency';

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="status"
      aria-live={isEmergency ? 'assertive' : 'polite'}
      className="animate-view-enter"
    >
      <div
        onClick={() => onOpen(alert)}
        className={`relative overflow-hidden cursor-pointer rounded-2xl bg-[#111B21]/96 text-white shadow-2xl backdrop-blur-md transition-colors border ${
          isEmergency
            ? 'border-[#C92335]/80 hover:border-[#C92335]'
            : 'border-[#25D366]/35 hover:border-[#25D366]/70'
        }`}
      >
        <div className="p-3 flex items-start gap-3">
          {/* Left: App avatar + notification badge */}
          <div className="relative shrink-0 mt-0.5">
            <img
              src={logoUrl}
              alt={orgName}
              className="w-10 h-10 rounded-full object-cover border border-white/15"
            />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center ring-2 ring-[#111B21] ${
                isEmergency ? 'bg-[#C92335] text-white' : 'bg-[#25D366] text-[#081C15]'
              }`}
            >
              {isEmergency ? (
                <AlertTriangle className="w-2.5 h-2.5" />
              ) : (
                <BellRing className="w-2.5 h-2.5" />
              )}
            </span>
          </div>

          {/* Center: Title, sender, and 2-line preview */}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-white truncate">{alert.title}</p>
              <span
                className={`text-[10px] font-semibold shrink-0 ${
                  isEmergency ? 'text-[#F06C7A]' : 'text-[#25D366]'
                }`}
              >
                {nowLabel}
              </span>
            </div>
            {alert.actorName && (
              <p className="text-[11px] font-medium text-neutral-300 truncate">{alert.actorName}</p>
            )}
            <p className="text-xs text-neutral-200/90 line-clamp-2 leading-snug">{alert.body}</p>
          </div>

          {/* Right: Content thumbnail photo */}
          {alert.imageUrl && (
            <div className="w-12 h-12 rounded-lg overflow-hidden bg-black shrink-0 border border-white/10 mt-0.5">
              <MediaImage
                src={alert.imageUrl}
                alt={alert.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(alert.id);
            }}
            aria-label={dismissLabel}
            className="p-1 -mr-1 -mt-0.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Auto-dismiss progress bar */}
        <div className="h-[3px] w-full bg-white/10">
          <div
            className={`h-full transition-[width] duration-75 ease-linear ${
              isEmergency ? 'bg-[#C92335]' : 'bg-[#25D366]'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function PushAlertBanner() {
  const { activePushAlerts, dismissPushAlert, setActiveView, language, branding } = useApp();
  const isFr = language === 'fr';
  const isRn = language === 'rn';

  if (!activePushAlerts.length) return null;

  const nowLabel = isFr ? 'Maintenant' : isRn ? 'Ubu' : 'Now';
  const dismissLabel = isFr ? 'Fermer' : 'Dismiss';

  const handleOpen = (alert: RichPushAlert) => {
    if (alert.targetView) {
      setActiveView(alert.targetView as AppView);
    }
    dismissPushAlert(alert.id);
  };

  return (
    <div className="fixed top-3 left-3 right-3 sm:left-auto sm:right-4 sm:top-4 sm:w-[376px] z-[80] flex flex-col gap-2.5 pointer-events-none">
      {activePushAlerts.map((alert) => (
        <div key={alert.id} className="pointer-events-auto">
          <SingleAlertCard
            alert={alert}
            onDismiss={dismissPushAlert}
            onOpen={handleOpen}
            logoUrl={branding.logoUrl}
            orgName={branding.orgName}
            nowLabel={nowLabel}
            dismissLabel={dismissLabel}
          />
        </div>
      ))}
    </div>
  );
}
