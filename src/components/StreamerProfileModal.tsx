import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fetchKickChannel, fetchKickReplays } from '../lib/kickApi';
import { KickReplayItem, KickStreamItem, Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  FilmIcon,
  HeartIcon,
  PlayIcon,
  RadioIcon,
  ShareIcon,
  SparkIcon,
  StatsIcon,
} from './icons/CustomIcons';

interface StreamerProfileModalProps {
  channel: KickStreamItem | null;
  allStreams: KickStreamItem[];
  isFav: boolean;
  lang: Language;
  onClose: () => void;
  onWatch: (channel: KickStreamItem) => void;
  onWatchReplay?: (channel: KickStreamItem, replay: KickReplayItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

type ProfileRange = 'day' | 'week' | 'month';
type ProfileTab = 'overview' | 'vods' | 'clips';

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

function formatDurationClock(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0:00';
  const s = Math.floor(totalSec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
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
  onWatchReplay,
  onToggleFavorite,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [liveChannel, setLiveChannel] = useState<KickStreamItem | null>(channel);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [range, setRange] = useState<ProfileRange>('month');
  const [vods, setVods] = useState<KickReplayItem[]>([]);
  const [clips, setClips] = useState<KickReplayItem[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareSlug, setCompareSlug] = useState<string>('');
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<'platform' | 'kick' | null>(null);

  const channelRef = useRef(channel);
  channelRef.current = channel;
  const allStreamsRef = useRef(allStreams);
  allStreamsRef.current = allStreams;
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
    setActiveTab('overview');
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

  const sortedTopClips = useMemo(
    () => [...clips].sort((a, b) => (b.views || 0) - (a.views || 0)),
    [clips]
  );

  const compareTarget = useMemo(
    () => allStreams.find((s) => s.slug === compareSlug) || null,
    [allStreams, compareSlug]
  );

  const socialEntries = useMemo(() => {
    const links = liveChannel?.socialLinks;
    if (!links) return [];
    const list: { key: string; label: string; url: string }[] = [];
    if (links.twitter) list.push({ key: 'twitter', label: 'X / Twitter', url: links.twitter });
    if (links.youtube) list.push({ key: 'youtube', label: 'YouTube', url: links.youtube });
    if (links.instagram) list.push({ key: 'instagram', label: 'Instagram', url: links.instagram });
    if (links.discord) list.push({ key: 'discord', label: 'Discord', url: links.discord });
    if (links.tiktok) list.push({ key: 'tiktok', label: 'TikTok', url: links.tiktok });
    if (links.facebook) list.push({ key: 'facebook', label: 'Facebook', url: links.facebook });
    return list;
  }, [liveChannel?.socialLinks]);

  const milestones = useMemo(() => {
    if (!liveChannel) return [];
    const items: string[] = [];
    if (liveChannel.verified) items.push(isAr ? 'حساب موثق ✓' : 'Verified Partner ✓');
    if ((liveChannel.followersCount || 0) >= 100_000) {
      items.push(isAr ? 'أكثر من 100K متابع' : '100K+ Followers');
    } else if ((liveChannel.followersCount || 0) >= 25_000) {
      items.push(isAr ? 'أكثر من 25K متابع' : '25K+ Followers');
    } else if ((liveChannel.followersCount || 0) >= 5_000) {
      items.push(isAr ? 'أكثر من 5K متابع' : '5K+ Followers');
    }
    if ((liveChannel.subscriberBadgesCount || 0) > 0) {
      items.push(
        isAr
          ? `${liveChannel.subscriberBadgesCount} شارات اشتراك`
          : `${liveChannel.subscriberBadgesCount} Sub Badges`
      );
    }
    if (vods.length >= 5) items.push(isAr ? 'أرشيف بثوث نشط' : 'Active VOD Archive');
    if (clips.length >= 5) items.push(isAr ? 'صانع لحظات رائجة' : 'Highlight Creator');
    return items;
  }, [liveChannel, vods.length, clips.length, isAr]);

  if (!channel || !liveChannel) return null;

  const avatarSrc = liveChannel.avatarUrl || liveChannel.thumbnailUrl;
  const heroBackdrop = liveChannel.bannerUrl || liveChannel.thumbnailUrl;
  const initials = (liveChannel.displayName || liveChannel.slug).slice(0, 2).toUpperCase();
  const kickChannelUrl = `https://kick.com/${encodeURIComponent(liveChannel.username)}`;
  const platformChannelUrl = `${window.location.origin}/${encodeURIComponent(liveChannel.slug.toLowerCase())}`;

  const copyUrlWithFeedback = async (url: string, target: 'platform' | 'kick') => {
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
        // ignore fallback copy error
      }
      document.body.removeChild(textarea);
    }
    setCopiedTarget(target);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedTarget(null), 2000);
  };

