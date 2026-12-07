import React, { useEffect, useMemo, useState } from 'react';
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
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
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  FilmIcon,
  HeartIcon,
  MultiViewIcon,
  PlayIcon,
  PlusIcon,
  ShareIcon,
  SparkIcon,
  TheaterIcon,
  TrashIcon,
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
  onSelectActive: (channel: KickStreamItem) => void;
  onToggleFavorite?: (channel: KickStreamItem) => void;
  onAddToMulti: (channel: KickStreamItem) => void;
  onRemoveFromMulti: (slug: string) => void;
  onRequireSignIn: () => void;
  onOpenManualAdd: () => void;
  onTrackWatchMinute?: () => void;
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
  onSelectActive,
  onToggleFavorite,
  onAddToMulti,
  onRemoveFromMulti,
  onRequireSignIn,
  onOpenManualAdd,
  onTrackWatchMinute,
}) => {
  const t = TRANSLATIONS[lang];
  const [isMultiMode, setIsMultiMode] = useState(multiChannels.length > 1);
  const [multiLayout, setMultiLayout] = useState<'grid' | 'focus'>('grid');
  const [theaterMode, setTheaterMode] = useState(false);
  const [cinemaDimmer, setCinemaDimmer] = useState(false);
  const [unmutedSlug, setUnmutedSlug] = useState<string>(activeChannel?.slug || '');
  const [spotlightSlug, setSpotlightSlug] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  // علامة التبويب السفلية للاستوديو
  const [studioTab, setStudioTab] = useState<'replays' | 'polls' | 'moments'>('replays');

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

  const channelSlug = activeChannel?.slug || '';
  const maxMultiSlots = Math.max(2, Math.min(4, siteConfig?.maxMultiViewSlots ?? 4));

  useEffect(() => {
    setActiveReplay(null);
  }, [channelSlug]);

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
      () => {}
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
    let cancelled = false;
    Promise.all(
      relevantPolls.map(async (p) => {
        try {
          const snap = await getDoc(doc(db, 'polls', p.id, 'votes', user.uid));
          if (snap.exists()) {
            return [p.id, Number(snap.data().optionIndex ?? 0)] as const;
          }
        } catch {
          // تجاهل
        }
        return null;
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, number> = {};
      entries.forEach((entry) => {
        if (entry) next[entry[0]] = entry[1];
      });
      setVotedOptionMap((prev) => ({ ...prev, ...next }));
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
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      return next;
    });
    setStudioTab('moments');
  };

  const handleDeleteBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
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
      handleFirestoreError(err, OperationType.WRITE, `polls/${poll.id}/votes/${user.uid}`);
    } finally {
      setVotingPollId(null);
    }
  };

  if (!activeChannel) {
    return (
      <section className="rf-surface rf-glass rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto">
        <h1 className="font-display-rf text-2xl font-bold">{t.playerTitle}</h1>
        <p className="text-sm text-purple-800/75 dark:text-purple-200/80">
          {lang === 'ar'
            ? 'اختر أي قناة حية من الرئيسية أو أضف اسم قناة Kick لتشغيل البث المباشر.'
            : 'Select any live channel from Home or add a Kick channel username to start watching.'}
        </p>
        <button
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

  const handleShareChannel = async () => {
    const shareUrl = activeReplay?.externalUrl || `https://kick.com/${activeChannel.slug}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${activeChannel.displayName} — ${siteConfig?.siteName || 'RESPECT FANS'}`,
          text: activeReplay?.title || activeChannel.title,
          url: shareUrl,
        });
        return;
      } catch {
        // متابعة
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // تجاهل
    }
  };

  return (
    <section className="space-y-4 rf-enter relative">
      {/* تعتيم السينما الاختياري */}
      {cinemaDimmer && (
        <div
          onClick={() => setCinemaDimmer(false)}
          className="fixed inset-0 z-20 bg-black/75 transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* ترويسة استوديو المشغّل */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-baseline gap-2.5">
          <h1 className="font-display-rf text-xl sm:text-2xl font-bold truncate">
            {activeChannel.displayName}
          </h1>
          <span className="text-xs text-purple-700/75 dark:text-purple-200/75 truncate">
            {lang === 'ar' ? activeChannel.categoryAr : activeChannel.category}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(activeChannel)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isFav ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
              <span>{isFav ? t.addedToFavorites : t.addStreamer}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleShareChannel}
            className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:border-purple-400/50 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedShare ? <CheckIcon className="w-4 h-4 text-emerald-400" /> : <ShareIcon className="w-4 h-4" />}
            <span>{copiedShare ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'مشاركة' : 'Share'}</span>
          </button>

          {!isMultiMode && (
            <>
              <button
                type="button"
                onClick={() => setCinemaDimmer((d) => !d)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold hidden md:inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  cinemaDimmer ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                <span>{cinemaDimmer ? t.lightsOn : t.lightsOff}</span>
              </button>

              <button
                onClick={() => setTheaterMode((v) => !v)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold hidden sm:flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  theaterMode ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                <TheaterIcon className="w-4 h-4" />
                <span>{theaterMode ? t.exitTheaterMode : t.theaterMode}</span>
              </button>
            </>
          )}

          {multiViewEnabled && (
            <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
              <button
                onClick={() => {
                  setIsMultiMode(false);
                  setSpotlightSlug(null);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  !isMultiMode
                    ? 'rf-btn-primary'
                    : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                }`}
              >
                {t.singleViewMode}
              </button>
              <button
                onClick={() => {
                  setIsMultiMode(true);
                  setTheaterMode(false);
                  setCinemaDimmer(false);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isMultiMode
                    ? 'rf-btn-primary'
                    : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                }`}
              >
                <MultiViewIcon className="w-4 h-4" />
                <span>{t.multiViewMode}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {!isMultiMode ? (
        <div className="relative z-30 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={theaterMode ? 'lg:col-span-12 space-y-4' : 'lg:col-span-8 space-y-4'}>
            <SmartPlayer
              channel={activeChannel}
              activeReplay={activeReplay}
              lang={lang}
              defaultQuality={defaultQuality}
              smartContinuityDefault={smartContinuity}
              siteConfig={siteConfig}
              isTheater={theaterMode}
              seekRequest={seekRequest}
              onExitReplay={() => setActiveReplay(null)}
              onSaveBookmark={handleSaveBookmark}
              onToggleTheater={() => setTheaterMode((v) => !v)}
              onChannelRefresh={onSelectActive}
              onTrackWatchMinute={onTrackWatchMinute}
            />

            {activeChannel.title && activeChannel.title !== activeChannel.displayName && (
              <p className="text-xs sm:text-sm font-medium text-purple-800/85 dark:text-purple-100/90 px-1 truncate">
                {activeReplay ? activeReplay.title : activeChannel.title}
              </p>
            )}

            {/* شريط التنقل السريع بين القنوات الحية */}
            {quickSwitchChannels.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="text-[11px] font-bold text-purple-700/75 dark:text-purple-200/75 whitespace-nowrap shrink-0">
                  {lang === 'ar' ? 'تبديل سريع:' : 'Quick Switch:'}
                </span>
                {quickSwitchChannels.map((ch) => (
                  <button
                    key={ch.slug}
                    type="button"
                    onClick={() => onSelectActive(ch)}
                    className="min-h-[34px] px-3 py-1 rounded-xl rf-surface-soft hover:border-purple-400/55 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span className="truncate max-w-[110px]">{ch.displayName}</span>
                    {siteConfig?.showViewerCounts !== false && (
                      <span className="font-tabular text-[11px] text-purple-700/75 dark:text-purple-200/75">
                        {ch.viewersCount.toLocaleString()}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* لوحة استوديو موحدة أسفل المشغل: إعادة البثوث | التصويتات | اللحظات المحفوظة */}
            <div className="rf-surface rf-glass rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-300/15 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {replaysEnabled && (
                    <button
                      type="button"
                      onClick={() => setStudioTab('replays')}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        studioTab === 'replays' ? 'rf-btn-primary' : 'rf-surface-soft opacity-80 hover:opacity-100'
                      }`}
                    >
                      <FilmIcon className="w-4 h-4" />
                      <span>{t.replaysTab}</span>
                    </button>
                  )}

                  {pollsEnabled && (
                    <button
                      type="button"
                      onClick={() => setStudioTab('polls')}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        studioTab === 'polls' ? 'rf-btn-primary' : 'rf-surface-soft opacity-80 hover:opacity-100'
                      }`}
                    >
                      <SparkIcon className="w-4 h-4" />
                      <span>
                        {t.livePollTitle} ({relevantPolls.length})
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setStudioTab('moments')}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      studioTab === 'moments' ? 'rf-btn-primary' : 'rf-surface-soft opacity-80 hover:opacity-100'
                    }`}
                  >
                    <ClockIcon className="w-4 h-4" />
                    <span>
                      {lang === 'ar' ? 'اللحظات المحفوظة' : 'Saved Moments'} ({channelBookmarks.length})
                    </span>
                  </button>
                </div>

                {studioTab === 'replays' && replaysEnabled && (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setReplayTab('clips')}
                        className={`px-3 py-1 rounded-lg transition-colors ${
                          replayTab === 'clips' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {t.clipsLabel} ({clips.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplayTab('vods')}
                        className={`px-3 py-1 rounded-lg transition-colors ${
                          replayTab === 'vods' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                        }`}
                      >
                        {t.vodsLabel} ({vods.length})
                      </button>
                    </div>

                    <select
                      value={replaySort}
                      onChange={(e) => setReplaySort(e.target.value === 'date' ? 'date' : 'view')}
                      className="px-2.5 py-1.5 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#1E1338] text-xs font-semibold"
                    >
                      <option value="view">{lang === 'ar' ? 'الأكثر مشاهدة' : 'Top Views'}</option>
                      <option value="date">{lang === 'ar' ? 'الأحدث' : 'Latest'}</option>
                    </select>
                  </div>
                )}
              </div>

              {/* محتوى إعادة البثوث واللقطات */}
              {studioTab === 'replays' && replaysEnabled && (
                <div>
                  {loadingReplays ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="h-44 rounded-2xl bg-purple-200/40 dark:bg-purple-900/35 animate-pulse" />
                      ))}
                    </div>
                  ) : displayedReplays.length === 0 ? (
                    <p className="text-xs text-purple-800/70 dark:text-purple-200/75 py-8 text-center">
                      {lang === 'ar'
                        ? 'لا توجد تسجيلات أو لقطات متاحة لهذه القناة حالياً.'
                        : 'No recorded broadcasts or clips found for this channel right now.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {displayedReplays.slice(0, 9).map((item) => {
                        const isCurrentReplay = activeReplay?.id === item.id;
                        return (
                          <div
                            key={item.id}
                            className={`group rounded-2xl border overflow-hidden transition-colors ${
                              isCurrentReplay
                                ? 'border-purple-400 bg-purple-600/20'
                                : 'border-purple-200/80 dark:border-purple-300/15 bg-purple-50/60 dark:bg-[#1B0F33] hover:border-purple-400/55'
                            }`}
                          >
                            <div className="relative aspect-video bg-[#100622] overflow-hidden">
                              {item.thumbnailUrl && (
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                              <span className="absolute bottom-2 end-2 px-2 py-0.5 rounded-lg bg-black/80 text-white text-[11px] font-tabular font-semibold">
                                {formatDurationBadge(item.durationSec)}
                              </span>
                            </div>
                            <div className="p-3 space-y-2">
                              <h3 className="text-xs font-bold line-clamp-1">{item.title}</h3>
                              <div className="flex items-center justify-between text-[11px] text-purple-800/70 dark:text-purple-200/75">
                                <span className="truncate">{item.category}</span>
                                <span className="font-tabular shrink-0">
                                  {item.views.toLocaleString()} {t.viewers}
                                </span>
                              </div>
                              {item.playbackUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveReplay(item)}
                                  className="w-full min-h-[34px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                  <PlayIcon className="w-3.5 h-3.5" />
                                  <span>
                                    {isCurrentReplay
                                      ? lang === 'ar'
                                        ? 'يُعرض الآن'
                                        : 'Playing Now'
                                      : lang === 'ar'
                                        ? 'تشغيل الإعادة'
                                        : 'Play Replay'}
                                  </span>
                                </button>
                              ) : (
                                <a
                                  href={item.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-full min-h-[34px] px-3 py-1.5 rounded-xl border border-purple-300/35 hover:bg-purple-500/15 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <PlayIcon className="w-3.5 h-3.5" />
                                  <span>{lang === 'ar' ? 'فتح على Kick' : 'Watch on Kick'}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* محتوى التصويتات المباشرة */}
              {studioTab === 'polls' && pollsEnabled && (
                <div className="space-y-3">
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
                                <button
                                  key={`${poll.id}_${idx}`}
                                  type="button"
                                  disabled={hasVoted || votingPollId === poll.id}
                                  onClick={() => handleVote(poll, idx)}
                                  className={`relative w-full overflow-hidden rounded-xl border text-start px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                                    isSelected
                                      ? 'border-purple-500 bg-purple-600/25'
                                      : 'border-purple-300/20 bg-white/50 dark:bg-[#190D30] hover:border-purple-400/55'
                                  }`}
                                >
                                  {hasVoted && (
                                    <span
                                      className="absolute inset-y-0 start-0 bg-purple-600/30 transition-all duration-300"
                                      style={{ width: `${pct}%` }}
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
                                </button>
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
                          className="flex items-center gap-2 rounded-xl rf-surface-soft px-3 py-2 text-xs"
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
                            className="p-0.5 text-purple-500 dark:text-purple-300 hover:text-rose-500"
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

          <div className={theaterMode ? 'lg:col-span-12' : 'lg:col-span-4'}>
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
              <div className="hidden sm:flex items-center gap-1 p-0.5 rounded-lg rf-surface-soft text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setMultiLayout('grid')}
                  className={`px-2.5 py-1 rounded-md ${multiLayout === 'grid' ? 'rf-btn-primary' : ''}`}
                >
                  {lang === 'ar' ? 'شبكة 2×2' : '2×2 Grid'}
                </button>
                <button
                  type="button"
                  onClick={() => setMultiLayout('focus')}
                  className={`px-2.5 py-1 rounded-md ${multiLayout === 'focus' ? 'rf-btn-primary' : ''}`}
                >
                  {lang === 'ar' ? 'تركيز 1+3' : 'Focus 1+3'}
                </button>
              </div>
            </div>

            {slots.length < maxMultiSlots && (
              <div className="flex items-center gap-2 overflow-x-auto max-w-full">
                {streams
                  .filter((s) => !slots.some((m) => m.slug === s.slug))
                  .slice(0, 5)
                  .map((s) => (
                    <button
                      key={s.slug}
                      onClick={() => onAddToMulti(s)}
                      className="min-h-[34px] px-3 py-1 rounded-xl rf-surface-soft hover:border-purple-400/55 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      <span>{s.displayName}</span>
                    </button>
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
            {slots
              .filter((s) => !spotlightSlug || s.slug === spotlightSlug)
              .map((ch, idx) => (
                <div
                  key={ch.slug}
                  className={`rf-surface rf-glass rounded-3xl p-3 space-y-2.5 ${
                    !spotlightSlug && multiLayout === 'focus' && idx === 0 && slots.length > 1
                      ? 'md:col-span-3'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <button
                      onClick={() => onSelectActive(ch)}
                      className="text-sm font-bold hover:text-purple-700 dark:hover:text-purple-200 truncate"
                    >
                      {ch.displayName}
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          setSpotlightSlug(spotlightSlug === ch.slug ? null : ch.slug)
                        }
                        className="px-2.5 py-1 rounded-lg rf-surface-soft text-xs font-medium hover:bg-[#6C2BD9] hover:text-white transition-colors"
                      >
                        {spotlightSlug === ch.slug
                          ? lang === 'ar'
                            ? 'عرض الكل'
                            : 'Show All'
                          : t.expandSlot}
                      </button>
                      {slots.length > 1 && (
                        <button
                          onClick={() => {
                            if (spotlightSlug === ch.slug) setSpotlightSlug(null);
                            onRemoveFromMulti(ch.slug);
                          }}
                          className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500 transition-colors"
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
                    siteConfig={siteConfig}
                    mutedExternal={unmutedSlug !== ch.slug}
                    compact={!spotlightSlug && !(multiLayout === 'focus' && idx === 0) && slots.length > 1}
                    onUserUnmute={() => setUnmutedSlug(ch.slug)}
                  />
                </div>
              ))}
          </div>
        </div>
      )}
    </section>
  );
};

export const PlayerWorkspace = React.memo(PlayerWorkspaceInner);
