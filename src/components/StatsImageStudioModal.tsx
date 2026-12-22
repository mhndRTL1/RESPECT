import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DailyReportTopStreamer,
  KickStreamItem,
  Language,
  StatsHistoryResponse,
  StreamerStatsHistoryResponse,
} from '../types';
import {
  copyStudioCanvasToClipboard,
  downloadStudioCanvasPng,
  renderPlatformArchiveCard,
  renderStreamBroadcastCard,
  renderStreamerHistoryCard,
  renderViewershipPeakCard,
  StudioCardTheme,
  StudioExportMode,
  StudioRangeKey,
} from '../lib/statsImageStudio';
import {
  CameraIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  RefreshIcon,
  ShareIcon,
  StatsIcon,
} from './icons/CustomIcons';

interface StatsImageStudioModalProps {
  open: boolean;
  onClose: () => void;
  initialMode: StudioExportMode;
  initialSlug?: string;
  initialRange?: StudioRangeKey;
  initialFrom?: string;
  initialTo?: string;
  streams: KickStreamItem[];
  platformHistory: StatsHistoryResponse | null;
  lang: Language;
}

function getRiyadhDateStr(offsetDays = 0): string {
  const ts = Date.now() + offsetDays * 86_400_000;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

export const StatsImageStudioModal: React.FC<StatsImageStudioModalProps> = ({
  open,
  onClose,
  initialMode,
  initialSlug,
  initialRange = '7d',
  initialFrom,
  initialTo,
  streams,
  platformHistory,
  lang,
}) => {
  const isAr = lang === 'ar';

  const sortedStreams = useMemo(
    () =>
      [...streams].sort((a, b) => {
        if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
        if (b.viewersCount !== a.viewersCount) return b.viewersCount - a.viewersCount;
        return (b.followersCount || 0) - (a.followersCount || 0);
      }),
    [streams]
  );

  const [mode, setMode] = useState<StudioExportMode>(initialMode);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSlug || sortedStreams[0]?.slug || '');
  const [streamerQuery, setStreamerQuery] = useState('');
  const [range, setRange] = useState<StudioRangeKey>(initialRange);
  const [customFrom, setCustomFrom] = useState<string>(() => initialFrom || getRiyadhDateStr(-6));
  const [customTo, setCustomTo] = useState<string>(() => initialTo || getRiyadhDateStr(0));
  const [cardTheme, setCardTheme] = useState<StudioCardTheme>('obsidian');
  const [cardLang, setCardLang] = useState<Language>(lang);

  const [fetchedPlatformHistory, setFetchedPlatformHistory] = useState<StatsHistoryResponse | null>(
    platformHistory
  );
  const [streamerHistory, setStreamerHistory] = useState<StreamerStatsHistoryResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [renderingCard, setRenderingCard] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync modal defaults whenever opened with new triggers
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setCardLang(lang);
    if (initialSlug) {
      setSelectedSlug(initialSlug);
    } else if (!selectedSlug && sortedStreams[0]?.slug) {
      setSelectedSlug(sortedStreams[0].slug);
    }
    if (initialRange) setRange(initialRange);
    if (initialFrom) setCustomFrom(initialFrom);
    if (initialTo) setCustomTo(initialTo);
    setStreamerQuery('');
    setCopied(false);
  }, [open, initialMode, initialSlug, initialRange, initialFrom, initialTo, lang]);

  // Ensure selectedSlug remains valid when streams load
  useEffect(() => {
    if (!selectedSlug && sortedStreams[0]?.slug) {
      setSelectedSlug(sortedStreams[0].slug);
    }
  }, [selectedSlug, sortedStreams]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredPickerStreams = useMemo(() => {
    const q = streamerQuery.trim().toLowerCase();
    if (!q) return sortedStreams;
    return sortedStreams.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.characterName && s.characterName.toLowerCase().includes(q))
    );
  }, [sortedStreams, streamerQuery]);

  const activeChannel = useMemo(
    () =>
      streams.find((s) => s.slug.toLowerCase() === selectedSlug.toLowerCase()) ||
      sortedStreams[0],
    [streams, sortedStreams, selectedSlug]
  );

  // Fetch authoritative history whenever range/slug/mode needs it
  useEffect(() => {
    if (!open) return;
    let active = true;

    const load = async () => {
      setLoadingData(true);
      try {
        if (mode === 'viewership' || mode === 'platform') {
          const params = new URLSearchParams({ range });
          if (range === 'custom') {
            params.set('from', customFrom);
            params.set('to', customTo);
          }
          const res = await fetch(`/api/stats/history?${params.toString()}`, { cache: 'no-store' });
          if (res.ok) {
            const json: StatsHistoryResponse = await res.json();
            if (active && json?.ok) {
              setFetchedPlatformHistory(json);
            }
          }
        } else if (mode === 'streamer' && (selectedSlug || activeChannel?.slug)) {
          const slug = selectedSlug || activeChannel?.slug || '';
          const params = new URLSearchParams({ slug, range });
          if (range === 'custom') {
            params.set('from', customFrom);
            params.set('to', customTo);
          }
          const res = await fetch(`/api/stats/streamer?${params.toString()}`, { cache: 'no-store' });
          if (res.ok) {
            const json: StreamerStatsHistoryResponse = await res.json();
            if (active && json?.ok) {
              setStreamerHistory(json);
            }
          }
        }
      } catch {
        // Silent network fallback
      } finally {
        if (active) setLoadingData(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [open, mode, range, customFrom, customTo, selectedSlug, activeChannel?.slug]);

  const liveStreams = useMemo(() => streams.filter((s) => s.isLive), [streams]);
  const liveViewersNow = useMemo(
    () => liveStreams.reduce((acc, s) => acc + s.viewersCount, 0),
    [liveStreams]
  );

  // Render crisp 2400x1350 Studio Canvas whenever dependencies stabilize
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const renderNow = async () => {
      setRenderingCard(true);
      try {
        let canvas: HTMLCanvasElement | null = null;
        const todayKey = getRiyadhDateStr(0);

        if (mode === 'stream' && activeChannel) {
          canvas = await renderStreamBroadcastCard({
            channel: activeChannel,
            totalPlatformViewers: liveViewersNow,
            lang: cardLang,
            theme: cardTheme,
          });
        } else if (mode === 'viewership') {
          const h = fetchedPlatformHistory || platformHistory;
          const from = h?.from || (range === 'today' ? todayKey : customFrom);
          const to = h?.to || todayKey;
          const includesToday = to >= todayKey;
          const recordedPeak = Math.max(
            h?.summary?.peakViewers || 0,
            includesToday ? liveViewersNow : 0
          );
          const peakAt =
            includesToday && liveViewersNow > (h?.summary?.peakViewers || 0)
              ? new Date().toISOString()
              : h?.summary?.peakAt;

          const topNow = [...liveStreams]
            .sort((a, b) => b.viewersCount - a.viewersCount)
            .slice(0, 4)
            .map((ch) => ({
              slug: ch.slug,
              displayName: ch.displayName,
              viewers: ch.viewersCount,
              avatarUrl: ch.avatarUrl,
            }));

          const fallbackTop =
            topNow.length > 0
              ? topNow
              : (h?.topStreamers || []).slice(0, 4).map((st) => {
                  const match = streams.find((s) => s.slug.toLowerCase() === st.slug.toLowerCase());
                  return {
                    slug: st.slug,
                    displayName: st.displayName,
                    viewers: st.peakViewers,
                    avatarUrl: match?.avatarUrl,
                  };
                });

          canvas = await renderViewershipPeakCard({
            liveViewersNow,
            liveChannelsNow: liveStreams.length,
            peakViewers: recordedPeak,
            peakAt,
            avgViewers: h?.summary?.avgViewers || liveViewersNow,
            totalLiveHours: h?.summary?.totalLiveHours || 0,
            range,
            from,
            to,
            series: h?.series || [],
            topChannels: fallbackTop,
            lang: cardLang,
            theme: cardTheme,
          });
        } else if (mode === 'streamer' && streamerHistory) {
          canvas = await renderStreamerHistoryCard({
            channel: activeChannel,
            streamerStats: streamerHistory,
            lang: cardLang,
            theme: cardTheme,
          });
        } else if (mode === 'platform') {
          const h = fetchedPlatformHistory || platformHistory;
          const from = h?.from || (range === 'today' ? todayKey : customFrom);
          const to = h?.to || todayKey;
          const includesToday = to >= todayKey;
          const recordedPeak = Math.max(
            h?.summary?.peakViewers || 0,
            includesToday ? liveViewersNow : 0
          );
          const peakAt =
            includesToday && liveViewersNow > (h?.summary?.peakViewers || 0)
              ? new Date().toISOString()
              : h?.summary?.peakAt;

          const enrichedTop: Array<DailyReportTopStreamer & { avatarUrl?: string }> = (
            h?.topStreamers || []
          )
            .slice(0, 5)
            .map((st) => {
              const match = streams.find((s) => s.slug.toLowerCase() === st.slug.toLowerCase());
              return { ...st, avatarUrl: match?.avatarUrl };
            });

          canvas = await renderPlatformArchiveCard({
            range,
            from,
            to,
            peakViewers: recordedPeak,
            peakAt,
            avgViewers: h?.summary?.avgViewers || liveViewersNow,
            totalLiveHours: h?.summary?.totalLiveHours || 0,
            activeChannelsPeak: Math.max(
              h?.summary?.activeChannelsPeak || 0,
              includesToday ? liveStreams.length : 0
            ),
            series: h?.series || [],
            topStreamers: enrichedTop,
            lang: cardLang,
            theme: cardTheme,
          });
        }

        if (!cancelled && canvas) {
          canvasRef.current = canvas;
          setPreviewDataUrl(canvas.toDataURL('image/png'));
        }
      } finally {
        if (!cancelled) setRenderingCard(false);
      }
    };

    void renderNow();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    mode,
    activeChannel,
    liveStreams,
    liveViewersNow,
    fetchedPlatformHistory,
    platformHistory,
    streamerHistory,
    range,
    customFrom,
    customTo,
    cardTheme,
    cardLang,
    streams,
  ]);

  if (!open) return null;

  const getExportFilename = (): string => {
    const day = getRiyadhDateStr(0);
    if (mode === 'stream' && activeChannel) return `respect-zone-stream-${activeChannel.slug}-${day}.png`;
    if (mode === 'streamer' && (streamerHistory?.slug || activeChannel?.slug)) {
      return `respect-zone-streamer-${streamerHistory?.slug || activeChannel?.slug}-${range}-${day}.png`;
    }
    if (mode === 'viewership') return `respect-zone-viewership-${range}-${day}.png`;
    return `respect-zone-archive-${range}-${day}.png`;
  };

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    setDownloading(true);
    await downloadStudioCanvasPng(canvasRef.current, getExportFilename(), 'RESPECT ZONE HD Analytics');
    setDownloading(false);
  };

  const handleCopy = async () => {
    if (!canvasRef.current) return;
    const ok = await copyStudioCanvasToClipboard(canvasRef.current);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const modeTabs: Array<[StudioExportMode, string]> = [
    ['stream', isAr ? 'صورة البث' : 'Broadcast Card'],
    ['viewership', isAr ? 'المشاهدات والذروة' : 'Viewers & Peak'],
    ['streamer', isAr ? 'إحصائيات ستريمر' : 'Streamer Report'],
    ['platform', isAr ? 'الأرشيف التاريخي' : 'Archive Card'],
  ];

  const rangeTabs: Array<[StudioRangeKey, string]> = [
    ['today', isAr ? 'اليوم' : 'Today'],
    ['7d', isAr ? 'آخر 7 أيام' : 'Last 7d'],
    ['month', isAr ? 'آخر شهر' : '30 Days'],
    ['year', isAr ? 'السنة' : '1 Year'],
    ['custom', isAr ? 'مخصص' : 'Custom'],
  ];

  const themeTabs: Array<[StudioCardTheme, string]> = [
    ['obsidian', isAr ? 'ملكي داكن' : 'Obsidian'],
    ['midnight', isAr ? 'أسود عميق' : 'Midnight'],
    ['light', isAr ? 'نهاري فاتح' : 'Light'],
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 rf-glass flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-3xl bg-white dark:bg-[#14111E] text-[#170A2E] dark:text-white border border-purple-500/25 dark:border-white/[0.1] p-4 sm:p-6 space-y-4 shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl rf-btn-primary flex items-center justify-center shrink-0">
              <CameraIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display-rf text-base sm:text-lg font-extrabold leading-tight">
                {isAr ? 'استوديو تصدير الصور الإحصائية فائق الدقة (2K HD)' : 'HD Analytics Image Export Studio (2400×1350)'}
              </h3>
              <p className="text-xs text-[#5A4B78] dark:text-[#A9A3C2] font-tabular">
                {isAr
                  ? 'التقط بطاقات واضحة جاهزة للنشر بدقة 2400×1350 للبثوث والذروة وسجلات الستريمرز'
                  : 'Capture razor-sharp 2400×1350 PNG cards for streams, viewership peaks & streamer history'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[40px] min-h-[40px] rounded-xl rf-surface-soft hover:bg-purple-500/15 flex items-center justify-center transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] overflow-x-auto rf-scroll-clean">
          {modeTabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                mode === id
                  ? 'rf-btn-primary'
                  : 'text-[#2E1654] dark:text-[#D5C9EB] hover:bg-purple-500/12'
              }`}
            >
              <StatsIcon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Dynamic Controls Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-black/[0.025] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08]">
          {(mode === 'stream' || mode === 'streamer') && (
            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#5A4B78] dark:text-[#A9A3C2]">
                  {isAr ? 'اختيار الستريمر' : 'Select Streamer'}
                </label>
                <input
                  type="text"
                  value={streamerQuery}
                  onChange={(e) => setStreamerQuery(e.target.value)}
                  placeholder={isAr ? 'بحث سريع...' : 'Filter...'}
                  className="w-32 px-2.5 py-1 rounded-lg bg-white dark:bg-[#1D1B26] border border-purple-500/20 text-[11px] focus:outline-none focus:border-[#8C00FF]"
                />
              </div>
              <select
                value={activeChannel?.slug || ''}
                onChange={(e) => setSelectedSlug(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#1D1B26] text-[#170A2E] dark:text-white border border-purple-500/25 text-xs font-bold focus:outline-none focus:border-[#8C00FF]"
              >
                {filteredPickerStreams.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.isLive ? '● ' : '○ '}
                    {s.displayName} {s.characterName ? `(${s.characterName})` : ''} ·{' '}
                    {s.isLive ? `${s.viewersCount.toLocaleString()} v` : 'Offline'}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode !== 'stream' && (
            <div className={`${mode === 'streamer' ? 'lg:col-span-7' : 'lg:col-span-7'} space-y-2`}>
              <label className="text-[11px] font-bold text-[#5A4B78] dark:text-[#A9A3C2] block">
                {isAr ? 'الفترة الزمنية للتصوير' : 'Timeframe'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {rangeTabs.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRange(id)}
                    className={`min-h-[38px] px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                      range === id
                        ? 'rf-btn-primary'
                        : 'bg-white dark:bg-[#1D1B26] border border-purple-500/20 hover:border-[#8C00FF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {range === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo || getRiyadhDateStr(0)}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-[#1D1B26] border border-purple-500/25 text-xs font-tabular"
                  />
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    max={getRiyadhDateStr(0)}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-[#1D1B26] border border-purple-500/25 text-xs font-tabular"
                  />
                </div>
              )}
            </div>
          )}

          {/* Theme + Card Language */}
          <div className={`${mode === 'stream' ? 'lg:col-span-7' : 'lg:col-span-5'} flex flex-wrap items-end justify-between gap-3`}>
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[#5A4B78] dark:text-[#A9A3C2] block">
                {isAr ? 'مظهر البطاقة' : 'Card Theme'}
              </span>
              <div className="flex items-center gap-1.5">
                {themeTabs.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCardTheme(id)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-bold transition-colors ${
                      cardTheme === id
                        ? 'rf-btn-primary'
                        : 'bg-white dark:bg-[#1D1B26] border border-purple-500/20 hover:border-[#8C00FF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[#5A4B78] dark:text-[#A9A3C2] block">
                {isAr ? 'لغة البطاقة' : 'Card Language'}
              </span>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#1D1B26] border border-purple-500/20">
                {(['ar', 'en'] as Language[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setCardLang(l)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      cardLang === l ? 'rf-btn-primary' : 'hover:bg-purple-500/10'
                    }`}
                  >
                    {l === 'ar' ? 'العربية' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Live 16:9 Canvas Preview */}
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0A090F] border border-purple-500/30 shadow-inner flex items-center justify-center">
          {previewDataUrl ? (
            <img
              src={previewDataUrl}
              alt="RESPECT ZONE HD Analytics Card"
              className="w-full h-full object-contain select-none"
            />
          ) : (
            <div className="text-xs text-purple-200/75 font-bold">
              {isAr ? 'جاري تجهيز البطاقة عالية الدقة...' : 'Rendering 2400×1350 card...'}
            </div>
          )}

          {(loadingData || renderingCard) && (
            <div className="absolute top-3 end-3 px-3 py-1.5 rounded-xl bg-black/75 border border-purple-400/35 text-white text-[11px] font-bold flex items-center gap-1.5">
              <RefreshIcon className="w-3.5 h-3.5 animate-spin" />
              <span>{isAr ? 'تحديث بدقة 2K...' : 'Rendering 2K...'}</span>
            </div>
          )}
        </div>

        {/* Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] font-tabular text-[#5A4B78] dark:text-[#A9A3C2]">
            {isAr
              ? 'الدقة الفعلية عند التنزيل: 2400 × 1350 بكسل (PNG شفاف الحدة)'
              : 'Native export resolution: 2400 × 1350 px (Lossless PNG)'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!previewDataUrl}
              onClick={handleCopy}
              className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft hover:border-[#8C00FF]/55 text-xs font-bold flex items-center gap-2 disabled:opacity-50 transition-colors"
            >
              {copied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <ShareIcon className="w-4 h-4" />}
              <span>
                {copied
                  ? isAr
                    ? 'تم النسخ للحافظة!'
                    : 'Copied to Clipboard!'
                  : isAr
                    ? 'نسخ الصورة'
                    : 'Copy Image'}
              </span>
            </button>

            <button
              type="button"
              disabled={!previewDataUrl || downloading}
              onClick={handleDownload}
              className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2 disabled:opacity-50"
            >
              <DownloadIcon className="w-4 h-4" />
              <span>
                {downloading
                  ? '...'
                  : isAr
                    ? 'تحميل صورة HD (2400×1350)'
                    : 'Download HD PNG (2400×1350)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
