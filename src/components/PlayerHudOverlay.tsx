import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, RotateCw } from 'lucide-react';
import { KickReplayItem, KickStreamItem, Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CameraIcon,
  CaptionsIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  ExitFullscreenIcon,
  EyeIcon,
  Forward10Icon,
  FullscreenIcon,
  LockIcon,
  MuteIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  RefreshIcon,
  Rewind10Icon,
  SettingsIcon,
  SignalIcon,
  SparkIcon,
  TheaterIcon,
  VolumeIcon,
  ZapIcon,
} from './icons/CustomIcons';

export interface PlayerHudQualityOption {
  index: number;
  label: string;
  bitrate?: number;
}

export type HudVideoVisualPreset = 'standard' | 'bright' | 'vivid' | 'night';
export type HudAudioEqPreset = 'normal' | 'voice' | 'bass' | 'boost150' | 'boost200';
export type HudNetworkProfile = 'auto' | 'survivor' | 'weak-saver' | 'low-latency';

interface PlayerHudOverlayProps {
  channel: KickStreamItem;
  activeReplay: KickReplayItem | null;
  lang: Language;
  compact: boolean;
  isFullscreen: boolean;
  isTheater: boolean;
  hasPlaybackUrl: boolean;
  hudVisible: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  playbackRate: number;
  aspectMode: 'contain' | 'cover';
  visualPreset: HudVideoVisualPreset;
  audioPreset: HudAudioEqPreset;
  networkProfile: HudNetworkProfile;
  smartContinuity: boolean;
  useProxy: boolean;
  isConnectionWeak: boolean;
  selectedQuality: string;
  activeQuality: string;
  isLocked: boolean;
  levelOptions: PlayerHudQualityOption[];
  isChannelLive: boolean;
  liveViewers: number;
  uptimeText: string;
  showViewers: boolean;
  showTelemetry: boolean;
  isAdmin?: boolean;
  liveDvrAvailable?: boolean;
  liveDvrSubOnly?: boolean;
  liveDvrDurationSec?: number;
  isDvrMode?: boolean;
  dvrLoading?: boolean;
  telemetryOpen: boolean;
  stabilityScore: number;
  fps: number | null;
  bufferSeconds: number;
  bandwidthMbps: number | null;
  allowDvr: boolean;
  allowSpeed: boolean;
  allowAudioBoost: boolean;
  allowSnapshot: boolean;
  allowSleep: boolean;
  allowCaptions: boolean;
  captionsActive: boolean;
  hasSeekRange: boolean;
  seekStart: number;
  seekEnd: number;
  currentTime: number;
  isVodDuration: boolean;
  isBehindLive: boolean;
  behindLiveSec: number;
  sleepMinutes: number;
  isInPip: boolean;
  refreshing: boolean;
  bookmarkSavedFlash: boolean;
  settingsOpen: boolean;
  onSetSettingsOpen: (open: boolean) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (val: number) => void;
  onSeekTo: (val: number) => void;
  onSkip: (deltaSec: number) => void;
  onJumpToLive: () => void;
  onDvrJumpBack?: (secondsBack: number) => void;
  onDvrJumpToStart?: () => void;
  onExitDvrToLive?: () => void;
  onSelectQuality: (opt: PlayerHudQualityOption | 'Auto') => void;
  onBestQuality: () => void;
  onToggleLock: () => void;
  onSetPlaybackRate: (rate: number) => void;
  onToggleAspect: () => void;
  onSetVisualPreset: (preset: HudVideoVisualPreset) => void;
  onSetAudioPreset: (preset: HudAudioEqPreset) => void;
  onSetSleepMinutes: (mins: number) => void;
  onSnapshotFrame: () => void;
  onToggleCaptions: () => void;
  onSaveBookmark?: () => void;
  onToggleNetworkProfile: () => void;
  onSelectNetworkProfile?: (profile: HudNetworkProfile) => void;
  onToggleSmartContinuity: () => void;
  onToggleProxy: () => void;
  hasCustomOverrides?: boolean;
  onResetAllToAuto?: () => void;
  onToggleTelemetry: () => void;
  onRefreshChannel: () => void;
  onExitReplay?: () => void;
  onTogglePip: () => void;
  onToggleTheater?: () => void;
  onToggleFullscreen: () => void;
  onToggleOrientation?: () => void;
  overlayChatEnabled?: boolean;
  overlayChatOpen?: boolean;
  onToggleOverlayChat?: () => void;
  liveChannels?: KickStreamItem[];
  onSwitchChannel?: (ch: KickStreamItem) => void;
}

type SettingsTab = 'quality' | 'studio' | 'network';