  const handleCopyPlatformUrl = () => copyUrlWithFeedback(platformChannelUrl, 'platform');
  const handleCopyKickUrl = () => copyUrlWithFeedback(kickChannelUrl, 'kick');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={liveChannel.displayName}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 rf-glass p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl my-auto rounded-3xl border border-black/[0.08] dark:border-white/[0.10] bg-[#F6F3FC] dark:bg-[#15141B] text-[#140F1F] dark:text-[#F5F3FA] shadow-2xl shadow-black/75 overflow-hidden rf-enter"
      >
        {/* غلاف القناة السينمائي (Banner + Avatar + أزرار فورية) */}
        <div className="relative overflow-hidden border-b border-black/[0.08] dark:border-white/[0.08]">
          {heroBackdrop && (
            <img
              src={heroBackdrop}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 dark:opacity-30"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#15141B]/55 via-[#0B0B0F]/82 to-[#0B0B0F]" />

          <div className="relative z-10 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 text-white">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full p-0.5 bg-gradient-to-tr from-[#7A00FF] via-[#8C00FF] to-[#2EE6A6] shrink-0 shadow-lg">
                {avatarSrc && !avatarBroken ? (
                  <img
                    src={avatarSrc}
                    alt={liveChannel.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                    className="w-full h-full rounded-full object-cover bg-[#0D0D0F]"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-[#1C0B38] text-white font-display-rf font-extrabold text-lg flex items-center justify-center">
                    {initials}
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-purple-200/85 uppercase">
                  <span>{liveChannel.isRespectMember ? 'RESPECT CREATOR' : 'KICK CREATOR'}</span>
                  {liveChannel.isLive && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <span className="rs-eq-bars" aria-hidden="true">
                        <span className="rs-eq-bar" />
                        <span className="rs-eq-bar" />
                        <span className="rs-eq-bar" />
                      </span>
                      {t.liveBadge}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-display-rf text-xl sm:text-2xl font-extrabold text-white leading-snug line-clamp-2">
                    {liveChannel.displayName}
                  </h2>
                  {liveChannel.verified && (
                    <span
                      title={isAr ? 'حساب موثق على Kick' : 'Verified on Kick'}
                      className="w-5 h-5 rounded-full bg-emerald-500/25 text-emerald-300 inline-flex items-center justify-center shrink-0"
                    >
                      <CheckIcon className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <div className="text-xs sm:text-sm text-purple-100/85 truncate">
                  {liveChannel.characterName || `@${liveChannel.username}`}
                  <span className="opacity-60 mx-1.5" dir="ltr">
                    @{liveChannel.username}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onWatch(liveChannel);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
              >
                <PlayIcon className="w-4 h-4" />
                <span>{t.watchNow}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleFavorite(liveChannel)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border ${
                  isFav
                    ? 'bg-purple-600/60 border-purple-300/60 text-white'
                    : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                }`}
              >
                {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
                <span className="hidden sm:inline">{isFav ? t.addedToFavorites : isAr ? 'المفضلة' : 'Favorite'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPlatformUrl}
                title={isAr ? 'نسخ رابط الستريمر من المنصة' : 'Copy platform link'}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedTarget === 'platform' ? (
                  <CheckIcon className="w-4 h-4 text-emerald-300" />
                ) : (
                  <ShareIcon className="w-4 h-4" />
                )}
                <span>
                  {copiedTarget === 'platform'
                    ? isAr
                      ? 'تم نسخ رابط المنصة'
                      : 'Platform Copied'
                    : isAr
                      ? 'رابط المنصة'
                      : 'Platform Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyKickUrl}
                title={isAr ? 'نسخ رابط الستريمر على Kick' : 'Copy Kick.com link'}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedTarget === 'kick' ? (
                  <CheckIcon className="w-4 h-4 text-emerald-300" />
                ) : (
                  <ShareIcon className="w-4 h-4 text-emerald-300" />
                )}
                <span>
                  {copiedTarget === 'kick'
                    ? isAr
                      ? 'تم نسخ رابط Kick'
                      : 'Kick Copied'
                    : isAr
                      ? 'رابط Kick'
                      : 'Kick Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 border border-white/15 text-white hover:bg-rose-500/35 flex items-center justify-center"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* تبويبات ملف القناة */}
          <div className="relative z-10 px-5 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10 text-xs font-bold text-white">
              {(
                [
                  ['overview', isAr ? 'الملف والإحصائيات' : 'Profile & Stats'],
                  ['vods', `${t.vodsLabel} (${vods.length})`],
                  ['clips', `${t.clipsLabel} (${sortedTopClips.length})`],
                ] as [ProfileTab, string][]
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`min-h-[34px] px-3.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    activeTab === tabId ? 'rf-btn-primary text-white' : 'text-purple-100/80 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activeTab === 'overview' && (
              <button
                type="button"
                onClick={() => setCompareOpen((v) => !v)}
                className={`min-h-[34px] px-3.5 py-1 rounded-xl text-xs font-bold transition-colors border ${
                  compareOpen
                    ? 'rf-btn-primary border-transparent text-white'
                    : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                }`}
              >
                {isAr ? 'مقارنة مع ستريمر آخر' : 'Compare Channel'}
              </button>
            )}
          </div>
        </div>

        {/* جسم النافذة القابل للتمرير */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          {activeTab === 'overview' && (
            <>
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

              {/* النبذة والروابط الاجتماعية الحقيقية */}
              {(liveChannel.bio || socialEntries.length > 0 || milestones.length > 0) && (
                <section className="rounded-2xl rf-surface-soft p-4 sm:p-5 space-y-3">
                  {liveChannel.bio && (
                    <p className="text-xs sm:text-sm leading-relaxed text-purple-950/90 dark:text-purple-100/90">
                      {liveChannel.bio}
                    </p>
                  )}

                  {milestones.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      {milestones.map((m) => (
                        <span
                          key={m}
                          className="px-2.5 py-1 rounded-xl bg-purple-600/15 border border-purple-400/30 text-purple-800 dark:text-purple-200 inline-flex items-center gap-1"
                        >
                          <SparkIcon className="w-3 h-3 text-amber-400" />
                          <span>{m}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {socialEntries.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {socialEntries.map((item) => (
                        <a
                          key={item.key}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1 rounded-xl rf-surface text-[11px] font-bold hover:border-purple-400/60 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>{item.label}</span>
                          <span className="opacity-65">↗</span>
                        </a>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* قسم إحصائيات البث المرصودة */}
              <section className="rounded-2xl rf-surface-soft p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold text-[#4B2E7A] dark:text-[#D5C9EB]">
                      {isAr ? 'إحصائيات البث المرصودة من أرشيف Kick' : 'Observed Stream Statistics (Kick Archive)'}
                    </div>
                    <h3 className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white leading-snug">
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
                    <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#1D1B26]/90 border border-black/[0.07] dark:border-white/[0.08] space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B2E7A] dark:text-[#D5C9EB]">
                        <span>{isAr ? 'مدة البث المرصودة' : 'Broadcast Duration'}</span>
                        <ClockIcon className="w-3.5 h-3.5 text-[#7A00FF] dark:text-[#C9A8FF]" />
                      </div>
                      <div className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white font-tabular leading-snug">
                        {formatDurationArabic(metrics.totalDurationSec, lang)}
                      </div>
                      <div className="text-[11px] text-[#4B2E7A] dark:text-[#D5C9EB] font-tabular">
                        {metrics.totalDurationSec > 0
                          ? `${(metrics.totalDurationSec / 3600).toFixed(1)} ${isAr ? 'ساعة' : 'hrs'}`
                          : isAr
                            ? 'من سجل VODs'
                            : 'From VOD logs'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#1D1B26]/90 border border-black/[0.07] dark:border-white/[0.08] space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B2E7A] dark:text-[#D5C9EB]">
                        <span>{isAr ? 'عدد البثوث المرصودة' : 'Broadcasts Count'}</span>
                        <RadioIcon className="w-3.5 h-3.5 text-[#7A00FF] dark:text-[#C9A8FF]" />
                      </div>
                      <div className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white font-tabular leading-snug">
                        {metrics.totalStreamsCount}
                      </div>
                      <div className="text-[11px] text-[#4B2E7A] dark:text-[#D5C9EB]">
                        {isAr ? 'بث مسجّل في الفترة' : 'Streams in period'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#1D1B26]/90 border border-black/[0.07] dark:border-white/[0.08] space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B2E7A] dark:text-[#D5C9EB]">
                        <span>{isAr ? 'متوسط المشاهدات' : 'Avg Views / Viewers'}</span>
                        <StatsIcon className="w-3.5 h-3.5 text-[#7A00FF] dark:text-[#C9A8FF]" />
                      </div>
                      <div className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white font-tabular leading-snug">
                        {metrics.avgDisplay.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-[#4B2E7A] dark:text-[#D5C9EB]">
                        {isAr ? 'حسب البيانات الحية و VODs' : 'Live & VOD average'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#1D1B26]/90 border border-black/[0.07] dark:border-white/[0.08] space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B2E7A] dark:text-[#D5C9EB]">
                        <span>{isAr ? 'الذروة المسجلة' : 'Recorded Peak'}</span>
                        <StatsIcon className="w-3.5 h-3.5 text-emerald-500" />
                      </div>
                      <div className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white font-tabular leading-snug">
                        {metrics.peakVal.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-[#4B2E7A] dark:text-[#D5C9EB]">
                        {isAr ? 'أعلى رقم مسجل' : 'Highest recorded'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-purple-200/40 dark:border-purple-300/10 text-[11px] text-[#4B2E7A] dark:text-[#D5C9EB]">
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

              {/* القسم السفلي: بطاقة المشاهدة + عن القناة + الفئات الأخيرة */}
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
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyPlatformUrl}
                        className="px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:border-purple-400/60 transition-colors inline-flex items-center gap-1.5"
                      >
                        {copiedTarget === 'platform' ? (
                          <CheckIcon className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <ShareIcon className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedTarget === 'platform'
                            ? isAr
                              ? 'تم نسخ رابط المنصة'
                              : 'Platform Link Copied'
                            : isAr
                              ? 'نسخ رابط المنصة'
                              : 'Copy Platform Link'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyKickUrl}
                        className="px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:border-emerald-400/60 transition-colors inline-flex items-center gap-1.5"
                      >
                        {copiedTarget === 'kick' ? (
                          <CheckIcon className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <ShareIcon className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>
                          {copiedTarget === 'kick'
                            ? isAr
                              ? 'تم نسخ رابط Kick'
                              : 'Kick Link Copied'
                            : isAr
                              ? 'نسخ رابط Kick'
                              : 'Copy Kick Link'}
                        </span>
                      </button>
                      <a
                        href={kickChannelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:border-purple-400/60 transition-colors"
                      >
                        {isAr ? 'فتح القناة في Kick ↗' : 'Open on Kick.com ↗'}
                      </a>
                    </div>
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
                      {isAr ? 'تفاصيل القناة الحية' : 'Channel Telemetry'}
                    </h4>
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
                      <span className="opacity-70">{isAr ? 'التصنيف الحالي' : 'Category'}</span>
                      <span className="font-bold">{liveChannel.category}</span>
                    </div>
                  </div>

                  {liveChannel.recentCategories && liveChannel.recentCategories.length > 0 && (
                    <div className="rounded-2xl rf-surface-soft p-4 space-y-2 text-xs">
                      <h4 className="font-display-rf text-sm font-extrabold">
                        {isAr ? 'الألعاب والفئات الأخيرة' : 'Recent Categories'}
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {liveChannel.recentCategories.map((cat) => (
                          <span
                            key={cat}
                            className="px-2.5 py-1 rounded-xl rf-surface text-[11px] font-bold"
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {liveChannel.previousBroadcasts && liveChannel.previousBroadcasts.length > 0 && (
                    <div className="rounded-2xl rf-surface-soft p-4 space-y-2 text-xs">
                      <h4 className="font-display-rf text-sm font-extrabold">
                        {isAr ? 'آخر البثوث المسجلة' : 'Previous Broadcasts'}
                      </h4>
                      <div className="space-y-1.5 max-h-28 overflow-y-auto">
                        {liveChannel.previousBroadcasts.slice(0, 4).map((b) => (
                          <div key={b.id} className="flex items-center justify-between gap-2 text-[11px] opacity-85">
                            <span className="truncate">{b.title}</span>
                            <span className="font-tabular shrink-0 opacity-75">
                              {formatDurationArabic(b.durationSec, lang)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* التبويب 2 و 3: البثوث المسجلة (VODs) وأهم اللقطات (Top Clips) القابلة للتشغيل داخل التطبيق */}
          {(activeTab === 'vods' || activeTab === 'clips') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                  <FilmIcon className="w-4 h-4 text-[#A855F7]" />
                  <span>
                    {activeTab === 'vods'
                      ? isAr
                        ? `أرشيف البثوث المسجلة لـ ${liveChannel.displayName}`
                        : `Recorded VOD Archive for ${liveChannel.displayName}`
                      : isAr
                        ? `أعلى اللقطات مشاهدة لـ ${liveChannel.displayName}`
                        : `Most Viewed Clips from ${liveChannel.displayName}`}
                  </span>
                </div>
              </div>

              {loadingStats ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-44 rounded-2xl rf-shimmer" />
                  ))}
                </div>
              ) : (activeTab === 'vods' ? vods : sortedTopClips).length === 0 ? (
                <div className="rounded-2xl rf-surface-soft p-8 text-center text-xs text-purple-800/75 dark:text-purple-200/75">
                  {activeTab === 'vods'
                    ? isAr
                      ? 'لا توجد بثوث مسجلة متاحة لهذه القناة حالياً.'
                      : 'No archived VODs found for this channel right now.'
                    : isAr
                      ? 'لا توجد لقطات متاحة لهذه القناة حالياً.'
                      : 'No clips available for this channel right now.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(activeTab === 'vods' ? vods : sortedTopClips).map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl rf-surface-soft overflow-hidden border border-purple-300/20 flex flex-col justify-between"
                    >
                      <div className="relative aspect-video bg-[#0D0D0F] overflow-hidden">
                        {item.thumbnailUrl && (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#080312]/80 via-transparent to-transparent" />
                        <span className="absolute bottom-2 end-2 px-2 py-0.5 rounded-lg bg-black/80 text-white text-[11px] font-tabular font-semibold">
                          {formatDurationClock(item.durationSec)}
                        </span>
                      </div>

                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="text-xs font-bold line-clamp-2">{item.title}</h4>
                          <p className="text-[11px] opacity-70 mt-1 font-tabular truncate">
                            {item.views.toLocaleString()} {t.viewers} · {formatShortDate(item.createdAt, lang)}
                          </p>
                        </div>

                        {item.playbackUrl && onWatchReplay ? (
                          <button
                            type="button"
                            onClick={() => onWatchReplay(liveChannel, item)}
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <PlayIcon className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تشغيل داخل المنصة' : 'Play in Studio'}</span>
                          </button>
                        ) : (
                          <a
                            href={item.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl rf-surface text-xs font-bold flex items-center justify-center gap-1.5 hover:border-purple-400/60 transition-colors"
                          >
                            <PlayIcon className="w-3.5 h-3.5" />
                            <span>
                              {item.subOnly
                                ? isAr
                                  ? 'للمشتركين فقط على Kick ↗'
                                  : 'Sub-Only on Kick ↗'
                                : isAr
                                  ? 'مشاهدة على Kick ↗'
                                  : 'Watch on Kick ↗'}
                            </span>
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
