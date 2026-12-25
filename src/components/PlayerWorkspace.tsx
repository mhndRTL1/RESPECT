import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { db, logFirestoreError, OperationType } from '../lib/firebase';
import { fetchKickReplays } from '../lib/kickApi';
import {
  KickReplayItem,
  KickStreamItem,
  Language,
  LivePoll,
  SiteConfig,
  StreamBookmark,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { SmartPlayer } from './SmartPlayer';
import { ChannelChat } from './ChannelChat';
import { FloatingChatOverlay } from './FloatingChatOverlay';
import { CustomPlacedImageSlot } from './CustomPlacedImageSlot';
import { mediaUnlocker } from '../lib/mediaUnlocker';
import {
  ChatIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  FilmIcon,
  HeartIcon,
  MultiViewIcon,
  MuteIcon,
  PlayIcon,
  PlusIcon,
  ShareIcon,
  SparkIcon,
  TheaterIcon,
  TrashIcon,
  UserIcon,
  VolumeIcon,
} from './icons/CustomIcons';

interface PlayerWorkspaceProps {
  streams: KickStreamItem[];
  activeChannel: KickStreamItem | null;
  multiChannels: KickStreamItem[];
  favoriteSlugs?: Set<string>;
  multiViewEnabled: boolean;
  replaysEnabled?: boolean;
  pollsEnabled?: boolean;
  siteConfig?: SiteConfig;
  lang: Language;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  chatEnabled: boolean;
  defaultQuality: string;
  smartContinuity: boolean;
  captionsEnabled?: boolean;
  incomingReplay?: { channelSlug: string; replay: KickReplayItem; nonce: number } | null;
  onToggleCaptions?: (next: boolean) => void;
  onSelectActive: (channel: KickStreamItem) => void;
  onOpenProfile?: (channel: KickStreamItem) => void;
  onToggleFavorite?: (channel: KickStreamItem) => void;
  onAddToMulti: (channel: KickStreamItem) => void;
  onRemoveFromMulti: (slug: string) => void;
  onRequireSignIn: () => void;
  onOpenManualAdd: () => void;
  onTrackWatchMinute?: () => void;
  onReplayChange?: (replay: KickReplayItem | null) => void;
  onOpenFeedback?: () => void;
}

const BOOKMARKS_KEY = 'rf_bookmarks_v1';

function readBookmarks(): StreamBookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // تجاهل
  }
  return [];
}

