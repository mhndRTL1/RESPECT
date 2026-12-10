import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fetchKickChannel, fetchKickReplays } from '../lib/kickApi';
import { KickReplayItem, KickStreamItem, Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  HeartIcon,
  PlayIcon,
  RadioIcon,
  StatsIcon,
} from './icons/CustomIcons';

interface StreamerProfileModalProps {
  channel: KickStreamItem | null;
  allStreams: KickStreamItem[];
  isFav: boolean;
  lang: Language;
  onClose: () => void;
  onWatch: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

type ProfileRange = 'day' | 'week' | 'month';

function formatDurationArabic(totalSec: number, lang: Language): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return lang === 'ar' ? '٠ د' : '0m';
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (lang === 'ar') {
    if (hrs > 0) return `${hrs} س ${mins} د`;
    return `${mins} د`;
  }
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatShortDate(iso: string | null | undefined, lang: Language): string {
  if (!iso) return lang === 'ar' ? 'غير متاح' : 'N/A';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return lang === 'ar' ? 'غير متاح' : 'N/A';
  return d.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const StreamerProfileModal: React.FC<StreamerProfileModalProps> = ({
  channel,
  allStreams,
  isFav,
  lang,
  onClose,
  onWatch,
  onToggleFavorite,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [liveChannel, setLiveChannel] = useState<KickStreamItem | null>(channel);
  const [range, setRange] = useState<ProfileRange>('month');
  const [vods, setVods] = useState<KickReplayItem[]>([]);
  const [clips, setClips] = useState<KickReplayItem[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareSlug, setCompareSlug] = useState<string>('');
  const [avatarBroken, setAvatarBroken] = useState(false);

  const channelRef = useRef(channel);
  channelRef.current = channel;
  const allStreamsRef = useRef(allStreams);
  allStreamsRef.current = allStreams;

  useEffect(() => {
    if (!channel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channel, onClose]);

  const targetSlug = channel?.slug || '';

  useEffect(() => {
    const activeCh = channelRef.current;
    setLiveChannel(activeCh);
    setAvatarBroken(false);
    setCompareOpen(false);
    if (!activeCh) return;

    const others = allStreamsRef.current.filter((s) => s.slug !== activeCh.slug);
    setCompareSlug(others[0]?.slug || '');

    let cancelled = false;
    setLoadingStats(true);

    Promise.all([
      fetchKickChannel(activeCh.username).catch(() => null),
      fetchKickReplays(activeCh.username, 'date').catch(() => ({ ok: false, vods: [], clips: [] })),
    ]).then(([chRes, repRes]) => {
      if (cancelled) return;
      if (chRes?.ok && chRes.channel) {
        setLiveChannel((prev) => ({
          ...prev,
          ...chRes.channel,
          characterName: prev?.characterName || chRes.channel.characterName,
          displayName: prev?.displayName || chRes.channel.displayName,
          lastSeenHint: prev?.lastSeenHint || chRes.channel.lastSeenHint,
          isRespectMember: prev?.isRespectMember ?? chRes.channel.isRespectMember,
        }));
      }
      setVods(repRes.vods || []);
      setClips(repRes.clips || []);
      setLoadingStats(false);
    });

    return () => {
      cancelled = true;
    };
  }, [targetSlug]);

  const metrics = useMemo(() => {
    const now = Date.now();
    const windowMs =
      range === 'day'
        ? 24 * 60 * 60 * 1000
        : range === 'week'
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;

    const filteredVods = vods.filter((v) => {
      const ts = new Date(v.createdAt).getTime();
      return !Number.isNaN(ts) && now - ts <= windowMs;
    });
    const activeVods = filteredVods.length > 0 ? filteredVods : range === 'month' ? vods : [];
    const totalDurationSec = activeVods.reduce((acc, v) => acc + (v.durationSec || 0), 0);
    const totalStreamsCount = activeVods.length + (liveChannel?.isLive ? 1 : 0);
    const avgVodViews =
      activeVods.length > 0
        ? Math.round(activeVods.reduce((acc, v) => acc + (v.views || 0), 0) / activeVods.length)
        : liveChannel?.viewersCount || 0;
    const peakVal = Math.max(
      liveChannel?.viewersCount || 0,
      ...activeVods.map((v) => v.views || 0),
      ...clips.map((c) => c.views || 0),
      0
    );

    const firstDate =
      activeVods.length > 0 ? activeVods[activeVods.length - 1]?.createdAt : liveChannel?.lastBroadcastAt;
    const lastDate =
      (liveChannel?.isLive ? liveChannel.startedAt : null) ||
      activeVods[0]?.createdAt ||
      liveChannel?.lastBroadcastAt;

    return {
      totalDurationSec,
      totalStreamsCount,
      avgDisplay: avgVodViews,
      peakVal,
      firstDate,
      lastDate,
      vodsCount: activeVods.length,
    };
  }, [range, vods, clips, liveChannel]);

  const compareTarget = useMemo(
    () => allStreams.find((s) => s.slug === compareSlug) || null,
    [allStreams, compareSlug]
  );

  if (!channel || !liveChannel) return null;

  const avatarSrc = liveChannel.avatarUrl || liveChannel.thumbnailUrl;
  const initials = (liveChannel.displayName || liveChannel.slug).slice(0, 2).toUpperCase();
  const kickChannelUrl = `https://kick.com/${encodeURIComponent(liveChannel.username)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={liveChannel.displayName}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090314]/82 rf-glass p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl my-auto rounded-3xl border border-purple-300/25 bg-[#F8F5FF] dark:bg-[#130826] text-purple-950 dark:text-white shadow-2xl shadow-purple-950/75 overflow-hidden rf-enter"
      >
        {/* الرأس العلوي لملف القناة */}
        <div className="p-5 sm:p-6 border-b border-purple-200/60 dark:border-purple-300/15 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-l from-purple-700/12 via-transparent to-purple-500/8">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-tr from-[#6C2BD9] via-[#A855F7] to-emerald-400 shrink-0">
              {avatarSrc && !avatarBroken ? (
                <img
                  src={avatarSrc}
                  alt={liveChannel.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                  className="w-full h-full rounded-full object-cover bg-[#130829]"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#1C0B38] text-white font-display-rf font-extrabold text-lg flex items-center justify-center">
                  {initials}
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-wider text-purple-700 dark:text-purple-300 uppercase">
                RESPECT / CREATOR
              </div>
              <h2 className="font-display-rf text-xl sm:text-2xl font-extrabold truncate">
                {liveChannel.displayName}
              </h2>
              <div className="text-xs sm:text-sm text-purple-800/80 dark:text-purple-200/85 truncate">
                {liveChannel.characterName || `@${liveChannel.username}`}
                <span className="opacity-55 mx-1.5" dir="ltr">
                  @{liveChannel.username}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(liveChannel)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                isFav
                  ? 'rf-btn-primary'
                  : 'rf-surface-soft hover:border-purple-400/60'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
              <span>{isFav ? t.addedToFavorites : isAr ? 'أضف للمفضلة' : 'Favorite'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                compareOpen ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/60'
              }`}
            >
              {isAr ? 'قارن القناة' : 'Compare'}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-w-[40px] min-h-[40px] rounded-xl rf-surface-soft hover:bg-rose-500/20 hover:text-rose-400 flex items-center justify-center"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {/* مقارنة قناتين جنباً إلى جنب */}
          {compareOpen && (
            <section className="rounded-2xl border border-purple-400/35 bg-purple-600/10 p-4 space-y-3 rf-enter">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold">
                  {isAr ? 'مقارنة القناة مع ستريمر آخر من ريسبكت' : 'Compare with another Respect Streamer'}
                </div>
                <select
                  value={compareSlug}
                  onChange={(e) => setCompareSlug(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#220C44] border border-purple-300/30 text-xs font-bold"
                >
                  {allStreams
                    .filter((s) => s.slug !== liveChannel.slug)
                    .map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.displayName} {s.characterName ? `(${s.characterName})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              {compareTarget && (
                <div className="grid grid-cols-3 gap-2 text-xs text-center pt-1">
                  <div className="p-3 rounded-xl rf-surface-soft space-y-1">
                    <div className="font-bold truncate">{liveChannel.displayName}</div>
                    <div className={liveChannel.isLive ? 'text-emerald-500 font-bold' : 'opacity-65'}>
                      {liveChannel.isLive ? t.liveBadge : t.offlineBadge}
                    </div>
                    <div className="font-tabular font-extrabold text-sm">
                      {liveChannel.viewersCount.toLocaleString()}
                    </div>
                    <div className="opacity-70 font-tabular">
                      {(liveChannel.followersCount || 0).toLocaleString()} {isAr ? 'متابع' : 'followers'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl flex flex-col items-center justify-center gap-2 opacity-80 font-bold">
                    <span>{isAr ? 'الحالة' : 'Status'}</span>
                    <span>{isAr ? 'المشاهدون' : 'Viewers'}</span>
                    <span>{isAr ? 'المتابعون' : 'Followers'}</span>
                  </div>

                  <div className="p-3 rounded-xl rf-surface-soft space-y-1">
                    <div className="font-bold truncate">{compareTarget.displayName}</div>
                    <div className={compareTarget.isLive ? 'text-emerald-500 font-bold' : 'opacity-65'}>
                      {compareTarget.isLive ? t.liveBadge : t.offlineBadge}
                    </div>
                    <div className="font-tabular font-extrabold text-sm">
                      {compareTarget.viewersCount.toLocaleString()}
                    </div>
                    <div className="opacity-70 font-tabular">
                      {(compareTarget.followersCount || 0).toLocaleString()} {isAr ? 'متابع' : 'followers'}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* قسم إحصائيات البث المرصودة */}
          <section className="rounded-2xl rf-surface-soft p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold text-purple-700/70 dark:text-purple-200/70">
                  {isAr ? 'إحصائيات البث المرصودة' : 'Observed Stream Statistics'}
                </div>
                <h3 className="font-display-rf text-lg font-extrabold">
                  {isAr ? `إحصائيات ${liveChannel.displayName}` : `${liveChannel.displayName} Analytics`}
                </h3>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-purple-950/8 dark:bg-black/30">
                {(
                  [
                    ['day', isAr ? 'اليوم' : 'Today'],
                    ['week', isAr ? 'هذا الأسبوع' : 'This Week'],
                    ['month', isAr ? 'هذا الشهر' : 'This Month'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRange(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      range === id
                        ? 'rf-btn-primary'
                        : 'text-purple-900/75 dark:text-purple-200/75 hover:bg-purple-500/15'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loadingStats ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-24 rounded-2xl bg-purple-500/12" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-[#1A0B33]/85 border border-purple-200/50 dark:border-purple-300/15 space-y-1">
                  <div className="flex items-center justify-between text-[11px] opacity-75">
                    <span>{isAr ? 'مدة البث المرصودة' : 'Broadcast Duration'}</span>
                    <ClockIcon className="w-3.5 h-3.5 text-purple-500" />
                  </div>
                  <div className="font-display-rf text-lg font-extrabold font-tabular">
                    {formatDurationArabic(metrics.totalDurationSec, lang)}
                  </div>
                  <div className="text-[11px] opacity-65 font-tabular">
                    {metrics.totalDurationSec > 0
                      ? `${(metrics.totalDurationSec / 3600).toFixed(1)} ${isAr ? 'ساعة' : 'hrs'}`
                      : isAr
                        ? 'من سجل VODs'
                        : 'From VOD logs'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-[#1A0B33]/85 border border-purple-200/50 dark:border-purple-300/15 space-y-1">
                  <div className="flex items-center justify-between text-[11px] opacity-75">
                    <span>{isAr ? 'عدد البثوث المرصودة' : 'Broadcasts Count'}</span>
                    <RadioIcon className="w-3.5 h-3.5 text-purple-500" />
                  </div>
                  <div className="font-display-rf text-lg font-extrabold font-tabular">
                    {metrics.totalStreamsCount}
                  </div>
                  <div className="text-[11px] opacity-65">
                    {isAr ? 'بث مسجّل في الفترة' : 'Streams in period'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-[#1A0B33]/85 border border-purple-200/50 dark:border-purple-300/15 space-y-1">
                  <div className="flex items-center justify-between text-[11px] opacity-75">
                    <span>{isAr ? 'متوسط المشاهدات' : 'Avg Views / Viewers'}</span>
                    <StatsIcon className="w-3.5 h-3.5 text-purple-500" />
                  </div>
                  <div className="font-display-rf text-lg font-extrabold font-tabular">
                    {metrics.avgDisplay.toLocaleString()}
                  </div>
                  <div className="text-[11px] opacity-65">
                    {isAr ? 'حسب البيانات الحية و VODs' : 'Live & VOD average'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-[#1A0B33]/85 border border-purple-200/50 dark:border-purple-300/15 space-y-1">
                  <div className="flex items-center justify-between text-[11px] opacity-75">
                    <span>{isAr ? 'الذروة المسجلة' : 'Recorded Peak'}</span>
                    <StatsIcon className="w-3.5 h-3.5 text-emerald-500" />
                  </div>
                  <div className="font-display-rf text-lg font-extrabold font-tabular">
                    {metrics.peakVal.toLocaleString()}
                  </div>
                  <div className="text-[11px] opacity-65">
                    {isAr ? 'أعلى رقم مسجل' : 'Highest recorded'}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-purple-200/40 dark:border-purple-300/10 text-[11px] text-purple-800/75 dark:text-purple-200/75">
              <span>
                {isAr ? 'أول رصد في الفترة:' : 'First seen:'}{' '}
                <strong className="font-tabular">{formatShortDate(metrics.firstDate, lang)}</strong>
              </span>
              <span>
                {isAr ? 'آخر رصد للبث:' : 'Last broadcast:'}{' '}
                <strong className="font-tabular">
                  {metrics.lastDate
                    ? formatShortDate(metrics.lastDate, lang)
                    : liveChannel.lastSeenHint || (isAr ? 'غير متاح' : 'N/A')}
                </strong>
              </span>
              <span>
                {isAr ? 'البثوث المحفوظة:' : 'VODs archived:'}{' '}
                <strong className="font-tabular">{vods.length}</strong>
              </span>
            </div>
          </section>

          {/* القسم السفلي: بطاقة المشاهدة + عن القناة */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-3">
              <div className="relative aspect-video rounded-2xl overflow-hidden bg-[#120726] border border-purple-300/20 flex items-center justify-center">
                {liveChannel.thumbnailUrl ? (
                  <img
                    src={liveChannel.thumbnailUrl}
                    alt={liveChannel.displayName}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-45"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0418]/95 via-[#0B0418]/65 to-[#0B0418]/45" />
                <div className="relative z-10 text-center space-y-3 px-4">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onWatch(liveChannel);
                    }}
                    className="w-14 h-14 mx-auto rounded-full rf-surface-soft border border-white/25 text-white flex items-center justify-center hover:scale-105 transition-transform"
                    aria-label={t.watchNow}
                  >
                    <PlayIcon className="w-6 h-6" />
                  </button>
                  <div className="font-display-rf text-lg font-extrabold text-white">
                    {isAr ? `تابع ${liveChannel.displayName}` : `Watch ${liveChannel.displayName}`}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onWatch(liveChannel);
                    }}
                    className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-purple-700/40"
                  >
                    <PlayIcon className="w-4 h-4" />
                    <span>{isAr ? 'شاهد البث هنا' : 'Watch Stream Here'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={kickChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:border-purple-400/60 transition-colors"
                >
                  {isAr ? 'تشغيل البث في الكيك ↗' : 'Open on Kick.com ↗'}
                </a>
                {liveChannel.title && (
                  <span className="text-xs font-semibold opacity-85 truncate max-w-md">
                    {liveChannel.title}
                  </span>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-2xl rf-surface-soft p-4 space-y-2.5 text-xs">
                <h4 className="font-display-rf text-sm font-extrabold">
                  {isAr ? 'عن القناة' : 'About Channel'}
                </h4>
                <div className="flex items-center justify-between py-1.5 border-b border-purple-200/35 dark:border-purple-300/10">
                  <span className="opacity-70">{isAr ? 'المنصة' : 'Platform'}</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-500 font-extrabold">
                    KICK
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-purple-200/35 dark:border-purple-300/10">
                  <span className="opacity-70">{isAr ? 'الحالة' : 'Status'}</span>
                  <span className={liveChannel.isLive ? 'text-emerald-500 font-bold' : 'opacity-75 font-bold'}>
                    {liveChannel.isLive ? t.liveBadge : t.offlineBadge}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-purple-200/35 dark:border-purple-300/10">
                  <span className="opacity-70">{isAr ? 'المشاهدون' : 'Viewers'}</span>
                  <span className="font-tabular font-bold">
                    {liveChannel.viewersCount.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-purple-200/35 dark:border-purple-300/10">
                  <span className="opacity-70">{isAr ? 'المتابعون' : 'Followers'}</span>
                  <span className="font-tabular font-bold">
                    {(liveChannel.followersCount || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-purple-200/35 dark:border-purple-300/10">
                  <span className="opacity-70">{isAr ? 'الشخصية' : 'Character'}</span>
                  <span className="font-bold truncate max-w-[160px]">
                    {liveChannel.characterName || 'Respect RP'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="opacity-70">{isAr ? 'التصنيف' : 'Category'}</span>
                  <span className="font-bold">{liveChannel.category}</span>
                </div>
              </div>

              {vods.length > 0 && (
                <div className="rounded-2xl rf-surface-soft p-4 space-y-2 text-xs">
                  <h4 className="font-display-rf text-sm font-extrabold">
                    {isAr ? 'أحدث البثوث السابقة' : 'Recent Broadcasts'}
                  </h4>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {vods.slice(0, 4).map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-2 text-[11px] opacity-85">
                        <span className="truncate">{v.title}</span>
                        <span className="font-tabular shrink-0 opacity-75">
                          {formatDurationArabic(v.durationSec, lang)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
