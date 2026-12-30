import { useEffect, useRef, useState } from 'react';
import { Music2, Square } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  YOUTUBE_PLAY_EVENT,
  YOUTUBE_STOP_EVENT,
  type YouTubeSoundEventDetail,
} from '../lib/pushNotifications';

interface ActivePlayback {
  key: number;
  videoId: string;
  volume: number;
  durationSec: number;
}

/**
 * Lightweight YouTube iframe audio player used to play custom YouTube notification
 * snippets automatically and stop them after the configured duration.
 */
export function NotificationSoundPlayer() {
  const { language, pushVolume } = useApp();
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const clearStopTimer = () => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handlePlay = (ev: Event) => {
      const detail = (ev as CustomEvent<YouTubeSoundEventDetail>).detail;
      if (!detail?.videoId) return;
      clearStopTimer();
      const durationSec = Math.max(3, Math.min(20, detail.durationSec || 8));
      setPlayback({
        key: Date.now(),
        videoId: detail.videoId,
        volume: Math.max(0, Math.min(1, detail.volume)),
        durationSec,
      });
      stopTimerRef.current = window.setTimeout(() => {
        setPlayback(null);
        stopTimerRef.current = null;
      }, durationSec * 1000);
    };

    const handleStop = () => {
      clearStopTimer();
      setPlayback(null);
    };

    window.addEventListener(YOUTUBE_PLAY_EVENT, handlePlay);
    window.addEventListener(YOUTUBE_STOP_EVENT, handleStop);
    return () => {
      clearStopTimer();
      window.removeEventListener(YOUTUBE_PLAY_EVENT, handlePlay);
      window.removeEventListener(YOUTUBE_STOP_EVENT, handleStop);
    };
  }, []);

  // Push live volume updates to active YouTube iframe via postMessage
  useEffect(() => {
    if (!playback || !iframeRef.current?.contentWindow) return;
    const ytVol = Math.round(Math.max(0, Math.min(1, pushVolume)) * 100);
    try {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'setVolume', args: [ytVol] }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage restrictions
    }
  }, [pushVolume, playback]);

  const sendInitialVolume = () => {
    if (!playback || !iframeRef.current?.contentWindow) return;
    const ytVol = Math.round(Math.max(0, Math.min(1, playback.volume)) * 100);
    window.setTimeout(() => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'setVolume', args: [ytVol] }),
          '*'
        );
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      } catch {
        // ignore
      }
    }, 350);
  };

  if (!playback) return null;

  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    playback.videoId
  )}?autoplay=1&enablejsapi=1&rel=0&controls=0&playsinline=1&fs=0&modestbranding=1`;

  return (
    <div className="fixed bottom-4 left-4 z-[90] flex items-center gap-2.5 rounded-xl bg-[#111B21]/95 text-white border border-[#25D366]/45 shadow-xl px-3 py-2 backdrop-blur-sm">
      <iframe
        key={playback.key}
        ref={iframeRef}
        src={embedSrc}
        title="YouTube notification audio"
        allow="autoplay; encrypted-media"
        onLoad={sendInitialVolume}
        className="w-px h-px opacity-0 pointer-events-none absolute -left-full"
      />
      <Music2 className="w-4 h-4 text-[#25D366] shrink-0 animate-pulse" />
      <span className="text-xs font-medium whitespace-nowrap">
        {isFr
          ? 'Audio YouTube en cours…'
          : isRn
            ? 'Indirimbo ya YouTube iravuga…'
            : 'Playing YouTube alert…'}
      </span>
      <button
        type="button"
        onClick={() => {
          clearStopTimer();
          setPlayback(null);
        }}
        className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-[#C92335] px-2 py-1 text-[11px] font-semibold transition-colors"
      >
        <Square className="w-3 h-3 fill-current" />
        {isFr ? 'Stop' : isRn ? 'Hagarika' : 'Stop'}
      </button>
    </div>
  );
}
