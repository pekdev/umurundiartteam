import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BellRing,
  Check,
  Copy,
  Edit3,
  Hash,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MediaImage } from '../components/MediaImage';
import { useApp } from '../context/AppContext';
import { BRAND_ASSETS } from '../lib/assets';
import { pushNotification } from '../lib/audit';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/mediaUpload';
import {
  isQuotaExceededError,
  isQuotaExceededRecently,
  markQuotaExceeded,
  readCache,
  readCacheStale,
  writeCache,
} from '../lib/readCache';
import type { MemberPublic, MessageItem } from '../lib/types';

const CHANNELS = [
  { id: 'general', label: 'general', desc: 'All club members & discussions' },
  { id: 'slam-poetry', label: 'slam-poetry', desc: 'Writers, poets & open mic prep' },
  { id: 'music-studio', label: 'music-studio', desc: 'Vocalists & audio producers' },
  { id: 'events-team', label: 'events-team', desc: 'Logistics & festival coordination' },
];

const QUICK_EMOJIS = ['👏', '🔥', '🎵', '🎭', '❤️', '🙌', '✨', '👍'];

function getDmChannelKey(uidA: string, uidB: string): string {
  return ['dm', uidA, uidB].sort().join('__');
}

function getDayLabel(date: Date, isFr: boolean): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return isFr ? 'Aujourd’hui' : 'Today';
  if (date.toDateString() === yesterday.toDateString()) return isFr ? 'Hier' : 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function MessagesView() {
  const { t } = useTranslation();
  const {
    user,
    profile,
    isAdmin,
    notifications,
    branding,
    language,
    pushPermission,
    enablePushNotifications,
    openAuthModal,
    openLightbox,
    toast,
  } = useApp();
  const isFr = language === 'fr';

  const [mode, setMode] = useState<'channel' | 'direct'>('channel');
  const [channel, setChannel] = useState('general');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [members, setMembers] = useState<MemberPublic[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<MemberPublic | null>(null);
  const [channelMessages, setChannelMessages] = useState<MessageItem[]>([]);
  const [dmSent, setDmSent] = useState<MessageItem[]>([]);
  const [dmReceived, setDmReceived] = useState<MessageItem[]>([]);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [pendingImage, setPendingImage] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Load active club members for 1-on-1 direct messaging with local cache
  useEffect(() => {
    if (!user) return;
    let active = true;
    const cacheKey = 'messages_members_v1';
    const fresh = readCache<MemberPublic[]>(cacheKey, 10 * 60 * 1000);
    const stale = fresh || readCacheStale<MemberPublic[]>(cacheKey);

    if (stale) {
      const list = stale.filter((m) => m.uid !== user.uid);
      setMembers(list);
      setSelectedPeer((prev) => prev || list[0] || null);
    }
    if (fresh || isQuotaExceededRecently()) return;

    async function loadMembers() {
      try {
        const snap = await getDocs(
          query(collection(db, 'members'), where('status', '==', 'active'), limit(80))
        );
        if (!active) return;
        const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemberPublic, 'id'>) }));
        all.sort((a, b) => a.displayName.localeCompare(b.displayName));
        writeCache(cacheKey, all);
        const list = all.filter((m) => m.uid !== user!.uid);
        setMembers(list);
        setSelectedPeer((prev) => prev || list[0] || null);
      } catch (error) {
        if (isQuotaExceededError(error)) markQuotaExceeded();
        else console.warn('Members load warning in messages:', error);
      }
    }
    void loadMembers();
    return () => {
      active = false;
    };
  }, [user]);

  // Subscribe to active channel messages
  useEffect(() => {
    if (!user || mode !== 'channel' || isQuotaExceededRecently()) return;
    const q = query(
      collection(db, 'messages'),
      where('visibility', '==', 'channel'),
      where('channel', '==', channel),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MessageItem, 'id'>),
        }));
        list.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        setChannelMessages(list);
      },
      (error) => {
        if (isQuotaExceededError(error)) markQuotaExceeded();
        else handleFirestoreError(error, OperationType.LIST, 'messages');
      }
    );
    return unsub;
  }, [user, mode, channel]);

  // Subscribe to user's sent & received direct messages separately
  useEffect(() => {
    if (!user || mode !== 'direct' || isQuotaExceededRecently()) return;
    const sentQ = query(
      collection(db, 'messages'),
      where('visibility', '==', 'direct'),
      where('senderUid', '==', user.uid),
      limit(80)
    );
    const recvQ = query(
      collection(db, 'messages'),
      where('visibility', '==', 'direct'),
      where('recipientUid', '==', user.uid),
      limit(80)
    );

    const unsubSent = onSnapshot(
      sentQ,
      (snap) => {
        setDmSent(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MessageItem, 'id'>) })));
      },
      (error) => {
        if (isQuotaExceededError(error)) markQuotaExceeded();
      }
    );

    const unsubRecv = onSnapshot(
      recvQ,
      (snap) => {
        setDmReceived(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MessageItem, 'id'>) }))
        );
      },
      (error) => {
        if (isQuotaExceededError(error)) markQuotaExceeded();
      }
    );

    return () => {
      unsubSent();
      unsubRecv();
    };
  }, [user, mode]);

  const activeDmKey = user && selectedPeer ? getDmChannelKey(user.uid, selectedPeer.uid) : '';

  const visibleMessages = useMemo(() => {
    if (mode === 'channel') return channelMessages;
    if (!activeDmKey) return [];
    const merged = new Map<string, MessageItem>();
    for (const m of [...dmSent, ...dmReceived]) {
      if (m.channel === activeDmKey) merged.set(m.id, m);
    }
    return Array.from(merged.values()).sort(
      (a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)
    );
  }, [mode, channelMessages, dmSent, dmReceived, activeDmKey]);

  // Mark unread DM notifications from the currently open peer as read
  useEffect(() => {
    if (!user || mode !== 'direct' || !selectedPeer) return;
    const unreadFromPeer = notifications.filter(
      (n) => n.type === 'message' && !n.isRead && n.actorName === selectedPeer.displayName
    );
    if (unreadFromPeer.length === 0) return;
    void (async () => {
      try {
        const batch = writeBatch(db);
        for (const n of unreadFromPeer) {
          batch.update(doc(db, 'notifications', n.id), { isRead: true });
        }
        await batch.commit();
      } catch {
        // non-fatal
      }
    })();
  }, [user, mode, selectedPeer, notifications]);

  const memberPhotoMap = useMemo(() => {
    const map = new Map<string, string>();
    if (user && profile?.photoUrl) map.set(user.uid, profile.photoUrl);
    for (const m of members) {
      if (m.photoUrl) map.set(m.uid, m.photoUrl);
    }
    return map;
  }, [members, user, profile?.photoUrl]);

  const unreadDmCount = useMemo(
    () => notifications.filter((n) => n.type === 'message' && !n.isRead).length,
    [notifications]
  );

  const peerUnreadMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of notifications) {
      if (n.type === 'message' && !n.isRead && n.actorName) {
        map.set(n.actorName, (map.get(n.actorName) || 0) + 1);
      }
    }
    return map;
  }, [notifications]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CHANNELS;
    return CHANNELS.filter(
      (c) => c.label.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        (m.department || '').toLowerCase().includes(q) ||
        (m.discipline || '').toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, mode, channel, selectedPeer?.uid]);

  if (!user) {
    return (
      <div className="py-16 text-center max-w-md mx-auto space-y-4">
        <Lock className="w-8 h-8 mx-auto text-neutral-400" />
        <h2 className="font-display text-xl font-semibold">{t('messages.title')}</h2>
        <p className="text-sm text-neutral-500">{t('messages.signInNote')}</p>
        <button
          type="button"
          onClick={() =>
            openAuthModal(
              'signin',
              isFr
                ? 'Connectez-vous avec un compte membre pour accéder à la messagerie de l’équipe.'
                : 'Sign in with a member account to access team channels and direct messages.'
            )
          }
          className="px-5 py-2.5 rounded-lg text-sm font-medium bg-[#C92335] text-white"
        >
          {t('nav.signIn')}
        </button>
      </div>
    );
  }

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const compressed = await compressImageFile(file, 900, 140000);
      setPendingImage(compressed);
      inputRef.current?.focus();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to attach image', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const resetComposer = () => {
    setText('');
    setReplyTo(null);
    setEditingMsg(null);
    setPendingImage('');
    setEmojiOpen(false);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const rawText = text.trim();
    const cleanText = (rawText || (pendingImage ? (isFr ? '📷 Photo' : '📷 Photo') : '')).slice(0, 1200);
    if (!cleanText) return;
    if (mode === 'direct' && !selectedPeer && !editingMsg) return;

    setSending(true);
    const senderName = profile?.displayName || user.displayName || 'Member';
    try {
      if (editingMsg) {
        await updateDoc(doc(db, 'messages', editingMsg.id), {
          text: cleanText,
          editedAt: serverTimestamp(),
        });
        toast(isFr ? 'Message modifié' : 'Message updated', 'success');
        resetComposer();
        return;
      }

      const extraFields: Record<string, string> = {};
      if (replyTo) {
        extraFields.replyToId = replyTo.id;
        extraFields.replyToSender = (replyTo.senderName || 'Member').slice(0, 100);
        extraFields.replyToText = (replyTo.text || '').slice(0, 200);
      }
      if (pendingImage) {
        extraFields.imageUrl = pendingImage;
      }

      if (mode === 'channel') {
        await addDoc(collection(db, 'messages'), {
          channel,
          senderUid: user.uid,
          senderName: senderName.slice(0, 100),
          recipientUid: '',
          text: cleanText,
          visibility: 'channel',
          ...extraFields,
          createdAt: serverTimestamp(),
        });
      } else if (selectedPeer) {
        const dmKey = getDmChannelKey(user.uid, selectedPeer.uid);
        await addDoc(collection(db, 'messages'), {
          channel: dmKey,
          senderUid: user.uid,
          senderName: senderName.slice(0, 100),
          recipientUid: selectedPeer.uid,
          text: cleanText,
          visibility: 'direct',
          ...extraFields,
          createdAt: serverTimestamp(),
        });
        await pushNotification({
          recipientUid: selectedPeer.uid,
          actorName: senderName,
          type: 'message',
          title: isFr ? `Nouveau message de ${senderName}` : `Direct message from ${senderName}`,
          body: cleanText.slice(0, 160),
          targetView: 'messages',
        });
      }
      resetComposer();
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markQuotaExceeded();
        toast(
          isFr
            ? 'Quota quotidien atteint. Réessayez plus tard.'
            : 'Daily database quota reached. Try again after reset.',
          'info'
        );
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'messages');
      }
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (m: MessageItem) => {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === m.id ? null : prev)), 1500);
    } catch {
      toast(isFr ? 'Impossible de copier' : 'Unable to copy message', 'error');
    }
  };

  const handleDelete = async (msgId: string) => {
    try {
      await deleteDoc(doc(db, 'messages', msgId));
      setConfirmDeleteId(null);
      toast(isFr ? 'Message supprimé' : 'Message deleted', 'info');
    } catch {
      toast(isFr ? 'Échec de la suppression' : 'Could not delete message', 'error');
    }
  };

  const startEdit = (m: MessageItem) => {
    setReplyTo(null);
    setPendingImage('');
    setEditingMsg(m);
    setText(m.text);
    inputRef.current?.focus();
  };

  const startReply = (m: MessageItem) => {
    setEditingMsg(null);
    setReplyTo(m);
    inputRef.current?.focus();
  };

  const activeChannelMeta = CHANNELS.find((c) => c.id === channel) || CHANNELS[0];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header + Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold truncate">
            {t('messages.title')}
          </h1>
          {unreadDmCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#C92335] text-white text-[11px] font-bold tabular-nums">
              {unreadDmCount} {isFr ? 'non lu' : 'unread'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {pushPermission !== 'granted' && pushPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void enablePushNotifications()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#25D366]/15 text-[#168447] dark:text-[#25D366] border border-[#25D366]/40 hover:bg-[#25D366]/25 transition-colors whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              {isFr ? 'Activer alertes externes' : 'Enable External Alerts'}
            </button>
          )}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#181A1D] border border-neutral-200 dark:border-[#222427]">
            <button
              type="button"
              onClick={() => {
                setMode('channel');
                setMobileChatOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'channel'
                  ? 'bg-[#C92335] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Hash className="w-3.5 h-3.5" />
              {t('messages.channels')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('direct');
                setMobileChatOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'direct'
                  ? 'bg-[#C92335] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t('messages.direct')}</span>
              {unreadDmCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-white text-[#C92335] text-[10px] font-bold tabular-nums leading-none">
                  {unreadDmCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="grid lg:grid-cols-12 gap-4 h-[calc(100dvh-13.5rem)] lg:h-[calc(100vh-13.5rem)] min-h-[480px]">
        {/* Left Conversation Sidebar (always shown on desktop; toggled on mobile) */}
        <aside
          className={`lg:col-span-4 xl:col-span-3 bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl flex flex-col overflow-hidden ${
            mobileChatOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-neutral-200 dark:border-[#222427]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  mode === 'channel'
                    ? isFr
                      ? 'Rechercher un canal...'
                      : 'Search channels...'
                    : isFr
                      ? 'Rechercher un membre...'
                      : 'Search members...'
                }
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-neutral-50 dark:bg-[#181A1D] border border-neutral-200 dark:border-[#26292E] text-xs focus:outline-none focus:border-[#C92335]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {mode === 'channel' ? (
              filteredChannels.length === 0 ? (
                <p className="text-xs text-neutral-500 text-center py-8">{t('common.noData')}</p>
              ) : (
                filteredChannels.map((c) => {
                  const active = channel === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setChannel(c.id);
                        setMobileChatOpen(true);
                        resetComposer();
                      }}
                      className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors ${
                        active
                          ? 'bg-[#C92335] text-white'
                          : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#181A1D]'
                      }`}
                    >
                      <Hash className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{c.label}</p>
                        <p
                          className={`text-[11px] truncate ${
                            active ? 'text-white/80' : 'text-neutral-500'
                          }`}
                        >
                          {c.desc}
                        </p>
                      </div>
                    </button>
                  );
                })
              )
            ) : filteredMembers.length === 0 ? (
              <p className="text-xs text-neutral-500 text-center py-8">{t('common.noData')}</p>
            ) : (
              filteredMembers.map((m) => {
                const selected = selectedPeer?.uid === m.uid;
                const unreadForPeer = peerUnreadMap.get(m.displayName) || 0;
                return (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() => {
                      setSelectedPeer(m);
                      setMobileChatOpen(true);
                      resetComposer();
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left transition-colors ${
                      selected
                        ? 'bg-[#C92335] text-white'
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#181A1D]'
                    }`}
                  >
                    <MediaImage
                      src={m.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                      alt={m.displayName}
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{m.displayName}</p>
                      <p
                        className={`text-[11px] truncate ${
                          selected ? 'text-white/80' : 'text-neutral-500'
                        }`}
                      >
                        {m.discipline} · {m.department}
                      </p>
                    </div>
                    {unreadForPeer > 0 && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums shrink-0 ${
                          selected ? 'bg-white text-[#C92335]' : 'bg-[#C92335] text-white'
                        }`}
                      >
                        {unreadForPeer}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Active Chat Pane */}
        <section
          className={`lg:col-span-8 xl:col-span-9 bg-white dark:bg-[#121314] border border-neutral-200 dark:border-[#222427] rounded-xl flex flex-col overflow-hidden ${
            mobileChatOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Chat Header */}
          <div className="px-3.5 sm:px-5 py-3 border-b border-neutral-200 dark:border-[#222427] flex items-center justify-between gap-3 bg-neutral-50/70 dark:bg-[#15171A]">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                aria-label="Back to conversations"
                className="lg:hidden p-1.5 -ml-1 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              {mode === 'channel' ? (
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold flex items-center gap-1.5 truncate">
                    <Hash className="w-4 h-4 text-[#C92335] shrink-0" />
                    {activeChannelMeta.label}
                  </h2>
                  <p className="text-[11px] text-neutral-500 truncate">{activeChannelMeta.desc}</p>
                </div>
              ) : selectedPeer ? (
                <>
                  <MediaImage
                    src={selectedPeer.photoUrl || branding.logoUrl || BRAND_ASSETS.logo}
                    alt={selectedPeer.displayName}
                    className="w-9 h-9 rounded-full object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-semibold truncate">
                      {selectedPeer.displayName}
                    </h2>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {selectedPeer.discipline} · {selectedPeer.department}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-sm text-neutral-500">{t('messages.selectMember')}</p>
              )}
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-neutral-400 shrink-0 tabular-nums">
              {visibleMessages.length} msg
            </span>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 space-y-3">
            {mode === 'direct' && !selectedPeer ? (
              <p className="text-sm text-neutral-500 text-center py-12">
                {t('messages.selectMember')}
              </p>
            ) : visibleMessages.length === 0 ? (
              <div className="py-16 text-center space-y-2 text-neutral-500">
                <MessageSquare className="w-7 h-7 mx-auto opacity-40" />
                <p className="text-sm">{t('messages.empty')}</p>
                <p className="text-xs opacity-75">
                  {isFr
                    ? 'Envoyez le premier message ou partagez une photo.'
                    : 'Send the first message or share a photo with the team.'}
                </p>
              </div>
            ) : (
              visibleMessages.map((m, idx) => {
                const mine = m.senderUid === user.uid;
                const canDelete = mine || isAdmin;
                const createdDate = m.createdAt?.toDate ? m.createdAt.toDate() : null;
                const prevDate = visibleMessages[idx - 1]?.createdAt?.toDate
                  ? visibleMessages[idx - 1].createdAt!.toDate()
                  : null;
                const showDayDivider =
                  createdDate &&
                  (!prevDate || createdDate.toDateString() !== prevDate.toDateString());
                const prevSameSender =
                  !showDayDivider && visibleMessages[idx - 1]?.senderUid === m.senderUid;
                const avatar =
                  memberPhotoMap.get(m.senderUid) || branding.logoUrl || BRAND_ASSETS.logo;

                return (
                  <div key={m.id} className="space-y-2">
                    {showDayDivider && createdDate && (
                      <div className="flex items-center justify-center py-1">
                        <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 dark:bg-[#1A1D21] text-[10px] font-semibold text-neutral-500">
                          {getDayLabel(createdDate, isFr)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`group flex items-end gap-2 ${
                        mine ? 'justify-end' : 'justify-start'
                      } ${prevSameSender ? '-mt-1.5' : ''}`}
                    >
                      {!mine && (
                        <div className="w-7 shrink-0">
                          {!prevSameSender && (
                            <MediaImage
                              src={avatar}
                              alt={m.senderName}
                              className="w-7 h-7 rounded-full object-cover border border-neutral-200 dark:border-neutral-800"
                            />
                          )}
                        </div>
                      )}

                      <div className={`max-w-[82%] sm:max-w-lg flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        {!prevSameSender && (
                          <span className="text-[11px] text-neutral-500 mb-1 px-1 tabular-nums">
                            {mine ? (isFr ? 'Vous' : 'You') : m.senderName}
                            {createdDate
                              ? ` · ${createdDate.toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : ''}
                          </span>
                        )}

                        <div className="flex items-center gap-1.5">
                          {/* Actions left of mine bubble */}
                          {mine && (
                            <div className="hidden group-hover:flex items-center gap-0.5 text-neutral-400">
                              <button
                                type="button"
                                onClick={() => startReply(m)}
                                title={isFr ? 'Répondre' : 'Reply'}
                                className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-neutral-900 dark:hover:text-white"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(m)}
                                title={isFr ? 'Modifier' : 'Edit'}
                                className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-neutral-900 dark:hover:text-white"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopy(m)}
                                title={isFr ? 'Copier' : 'Copy'}
                                className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-neutral-900 dark:hover:text-white"
                              >
                                {copiedId === m.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#25D366]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {confirmDeleteId === m.id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(m.id)}
                                  className="px-1.5 py-0.5 rounded bg-[#C92335] text-white text-[10px] font-semibold"
                                >
                                  {isFr ? 'Confirmer' : 'Delete?'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(m.id)}
                                  title={isFr ? 'Supprimer' : 'Delete'}
                                  className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-[#C92335]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          <div
                            className={`rounded-2xl px-3.5 py-2 text-sm break-words space-y-1.5 ${
                              mine
                                ? 'bg-[#C92335] text-white rounded-br-sm'
                                : 'bg-neutral-100 dark:bg-[#1B1D21] text-neutral-900 dark:text-neutral-100 rounded-bl-sm'
                            }`}
                          >
                            {m.replyToText && (
                              <div
                                className={`rounded-lg px-2.5 py-1 text-[11px] border-l-2 ${
                                  mine
                                    ? 'bg-black/20 border-white/60 text-white/90'
                                    : 'bg-white/70 dark:bg-[#121314] border-[#168447] text-neutral-600 dark:text-neutral-300'
                                }`}
                              >
                                <p className="font-semibold truncate">{m.replyToSender}</p>
                                <p className="line-clamp-2 opacity-90">{m.replyToText}</p>
                              </div>
                            )}

                            {m.imageUrl && (
                              <button
                                type="button"
                                onClick={() => openLightbox(m.imageUrl!, m.senderName)}
                                className="block overflow-hidden rounded-xl border border-black/15 max-w-[260px]"
                              >
                                <MediaImage
                                  src={m.imageUrl}
                                  alt="Message attachment"
                                  className="w-full max-h-60 object-cover"
                                />
                              </button>
                            )}

                            <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

                            {m.editedAt && (
                              <span
                                className={`block text-[10px] ${
                                  mine ? 'text-white/70 text-right' : 'text-neutral-400'
                                }`}
                              >
                                {isFr ? 'modifié' : 'edited'}
                              </span>
                            )}
                          </div>

                          {/* Actions right of peer bubble */}
                          {!mine && (
                            <div className="hidden group-hover:flex items-center gap-0.5 text-neutral-400">
                              <button
                                type="button"
                                onClick={() => startReply(m)}
                                title={isFr ? 'Répondre' : 'Reply'}
                                className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-neutral-900 dark:hover:text-white"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopy(m)}
                                title={isFr ? 'Copier' : 'Copy'}
                                className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-neutral-900 dark:hover:text-white"
                              >
                                {copiedId === m.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#25D366]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {canDelete &&
                                (confirmDeleteId === m.id ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDelete(m.id)}
                                    className="px-1.5 py-0.5 rounded bg-[#C92335] text-white text-[10px] font-semibold"
                                  >
                                    {isFr ? 'Confirmer' : 'Delete?'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(m.id)}
                                    title={isFr ? 'Supprimer' : 'Delete'}
                                    className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-[#1E2125] hover:text-[#C92335]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Composer Context Bar (Reply / Edit / Pending Photo) */}
          {(replyTo || editingMsg || pendingImage) && (
            <div className="px-3.5 sm:px-4 py-2 border-t border-neutral-200 dark:border-[#222427] bg-neutral-50 dark:bg-[#16181B] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                {pendingImage && (
                  <img
                    src={pendingImage}
                    alt="Attachment preview"
                    className="w-10 h-10 rounded-lg object-cover border border-neutral-300 dark:border-neutral-700 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  {editingMsg ? (
                    <p className="font-semibold text-[#168447] dark:text-[#44B878] truncate">
                      {isFr ? 'Modification du message' : 'Editing message'}
                    </p>
                  ) : replyTo ? (
                    <p className="font-semibold text-[#168447] dark:text-[#44B878] truncate">
                      {isFr ? `Répondre à ${replyTo.senderName}` : `Replying to ${replyTo.senderName}`}
                    </p>
                  ) : (
                    <p className="font-semibold text-neutral-700 dark:text-neutral-200">
                      {isFr ? 'Photo prête à envoyer' : 'Photo ready to send'}
                    </p>
                  )}
                  {(replyTo || editingMsg) && (
                    <p className="text-[11px] text-neutral-500 truncate max-w-md">
                      {editingMsg?.text || replyTo?.text}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={resetComposer}
                aria-label="Cancel"
                className="p-1 rounded-full text-neutral-400 hover:text-neutral-900 dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Quick Emoji Strip */}
          {emojiOpen && (
            <div className="px-3.5 py-2 border-t border-neutral-200 dark:border-[#222427] bg-neutral-50 dark:bg-[#16181B] flex items-center gap-1.5 overflow-x-auto">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setText((prev) => `${prev}${em}`);
                    inputRef.current?.focus();
                  }}
                  className="text-lg px-2 py-1 rounded-lg hover:bg-neutral-200 dark:hover:bg-[#24272D] transition-colors"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Message Input Bar */}
          <form
            onSubmit={(e) => void handleSend(e)}
            className="p-3 sm:p-3.5 border-t border-neutral-200 dark:border-[#222427] flex items-center gap-1.5 sm:gap-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleImagePick(e)}
              className="hidden"
            />
            {!editingMsg && (
              <button
                type="button"
                disabled={uploadingImage || (mode === 'direct' && !selectedPeer)}
                onClick={() => fileInputRef.current?.click()}
                title={isFr ? 'Joindre une photo' : 'Attach photo'}
                className="p-2.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C1F23] disabled:opacity-40 shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              title="Emoji"
              className={`p-2.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#1C1F23] shrink-0 ${
                emojiOpen ? 'text-[#C92335]' : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Smile className="w-4 h-4" />
            </button>
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1200}
              disabled={mode === 'direct' && !selectedPeer && !editingMsg}
              placeholder={
                editingMsg
                  ? isFr
                    ? 'Modifier votre message...'
                    : 'Update your message...'
                  : mode === 'channel'
                    ? `#${activeChannelMeta.label} — ${t('messages.placeholder')}`
                    : selectedPeer
                      ? `${selectedPeer.displayName} — ${t('messages.placeholder')}`
                      : t('messages.selectMember')
              }
              className="flex-1 min-w-0 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#191B1E] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#C92335] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={
                sending ||
                uploadingImage ||
                (mode === 'direct' && !selectedPeer && !editingMsg) ||
                (!text.trim() && !pendingImage)
              }
              aria-label="Send message"
              className="px-3.5 sm:px-4 py-2.5 rounded-lg bg-[#C92335] hover:bg-[#B51F2C] text-white disabled:opacity-40 transition-colors shrink-0"
            >
              {editingMsg ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