function formatDurationBadge(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

type StudioTabId = 'replays' | 'polls' | 'moments';
type MobileCompanionTabId = 'chat' | StudioTabId;

const PlayerWorkspaceInner: React.FC<PlayerWorkspaceProps> = ({
  streams,
  activeChannel,
  multiChannels,
  favoriteSlugs,
  multiViewEnabled,
  replaysEnabled = true,
  pollsEnabled = true,
  siteConfig,
  lang,
  user,
  authReady,
  isAdmin,
  chatEnabled,
  defaultQuality,
  smartContinuity,
  captionsEnabled,
  incomingReplay,
  onToggleCaptions,
  onSelectActive,
  onOpenProfile,
  onToggleFavorite,
  onAddToMulti,
  onRemoveFromMulti,
  onRequireSignIn,
  onOpenManualAdd,
  onTrackWatchMinute,
  onReplayChange,
  onOpenFeedback,
}) => {
  const t = TRANSLATIONS[lang];
  const [isMultiMode, setIsMultiMode] = useState(multiChannels.length > 1);
  const [multiLayout, setMultiLayout] = useState<'grid' | 'focus' | 'compare2'>('grid');
  const [syncLiveNonce, setSyncLiveNonce] = useState(0);
  const [theaterMode, setTheaterMode] = useState(false);
  const [cinemaDimmer, setCinemaDimmer] = useState(false);
  const [overlayChatOpen, setOverlayChatOpen] = useState(false);
  const [unmutedSlug, setUnmutedSlug] = useState<string>(activeChannel?.slug || '');
  const [spotlightSlug, setSpotlightSlug] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'platform' | 'kick' | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const checkedPollVotesRef = useRef<Set<string>>(new Set());
  const autoVodTabSlugRef = useRef<string>('');
  const onReplayChangeRef = useRef(onReplayChange);
  onReplayChangeRef.current = onReplayChange;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // تبويبات الاستوديو على سطح المكتب + التبويب الموحّد على الهواتف (الدردشة في المقدمة دون تشتيت)
  const [studioTab, setStudioTab] = useState<StudioTabId>(
    replaysEnabled ? 'replays' : pollsEnabled ? 'polls' : 'moments'
  );
  const [mobileCompanionTab, setMobileCompanionTab] = useState<MobileCompanionTabId>(
    chatEnabled ? 'chat' : replaysEnabled ? 'replays' : pollsEnabled ? 'polls' : 'moments'
  );

  // إعادة البثوث واللقطات
  const [activeReplay, setActiveReplay] = useState<KickReplayItem | null>(null);
  const [replayTab, setReplayTab] = useState<'clips' | 'vods'>('clips');
  const [replaySort, setReplaySort] = useState<'view' | 'date'>('view');
  const [vods, setVods] = useState<KickReplayItem[]>([]);
  const [clips, setClips] = useState<KickReplayItem[]>([]);
  const [loadingReplays, setLoadingReplays] = useState(false);

  // اللحظات المحفوظة
  const [bookmarks, setBookmarks] = useState<StreamBookmark[]>(readBookmarks);
  const [seekRequest, setSeekRequest] = useState<{ timestampSec: number; nonce: number } | null>(null);

  // الاستطلاعات المباشرة
  const [polls, setPolls] = useState<LivePoll[]>([]);
  const [votedOptionMap, setVotedOptionMap] = useState<Record<string, number>>({});
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);

  const channelSlug = activeChannel?.slug || '';
  const maxMultiSlots = Math.max(2, Math.min(4, siteConfig?.maxMultiViewSlots ?? 4));

  const appliedReplayNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (incomingReplay && incomingReplay.channelSlug === channelSlug) {
      if (appliedReplayNonceRef.current !== incomingReplay.nonce) {
        appliedReplayNonceRef.current = incomingReplay.nonce;
        setActiveReplay(incomingReplay.replay);
        setIsMultiMode(false);
        setStudioTab('replays');
        setReplayTab(incomingReplay.replay.kind === 'clip' ? 'clips' : 'vods');
      }
      return;
    }
    setActiveReplay(null);
  }, [channelSlug, incomingReplay]);

  useEffect(() => {
    if (channelSlug && !multiChannels.some((m) => m.slug === unmutedSlug)) {
      setUnmutedSlug(channelSlug);
    }
  }, [channelSlug, multiChannels, unmutedSlug]);

  useEffect(() => {
    if (!replaysEnabled && studioTab === 'replays') {
      setStudioTab(pollsEnabled ? 'polls' : 'moments');
    }
    if (!pollsEnabled && studioTab === 'polls') {
      setStudioTab(replaysEnabled ? 'replays' : 'moments');
    }
  }, [replaysEnabled, pollsEnabled, studioTab]);

  useEffect(() => {
    if (!chatEnabled && mobileCompanionTab === 'chat') {
      setMobileCompanionTab(replaysEnabled ? 'replays' : pollsEnabled ? 'polls' : 'moments');
    }
  }, [chatEnabled, replaysEnabled, pollsEnabled, mobileCompanionTab]);

  useEffect(() => {
    onReplayChangeRef.current?.(activeReplay);
  }, [activeReplay]);

  useEffect(() => {
    if (!channelSlug || !replaysEnabled) {
      setVods([]);
      setClips([]);
      return;
    }
    let cancelled = false;
    setLoadingReplays(true);
    fetchKickReplays(channelSlug, replaySort)
      .then((res) => {
        if (cancelled) return;
        setVods(res.vods);
        setClips(res.clips);
        if (
          autoVodTabSlugRef.current !== channelSlug &&
          !activeChannel?.isLive &&
          !incomingReplay &&
          res.vods.length > 0
        ) {
          autoVodTabSlugRef.current = channelSlug;
          setReplayTab('vods');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingReplays(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channelSlug, replaySort, replaysEnabled]);

  useEffect(() => {
    if (!pollsEnabled) {
      setPolls([]);
      return;
    }
    const q = query(
      collection(db, 'polls'),
      where('isActive', '==', true),
      orderBy('createdAt', 'desc'),
      limit(10)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPolls(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              question: String(x.question || ''),
              channelSlug: String(x.channelSlug || 'all'),
              options: Array.isArray(x.options) ? x.options.map(String) : [],
              count0: Number(x.count0 || 0),
              count1: Number(x.count1 || 0),
              count2: Number(x.count2 || 0),
              count3: Number(x.count3 || 0),
              isActive: Boolean(x.isActive),
              createdByUid: String(x.createdByUid || ''),
              createdAt:
                x.createdAt && typeof x.createdAt.toDate === 'function'
                  ? x.createdAt.toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'polls');
      }
    );
    return unsub;
  }, [pollsEnabled]);

  const relevantPolls = useMemo(
    () =>
      polls.filter(
        (p) => p.channelSlug === 'all' || (channelSlug && p.channelSlug === channelSlug)
      ),
    [polls, channelSlug]
  );

  useEffect(() => {
    if (!user || relevantPolls.length === 0) return;
    const unchecked = relevantPolls.filter(
      (p) => !checkedPollVotesRef.current.has(`${user.uid}:${p.id}`)
    );
    if (unchecked.length === 0) return;

    let cancelled = false;
    Promise.all(
      unchecked.map(async (p) => {
        checkedPollVotesRef.current.add(`${user.uid}:${p.id}`);
        try {
          const snap = await getDoc(doc(db, 'polls', p.id, 'votes', user.uid));
          if (snap.exists()) {
            return [p.id, Number(snap.data().optionIndex ?? 0)] as const;
          }
        } catch {
          checkedPollVotesRef.current.delete(`${user.uid}:${p.id}`);
        }
        return null;
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, number> = {};
      entries.forEach((entry) => {
        if (entry) next[entry[0]] = entry[1];
      });
      if (Object.keys(next).length > 0) {
        setVotedOptionMap((prev) => ({ ...prev, ...next }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user, relevantPolls]);

  const channelBookmarks = useMemo(
    () => bookmarks.filter((b) => b.channelSlug === channelSlug).slice(0, 12),
    [bookmarks, channelSlug]
  );

  const handleSaveBookmark = (timestampSec: number, playbackUrl: string | null) => {
    if (!activeChannel) return;
    const item: StreamBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      channelSlug: activeChannel.slug,
      channelName: activeChannel.displayName,
      title: activeReplay ? activeReplay.title : activeChannel.title,
      timestampSec,
      playbackUrl,
      createdAt: new Date().toISOString(),
    };
    setBookmarks((prev) => {
      const next = [item, ...prev].slice(0, 40);
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // تجاهل
      }
      return next;
    });
    setStudioTab('moments');
    setMobileCompanionTab('moments');
  };

  const handleDeleteBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // تجاهل
      }
      return next;
    });
  };

  const handleVote = async (poll: LivePoll, optionIndex: number) => {
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (votedOptionMap[poll.id] !== undefined || votingPollId === poll.id) return;
    if (optionIndex < 0 || optionIndex >= poll.options.length || optionIndex > 3) return;

    setVotingPollId(poll.id);
    setPollError(null);
    const countField = `count${optionIndex}` as 'count0' | 'count1' | 'count2' | 'count3';
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'polls', poll.id), {
        [countField]: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'polls', poll.id, 'votes', user.uid), {
        uid: user.uid,
        pollId: poll.id,
        optionIndex,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setVotedOptionMap((prev) => ({ ...prev, [poll.id]: optionIndex }));
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `polls/${poll.id}/votes/${user.uid}`);
      const errText = err instanceof Error ? err.message : '';
      const isPerm = errText.includes('permission') || errText.includes('Missing or insufficient');
      setPollError(
        isPerm
          ? lang === 'ar'
            ? 'يتطلب التصويت تفعيل بريدك الإلكتروني أولاً أو التحقق من الجلسة.'
            : 'Voting requires verifying your email address first.'
          : lang === 'ar'
            ? 'تعذر تسجيل صوتك حالياً — يرجى المحاولة مجدداً.'
            : 'Could not submit your vote right now — please try again.'
      );
    } finally {
      setVotingPollId(null);
    }
  };

  if (!activeChannel) {
    return (
      <section className="rf-surface rf-glass rounded-3xl p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto">
        <h1 className="font-display-rf text-2xl font-extrabold text-[#170A2E] dark:text-white leading-snug">{t.playerTitle}</h1>
        <p className="text-sm text-[#4B2E7A] dark:text-[#D5C9EB]">
          {lang === 'ar'
            ? 'اختر أي قناة حية من الرئيسية أو أضف اسم قناة Kick لتشغيل البث المباشر.'
            : 'Select any live channel from Home or add a Kick channel username to start watching.'}
        </p>
        <button
          type="button"
          onClick={onOpenManualAdd}
          className="min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs font-bold inline-flex items-center gap-2"
        >
          <PlusIcon className="w-4 h-4" />
          <span>{t.addManually}</span>
        </button>
      </section>
    );
  }

  const slots = multiChannels.length > 0 ? multiChannels.slice(0, maxMultiSlots) : [activeChannel];
  const isFav = favoriteSlugs?.has(activeChannel.slug) ?? false;
  const quickSwitchChannels = streams.filter((s) => s.slug !== activeChannel.slug).slice(0, 10);
  const displayedReplays = replayTab === 'clips' ? clips : vods;

  const handleSelectStudioTab = (next: StudioTabId) => {
    setStudioTab(next);
    setMobileCompanionTab(next);
  };

  const handleSelectMobileCompanion = (next: MobileCompanionTabId) => {
    setMobileCompanionTab(next);
    if (next !== 'chat') {
      setStudioTab(next);
    }
  };

  const copyWithFeedback = async (url: string, target: 'platform' | 'kick') => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore fallback copy failure
      }
      document.body.removeChild(textarea);
    }
    setCopiedTarget(target);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedTarget(null);
    }, 2000);
  };

  const handleCopyPlatformLink = async () => {
    const cleanSlug = encodeURIComponent(activeChannel.slug);
    const platformUrl = activeReplay
      ? `${window.location.origin}/${cleanSlug}?replay=${encodeURIComponent(activeReplay.id)}`
      : `${window.location.origin}/${cleanSlug}`;
    await copyWithFeedback(platformUrl, 'platform');
  };

  const handleCopyKickLink = async () => {
    const kickUrl =
      activeReplay?.externalUrl ||
      `https://kick.com/${encodeURIComponent(activeChannel.username || activeChannel.slug)}`;
    await copyWithFeedback(kickUrl, 'kick');
  };

  const latestPlayableVod = vods.find((v) => Boolean(v.playbackUrl)) || null;

  return (
    <section className="space-y-3.5 sm:space-y-4 relative">
      {/* تعتيم السينما الاختياري */}
      <AnimatePresence>
        {cinemaDimmer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={() => setCinemaDimmer(false)}
            className="fixed inset-0 z-20 bg-black/80 backdrop-blur-[2px]"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* ترويسة استوديو المشغّل: خفيفة وفائقة التنظيم على الهواتف، وكاملة بدون قص اسم القناة على سطح المكتب */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="min-w-[170px] flex-1 flex items-center gap-2.5 sm:gap-3">
          <div className="relative shrink-0">
            {activeChannel.avatarUrl ? (
              <img
                src={activeChannel.avatarUrl}
                alt={activeChannel.displayName}
                referrerPolicy="no-referrer"
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full object-cover ring-2 ${
                  activeChannel.isLive ? 'ring-emerald-400/75' : 'ring-purple-400/30'
                }`}
              />
            ) : (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#7A00FF]/25 flex items-center justify-center font-bold text-sm text-purple-100">
                {activeChannel.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            {activeChannel.isLive && (
              <span
                className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0B0B0F]"
                aria-hidden="true"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display-rf text-lg sm:text-2xl font-extrabold leading-tight truncate text-[#170A2E] dark:text-white tracking-tight">
                {activeChannel.displayName}
              </h1>
              {activeChannel.verified && (
                <span
                  title={lang === 'ar' ? 'حساب موثق على Kick' : 'Verified on Kick'}
                  className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 inline-flex items-center justify-center shrink-0"
                >
                  <CheckIcon className="w-3 h-3" />
                </span>
              )}
              {activeChannel.isLive && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-500 dark:text-[#2EE6A6] whitespace-nowrap shrink-0">
                  <span className="rs-eq-bars" aria-hidden="true">
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                  </span>
                  <span>{t.liveBadge}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-[#4B2E7A] dark:text-[#A9A3C2] truncate">
              {lang === 'ar' ? activeChannel.categoryAr : activeChannel.category}
              {siteConfig?.showViewerCounts !== false && activeChannel.isLive
                ? ` · ${activeChannel.viewersCount.toLocaleString()} ${t.viewers}`
                : ''}
            </p>
          </div>
        </div>

        {/* أزرار سريعة مصغرة على الجوال حتى يبقى الفيديو في أعلى الشاشة مباشرة */}
        <div className="flex sm:hidden items-center gap-1.5 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(activeChannel)}
              aria-label={isFav ? t.addedToFavorites : t.addStreamer}
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors ${
                isFav ? 'rf-btn-primary' : 'rf-surface-soft'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
            </button>
          )}
          {multiViewEnabled && (
            <button
              type="button"
              onClick={() => {
                setIsMultiMode((m) => !m);
                setSpotlightSlug(null);
                setTheaterMode(false);
                setCinemaDimmer(false);
              }}
              aria-label={t.multiViewMode}
              className={`min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isMultiMode ? 'rf-btn-primary' : 'rf-surface-soft'
              }`}
            >
              <MultiViewIcon className="w-4 h-4" />
              <span>{isMultiMode ? t.singleViewMode : t.multiViewMode}</span>
            </button>
          )}
        </div>

        {/* شريط أدوات سطح المكتب الكامل */}
        <div className="hidden sm:flex flex-wrap items-center justify-end gap-1.5 max-w-full">
          {onOpenProfile && (
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => onOpenProfile(activeChannel)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:border-purple-400/50 transition-colors whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-4 h-4" />
              <span>{lang === 'ar' ? 'ملف القناة' : 'Profile'}</span>
            </motion.button>
          )}

          {onToggleFavorite && (
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => onToggleFavorite(activeChannel)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isFav ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
              <span>{isFav ? t.addedToFavorites : t.addStreamer}</span>
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={handleCopyPlatformLink}
            title={lang === 'ar' ? 'نسخ رابط الستريمر داخل المنصة' : 'Copy platform link'}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              copiedTarget === 'platform'
                ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-700 dark:text-emerald-200'
                : 'rf-surface-soft hover:border-purple-400/50'
            }`}
          >
            {copiedTarget === 'platform' ? (
              <CheckIcon className="w-4 h-4 text-emerald-400" />
            ) : (
              <ShareIcon className="w-4 h-4" />
            )}
            <span>
              {copiedTarget === 'platform'
                ? lang === 'ar'
                  ? 'تم نسخ رابط المنصة'
                  : 'Platform Link Copied'
                : lang === 'ar'
                  ? 'نسخ رابط المنصة'
                  : 'Platform Link'}
            </span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={handleCopyKickLink}
            title={lang === 'ar' ? 'نسخ رابط القناة على Kick' : 'Copy Kick.com link'}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              copiedTarget === 'kick'
                ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-700 dark:text-emerald-200'
                : 'rf-surface-soft hover:border-emerald-400/50'
            }`}
          >
            {copiedTarget === 'kick' ? (
              <CheckIcon className="w-4 h-4 text-emerald-400" />
            ) : (
              <ShareIcon className="w-4 h-4 text-emerald-400" />
            )}
            <span>
              {copiedTarget === 'kick'
                ? lang === 'ar'
                  ? 'تم نسخ رابط Kick'
                  : 'Kick Link Copied'
                : lang === 'ar'
                  ? 'نسخ رابط Kick'
                  : 'Kick Link'}
            </span>
          </motion.button>

          {!isMultiMode && (
            <>
              {chatEnabled && (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={() => setOverlayChatOpen((v) => !v)}
                  title={
                    lang === 'ar'
                      ? 'إظهار شات البث عائماً وشفافاً فوق الفيديو'
                      : 'Show translucent floating chat over video'
                  }
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    overlayChatOpen ? 'rf-btn-primary shadow-md' : 'rf-surface-soft hover:border-purple-400/50'
                  }`}
                >
                  <ChatIcon className="w-4 h-4" />
                  <span>
                    {overlayChatOpen
                      ? lang === 'ar'
                        ? 'إخفاء الشات العائم'
                        : 'Hide Overlay Chat'
                      : lang === 'ar'
                        ? 'شات عائم شفاف'
                        : 'Overlay Chat'}
                  </span>
                </motion.button>
              )}

              {onOpenFeedback && (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={onOpenFeedback}
                  title={lang === 'ar' ? 'اقتراح أو بلاغ مشكلة' : 'Feedback or report'}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl rf-surface-soft hover:border-emerald-400/50 text-xs font-semibold text-emerald-700 dark:text-[#2EE6A6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{lang === 'ar' ? 'اقتراح / بلاغ' : 'Feedback'}</span>
                </motion.button>
              )}

              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={() => setCinemaDimmer((d) => !d)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold hidden md:inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  cinemaDimmer ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                <span>{cinemaDimmer ? t.lightsOn : t.lightsOff}</span>
              </motion.button>

              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={() => setTheaterMode((v) => !v)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold hidden lg:inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  theaterMode ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                <TheaterIcon className="w-4 h-4" />
                <span>{theaterMode ? t.exitTheaterMode : t.theaterMode}</span>
              </motion.button>
            </>
          )}

          {multiViewEnabled && (
            <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
              <button
                type="button"
                onClick={() => {
                  setIsMultiMode(false);
                  setSpotlightSlug(null);
                }}
                className={`relative min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  !isMultiMode
                    ? 'text-white'
                    : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                }`}
              >
                {!isMultiMode && (
                  <motion.span
                    layoutId="rfWorkspaceModePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg rf-btn-primary"
                  />
                )}
                <span className="relative z-10">{t.singleViewMode}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMultiMode(true);
                  setTheaterMode(false);
                  setCinemaDimmer(false);
                }}
                className={`relative min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isMultiMode
                    ? 'text-white'
                    : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                }`}
              >
                {isMultiMode && (
                  <motion.span
                    layoutId="rfWorkspaceModePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg rf-btn-primary"
                  />
                )}
                <MultiViewIcon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{t.multiViewMode}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {!isMultiMode ? (
        <div className="relative z-30 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* العمود الأساسي: مسرح المشغّل + التبديل السريع + استوديو القناة */}
          <div className={theaterMode ? 'lg:col-span-12 space-y-3.5 sm:space-y-4' : 'lg:col-span-8 space-y-3.5 sm:space-y-4'}>
            <CustomPlacedImageSlot placement="above_player" siteConfig={siteConfig} />

            {/* مسرح بث كامل العرض على الهواتف بدون حواف مهدرة */}
            <div className="relative -mx-3.5 sm:mx-0 sm:rounded-3xl overflow-hidden shadow-[0_24px_60px_-22px_rgba(122,0,255,0.42)]">
              <SmartPlayer
                channel={activeChannel}
                activeReplay={activeReplay}
                lang={lang}
                defaultQuality={defaultQuality}
                smartContinuityDefault={smartContinuity}
                captionsEnabled={captionsEnabled}
                onToggleCaptions={onToggleCaptions}
                siteConfig={siteConfig}
                isAdmin={isAdmin}
                isTheater={theaterMode}
                seekRequest={seekRequest}
                onExitReplay={() => setActiveReplay(null)}
                onSaveBookmark={handleSaveBookmark}
                onToggleTheater={() => setTheaterMode((v) => !v)}
                onChannelRefresh={onSelectActive}
                onTrackWatchMinute={onTrackWatchMinute}
                liveChannels={streams}
                onSwitchChannel={onSelectActive}
                overlayChatEnabled={chatEnabled}
                overlayChatOpen={overlayChatOpen}
                onToggleOverlayChat={() => setOverlayChatOpen((v) => !v)}
                overlayChatSlot={
                  overlayChatOpen && chatEnabled ? (
                    <FloatingChatOverlay
                      channel={activeChannel}
                      lang={lang}
                      onClose={() => setOverlayChatOpen(false)}
                    />
                  ) : null
                }
              />
            </div>

            <CustomPlacedImageSlot placement="below_player" siteConfig={siteConfig} />

            {activeChannel.title && activeChannel.title !== activeChannel.displayName && (
              <p className="text-xs sm:text-sm font-medium text-purple-800/85 dark:text-purple-100/90 px-0.5 line-clamp-2 sm:truncate">
                {activeReplay ? activeReplay.title : activeChannel.title}
              </p>
            )}

            {/* شريط إجراءات الإبهام أسفل المشغّل للهواتف: الشات العائم، نسخ الروابط، ملف القناة */}
            <div className="flex sm:hidden items-center gap-2 overflow-x-auto rf-scroll-clean pb-0.5">
              {chatEnabled && (
                <button
                  type="button"
                  onClick={() => setOverlayChatOpen((v) => !v)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    overlayChatOpen ? 'rf-btn-primary' : 'rf-surface-soft'
                  }`}
                >
                  <ChatIcon className="w-4 h-4" />
                  <span>
                    {overlayChatOpen
                      ? lang === 'ar'
                        ? 'إخفاء الشات'
                        : 'Hide Chat'
                      : lang === 'ar'
                        ? 'شات عائم'
                        : 'Overlay Chat'}
                  </span>
                </button>
              )}

              {onOpenProfile && (
                <button
                  type="button"
                  onClick={() => onOpenProfile(activeChannel)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'ملف القناة' : 'Profile'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyPlatformLink}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  copiedTarget === 'platform'
                    ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-700 dark:text-emerald-200'
                    : 'rf-surface-soft'
                }`}
              >
                {copiedTarget === 'platform' ? (
                  <CheckIcon className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShareIcon className="w-4 h-4" />
                )}
                <span>
                  {copiedTarget === 'platform'
                    ? lang === 'ar'
                      ? 'تم النسخ'
                      : 'Copied'
                    : lang === 'ar'
                      ? 'رابط المنصة'
                      : 'Platform Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyKickLink}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  copiedTarget === 'kick'
                    ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-700 dark:text-emerald-200'
                    : 'rf-surface-soft'
                }`}
              >
                {copiedTarget === 'kick' ? (
                  <CheckIcon className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShareIcon className="w-4 h-4 text-emerald-400" />
                )}
                <span>
                  {copiedTarget === 'kick'
                    ? lang === 'ar'
                      ? 'تم النسخ'
                      : 'Copied'
                    : lang === 'ar'
                      ? 'رابط Kick'
                      : 'Kick Link'}
                </span>
              </button>
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={onOpenFeedback}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold text-emerald-700 dark:text-[#2EE6A6] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{lang === 'ar' ? 'اقتراح / بلاغ' : 'Feedback'}</span>
                </button>
              )}
            </div>

            {!activeChannel.isLive && !activeReplay && replaysEnabled && latestPlayableVod && (
              <div className="rounded-2xl border border-purple-400/35 bg-purple-600/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-extrabold text-purple-900 dark:text-purple-100 flex items-center gap-2">
                    <FilmIcon className="w-4 h-4 text-[#A855F7] shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'البث مغلق حالياً — يتوفر بث مسجل جاهز للتشغيل'
                        : 'Stream is offline — recorded VOD ready to play'}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-800/75 dark:text-purple-200/80 truncate">
                    {latestPlayableVod.title} · {formatDurationBadge(latestPlayableVod.durationSec)}
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => {
                    setReplayTab('vods');
                    setStudioTab('replays');
                    setActiveReplay(latestPlayableVod);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <PlayIcon className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تشغيل آخر بث مسجل' : 'Play Latest VOD'}</span>
                </motion.button>
              </div>
            )}

            {/* شريط تبديل سريع انسيابي بين القنوات الحية */}
            {quickSwitchChannels.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto rf-scroll-clean pb-0.5">
                <span className="text-[11px] font-bold text-purple-800/75 dark:text-[#A9A3C2] whitespace-nowrap shrink-0">
                  {lang === 'ar' ? 'تبديل سريع:' : 'Quick Hop:'}
                </span>
                {quickSwitchChannels.map((ch) => (
                  <motion.button
                    key={ch.slug}
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => onSelectActive(ch)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl rf-surface-soft hover:border-[#8C00FF]/55 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span className="relative shrink-0">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full object-cover"
                        />
                      ) : (
                        <span className="w-5 h-5 rounded-full bg-[#7A00FF]/30 inline-flex items-center justify-center text-[9px] font-bold">
                          {ch.displayName.slice(0, 1)}
                        </span>
                      )}
                      {ch.isLive && (
                        <span className="absolute -bottom-0.5 -end-0.5 w-2 h-2 rounded-full bg-[#2EE6A6] ring-1 ring-[#15141B]" />
                      )}
                    </span>
                    <span className="truncate max-w-[110px]">{ch.displayName}</span>
                    {siteConfig?.showViewerCounts !== false && ch.isLive && (
                      <span className="font-tabular text-[11px] text-[#2EE6A6]">
                        {ch.viewersCount.toLocaleString()}
                      </span>
                    )}
                  </motion.button>
                ))}
              </div>
            )}

            {/* شريط تبديل المرافق على الهواتف (< lg): يضع الدردشة مباشرة تحت الفيديو دون تمرير طويل */}
            <div className="lg:hidden flex items-center gap-1 p-1 rounded-2xl rf-surface-soft overflow-x-auto rf-scroll-clean">
              {chatEnabled && (
                <button
                  type="button"
                  onClick={() => handleSelectMobileCompanion('chat')}
                  className={`relative min-h-[40px] flex-1 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    mobileCompanionTab === 'chat'
                      ? 'text-white'
                      : 'text-purple-900 dark:text-purple-100/80'
                  }`}
                >
                  {mobileCompanionTab === 'chat' && (
                    <motion.span
                      layoutId="rfMobileCompanionPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl rf-btn-primary"
                    />
                  )}
                  <ChatIcon className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">{lang === 'ar' ? 'الدردشة' : 'Chat'}</span>
                </button>
              )}

              {replaysEnabled && (
                <button
                  type="button"
                  onClick={() => handleSelectMobileCompanion('replays')}
                  className={`relative min-h-[40px] flex-1 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    mobileCompanionTab === 'replays'
                      ? 'text-white'
                      : 'text-purple-900 dark:text-purple-100/80'
                  }`}
                >
                  {mobileCompanionTab === 'replays' && (
                    <motion.span
                      layoutId="rfMobileCompanionPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl rf-btn-primary"
                    />
                  )}
                  <FilmIcon className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">{t.replaysTab}</span>
                </button>
              )}

              {pollsEnabled && (
                <button
                  type="button"
                  onClick={() => handleSelectMobileCompanion('polls')}
                  className={`relative min-h-[40px] flex-1 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    mobileCompanionTab === 'polls'
                      ? 'text-white'
                      : 'text-purple-900 dark:text-purple-100/80'
                  }`}
                >
                  {mobileCompanionTab === 'polls' && (
                    <motion.span
                      layoutId="rfMobileCompanionPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl rf-btn-primary"
                    />
                  )}
                  <SparkIcon className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">
                    {t.livePollTitle} ({relevantPolls.length})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSelectMobileCompanion('moments')}
                className={`relative min-h-[40px] flex-1 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  mobileCompanionTab === 'moments'
                    ? 'text-white'
                    : 'text-purple-900 dark:text-purple-100/80'
                }`}
              >
                {mobileCompanionTab === 'moments' && (
                  <motion.span
                    layoutId="rfMobileCompanionPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl rf-btn-primary"
                  />
                )}
                <ClockIcon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">
                  {lang === 'ar' ? 'اللحظات' : 'Moments'} ({channelBookmarks.length})
                </span>
              </button>
            </div>

            {/* لوحة استوديو موحدة: ظاهرة دائماً على سطح المكتب، ومرتبطة بالتبويب المختار على الجوال */}
            <div
              className={`${
                mobileCompanionTab !== 'chat' ? 'block' : 'hidden lg:block'
              } rf-surface rounded-3xl p-4 sm:p-5 space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-300/15 pb-3">
                {/* تبويبات سطح المكتب بتمرير زنبركي (تُخفى على الجوال لأن المرافق فوق يتكفل بها) */}
                <div className="hidden lg:flex flex-wrap items-center gap-1.5">
                  {replaysEnabled && (
                    <button
                      type="button"
                      onClick={() => handleSelectStudioTab('replays')}
                      className={`relative min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        studioTab === 'replays'
                          ? 'text-white'
                          : 'rf-surface-soft opacity-80 hover:opacity-100'
                      }`}
                    >
                      {studioTab === 'replays' && (
                        <motion.span
                          layoutId="rfStudioTabPill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl rf-btn-primary"
                        />
                      )}
                      <FilmIcon className="w-4 h-4 relative z-10" />
                      <span className="relative z-10">{t.replaysTab}</span>
                    </button>
                  )}

                  {pollsEnabled && (
                    <button
                      type="button"
                      onClick={() => handleSelectStudioTab('polls')}
                      className={`relative min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        studioTab === 'polls'
                          ? 'text-white'
                          : 'rf-surface-soft opacity-80 hover:opacity-100'
                      }`}
                    >
                      {studioTab === 'polls' && (
                        <motion.span
                          layoutId="rfStudioTabPill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl rf-btn-primary"
                        />
                      )}
                      <SparkIcon className="w-4 h-4 relative z-10" />
                      <span className="relative z-10">
                        {t.livePollTitle} ({relevantPolls.length})
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('moments')}
                    className={`relative min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      studioTab === 'moments'
                        ? 'text-white'
                        : 'rf-surface-soft opacity-80 hover:opacity-100'
                    }`}
                  >
                    {studioTab === 'moments' && (
                      <motion.span
                        layoutId="rfStudioTabPill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl rf-btn-primary"
                      />
                    )}
                    <ClockIcon className="w-4 h-4 relative z-10" />
                    <span className="relative z-10">
                      {lang === 'ar' ? 'اللحظات المحفوظة' : 'Saved Moments'} ({channelBookmarks.length})
                    </span>
                  </button>
                </div>

                {studioTab === 'replays' && replaysEnabled && (
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full lg:w-auto">
                    <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setReplayTab('clips')}
                        className={`min-h-[32px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap ${
                          replayTab === 'clips' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {t.clipsLabel} ({clips.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplayTab('vods')}
                        className={`min-h-[32px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap ${
                          replayTab === 'vods' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {t.vodsLabel} ({vods.length})
                      </button>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setReplaySort('view')}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                          replaySort === 'view' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {lang === 'ar' ? 'الأكثر مشاهدة' : 'Top'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplaySort('date')}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                          replaySort === 'date' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {lang === 'ar' ? 'الأحدث' : 'Latest'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* محتوى إعادة البثوث واللقطات */}
              {studioTab === 'replays' && replaysEnabled && (
                <div>
                  {loadingReplays ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="h-44 rounded-2xl rf-shimmer" />
                      ))}
                    </div>
                  ) : displayedReplays.length === 0 ? (
                    <p className="text-xs text-purple-800/70 dark:text-purple-200/75 py-8 text-center">
                      {lang === 'ar'
                        ? 'لا توجد تسجيلات أو لقطات متاحة لهذه القناة حالياً.'
                        : 'No recorded broadcasts or clips found for this channel right now.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {displayedReplays.slice(0, 9).map((item) => {
                        const isCurrentReplay = activeReplay?.id === item.id;
                        return (
                          <article
                            key={item.id}
                            className={`group rf-card-cinematic rounded-2xl border overflow-hidden transition-colors ${
                              isCurrentReplay
                                ? 'border-[#8C00FF] bg-[#7A00FF]/20'
                                : 'border-purple-200/80 dark:border-[#C9A8FF]/18 bg-purple-50/60 dark:bg-[#1A191E] hover:border-[#C9A8FF]/55'
                            }`}
                          >
                            <div
                              onClick={() => {
                                if (item.playbackUrl) setActiveReplay(item);
                              }}
                              className={`relative aspect-video bg-[#0D0D0F] overflow-hidden ${
                                item.playbackUrl ? 'cursor-pointer' : ''
                              }`}
                            >
                              {item.thumbnailUrl && (
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                />
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-[#0B0418]/75 via-transparent to-transparent" />
                              {item.playbackUrl && (
                                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/25">
                                  <span className="w-11 h-11 rounded-full rf-btn-primary flex items-center justify-center shadow-lg">
                                    <PlayIcon className="w-5 h-5" />
                                  </span>
                                </div>
                              )}
                              {item.subOnly && !item.playbackUrl && (
                                <span className="absolute top-2 start-2 px-2 py-0.5 rounded-lg bg-amber-500/90 text-purple-950 text-[10px] font-extrabold">
                                  {lang === 'ar' ? 'للمشتركين' : 'SUB ONLY'}
                                </span>
                              )}
                              <span className="absolute bottom-2 end-2 px-2 py-0.5 rounded-lg bg-black/80 text-white text-[11px] font-tabular font-semibold">
                                {formatDurationBadge(item.durationSec)}
                              </span>
                            </div>
                            <div className="p-3 space-y-2">
                              <h3 className="text-xs font-bold line-clamp-1">{item.title}</h3>
                              <p className="text-[11px] text-purple-800/75 dark:text-purple-200/75 truncate font-tabular">
                                {item.category} · {item.views.toLocaleString()} {t.viewers}
                              </p>
                              {item.playbackUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveReplay(item)}
                                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                  <PlayIcon className="w-3.5 h-3.5" />
                                  <span>
                                    {isCurrentReplay
                                      ? lang === 'ar'
                                        ? 'يُعرض الآن'
                                        : 'Playing Now'
                                      : lang === 'ar'
                                        ? 'تشغيل داخل المنصة'
                                        : 'Play In-App'}
                                  </span>
                                </button>
                              ) : (
                                <a
                                  href={item.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-purple-300/35 hover:bg-purple-500/15 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <PlayIcon className="w-3.5 h-3.5" />
                                  <span>
                                    {item.subOnly
                                      ? lang === 'ar'
                                        ? 'للمشتركين فقط على Kick'
                                        : 'Sub-Only on Kick'
                                      : lang === 'ar'
                                        ? 'فتح على Kick'
                                        : 'Watch on Kick'}
                                  </span>
                                </a>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* محتوى التصويتات المباشرة */}
              {studioTab === 'polls' && pollsEnabled && (
                <div className="space-y-3">
                  {pollError && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs font-semibold text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
                      <span>{pollError}</span>
                      <button
                        type="button"
                        onClick={() => setPollError(null)}
                        className="text-rose-300 hover:text-white px-1.5"
                        aria-label="Dismiss poll error"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  {relevantPolls.length === 0 ? (
                    <p className="text-xs text-purple-800/70 dark:text-purple-200/75 py-8 text-center">
                      {lang === 'ar' ? 'لا توجد استطلاعات نشطة حالياً.' : 'No active community polls right now.'}
                    </p>
                  ) : (
                    relevantPolls.map((poll) => {
                      const counts = [poll.count0, poll.count1, poll.count2, poll.count3];
                      const totalVotes = poll.options.reduce((acc, _o, idx) => acc + (counts[idx] || 0), 0);
                      const chosen = votedOptionMap[poll.id];
                      const hasVoted = chosen !== undefined;

                      return (
                        <div key={poll.id} className="rf-surface-soft rounded-2xl p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-purple-700 dark:text-purple-300">{poll.question}</span>
                            <span className="font-tabular opacity-75 shrink-0">
                              {totalVotes.toLocaleString()} {lang === 'ar' ? 'صوت' : 'votes'}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {poll.options.map((opt, idx) => {
                              const count = counts[idx] || 0;
                              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                              const isSelected = chosen === idx;
                              return (
                                <motion.button
                                  key={`${poll.id}_${idx}`}
                                  whileTap={hasVoted ? undefined : { scale: 0.985 }}
                                  type="button"
                                  disabled={hasVoted || votingPollId === poll.id}
                                  onClick={() => handleVote(poll, idx)}
                                  className={`relative w-full min-h-[44px] overflow-hidden rounded-xl border text-start px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                                    isSelected
                                      ? 'border-purple-500 bg-purple-600/25'
                                      : 'border-purple-300/20 bg-white/50 dark:bg-[#190D30] hover:border-purple-400/55'
                                  }`}
                                >
                                  {hasVoted && (
                                    <motion.span
                                      initial={{ width: 0 }}
                                      animate={{ width: `${pct}%` }}
                                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                      className="absolute inset-y-0 start-0 bg-purple-600/30"
                                    />
                                  )}
                                  <div className="relative flex items-center justify-between gap-2">
                                    <span>{opt}</span>
                                    {hasVoted && (
                                      <span className="font-tabular font-bold">
                                        {pct}% ({count})
                                      </span>
                                    )}
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* محتوى اللحظات المحفوظة */}
              {studioTab === 'moments' && (
                <div>
                  {channelBookmarks.length === 0 ? (
                    <p className="text-xs text-purple-800/70 dark:text-purple-200/75 py-8 text-center">
                      {lang === 'ar'
                        ? 'اضغط على زر "حفظ لحظة" في شريط المشغل لحفظ التوقيت والعودة إليه سريعاً.'
                        : 'Click "Save Moment" in the player controls to bookmark timestamps here.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {channelBookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="flex items-center gap-2 rounded-xl rf-surface-soft px-3 py-2 text-xs min-h-[40px]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSeekRequest({ timestampSec: bm.timestampSec, nonce: Date.now() })
                            }
                            className="font-semibold hover:text-purple-700 dark:hover:text-purple-200 flex items-center gap-1.5"
                          >
                            <ClockIcon className="w-3.5 h-3.5" />
                            <span className="font-tabular">{formatDurationBadge(bm.timestampSec)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBookmark(bm.id)}
                            className="p-1 text-purple-500 dark:text-purple-300 hover:text-rose-500"
                            aria-label="Delete bookmark"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* عمود الدردشة: نسخة واحدة فقط تظل مرئية على سطح المكتب أو عند اختيار تبويب الدردشة على الجوال */}
          <div
            className={`${theaterMode ? 'lg:col-span-12' : 'lg:col-span-4'} ${
              mobileCompanionTab === 'chat' ? 'block' : 'hidden lg:block'
            }`}
          >
            <ChannelChat
              channel={activeChannel}
              user={user}
              authReady={authReady}
              isAdmin={isAdmin}
              chatEnabled={chatEnabled}
              siteConfig={siteConfig}
              lang={lang}
              onRequireSignIn={onRequireSignIn}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rf-surface rf-glass flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-purple-800/80 dark:text-purple-200/85">
                {t.autoMuteNotice} ({slots.length}/{maxMultiSlots})
              </span>
              <div className="hidden sm:flex items-center gap-1 p-1 rounded-xl rf-surface-soft text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setMultiLayout('grid')}
                  className={`relative px-2.5 py-1 rounded-lg transition-colors ${
                    multiLayout === 'grid' ? 'text-white' : ''
                  }`}
                >
                  {multiLayout === 'grid' && (
                    <motion.span
                      layoutId="rfMultiLayoutPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg rf-btn-primary"
                    />
                  )}
                  <span className="relative z-10">{lang === 'ar' ? 'شبكة 2×2' : '2×2 Grid'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMultiLayout('focus')}
                  className={`relative px-2.5 py-1 rounded-lg transition-colors ${
                    multiLayout === 'focus' ? 'text-white' : ''
                  }`}
                >
                  {multiLayout === 'focus' && (
                    <motion.span
                      layoutId="rfMultiLayoutPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg rf-btn-primary"
                    />
                  )}
                  <span className="relative z-10">{lang === 'ar' ? 'تركيز 1+3' : 'Focus 1+3'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpotlightSlug(null);
                    setMultiLayout('compare2');
                  }}
                  className={`relative px-2.5 py-1 rounded-lg transition-colors ${
                    multiLayout === 'compare2' ? 'text-white' : ''
                  }`}
                >
                  {multiLayout === 'compare2' && (
                    <motion.span
                      layoutId="rfMultiLayoutPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg rf-btn-primary"
                    />
                  )}
                  <span className="relative z-10">{lang === 'ar' ? 'مقارنة 2 قنوات' : 'Compare 2'}</span>
                </button>
              </div>
              {multiLayout === 'compare2' && (
                <button
                  type="button"
                  onClick={() => setSyncLiveNonce((n) => n + 1)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-[#2EE6A6]/18 hover:bg-[#2EE6A6]/30 border border-[#2EE6A6]/40 text-[#9BF8D4] text-[11px] font-bold whitespace-nowrap transition-colors"
                >
                  {lang === 'ar' ? 'مزامنة المباشر' : 'Sync Live'}
                </button>
              )}
            </div>

            {slots.length < maxMultiSlots && (
              <div className="flex items-center gap-2 overflow-x-auto rf-scroll-clean max-w-full">
                {streams
                  .filter((s) => !slots.some((m) => m.slug === s.slug))
                  .slice(0, 6)
                  .map((s) => (
                    <motion.button
                      key={s.slug}
                      whileTap={{ scale: 0.95 }}
                      type="button"
                      onClick={() => onAddToMulti(s)}
                      className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl rf-surface-soft hover:border-purple-400/55 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      <span>{s.displayName}</span>
                    </motion.button>
                  ))}
              </div>
            )}
          </div>

          <div
            className={`grid gap-4 ${
              spotlightSlug || slots.length === 1
                ? 'grid-cols-1'
                : multiLayout === 'focus'
                  ? 'grid-cols-1 md:grid-cols-3'
                  : 'grid-cols-1 md:grid-cols-2'
            }`}
          >
            {(multiLayout === 'compare2' ? slots.slice(0, 2) : slots)
              .filter((s) => !spotlightSlug || s.slug === spotlightSlug)
              .map((ch, idx) => {
                const isAudioActive = unmutedSlug === ch.slug;
                return (
                  <motion.div
                    layout
                    key={`${ch.slug}-${multiLayout === 'compare2' ? syncLiveNonce : 0}`}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className={`rf-surface rf-glass rounded-3xl p-3 space-y-2.5 ${
                      isAudioActive ? 'ring-1 ring-purple-400/45' : ''
                    } ${
                      !spotlightSlug && multiLayout === 'focus' && idx === 0 && slots.length > 1
                        ? 'md:col-span-3'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => onSelectActive(ch)}
                        className="text-sm font-bold hover:text-purple-700 dark:hover:text-purple-200 truncate flex items-center gap-2 min-h-[36px]"
                      >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${ch.isLive ? 'bg-[#2EE6A6]' : 'bg-slate-400/50 dark:bg-white/25'}`} />
                        <span>{ch.displayName}</span>
                        {isAudioActive && (
                          <VolumeIcon className="w-3.5 h-3.5 text-[#C9A8FF] shrink-0" />
                        )}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            mediaUnlocker.markUnlocked();
                            setUnmutedSlug(ch.slug);
                          }}
                          title={isAudioActive ? t.mute : t.unmute}
                          aria-label={isAudioActive ? t.mute : t.unmute}
                          className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 py-1 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1 ${
                            isAudioActive
                              ? 'rf-btn-primary'
                              : 'rf-surface-soft hover:bg-purple-500/20'
                          }`}
                        >
                          {isAudioActive ? <VolumeIcon className="w-4 h-4" /> : <MuteIcon className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSpotlightSlug(spotlightSlug === ch.slug ? null : ch.slug)
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-xl rf-surface-soft text-xs font-medium hover:bg-[#7A00FF] hover:text-white transition-colors whitespace-nowrap"
                        >
                          {spotlightSlug === ch.slug
                            ? lang === 'ar'
                              ? 'عرض الكل'
                              : 'Show All'
                            : t.expandSlot}
                        </button>
                        {slots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (spotlightSlug === ch.slug) setSpotlightSlug(null);
                              onRemoveFromMulti(ch.slug);
                            }}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-rose-500 transition-colors"
                            aria-label={t.removeSlot}
                          >
                            <CloseIcon className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <SmartPlayer
                      channel={ch}
                      lang={lang}
                      defaultQuality={defaultQuality}
                      smartContinuityDefault={smartContinuity}
                      captionsEnabled={captionsEnabled}
                      onToggleCaptions={onToggleCaptions}
                      siteConfig={siteConfig}
                      isAdmin={isAdmin}
                      mutedExternal={!isAudioActive}
                      compact={!spotlightSlug && !(multiLayout === 'focus' && idx === 0) && slots.length > 1}
                      onUserUnmute={() => setUnmutedSlug(ch.slug)}
                    />
                  </motion.div>
                );
              })}
          </div>
        </div>
      )}
    </section>
  );
};

export const PlayerWorkspace = React.memo(PlayerWorkspaceInner);