function formatTime(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec < 0) return '0:00';
  const s = Math.floor(totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const PlayerHudOverlay: React.FC<PlayerHudOverlayProps> = ({
  channel,
  activeReplay,
  lang,
  compact,
  isFullscreen,
  isTheater,
  hasPlaybackUrl,
  hudVisible,
  isPlaying,
  isMuted,
  volume,
  playbackRate,
  aspectMode,
  visualPreset,
  audioPreset,
  networkProfile,
  smartContinuity,
  useProxy,
  isConnectionWeak,
  selectedQuality,
  activeQuality,
  isLocked,
  levelOptions,
  isChannelLive,
  liveViewers,
  uptimeText,
  showViewers,
  showTelemetry,
  isAdmin = false,
  liveDvrAvailable = false,
  liveDvrSubOnly = false,
  liveDvrDurationSec = 0,
  isDvrMode = false,
  dvrLoading = false,
  telemetryOpen,
  stabilityScore,
  fps,
  bufferSeconds,
  bandwidthMbps,
  allowDvr,
  allowSpeed,
  allowAudioBoost,
  allowSnapshot,
  allowSleep,
  allowCaptions,
  captionsActive,
  hasSeekRange,
  seekStart,
  seekEnd,
  currentTime,
  isVodDuration,
  isBehindLive,
  behindLiveSec,
  sleepMinutes,
  isInPip,
  refreshing,
  bookmarkSavedFlash,
  settingsOpen,
  onSetSettingsOpen,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
  onSeekTo,
  onSkip,
  onJumpToLive,
  onDvrJumpBack,
  onDvrJumpToStart,
  onExitDvrToLive,
  onSelectQuality,
  onBestQuality,
  onToggleLock,
  onSetPlaybackRate,
  onToggleAspect,
  onSetVisualPreset,
  onSetAudioPreset,
  onSetSleepMinutes,
  onSnapshotFrame,
  onToggleCaptions,
  onSaveBookmark,
  onToggleNetworkProfile,
  onSelectNetworkProfile,
  onToggleSmartContinuity,
  onToggleProxy,
  hasCustomOverrides = false,
  onResetAllToAuto,
  onToggleTelemetry,
  onRefreshChannel,
  onExitReplay,
  onTogglePip,
  onToggleTheater,
  onToggleFullscreen,
  onToggleOrientation,
  overlayChatEnabled = false,
  overlayChatOpen = false,
  onToggleOverlayChat,
  liveChannels,
  onSwitchChannel,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('quality');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [scrubHover, setScrubHover] = useState<{ pct: number; timeSec: number } | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const settingsBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSetSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, onSetSettingsOpen]);

  if (!hasPlaybackUrl) return null;

  const showOverlay = hudVisible || !isPlaying || settingsOpen || switcherOpen;
  const isReplayMode = Boolean(activeReplay?.playbackUrl);

  const clampedCurrent = Math.min(seekEnd, Math.max(seekStart, currentTime));
  const seekSpan = Math.max(0.1, seekEnd - seekStart);
  const seekPct = hasSeekRange ? Math.min(100, Math.max(0, ((clampedCurrent - seekStart) / seekSpan) * 100)) : 100;
  const volPct = Math.round((isMuted ? 0 : volume) * 100);

  const hasCustomStudioActive =
    playbackRate !== 1 ||
    aspectMode === 'cover' ||
    visualPreset !== 'standard' ||
    audioPreset !== 'normal' ||
    sleepMinutes > 0 ||
    isLocked ||
    networkProfile === 'survivor' ||
    networkProfile === 'weak-saver' ||
    useProxy;

  // الوضع المضغوط للمشاهدة المتعددة والمشغل العائم
  if (compact) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-20 p-2.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent flex items-center justify-between gap-2 transition-opacity duration-200 ${
          showOverlay ? 'opacity-100 pointer-events-auto' : 'opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto'
        }`}
        dir="ltr"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-10 h-10 rounded-xl bg-black/55 border border-white/15 hover:bg-[#7A00FF] text-white flex items-center justify-center transition-colors"
          >
            {isPlaying ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            className="w-10 h-10 rounded-xl bg-black/55 border border-white/15 hover:bg-[#7A00FF] text-white flex items-center justify-center transition-colors"
          >
            {isMuted ? <MuteIcon className="w-4 h-4 text-amber-300" /> : <VolumeIcon className="w-4 h-4" />}
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label="Fullscreen"
          className="w-10 h-10 rounded-xl bg-black/55 border border-white/15 hover:bg-[#7A00FF] text-white flex items-center justify-center transition-colors"
        >
          {isFullscreen ? <ExitFullscreenIcon className="w-4 h-4" /> : <FullscreenIcon className="w-4 h-4" />}
        </button>
      </div>
    );
  }

  return (
    <>
      {/* 1. الشريط العلوي الواضح وغير المزدحم */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 top-0 z-20 px-3 sm:px-4 pt-3 pb-8 bg-gradient-to-b from-black/85 via-black/45 to-transparent transition-all duration-200 ${
          showOverlay
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-white text-xs">
          {/* حالة البث الواضحة + المشاهدون + مدة البث */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {isReplayMode ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/90 text-[#0B0B0F] font-extrabold text-[11px] shrink-0 shadow">
                <ClockIcon className="w-3.5 h-3.5" />
                <span>{activeReplay?.kind === 'clip' ? t.clipsLabel : t.vodsLabel}</span>
              </span>
            ) : isChannelLive ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#DC2626] text-white font-live-kanit text-[11px] tracking-wider shrink-0 shadow-[0_2px_10px_rgba(220,38,38,0.45)]">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>LIVE</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-black/70 border border-white/15 text-purple-200 font-bold text-[11px] shrink-0">
                <ClockIcon className="w-3 h-3" />
                <span>{t.offlineBadge}</span>
              </span>
            )}

            {!isReplayMode && showViewers && isChannelLive && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 border border-white/15 font-tabular font-bold text-white shrink-0">
                <EyeIcon className="w-3.5 h-3.5 text-[#2EE6A6]" />
                <span>{liveViewers.toLocaleString()}</span>
              </span>
            )}

            {!isReplayMode && isChannelLive && (
              <span className="hidden sm:inline-flex items-center gap-1 font-tabular text-white/80 shrink-0">
                <span>·</span>
                <span>{uptimeText}</span>
              </span>
            )}

            {isFullscreen && (
              <span className="hidden md:inline font-display-rf font-bold text-white/95 truncate max-w-[240px]">
                · {isReplayMode ? activeReplay?.title : channel.displayName}
              </span>
            )}
          </div>

          {/* أزرار الحالة العلوية النظيفة */}
          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && showTelemetry && !isFullscreen && (
              <button
                type="button"
                onClick={onToggleTelemetry}
                title={isAr ? 'تفاصيل جودة البث والشبكة' : 'Stream & Network Diagnostics'}
                className={`min-h-[40px] sm:min-h-[38px] px-3 py-1 rounded-xl font-tabular text-[11px] font-bold flex items-center gap-1.5 transition-colors border ${
                  telemetryOpen
                    ? 'bg-[#7A00FF] border-[#C9A8FF]/55 text-white'
                    : 'bg-black/60 hover:bg-black/85 border-white/15 text-white/95'
                }`}
              >
                <SignalIcon className="w-3.5 h-3.5 text-[#2EE6A6]" />
                <span>{activeQuality}</span>
                <span className="hidden sm:inline text-white/75">· {stabilityScore}%</span>
                {fps !== null && <span className="hidden md:inline text-white/75">· {fps}fps</span>}
              </button>
            )}

            {liveChannels && liveChannels.length > 1 && onSwitchChannel && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen((v) => !v);
                    onSetSettingsOpen(false);
                  }}
                  title={isAr ? 'تبديل سريع للقناة' : 'Quick switch channel'}
                  aria-label={isAr ? 'تبديل سريع للقناة' : 'Quick switch channel'}
                  className={`min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    switcherOpen
                      ? 'bg-[#7A00FF] border-[#C9A8FF]/55 text-white'
                      : 'bg-black/60 hover:bg-black/85 border-white/15 text-white'
                  }`}
                >
                  <SparkIcon className="w-3.5 h-3.5 text-[#C9A8FF]" />
                  <span className={isFullscreen ? 'inline' : 'hidden md:inline'}>
                    {isAr ? 'القنوات' : 'Channels'}
                  </span>
                </button>
                {switcherOpen && (
                  <div
                    dir={isAr ? 'rtl' : 'ltr'}
                    className="absolute top-12 end-0 w-64 max-h-72 overflow-y-auto rf-scroll-clean rounded-2xl bg-[#12101B]/96 rf-glass border border-[#8C00FF]/45 shadow-2xl p-2 space-y-1 z-50"
                  >
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold text-[#C9A8FF]">
                      <span>{isAr ? 'تبديل بدون خروج من المشغل' : 'Switch without exiting'}</span>
                      <button
                        type="button"
                        onClick={() => setSwitcherOpen(false)}
                        className="text-white/60 hover:text-white"
                      >
                        <CloseIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {liveChannels.map((ch) => {
                      const active = ch.slug === channel.slug;
                      return (
                        <button
                          key={ch.slug}
                          type="button"
                          onClick={() => {
                            setSwitcherOpen(false);
                            if (!active) onSwitchChannel(ch);
                          }}
                          className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-start transition-colors ${
                            active
                              ? 'bg-[#7A00FF]/45 border border-[#C9A8FF]/45 text-white'
                              : 'hover:bg-white/10 text-white/90 border border-transparent'
                          }`}
                        >
                          <div className="relative shrink-0">
                            {ch.avatarUrl ? (
                              <img
                                src={ch.avatarUrl}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded-full object-cover"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-[#7A00FF]/40 flex items-center justify-center text-[10px] font-bold">
                                {ch.displayName.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            {ch.isLive && (
                              <span className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[#2EE6A6] ring-1 ring-[#12101B]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold truncate">{ch.displayName}</div>
                            <div className="text-[10px] text-white/60 font-tabular truncate">
                              {ch.isLive
                                ? `${ch.viewersCount.toLocaleString()} ${isAr ? 'مشاهد' : 'viewers'}`
                                : isAr
                                  ? 'أوفلاين'
                                  : 'Offline'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isReplayMode && onExitReplay ? (
              <button
                type="button"
                onClick={onExitReplay}
                className="min-h-[40px] sm:min-h-[38px] px-3.5 py-1 rounded-xl rf-btn-primary text-[11px] font-bold whitespace-nowrap"
              >
                {t.backToLive}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRefreshChannel}
                disabled={refreshing}
                aria-label={t.refreshStream}
                title={t.refreshStream}
                className="min-w-[40px] min-h-[40px] sm:min-w-[38px] sm:min-h-[38px] px-3 rounded-xl bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <RefreshIcon className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline text-[11px] font-bold">{t.refreshStream}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. أزرار الوسط الواضحة عند الإيقاف أو اللمس */}
      {showOverlay && !settingsOpen && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-6 sm:gap-8">
          {allowDvr && hasSeekRange && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSkip(-10);
              }}
              aria-label={t.rewind10}
              className="pointer-events-auto md:hidden w-12 h-12 rounded-full bg-black/65 rf-glass border border-white/25 text-white flex items-center justify-center active:scale-90 transition-transform shadow-xl"
            >
              <Rewind10Icon className="w-5 h-5" />
            </button>
          )}

          {(!isPlaying || hudVisible) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={`pointer-events-auto w-15 h-15 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white shadow-2xl transition-all active:scale-90 ${
                !isPlaying
                  ? 'rf-btn-primary scale-105'
                  : 'bg-black/65 rf-glass border border-white/25 hover:bg-[#7A00FF]/85 sm:opacity-0 sm:pointer-events-none'
              }`}
            >
              {isPlaying ? <PauseIcon className="w-7 h-7" /> : <PlayIcon className="w-7 h-7" />}
            </button>
          )}

          {allowDvr && hasSeekRange && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSkip(10);
              }}
              aria-label={t.forward10}
              className="pointer-events-auto md:hidden w-12 h-12 rounded-full bg-black/65 rf-glass border border-white/25 text-white flex items-center justify-center active:scale-90 transition-transform shadow-xl"
            >
              <Forward10Icon className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* 3. شريط التحكم السفلي الموحّد — أزرار واضحة وكبيرة وبدون أي تكدّس */}
      <div
        onClick={(e) => e.stopPropagation()}
        dir="ltr"
        className={`absolute inset-x-0 bottom-0 z-20 px-3 sm:px-4 pb-3 pt-9 bg-gradient-to-t from-black/95 via-black/72 to-transparent transition-all duration-200 space-y-2 ${
          showOverlay
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* شريط الترجيع الكامل للبث المباشر DVR (من البداية / قبل ساعة / 30 د / 15 د / 5 د / 30 ث) */}
        {allowDvr && !compact && !isReplayMode && isChannelLive && (liveDvrAvailable || hasSeekRange || isDvrMode) && (
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="flex items-center gap-1.5 overflow-x-auto rf-scroll-clean pb-0.5"
          >
            {liveDvrAvailable && onDvrJumpToStart && (
              <button
                type="button"
                disabled={dvrLoading}
                onClick={onDvrJumpToStart}
                className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                {isAr ? 'من البداية' : 'Start'}
              </button>
            )}
            {onDvrJumpBack && (
              <>
                {liveDvrAvailable && liveDvrDurationSec >= 3600 && (
                  <button
                    type="button"
                    disabled={dvrLoading}
                    onClick={() => onDvrJumpBack(3600)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 font-tabular transition-colors disabled:opacity-50"
                  >
                    {isAr ? '-1 س' : '-1h'}
                  </button>
                )}
                {liveDvrAvailable && liveDvrDurationSec >= 1800 && (
                  <button
                    type="button"
                    disabled={dvrLoading}
                    onClick={() => onDvrJumpBack(1800)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 font-tabular transition-colors disabled:opacity-50"
                  >
                    {isAr ? '-30 د' : '-30m'}
                  </button>
                )}
                {liveDvrAvailable && liveDvrDurationSec >= 900 && (
                  <button
                    type="button"
                    disabled={dvrLoading}
                    onClick={() => onDvrJumpBack(900)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 font-tabular transition-colors disabled:opacity-50"
                  >
                    {isAr ? '-15 د' : '-15m'}
                  </button>
                )}
                {(liveDvrAvailable ? liveDvrDurationSec >= 300 : seekEnd - seekStart >= 300) && (
                  <button
                    type="button"
                    disabled={dvrLoading}
                    onClick={() => onDvrJumpBack(300)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 font-tabular transition-colors disabled:opacity-50"
                  >
                    {isAr ? '-5 د' : '-5m'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={dvrLoading}
                  onClick={() => onDvrJumpBack(30)}
                  className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-[#7A00FF]/70 border border-white/12 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shrink-0 font-tabular transition-colors disabled:opacity-50"
                >
                  {isAr ? '-30 ث' : '-30s'}
                </button>
              </>
            )}
            {(isDvrMode || isBehindLive) && (
              <button
                type="button"
                onClick={isDvrMode && onExitDvrToLive ? onExitDvrToLive : onJumpToLive}
                className="min-h-[28px] px-2.5 rounded-lg bg-[#2EE6A6]/20 hover:bg-[#2EE6A6]/35 border border-[#2EE6A6]/45 text-[10px] sm:text-[11px] font-bold text-[#9BF8D4] whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#2EE6A6] animate-pulse" />
                <span>{isAr ? 'العودة للمباشر' : 'Back to Live'}</span>
              </button>
            )}
            {dvrLoading && (
              <span className="text-[10px] font-semibold text-[#C9A8FF] whitespace-nowrap shrink-0 px-1">
                {isAr ? 'جاري تحميل المقطع...' : 'Loading DVR...'}
              </span>
            )}
            {!liveDvrAvailable && liveDvrSubOnly && (
              <span className="text-[10px] font-medium text-amber-200/80 whitespace-nowrap shrink-0 px-1">
                {isAr ? 'الأرشيف الكامل للمشتركين فقط' : 'Full DVR sub-only'}
              </span>
            )}
          </div>
        )}

        {/* شريط التمرير الزمني DVR / VOD (يمتد لكامل البث عند توفر DVR) */}
        {allowDvr && (hasSeekRange || (liveDvrAvailable && liveDvrDurationSec > 10)) && (() => {
          const useFullLiveTimeline =
            !isReplayMode && !isDvrMode && liveDvrAvailable && liveDvrDurationSec > Math.max(seekEnd - seekStart, 30);
          const timelineMin = useFullLiveTimeline ? 0 : seekStart;
          const timelineMax = useFullLiveTimeline
            ? liveDvrDurationSec
            : isDvrMode
              ? Math.max(seekEnd, liveDvrDurationSec)
              : seekEnd;
          const timelineValue = useFullLiveTimeline
            ? Math.max(0, liveDvrDurationSec - behindLiveSec)
            : Math.max(timelineMin, Math.min(timelineMax, clampedCurrent));
          const timelinePct =
            timelineMax > timelineMin
              ? Math.min(100, Math.max(0, ((timelineValue - timelineMin) / (timelineMax - timelineMin)) * 100))
              : 100;

          return (
            <div className="flex items-center gap-2.5 sm:gap-3 text-[11px] font-tabular text-white px-0.5 py-1">
              {!isVodDuration && !isReplayMode && !isDvrMode ? (
                <button
                  type="button"
                  onClick={isBehindLive ? onJumpToLive : undefined}
                  disabled={!isBehindLive}
                  title={isBehindLive ? t.jumpToLive : t.liveBadge}
                  className={`min-h-[28px] px-2.5 py-0.5 rounded-lg font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                    isBehindLive
                      ? 'bg-[#7A00FF] hover:bg-[#8C00FF] text-white cursor-pointer'
                      : 'bg-black/55 border border-white/15 text-white cursor-default'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isBehindLive ? 'bg-amber-300' : 'bg-[#2EE6A6]'
                    }`}
                  />
                  <span>{isBehindLive ? `-${formatTime(behindLiveSec)} · LIVE` : 'LIVE'}</span>
                </button>
              ) : isDvrMode ? (
                <button
                  type="button"
                  onClick={onExitDvrToLive || onJumpToLive}
                  title={t.jumpToLive}
                  className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-[#7A00FF] hover:bg-[#8C00FF] text-white font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                  <span>{behindLiveSec > 8 ? `DVR · -${formatTime(behindLiveSec)}` : 'LIVE'}</span>
                </button>
              ) : (
                <span className="min-w-[44px] text-start text-white/95 font-semibold">
                  {formatTime(clampedCurrent)}
                </span>
              )}

              <div
                className="relative flex-1 flex items-center"
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  const timeSec = timelineMin + ratio * Math.max(0.1, timelineMax - timelineMin);
                  setScrubHover({ pct: ratio * 100, timeSec });
                }}
                onPointerLeave={() => setScrubHover(null)}
              >
                {scrubHover && !compact && (
                  <div
                    style={{ left: `clamp(56px, ${scrubHover.pct}%, calc(100% - 56px))` }}
                    className="pointer-events-none absolute -top-[88px] -translate-x-1/2 z-40 w-28 rounded-xl overflow-hidden bg-[#12101B]/95 border border-[#C9A8FF]/45 shadow-2xl"
                  >
                    <div className="relative h-14 bg-black">
                      {(activeReplay?.thumbnailUrl || channel.thumbnailUrl) && (
                        <img
                          src={activeReplay?.thumbnailUrl || channel.thumbnailUrl || ''}
                          alt=""
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-85"
                        />
                      )}
                      <span className="absolute top-1 start-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-[#C9A8FF]">
                        {isReplayMode ? (activeReplay?.kind === 'clip' ? 'CLIP' : 'VOD') : useFullLiveTimeline || isDvrMode ? 'DVR' : 'LIVE'}
                      </span>
                    </div>
                    <div className="py-1 text-center font-tabular text-[11px] font-bold text-white">
                      {useFullLiveTimeline || isDvrMode
                        ? `-${formatTime(Math.max(0, timelineMax - scrubHover.timeSec))}`
                        : formatTime(scrubHover.timeSec)}
                    </div>
                  </div>
                )}
                <input
                  type="range"
                  min={timelineMin}
                  max={timelineMax}
                  step={useFullLiveTimeline || isDvrMode ? 1 : 0.5}
                  value={timelineValue}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (useFullLiveTimeline && onDvrJumpBack) {
                      const secBack = Math.max(0, liveDvrDurationSec - val);
                      if (secBack <= 10) {
                        onJumpToLive();
                      } else {
                        onDvrJumpBack(secBack);
                      }
                    } else {
                      onSeekTo(val);
                    }
                  }}
                  aria-label="Seek timeline"
                  style={
                    {
                      '--range-pct': `${timelinePct}%`,
                      '--range-color': isBehindLive || isReplayMode || isDvrMode ? '#8C00FF' : '#2EE6A6',
                    } as React.CSSProperties
                  }
                  className="rf-range w-full"
                />
              </div>

              <span className="min-w-[42px] text-end text-white/80">
                {useFullLiveTimeline || isDvrMode
                  ? formatTime(timelineMax)
                  : isVodDuration || isReplayMode
                    ? formatTime(seekEnd)
                    : formatTime(seekEnd - seekStart)}
              </span>
            </div>
          );
        })()}

        {/* صف الأزرار الأساسية فقط — مسافات مريحة وأحجام لمس 44px */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-white">
          {/* المجموعة اليسرى: التشغيل + الصوت + القفز 10ث على الشاشات الأكبر */}
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl bg-white/10 hover:bg-[#7A00FF] active:scale-95 flex items-center justify-center transition-all"
            >
              {isPlaying ? <PauseIcon className="w-5 h-5" /> : <PlayIcon className="w-5 h-5" />}
            </button>

            {allowDvr && hasSeekRange && (
              <div className="hidden md:flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSkip(-10)}
                  title={t.rewind10}
                  aria-label={t.rewind10}
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-white/8 hover:bg-white/18 flex items-center justify-center transition-colors"
                >
                  <Rewind10Icon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSkip(10)}
                  title={t.forward10}
                  aria-label={t.forward10}
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-white/8 hover:bg-white/18 flex items-center justify-center transition-colors"
                >
                  <Forward10Icon className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 group/vol">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl bg-white/8 hover:bg-white/18 active:scale-95 flex items-center justify-center transition-all"
              >
                {isMuted ? (
                  <MuteIcon className="w-5 h-5 text-amber-400" />
                ) : (
                  <VolumeIcon className="w-5 h-5" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                aria-label="Volume"
                style={
                  {
                    '--range-pct': `${volPct}%`,
                    '--range-color': '#FFFFFF',
                  } as React.CSSProperties
                }
                className="rf-range hidden sm:block w-20 md:w-24"
              />
            </div>
          </div>

          {/* المجموعة اليمنى: الجودة والإعدادات + النافذة العائمة (PiP) + مسرح (سطح المكتب) + ملء الشاشة */}
          <div className="flex items-center gap-1 sm:gap-2 relative" ref={settingsBoxRef}>
            {/* زر الإعدادات والجودة واضح دائماً مع نص الجودة */}
            <button
              type="button"
              onClick={() => onSetSettingsOpen(!settingsOpen)}
              title={isAr ? 'الجودة وإعدادات المشغل' : 'Quality & Player Settings'}
              aria-label={isAr ? 'الجودة وإعدادات المشغل' : 'Quality & Player Settings'}
              aria-expanded={settingsOpen}
              className={`min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 sm:gap-2 transition-colors ${
                settingsOpen
                  ? 'bg-[#7A00FF] border-[#C9A8FF]/55 text-white'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
            >
              <SettingsIcon
                className={`w-4 h-4 transition-transform duration-200 ${
                  settingsOpen ? 'rotate-45' : ''
                }`}
              />
              <span className="font-tabular text-xs font-bold">
                {selectedQuality === 'Auto' ? activeQuality : selectedQuality}
              </span>
              {hasCustomStudioActive && (
                <span className="w-2 h-2 rounded-full bg-[#2EE6A6]" aria-hidden="true" />
              )}
            </button>

            {overlayChatEnabled && onToggleOverlayChat && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleOverlayChat();
                }}
                title={
                  overlayChatOpen
                    ? isAr
                      ? 'إخفاء الشات العائم'
                      : 'Hide Floating Chat'
                    : isAr
                      ? 'شات عائم زجاجي فوق البث'
                      : 'Frosted Floating Chat'
                }
                aria-label={isAr ? 'شات عائم' : 'Floating Chat'}
                className={`min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
                  overlayChatOpen
                    ? 'bg-[#8C00FF] border-[#C9A8FF]/70 text-white shadow-[0_0_16px_rgba(140,0,255,0.55)]'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-bold">
                  {isAr ? 'شات عائم' : 'Chat'}
                </span>
              </button>
            )}

            {isFullscreen && onToggleOrientation && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleOrientation();
                }}
                title={isAr ? 'تدوير الشاشة (أفقي / عمودي)' : 'Rotate screen'}
                aria-label={isAr ? 'تدوير الشاشة' : 'Rotate screen'}
                className="flex md:hidden min-w-[40px] min-h-[40px] rounded-xl items-center justify-center bg-white/10 hover:bg-white/20 border border-white/15 text-white active:scale-95 transition-all cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onTogglePip}
              title={isAr ? 'شاشة صغيرة عائمة' : 'Picture in Picture'}
              aria-label={isAr ? 'شاشة صغيرة عائمة' : 'Picture in Picture'}
              className={`flex min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl items-center justify-center active:scale-95 transition-all ${
                isInPip ? 'bg-[#7A00FF] text-white' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <PipIcon className="w-4 h-4" />
            </button>

            {onToggleTheater && !isFullscreen && (
              <button
                type="button"
                onClick={onToggleTheater}
                title={isTheater ? t.exitTheaterMode : t.theaterMode}
                aria-label={isTheater ? t.exitTheaterMode : t.theaterMode}
                className={`hidden lg:flex min-w-[44px] min-h-[44px] rounded-xl items-center justify-center transition-colors ${
                  isTheater ? 'bg-[#7A00FF] text-white' : 'bg-white/8 hover:bg-white/18 text-white'
                }`}
              >
                <TheaterIcon className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              aria-label="Fullscreen"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl bg-white/10 hover:bg-[#7A00FF] active:scale-95 flex items-center justify-center transition-all"
            >
              {isFullscreen ? (
                <ExitFullscreenIcon className="w-5 h-5" />
              ) : (
                <FullscreenIcon className="w-5 h-5" />
              )}
            </button>

            {/* لوحة الإعدادات الموحّدة — تُعرض عبر Portal خارج إطار الفيديو overflow-hidden لمنع أي قص على الجوال أو الكمبيوتر */}
            {settingsOpen && (() => {
              const useBodyPortal = !isFullscreen && typeof document !== 'undefined';
              const panelContent = (
                <div
                  dir={isAr ? 'rtl' : 'ltr'}
                  onClick={(e) => e.stopPropagation()}
                  className={
                    useBodyPortal && isMobileViewport
                      ? 'relative z-10 w-full max-w-lg mx-auto max-h-[82dvh] flex flex-col overflow-hidden rounded-t-3xl bg-[#12101B]/98 rf-glass border-t border-x border-[#8C00FF]/45 shadow-[0_-18px_50px_rgba(0,0,0,0.85)] px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] space-y-3 text-xs text-white'
                      : useBodyPortal
                        ? 'relative z-10 w-[340px] max-w-[calc(100vw-24px)] max-h-[min(78vh,540px)] flex flex-col overflow-hidden rounded-2xl bg-[#12101B]/98 rf-glass border border-[#8C00FF]/45 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.88)] p-3.5 space-y-3 text-xs text-white'
                        : 'fixed bottom-16 inset-x-3 max-w-md mx-auto max-h-[72dvh] flex flex-col overflow-hidden rounded-2xl bg-[#12101B]/96 rf-glass border border-[#8C00FF]/45 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.88)] p-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] space-y-3 z-50 text-xs text-white'
                  }
                >
                  {useBodyPortal && isMobileViewport && (
                    <div className="w-10 h-1.5 rounded-full bg-white/25 mx-auto shrink-0" aria-hidden="true" />
                  )}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10 shrink-0">
                    <div className="flex items-center gap-1 flex-1 bg-white/5 p-1 rounded-xl">
                    {(
                      [
                        ['quality', isAr ? 'الجودة' : 'Quality'],
                        ['studio', isAr ? 'الأدوات' : 'Tools'],
                        ['network', isAr ? 'الشبكة' : 'Network'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSettingsTab(id)}
                        className={`flex-1 min-h-[34px] px-2 rounded-lg font-bold transition-colors whitespace-nowrap ${
                          settingsTab === id
                            ? 'bg-[#7A00FF] text-white shadow'
                            : 'text-white/75 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetSettingsOpen(false)}
                    aria-label={t.close}
                    className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center shrink-0"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                </div>

                {hasCustomOverrides && onResetAllToAuto && (
                  <button
                    type="button"
                    onClick={onResetAllToAuto}
                    className="w-full min-h-[34px] px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-[11px] font-bold text-[#C9A8FF] flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                  >
                    <RefreshIcon className="w-3.5 h-3.5" />
                    <span>
                      {isAr ? 'إعادة جميع الإعدادات للتلقائي' : 'Reset all settings to Auto'}
                    </span>
                  </button>
                )}

                {/* تبويب الجودة — شبكة مضغوطة وواضحة بدون أي فراغات أو قص */}
                {settingsTab === 'quality' && (
                  <div className="space-y-2.5 min-h-0 overflow-y-auto rf-scroll-clean pr-0.5">
                    <button
                      type="button"
                      onClick={onBestQuality}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 text-amber-200 font-bold flex items-center justify-between transition-colors"
                    >
                      <span>★ {t.bestQuality}</span>
                      <span className="font-tabular text-[11px] opacity-90" dir="ltr">
                        {levelOptions[0]?.label || '1080p'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectQuality('Auto')}
                      className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between border transition-colors ${
                        selectedQuality === 'Auto'
                          ? 'bg-[#7A00FF]/45 border-[#C9A8FF]/55 text-white font-bold'
                          : 'bg-white/[0.06] border-white/10 hover:bg-white/12 text-white/90 font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span>{t.qualityAuto}</span>
                        <span className="font-tabular text-[11px] text-white/75" dir="ltr">
                          ({activeQuality})
                        </span>
                      </span>
                      {selectedQuality === 'Auto' && <CheckIcon className="w-4 h-4 text-[#2EE6A6] shrink-0" />}
                    </button>

                    {levelOptions.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {levelOptions.map((lvl) => {
                          const active = selectedQuality === lvl.label;
                          return (
                            <button
                              key={lvl.index}
                              type="button"
                              dir="ltr"
                              onClick={() => onSelectQuality(lvl)}
                              className={`min-h-[38px] px-3 rounded-xl flex items-center justify-between font-tabular text-xs border transition-colors ${
                                active
                                  ? 'bg-[#7A00FF]/45 border-[#C9A8FF]/55 text-white font-bold'
                                  : 'bg-white/[0.06] border-white/10 hover:bg-white/14 text-white/90 font-semibold'
                              }`}
                            >
                              <span>{lvl.label}</span>
                              {active && <CheckIcon className="w-3.5 h-3.5 text-[#2EE6A6] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-2 border-t border-white/10 flex items-center justify-between px-1">
                      <span className="font-semibold text-white/85">{t.lockQuality}</span>
                      <button
                        type="button"
                        onClick={onToggleLock}
                        className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors ${
                          isLocked
                            ? 'bg-amber-400 text-[#0B0B0F]'
                            : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                      >
                        <LockIcon className="w-3.5 h-3.5" />
                        <span>{isLocked ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* تبويب الأدوات والاستوديو (بأزرار واضحة ومسمّاة بالكامل) */}
                {settingsTab === 'studio' && (
                  <div className="space-y-3 min-h-0 overflow-y-auto rf-scroll-clean pr-0.5">
                    {/* أزرار سريعة واضحة بالاسم والأيقونة */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {onSaveBookmark && (
                        <button
                          type="button"
                          onClick={() => {
                            onSaveBookmark();
                            onSetSettingsOpen(false);
                          }}
                          className={`min-h-[38px] px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            bookmarkSavedFlash
                              ? 'bg-[#2EE6A6] text-[#0B0B0F]'
                              : 'bg-white/10 hover:bg-[#7A00FF] text-white'
                          }`}
                        >
                          <SparkIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{t.saveMoment}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onTogglePip();
                          onSetSettingsOpen(false);
                        }}
                        className={`min-h-[38px] px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors ${
                          isInPip
                            ? 'bg-[#7A00FF] text-white'
                            : 'bg-white/10 hover:bg-[#7A00FF] text-white'
                        }`}
                      >
                        <PipIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{isAr ? 'نافذة عائمة' : 'Mini PiP'}</span>
                      </button>

                      {allowCaptions && (
                        <button
                          type="button"
                          onClick={onToggleCaptions}
                          className={`min-h-[38px] px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            captionsActive
                              ? 'bg-[#7A00FF] text-white'
                              : 'bg-white/10 hover:bg-white/20 text-white'
                          }`}
                        >
                          <CaptionsIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{t.captionsLabel}</span>
                        </button>
                      )}

                      {allowSnapshot && (
                        <button
                          type="button"
                          onClick={() => {
                            onSnapshotFrame();
                            onSetSettingsOpen(false);
                          }}
                          className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-[#7A00FF] font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <CameraIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{t.snapshotFrame}</span>
                        </button>
                      )}
                    </div>

                    {allowSpeed && (
                      <div className="space-y-1.5 pt-2 border-t border-white/10">
                        <div className="text-[11px] font-bold text-[#C9A8FF]">{t.speedLabel}</div>
                        <div className="grid grid-cols-5 gap-1">
                          {[0.5, 1, 1.25, 1.5, 2].map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => onSetPlaybackRate(rate)}
                              className={`min-h-[36px] rounded-lg font-tabular text-[11px] font-bold transition-colors ${
                                playbackRate === rate
                                  ? 'bg-[#7A00FF] text-white'
                                  : 'bg-white/10 hover:bg-white/20 text-white/80'
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <span className="font-semibold text-white/85">
                        {isAr ? 'أبعاد العرض' : 'Video Aspect'}
                      </span>
                      <button
                        type="button"
                        onClick={onToggleAspect}
                        className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 font-bold"
                      >
                        {aspectMode === 'cover' ? t.aspectFill : t.aspectFit}
                      </button>
                    </div>

                    {allowAudioBoost && (
                      <div className="space-y-1.5 pt-2 border-t border-white/10">
                        <div className="text-[11px] font-bold text-[#C9A8FF] flex items-center gap-1.5">
                          <ZapIcon className="w-3.5 h-3.5 text-amber-400" />
                          <span>{t.audioBoost}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['normal', isAr ? 'عادي' : 'Normal'],
                              ['voice', isAr ? 'واضح' : 'Voice'],
                              ['bass', 'Bass'],
                              ['boost150', '150%'],
                              ['boost200', '200%'],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onSetAudioPreset(id)}
                              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition-colors ${
                                audioPreset === id
                                  ? 'bg-[#7A00FF] text-white'
                                  : 'bg-white/10 hover:bg-white/20 text-white/80'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      <div className="text-[11px] font-bold text-[#C9A8FF]">{t.videoFilters}</div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['standard', isAr ? 'افتراضي' : 'Default'],
                            ['bright', isAr ? 'إضاءة +20%' : 'Bright'],
                            ['vivid', isAr ? 'تباين حاد' : 'Vivid'],
                            ['night', isAr ? 'مريح للعين' : 'Night Soft'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSetVisualPreset(id)}
                            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition-colors ${
                              visualPreset === id
                                ? 'bg-[#7A00FF] text-white'
                                : 'bg-white/10 hover:bg-white/20 text-white/80'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {allowSleep && (
                      <button
                        type="button"
                        onClick={() => {
                          const steps = [0, 15, 30, 60];
                          const idx = steps.findIndex((s) => sleepMinutes <= s);
                          onSetSleepMinutes(steps[(idx + 1) % steps.length] ?? 0);
                        }}
                        className={`w-full min-h-[38px] px-3 rounded-xl font-bold flex items-center justify-between ${
                          sleepMinutes > 0
                            ? 'bg-[#7A00FF] text-white'
                            : 'bg-white/10 hover:bg-white/20 text-white/85'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ClockIcon className="w-3.5 h-3.5" />
                          <span>{isAr ? 'مؤقت الإيقاف التلقائي' : 'Sleep Timer'}</span>
                        </span>
                        <span className="font-tabular">
                          {sleepMinutes > 0 ? `${sleepMinutes}m` : isAr ? 'مطفأ' : 'Off'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* تبويب الشبكة والأداء */}
                {settingsTab === 'network' && (
                  <div className="space-y-2.5 min-h-0 overflow-y-auto rf-scroll-clean pr-0.5">
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-white/5 font-tabular text-[11px]">
                      <div>
                        <span className="text-white/55 block">{t.bufferHealth}</span>
                        <span className="font-bold text-[#2EE6A6]">{bufferSeconds}s</span>
                      </div>
                      <div>
                        <span className="text-white/55 block">{isAr ? 'السرعة' : 'Speed'}</span>
                        <span className="font-bold">
                          {bandwidthMbps !== null ? `${bandwidthMbps} Mbps` : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-white/65">
                        {isAr ? 'وضع التكيّف والصمود' : 'Resilience Profile'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'auto', label: isAr ? 'تلقائي ذكي' : 'Smart Auto' },
                            { id: 'survivor', label: isAr ? 'صمود فائق' : 'Survivor' },
                            { id: 'weak-saver', label: isAr ? 'توفير البيانات' : 'Weak Saver' },
                            { id: 'low-latency', label: isAr ? 'تأخير أقل' : 'Low Latency' },
                          ] as Array<{ id: HudNetworkProfile; label: string }>
                        ).map((mode) => {
                          const active = networkProfile === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => {
                                if (onSelectNetworkProfile) {
                                  onSelectNetworkProfile(mode.id);
                                } else {
                                  onToggleNetworkProfile();
                                }
                              }}
                              className={`min-h-[44px] px-2.5 rounded-xl text-[11px] font-bold transition-colors border ${
                                active
                                  ? mode.id === 'survivor'
                                    ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                                    : mode.id === 'weak-saver'
                                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                                      : 'bg-[#7A00FF]/45 border-[#C9A8FF]/50 text-white'
                                  : 'bg-white/8 border-white/10 text-white/80 hover:bg-white/15'
                              }`}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {isConnectionWeak && networkProfile === 'auto' && (
                      <div className="px-2.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[11px] text-amber-200 font-medium">
                        {isAr
                          ? 'تم رصد اتصال ضعيف — الحماية الاستباقية نشطة تلقائياً'
                          : 'Weak link detected — adaptive protection active'}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={onToggleSmartContinuity}
                      className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between font-bold transition-colors ${
                        smartContinuity
                          ? 'bg-[#7A00FF]/35 border border-[#C9A8FF]/35'
                          : 'bg-white/10 hover:bg-white/15'
                      }`}
                    >
                      <span>{t.smartContinuity}</span>
                      <span>{smartContinuity ? 'ON' : 'OFF'}</span>
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={onToggleProxy}
                        className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between font-bold transition-colors ${
                          useProxy
                            ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-200'
                            : 'bg-white/10 hover:bg-white/15'
                        }`}
                      >
                        <span>{isAr ? 'مسار البروكسي الآمن' : 'Safe HLS Proxy'}</span>
                        <span>{useProxy ? 'PROXY' : 'DIRECT'}</span>
                      </button>
                    )}

                    {isAdmin && showTelemetry && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleTelemetry();
                          onSetSettingsOpen(false);
                        }}
                        className="w-full min-h-[40px] px-3 rounded-xl rf-btn-primary font-bold flex items-center justify-center gap-1.5"
                      >
                        <SignalIcon className="w-3.5 h-3.5" />
                        <span>
                          {telemetryOpen
                            ? isAr
                              ? 'إخفاء فحص الشبكة'
                              : 'Hide Diagnostics'
                            : isAr
                              ? 'فتح فحص الشبكة الكامل'
                              : 'Open Full Diagnostics'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
                </div>
              );

              if (useBodyPortal) {
                return createPortal(
                  <div
                    className={`fixed inset-0 z-[80] flex ${
                      isMobileViewport
                        ? 'flex-col justify-end'
                        : 'items-end justify-end p-5 pb-16'
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetSettingsOpen(false);
                    }}
                  >
                    <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" aria-hidden="true" />
                    {panelContent}
                  </div>,
                  document.body
                );
              }
              return panelContent;
            })()}
          </div>
        </div>
      </div>
    </>
  );
};
