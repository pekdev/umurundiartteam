import { useEffect, useState } from 'react';
import { Check, Link2, Music2, Play, Square, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  NOTIFICATION_SOUND_PRESETS,
  type NotificationSoundId,
} from '../lib/pushNotifications';

const DURATION_OPTIONS = [5, 8, 12, 15];

export function NotificationSoundPicker({
  variant = 'surface',
  compact = false,
}: {
  variant?: 'surface' | 'dark';
  compact?: boolean;
}) {
  const {
    language,
    pushSoundId,
    pushYoutubeUrl,
    pushYoutubeDuration,
    setPushSoundIdValue,
    setPushYoutubeUrlValue,
    setPushYoutubeDurationValue,
    previewNotificationSound,
    stopNotificationSound,
    toast,
  } = useApp();

  const [urlDraft, setUrlDraft] = useState(pushYoutubeUrl);
  useEffect(() => {
    setUrlDraft(pushYoutubeUrl);
  }, [pushYoutubeUrl]);

  const isFr = language === 'fr';
  const isRn = language === 'rn';
  const langKey: 'en' | 'fr' | 'rn' = isFr ? 'fr' : isRn ? 'rn' : 'en';

  const activeDraftId = extractYouTubeVideoId(urlDraft);
  const savedYoutubeId = extractYouTubeVideoId(pushYoutubeUrl);
  const isDark = variant === 'dark';

  const selectClass = isDark
    ? 'w-full rounded-lg bg-[#1A262D] border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#25D366]'
    : 'w-full rounded-lg bg-white dark:bg-[#191B1E] border border-neutral-300 dark:border-[#2E3237] px-2.5 py-2 text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#25D366]';

  const labelTextClass = isDark
    ? 'text-[11px] font-medium text-neutral-300'
    : 'text-xs font-medium text-neutral-600 dark:text-neutral-300';

  const handleSelectSound = (nextId: NotificationSoundId) => {
    setPushSoundIdValue(nextId);
    if (nextId !== 'youtube') {
      previewNotificationSound(nextId);
    } else if (savedYoutubeId) {
      previewNotificationSound('youtube');
    }
  };

  const handleSaveYoutube = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      setPushYoutubeUrlValue('');
      toast(
        isFr ? 'Lien YouTube effacé.' : isRn ? 'Link ya YouTube yasibwe.' : 'YouTube link cleared.',
        'info'
      );
      return;
    }
    const id = extractYouTubeVideoId(trimmed);
    if (!id) {
      toast(
        isFr
          ? 'Lien YouTube invalide. Collez un lien youtube.com ou youtu.be.'
          : isRn
            ? 'Link ya YouTube si yo. Shiramwo link ya youtube.com canke youtu.be.'
            : 'Invalid YouTube link. Paste a youtube.com or youtu.be URL.',
        'error'
      );
      return;
    }
    setPushYoutubeUrlValue(trimmed);
    setPushSoundIdValue('youtube');
    toast(
      isFr
        ? 'Audio YouTube enregistré pour vos notifications !'
        : isRn
          ? 'Indirimbo ya YouTube yabitswe ku makuru yawe!'
          : 'YouTube alert sound saved!',
      'success'
    );
  };

  const handlePreview = () => {
    if (pushSoundId === 'youtube') {
      const candidate = urlDraft.trim() || pushYoutubeUrl;
      const id = extractYouTubeVideoId(candidate);
      if (!id) {
        toast(
          isFr
            ? 'Collez un lien YouTube valide avant de tester.'
            : isRn
              ? 'Shiramwo link ya YouTube imbere yo kugerageza.'
              : 'Paste a valid YouTube link before testing.',
          'error'
        );
        return;
      }
      if (candidate !== pushYoutubeUrl) {
        setPushYoutubeUrlValue(candidate);
      }
      previewNotificationSound('youtube', candidate);
      return;
    }
    previewNotificationSound(pushSoundId);
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex items-center justify-between gap-2">
        <label className={`${labelTextClass} flex items-center gap-1.5`}>
          <Music2 className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
          <span>
            {isFr
              ? 'Son / chanson de notification'
              : isRn
                ? 'Ijwi / indirimbo y’ubutumwa'
                : 'Notification Sound / Song'}
          </span>
        </label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handlePreview}
            title={isFr ? 'Écouter le son' : 'Preview sound'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              isDark
                ? 'bg-[#25D366]/15 text-[#25D366] hover:bg-[#25D366]/25 border border-[#25D366]/40'
                : 'bg-[#25D366]/12 text-[#168447] dark:text-[#25D366] hover:bg-[#25D366]/20 border border-[#25D366]/40'
            }`}
          >
            <Play className="w-3 h-3 fill-current" />
            {isFr ? 'Écouter' : isRn ? 'Umviriza' : 'Preview'}
          </button>
          {pushSoundId === 'youtube' && (
            <button
              type="button"
              onClick={stopNotificationSound}
              title={isFr ? 'Arrêter' : 'Stop'}
              className={`p-1 rounded-md border transition-colors ${
                isDark
                  ? 'border-white/20 text-neutral-300 hover:bg-white/10'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#191B1E]'
              }`}
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          )}
        </div>
      </div>

      <select
        value={pushSoundId}
        onChange={(e) => handleSelectSound(e.target.value as NotificationSoundId)}
        aria-label={isFr ? 'Choisir le son de notification' : 'Choose notification sound'}
        className={selectClass}
      >
        {NOTIFICATION_SOUND_PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.label[langKey]}
          </option>
        ))}
      </select>

      {pushSoundId === 'youtube' ? (
        <div
          className={`rounded-lg border p-2.5 space-y-2 ${
            isDark
              ? 'bg-[#0F171C] border-white/10'
              : 'bg-neutral-50 dark:bg-[#17191C] border-neutral-200 dark:border-[#24272B]'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... ou youtu.be/..."
              className={`flex-1 min-w-0 bg-transparent text-xs focus:outline-none ${
                isDark
                  ? 'text-white placeholder:text-neutral-500'
                  : 'text-neutral-900 dark:text-white placeholder:text-neutral-400'
              }`}
            />
            <button
              type="button"
              onClick={handleSaveYoutube}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#168447] hover:bg-[#176B42] text-white text-[11px] font-semibold shrink-0 transition-colors"
            >
              <Check className="w-3 h-3" />
              {isFr ? 'Enregistrer' : isRn ? 'Bika' : 'Save'}
            </button>
          </div>

          {activeDraftId ? (
            <div className="flex items-center gap-2.5 pt-1">
              <img
                src={getYouTubeThumbnailUrl(activeDraftId)}
                alt="YouTube preview"
                className="w-16 h-10 rounded-md object-cover border border-white/10 shrink-0 bg-black"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p
                  className={`text-[11px] font-medium truncate ${
                    isDark ? 'text-[#25D366]' : 'text-[#168447] dark:text-[#25D366]'
                  }`}
                >
                  {isFr
                    ? `Lien YouTube prêt (${activeDraftId})`
                    : isRn
                      ? `Link ya YouTube irakora (${activeDraftId})`
                      : `YouTube audio ready (${activeDraftId})`}
                </p>
                <div className="flex items-center gap-1 flex-wrap">
                  <Volume2 className="w-3 h-3 text-neutral-400 shrink-0" />
                  <span className="text-[10px] text-neutral-400 mr-0.5">
                    {isFr ? 'Durée:' : isRn ? 'Umwanya:' : 'Length:'}
                  </span>
                  {DURATION_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPushYoutubeDurationValue(sec)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                        pushYoutubeDuration === sec
                          ? 'bg-[#25D366] text-[#081C15]'
                          : isDark
                            ? 'bg-white/10 text-neutral-300 hover:bg-white/20'
                            : 'bg-neutral-200 dark:bg-[#24272B] text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className={`text-[11px] leading-snug ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
              {urlDraft.trim()
                ? isFr
                  ? 'Lien YouTube non reconnu — vérifiez l’URL collée.'
                  : isRn
                    ? 'Link ya YouTube ntiyemewe — subira uyirabe.'
                    : 'Unrecognized YouTube URL — check the pasted link.'
                : isFr
                  ? 'Collez un lien YouTube (chanson, audio, short ou musique). Hors ligne, le carillon classique prend le relais.'
                  : isRn
                    ? 'Shiramwo link ya YouTube. Nta internet, inzogera isanzwe iravuga.'
                    : 'Paste any YouTube link (song, audio, or short). Classic chime plays automatically if offline.'}
            </p>
          )}
        </div>
      ) : (
        <p className={`text-[11px] leading-snug ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
          {NOTIFICATION_SOUND_PRESETS.find((p) => p.id === pushSoundId)?.description[langKey]}
        </p>
      )}
    </div>
  );
}
