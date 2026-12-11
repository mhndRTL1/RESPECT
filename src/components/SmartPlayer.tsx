import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { fetchKickChannel } from '../lib/kickApi';
import { mediaUnlocker } from '../lib/mediaUnlocker';
import heroRoyalStageImg from '../assets/images/hero_royal_stage_1796593178939.jpg';
import {
  KickReplayItem,
  KickStreamItem,
  Language,
  SiteConfig,
  StreamTelemetrySnapshot,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { sanitizeMediaUrl } from './admin/adminShared';
import { PlayerTelemetryPanel } from './PlayerTelemetryPanel';
import {
  CameraIcon,
  CaptionsIcon,
  ClockIcon,
  EyeIcon,
  FullscreenIcon,
  LockIcon,
  MuteIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  RefreshIcon,
  SignalIcon,
  SlidersIcon,
  SparkIcon,
  TheaterIcon,
  VolumeIcon,
  ZapIcon,
} from './icons/CustomIcons';

interface SmartPlayerProps {
  channel: KickStreamItem;
  activeReplay?: KickReplayItem | null;
  lang: Language;
  defaultQuality: string;
  smartContinuityDefault: boolean;
  captionsEnabled?: boolean;
  onToggleCaptions?: (next: boolean) => void;
  siteConfig?: SiteConfig;
  mutedExternal?: boolean;
  compact?: boolean;
  isTheater?: boolean;
  seekRequest?: { timestampSec: number; nonce: number } | null;
  onExitReplay?: () => void;
  onSaveBookmark?: (timestampSec: number, playbackUrl: string | null) => void;
  onToggleTheater?: () => void;
  onUserUnmute?: () => void;
  onViewersUpdate?: (slug: string, viewers: number, isLive: boolean) => void;
  onChannelRefresh?: (updated: KickStreamItem) => void;
  onTrackWatchMinute?: () => void;
}

interface QualityLevelOption {
  index: number;
  label: string;
  bitrate?: number;
}

type VideoVisualPreset = 'standard' | 'bright' | 'vivid' | 'night';
type AudioEqPreset = 'normal' | 'voice' | 'bass' | 'boost150' | 'boost200';
type NetworkProfile = 'auto' | 'weak-saver' | 'low-latency';

interface NavigatorConnectionLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

const STAGE_BACKDROP_URL = heroRoyalStageImg;
const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;

function getNavigatorConnection(): NavigatorConnectionLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike;
    mozConnection?: NavigatorConnectionLike;
    webkitConnection?: NavigatorConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function isDirectCorsReadyUrl(urlStr: string | null | undefined): boolean {
  if (!urlStr) return false;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.includes('.playback.live-video.net')) return false;
    return (
      host.endsWith('.playlist.live-video.net') ||
      host.endsWith('.hls.live-video.net') ||
      host === 'stream.kick.com' ||
      host.endsWith('.stream.kick.com') ||
      host === 'clips.kick.com' ||
      host.endsWith('.clips.kick.com')
    );
  } catch {
    return false;
  }
}

function getSortedLevelIndicesAsc(levels: Array<{ bitrate?: number; height?: number }>): number[] {
  return levels
    .map((lvl, index) => ({
      index,
      score: (lvl.height || 0) * 10_000_000 + (lvl.bitrate || 0),
    }))
    .sort((a, b) => a.score - b.score)
    .map((item) => item.index);
}

function formatMediaTime(totalSec: number): string {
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

function formatUptime(startedAt: string): string {
  const startMs = new Date(startedAt).getTime();
  if (!Number.isFinite(startMs) || startMs <= 0) return '00:00';
  const diffSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SmartPlayerInner: React.FC<SmartPlayerProps> = ({
  channel,
  activeReplay = null,
  lang,
  defaultQuality,
  smartContinuityDefault,
  captionsEnabled,
  onToggleCaptions,
  siteConfig,
  mutedExternal = false,
  compact = false,
  isTheater = false,
  seekRequest = null,
  onExitReplay,
  onSaveBookmark,
  onToggleTheater,
  onUserUnmute,
  onViewersUpdate,
  onChannelRefresh,
  onTrackWatchMinute,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const reconnectCountRef = useRef(0);
  const totalReconnectsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const uiTimersRef = useRef<Set<number>>(new Set());
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' }>({
    time: 0,
    side: 'center',
  });
  const activeSlugRef = useRef<string>(channel.slug);
  const defaultQualityRef = useRef(defaultQuality || siteConfig?.playerDefaultQuality || 'Auto');
  defaultQualityRef.current = defaultQuality || siteConfig?.playerDefaultQuality || 'Auto';
  const langRef = useRef(lang);
  langRef.current = lang;

  const mutedExternalRef = useRef(mutedExternal);
  mutedExternalRef.current = mutedExternal;

  // Web Audio API للتحكم بالمضخم والـ EQ
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);

  const [pinnedStreamUrl, setPinnedStreamUrl] = useState<string | null>(channel.playbackUrl);
  const pinnedStreamUrlRef = useRef<string | null>(channel.playbackUrl);
  pinnedStreamUrlRef.current = pinnedStreamUrl;
  const [overrideHlsUrl, setOverrideHlsUrl] = useState<string | null>(null);
  const [useHlsProxyFallback, setUseHlsProxyFallback] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const userIntentPlayingRef = useRef(true);
  const isInPipRef = useRef(false);
  const resumeRetryTimersRef = useRef<number[]>([]);
  const [isInPip, setIsInPip] = useState(false);
  const [isBrowserOffline, setIsBrowserOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  // حل الكتم التلقائي: يبدأ البث بالصوت غير مكتوم دائماً إلا إذا طلبت المعاينة الخارجية الكتم
  const [isMuted, setIsMuted] = useState(mutedExternal);
  const [autoplayBlockedMuted, setAutoplayBlockedMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [aspectMode, setAspectMode] = useState<'contain' | 'cover'>(
    siteConfig?.playerDefaultAspect || 'contain'
  );
  const [visualPreset, setVisualPreset] = useState<VideoVisualPreset>('standard');
  const [audioPreset, setAudioPreset] = useState<AudioEqPreset>('normal');
  const [networkProfile, setNetworkProfile] = useState<NetworkProfile>('auto');
  const [selectedQuality, setSelectedQuality] = useState(
    defaultQuality || siteConfig?.playerDefaultQuality || 'Auto'
  );
  const [activeQuality, setActiveQuality] = useState('Auto');
  const [isLocked, setIsLocked] = useState(false);
  const [smartContinuity, setSmartContinuity] = useState(smartContinuityDefault);
  const [levelOptions, setLevelOptions] = useState<QualityLevelOption[]>([]);
  const [bufferSeconds, setBufferSeconds] = useState(0);
  const [loadingStream, setLoadingStream] = useState(false);
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);
  const [reconnectingAttempt, setReconnectingAttempt] = useState<number>(0);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [proxyError, setProxyError] = useState<string | null>(null);
  const [bandwidthMbps, setBandwidthMbps] = useState<number | null>(null);
  const [adaptationState, setAdaptationState] = useState<'stable' | 'step-down' | 'step-up' | 'locked'>(
    'stable'
  );
  const [liveViewers, setLiveViewers] = useState(channel.viewersCount);
  const [isChannelLive, setIsChannelLive] = useState(channel.isLive);
  const [uptimeText, setUptimeText] = useState(() => formatUptime(channel.startedAt));
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const telemetryOpenRef = useRef(false);
  telemetryOpenRef.current = telemetryOpen;
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const [fsControlsVisible, setFsControlsVisible] = useState(false);
  const [tapSkipFeedback, setTapSkipFeedback] = useState<'back' | 'fwd' | null>(null);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [customHlsInput, setCustomHlsInput] = useState('');
  const [thumbBroken, setThumbBroken] = useState(false);

  // مراقب الاتصال الضعيف والقياس اللحظي
  const [isConnectionWeak, setIsConnectionWeak] = useState<boolean>(() => {
    const conn = getNavigatorConnection();
    if (!conn) return false;
    return Boolean(
      conn.saveData ||
        conn.effectiveType === '2g' ||
        conn.effectiveType === 'slow-2g' ||
        conn.effectiveType === '3g' ||
        (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 2.2)
    );
  });

  const dataConsumedBytesRef = useRef<number>(0);
  const latestFragBitrateKbpsRef = useRef<number | null>(null);
  const codecHintRef = useRef<string>('H.264 / AAC');
  const bandwidthHistoryRef = useRef<number[]>([]);
  const bufferHistoryRef = useRef<number[]>([]);
  const frameSampleRef = useRef<{ frames: number; timeMs: number }>({ frames: 0, timeMs: 0 });
  const lastPlaybackClockRef = useRef<{ videoTime: number; wallMs: number }>({
    videoTime: 0,
    wallMs: Date.now(),
  });
  const isFragLoadingRef = useRef<boolean>(false);
  const fragLoadingStartedAtRef = useRef<number>(0);
  const lastMediaRecoverRef = useRef<{ ts: number; swapped: boolean }>({ ts: 0, swapped: false });
  const lastStepDownAtRef = useRef<number>(0);
  const latestBandwidthRef = useRef<number | null>(null);
  latestBandwidthRef.current = bandwidthMbps;
  const lastBufferPushRef = useRef<number>(0);
  const fragNetworkErrorCountRef = useRef<number>(0);
  const waitingDebounceTimerRef = useRef<number | null>(null);
  const lowLatencyDemotedRef = useRef<boolean>(false);

  const initialTelemetry: StreamTelemetrySnapshot = {
    downloadMbps: null,
    bitrateKbps: null,
    bandwidthHistory: [],
    bufferHistory: [],
    resolution: '—',
    fps: null,
    droppedFrames: 0,
    totalFrames: 0,
    dropRatePct: 0,
    bufferSeconds: 0,
    latencySec: null,
    dataConsumedBytes: 0,
    networkType: 'online',
    rttMs: null,
    stabilityScore: 100,
    routeMode: 'direct',
    reconnectCount: 0,
    activeQuality: 'Auto',
    codecHint: 'H.264 / AAC',
    audioState: 'Active',
    adaptationState: 'stable',
    networkProfile: 'auto',
  };
  const telemetryRef = useRef<StreamTelemetrySnapshot>(initialTelemetry);
  const [telemetry, setTelemetry] = useState<StreamTelemetrySnapshot>(initialTelemetry);

  const clearResumeRetryTimers = useCallback(() => {
    if (resumeRetryTimersRef.current.length > 0) {
      resumeRetryTimersRef.current.forEach((id) => window.clearTimeout(id));
      resumeRetryTimersRef.current = [];
    }
  }, []);

  const setUserPlaying = useCallback(
    (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => {
      setIsPlaying((prev) => {
        const next =
          typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        userIntentPlayingRef.current = next;
        if (!next) {
          clearResumeRetryTimers();
        }
        return next;
      });
    },
    [clearResumeRetryTimers]
  );

  // شريط التقديم والتأخير (DVR + VOD)
  const [currentTime, setCurrentTime] = useState(0);
  const [seekStart, setSeekStart] = useState(0);
  const [seekEnd, setSeekEnd] = useState(0);
  const [isVodDuration, setIsVodDuration] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [bookmarkSavedFlash, setBookmarkSavedFlash] = useState(false);
  const [localCaptions, setLocalCaptions] = useState(Boolean(captionsEnabled));

  useEffect(() => {
    if (captionsEnabled !== undefined) {
      setLocalCaptions(captionsEnabled);
    }
  }, [captionsEnabled]);

  useEffect(() => {
    const conn = getNavigatorConnection();
    if (!conn || !conn.addEventListener) return;
    const onConnChange = () => {
      setIsConnectionWeak(
        Boolean(
          conn.saveData ||
            conn.effectiveType === '2g' ||
            conn.effectiveType === 'slow-2g' ||
            conn.effectiveType === '3g' ||
            (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 2.2)
        )
      );
    };
    conn.addEventListener('change', onConnChange);
    return () => {
      conn.removeEventListener?.('change', onConnChange);
    };
  }, []);

  const scheduleUiTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      uiTimersRef.current.delete(id);
      fn();
    }, ms);
    uiTimersRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
    mediaUnlocker.install();
    const timers = uiTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      audioSourceRef.current = null;
      gainNodeRef.current = null;
      filterNodeRef.current = null;
    };
  }, []);

  const allowDvr = siteConfig?.enableDvrSeek !== false;
  const allowSpeed = siteConfig?.enablePlaybackSpeed !== false;
  const allowAudioBoost = siteConfig?.enableAudioBoost !== false;
  const allowSnapshot = siteConfig?.enableFrameSnapshot !== false;
  const allowSleep = siteConfig?.enableSleepTimer !== false;
  const allowCaptionsPolicy = siteConfig?.enableCaptions !== false;
  const effectiveCaptions =
    allowCaptionsPolicy && (captionsEnabled !== undefined ? captionsEnabled : localCaptions);
  const captionsRef = useRef(effectiveCaptions);
  captionsRef.current = effectiveCaptions;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const showViewers = siteConfig?.showViewerCounts !== false;
  const showTelemetry = siteConfig?.showStreamTelemetry !== false;
  const maxReconnects = Math.max(4, Math.min(20, siteConfig?.autoReconnectLimit ?? 10));

  const handleToggleCaptions = useCallback(() => {
    if (!allowCaptionsPolicy) return;
    const next = !effectiveCaptions;
    setLocalCaptions(next);
    onToggleCaptions?.(next);
  }, [allowCaptionsPolicy, effectiveCaptions, onToggleCaptions]);

  const isReplayMode = Boolean(activeReplay?.playbackUrl);
  const effectivePlaybackUrl = activeReplay?.playbackUrl || overrideHlsUrl || pinnedStreamUrl;

  // مزامنة كتم الصوت الخارجي + الاشتراك التلقائي في فتح الصوت فور أول تفاعل للمستخدم
  useEffect(() => {
    setIsMuted(mutedExternal);
    if (!mutedExternal) {
      setAutoplayBlockedMuted(false);
    }
  }, [mutedExternal]);

  useEffect(() => {
    if (mutedExternal) return;
    return mediaUnlocker.subscribeUnlock(() => {
      const video = videoRef.current;
      if (!video || mutedExternalRef.current) return;
      if (autoplayBlockedMuted || video.muted) {
        video.muted = false;
        video.volume = volumeRef.current;
        setIsMuted(false);
        setAutoplayBlockedMuted(false);
        audioCtxRef.current?.resume().catch(() => {});
        if (userIntentPlayingRef.current && video.paused) {
          void video.play().catch(() => {});
        }
        onUserUnmute?.();
      }
    });
  }, [mutedExternal, autoplayBlockedMuted, onUserUnmute]);

  const handleOneTapUnmute = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      mediaUnlocker.primeVideoElementSync(videoRef.current, volumeRef.current, false);
      setIsMuted(false);
      setAutoplayBlockedMuted(false);
      audioCtxRef.current?.resume().catch(() => {});
      onUserUnmute?.();
    },
    [onUserUnmute]
  );

  useEffect(() => {
    if (siteConfig?.playerDefaultAspect) {
      setAspectMode(siteConfig.playerDefaultAspect);
    }
  }, [siteConfig?.playerDefaultAspect]);

  // عداد مدة البث الحي الحقيقي
  useEffect(() => {
    setUptimeText(formatUptime(channel.startedAt));
    if (!isChannelLive || isReplayMode) return;
    const id = window.setInterval(() => {
      setUptimeText(formatUptime(channel.startedAt));
    }, 1000);
    return () => window.clearInterval(id);
  }, [channel.startedAt, isChannelLive, isReplayMode]);

  // عند تغيير القناة: تثبيت الرابط وإبقاء الصوت مفتوحاً تلقائياً
  useEffect(() => {
    const slugChanged = activeSlugRef.current !== channel.slug;
    activeSlugRef.current = channel.slug;
    setLiveViewers(channel.viewersCount);
    setIsChannelLive(channel.isLive);

    if (slugChanged) {
      setPinnedStreamUrl(channel.playbackUrl);
      setOverrideHlsUrl(null);
      setUseHlsProxyFallback(false);
      setStreamError(null);
      setProxyError(null);
      setReconnectingAttempt(0);
      setHasRenderedFrame(false);
      reconnectCountRef.current = 0;
      totalReconnectsRef.current = 0;
      dataConsumedBytesRef.current = 0;
      bandwidthHistoryRef.current = [];
      bufferHistoryRef.current = [];
      setThumbBroken(false);
      setUserPlaying(true);
      setPlaybackRate(1);
      setCurrentTime(0);
      setSeekStart(0);
      setSeekEnd(0);
      setShowQualityMenu(false);
      setShowToolsMenu(false);
      if (!mutedExternalRef.current) {
        setIsMuted(false);
        setAutoplayBlockedMuted(false);
      }
    } else if (!pinnedStreamUrlRef.current && channel.playbackUrl) {
      setPinnedStreamUrl(channel.playbackUrl);
    }
  }, [channel.slug, channel.playbackUrl, channel.viewersCount, channel.isLive, setUserPlaying]);

  useEffect(() => {
    setUseHlsProxyFallback(false);
    setStreamError(null);
    setReconnectingAttempt(0);
    setHasRenderedFrame(false);
    setCurrentTime(0);
    setSeekStart(0);
    setSeekEnd(0);
    setUserPlaying(true);
    if (!mutedExternalRef.current) {
      setIsMuted(false);
      setAutoplayBlockedMuted(false);
    }
    if (!activeReplay) {
      setPlaybackRate(1);
    }
  }, [activeReplay, setUserPlaying]);

  // مؤقت الإيقاف التلقائي
  useEffect(() => {
    if (sleepMinutes <= 0) return;
    const id = window.setInterval(() => {
      setSleepMinutes((prev) => {
        if (prev <= 1) {
          setUserPlaying(false);
          return 0;
        }
        return prev - 1;
      });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [sleepMinutes, setUserPlaying]);

  // مراقبة ملء الشاشة
  useEffect(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;

    const onFsChange = () => {
      const container = containerRef.current;
      const fsEl = document.fullscreenElement;
      const fsActive = Boolean(fsEl && (fsEl === container || container?.contains(fsEl)));
      setIsFullscreen(fsActive);
      if (fsActive) {
        setFsControlsVisible(true);
      } else {
        setFsControlsVisible(false);
      }
    };
    const onWebkitBegin = () => setIsFullscreen(true);
    const onWebkitEnd = () => setIsFullscreen(false);

    document.addEventListener('fullscreenchange', onFsChange);
    video?.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    video?.addEventListener('webkitendfullscreen', onWebkitEnd);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      video?.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      video?.removeEventListener('webkitendfullscreen', onWebkitEnd);
    };
  }, []);

  const revealFsControlsTemporarily = useCallback(() => {
    setFsControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setFsControlsVisible(false);
      setShowQualityMenu(false);
      setShowToolsMenu(false);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, []);

  // تطبيق معادل الصوت والمضخم عند استخدام Proxy بنفس النطاق لضمان عدم صمت CORS
  const applyAudioBoostPreset = useCallback(
    (preset: AudioEqPreset) => {
      setAudioPreset(preset);
      const video = videoRef.current;
      if (!video) return;
      if (preset === 'normal') {
        if (gainNodeRef.current) gainNodeRef.current.gain.value = 1;
        if (filterNodeRef.current) {
          filterNodeRef.current.type = 'allpass';
          filterNodeRef.current.gain.value = 0;
        }
        return;
      }

      const corsReady =
        useHlsProxyFallback ||
        isDirectCorsReadyUrl(effectivePlaybackUrl) ||
        Boolean(effectivePlaybackUrl?.includes('.playback.live-video.net'));
      if (!corsReady) {
        setUseHlsProxyFallback(true);
      }

      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current) {
          const newCtx = new Ctx();
          newCtx.addEventListener('statechange', () => {
            if (newCtx.state === 'suspended' && userIntentPlayingRef.current) {
              newCtx.resume().catch(() => {});
            }
          });
          audioCtxRef.current = newCtx;
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        if (!audioSourceRef.current) {
          audioSourceRef.current = ctx.createMediaElementSource(video);
          filterNodeRef.current = ctx.createBiquadFilter();
          gainNodeRef.current = ctx.createGain();
          audioSourceRef.current.connect(filterNodeRef.current);
          filterNodeRef.current.connect(gainNodeRef.current);
          gainNodeRef.current.connect(ctx.destination);
        }
        const gainNode = gainNodeRef.current;
        const filter = filterNodeRef.current;
        if (!gainNode || !filter) return;

        if (preset === 'voice') {
          filter.type = 'peaking';
          filter.frequency.value = 1900;
          filter.Q.value = 1.1;
          filter.gain.value = 6;
          gainNode.gain.value = 1.25;
        } else if (preset === 'bass') {
          filter.type = 'lowshelf';
          filter.frequency.value = 180;
          filter.gain.value = 7;
          gainNode.gain.value = 1.2;
        } else if (preset === 'boost150') {
          filter.type = 'allpass';
          gainNode.gain.value = 1.5;
        } else if (preset === 'boost200') {
          filter.type = 'allpass';
          gainNode.gain.value = 2.0;
        }
      } catch {
        // المتصفح لم يسمح بمعالجة الصوت
      }
    },
    [useHlsProxyFallback, effectivePlaybackUrl]
  );

  // تحديث حالة القناة بدون إعادة تحميل البث النشط
  const refreshChannelStatus = useCallback(
    async (forceReloadStream = false) => {
      setRefreshing(true);
      setProxyError(null);
      try {
        const res = await fetchKickChannel(channel.slug);
        if (activeSlugRef.current !== channel.slug) return;
        setLiveViewers(res.channel.viewersCount);
        setIsChannelLive(res.channel.isLive);
        onViewersUpdate?.(channel.slug, res.channel.viewersCount, res.channel.isLive);

        if (res.channel.playbackUrl) {
          if (forceReloadStream) {
            if (res.channel.playbackUrl === pinnedStreamUrl) {
              setReloadNonce((n) => n + 1);
            } else {
              setPinnedStreamUrl(res.channel.playbackUrl);
            }
          } else if (!pinnedStreamUrl) {
            setPinnedStreamUrl(res.channel.playbackUrl);
          }
        }
        onChannelRefresh?.({
          ...res.channel,
          playbackUrl: forceReloadStream
            ? res.channel.playbackUrl
            : pinnedStreamUrl || res.channel.playbackUrl,
        });
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : lang === 'ar'
              ? 'تعذر جلب بيانات البث'
              : 'Unable to fetch live stream';
        setProxyError(msg);
      } finally {
        setRefreshing(false);
      }
    },
    [channel.slug, lang, onViewersUpdate, onChannelRefresh, pinnedStreamUrl]
  );

  const refreshFnRef = useRef(refreshChannelStatus);
  refreshFnRef.current = refreshChannelStatus;

  useEffect(() => {
    if (!pinnedStreamUrl && !overrideHlsUrl && !activeReplay) {
      refreshFnRef.current(true);
    }
  }, [channel.slug, pinnedStreamUrl, overrideHlsUrl, activeReplay]);

  // مزامنة هادئة لعدد المشاهدين
  const syncEnabled = siteConfig?.scriptKickStatusSync !== false;
  useEffect(() => {
    if (!syncEnabled) return;
    const interval = setInterval(() => {
      refreshFnRef.current(false);
    }, 90_000);
    return () => clearInterval(interval);
  }, [channel.slug, syncEnabled]);

  useEffect(() => {
    if (compact || !onTrackWatchMinute || !effectivePlaybackUrl || !isPlaying) return;
    const timer = setInterval(() => {
      onTrackWatchMinute();
    }, 60_000);
    return () => clearInterval(timer);
  }, [compact, onTrackWatchMinute, effectivePlaybackUrl, isPlaying]);

  // مزامنة التوقيت وشريط DVR وحالة التخزين المؤقت مع تخفيف وميض الانتظار
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectivePlaybackUrl) return;

    const clearWaitingDebounce = () => {
      if (waitingDebounceTimerRef.current) {
        window.clearTimeout(waitingDebounceTimerRef.current);
        waitingDebounceTimerRef.current = null;
      }
    };

    const syncTimeline = () => {
      const finiteDuration = Number.isFinite(video.duration) && video.duration > 0;
      setIsVodDuration(finiteDuration);
      setCurrentTime(Number.isFinite(video.currentTime) ? video.currentTime : 0);

      if (finiteDuration) {
        setSeekStart(0);
        setSeekEnd(video.duration);
      } else if (video.seekable && video.seekable.length > 0) {
        const start = video.seekable.start(0);
        const end = video.seekable.end(video.seekable.length - 1);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          setSeekStart(start);
          setSeekEnd(end);
        }
      }
      if (!video.paused && video.readyState >= 3) {
        clearWaitingDebounce();
        if (loadingStreamRef.current) setLoadingStream(false);
      }
    };

    const onCanPlayOrFrame = () => {
      clearWaitingDebounce();
      if (video.readyState >= 2 || video.videoWidth > 0) {
        setHasRenderedFrame(true);
        setLoadingStream(false);
      }
    };

    const onWaiting = () => {
      if (userIntentPlayingRef.current && !video.paused && !video.ended) {
        clearWaitingDebounce();
        waitingDebounceTimerRef.current = window.setTimeout(() => {
          waitingDebounceTimerRef.current = null;
          if (video.readyState < 3 && userIntentPlayingRef.current && !video.paused && !video.ended) {
            setLoadingStream(true);
          }
        }, 600);
      }
    };

    video.addEventListener('timeupdate', syncTimeline);
    video.addEventListener('progress', syncTimeline);
    video.addEventListener('durationchange', syncTimeline);
    video.addEventListener('loadedmetadata', syncTimeline);
    video.addEventListener('loadeddata', onCanPlayOrFrame);
    video.addEventListener('canplay', onCanPlayOrFrame);
    video.addEventListener('playing', onCanPlayOrFrame);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('seeked', syncTimeline);

    return () => {
      clearWaitingDebounce();
      video.removeEventListener('timeupdate', syncTimeline);
      video.removeEventListener('progress', syncTimeline);
      video.removeEventListener('durationchange', syncTimeline);
      video.removeEventListener('loadedmetadata', syncTimeline);
      video.removeEventListener('loadeddata', onCanPlayOrFrame);
      video.removeEventListener('canplay', onCanPlayOrFrame);
      video.removeEventListener('playing', onCanPlayOrFrame);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('seeked', syncTimeline);
    };
  }, [effectivePlaybackUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!seekRequest || !video || !effectivePlaybackUrl) return;
    const target = Math.max(seekStart, Math.min(seekEnd || seekRequest.timestampSec, seekRequest.timestampSec));
    if (Number.isFinite(target)) {
      video.currentTime = target;
      setCurrentTime(target);
      setUserPlaying(true);
    }
  }, [seekRequest, effectivePlaybackUrl, seekStart, seekEnd, setUserPlaying]);

  // دالة التشغيل الذكي بالصوت الكامل أولاً مع أمان السقوط للصامت فقط عند رفض متصفح خالٍ من أي تفاعل
  const attemptUnmutedPlay = useCallback((video: HTMLVideoElement) => {
    const shouldMute = mutedExternalRef.current;
    video.muted = shouldMute;
    video.volume = volumeRef.current;
    mediaUnlocker.primeAudioContextSync();
    audioCtxRef.current?.resume().catch(() => {});

    return video.play().then(
      () => {
        if (!shouldMute) {
          setIsMuted(false);
          setAutoplayBlockedMuted(false);
        }
      },
      () => {
        // المتصفح قد يمنع التشغيل بالصوت في حال لم يحدث أي نقر بعد في الجلسة
        if (!shouldMute) {
          video.muted = true;
          setIsMuted(true);
          setAutoplayBlockedMuted(true);
          void video.play().catch(() => {});
        }
      }
    );
  }, []);

  const networkProfileRef = useRef(networkProfile);
  networkProfileRef.current = networkProfile;
  const isConnectionWeakRef = useRef(isConnectionWeak);
  isConnectionWeakRef.current = isConnectionWeak;
  const smartContinuityRef = useRef(smartContinuity);
  smartContinuityRef.current = smartContinuity;
  const selectedQualityRef = useRef(selectedQuality);
  selectedQualityRef.current = selectedQuality;
  const activeQualityRef = useRef(activeQuality);
  activeQualityRef.current = activeQuality;
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;
  const loadingStreamRef = useRef(loadingStream);
  loadingStreamRef.current = loadingStream;
  const streamErrorRef = useRef(streamError);
  streamErrorRef.current = streamError;
  const reconnectingAttemptRef = useRef(reconnectingAttempt);
  reconnectingAttemptRef.current = reconnectingAttempt;
  const adaptationStateRef = useRef(adaptationState);
  adaptationStateRef.current = adaptationState;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const audioPresetRef = useRef(audioPreset);
  audioPresetRef.current = audioPreset;
  const maxReconnectsRef = useRef(maxReconnects);
  maxReconnectsRef.current = maxReconnects;
  const isReplayModeRef = useRef(isReplayMode);
  isReplayModeRef.current = isReplayMode;
  const lowLatencyCfgRef = useRef(Boolean(siteConfig?.scriptHlsLowLatency));
  lowLatencyCfgRef.current = Boolean(siteConfig?.scriptHlsLowLatency);
  const maxBufferCfgRef = useRef(Math.min(90, Math.max(20, Number(siteConfig?.hlsMaxBufferSec ?? 45))));
  maxBufferCfgRef.current = Math.min(90, Math.max(20, Number(siteConfig?.hlsMaxBufferSec ?? 45)));
  const attemptUnmutedPlayRef = useRef(attemptUnmutedPlay);
  attemptUnmutedPlayRef.current = attemptUnmutedPlay;
  const isBrowserOfflineRef = useRef(isBrowserOffline);
  isBrowserOfflineRef.current = isBrowserOffline;

  // استعادة تلقائية فور عودة اتصال الإنترنت بعد الانقطاع
  useEffect(() => {
    const onOffline = () => {
      setIsBrowserOffline(true);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
    const onOnline = () => {
      setIsBrowserOffline(false);
      reconnectCountRef.current = 0;
      setReconnectingAttempt(0);
      setStreamError(null);
      const hls = hlsRef.current;
      const video = videoRef.current;
      if (hls && userIntentPlayingRef.current) {
        try {
          const resumePos =
            video && video.currentTime > 0 && !isReplayModeRef.current
              ? Math.max(0, video.currentTime)
              : -1;
          hls.startLoad(resumePos);
        } catch {
          // تجاهل
        }
      }
      if (video && userIntentPlayingRef.current && video.paused && !video.ended) {
        void video.play().catch(() => {});
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // محرك hls.js المصمم من الصفر للشبكات الضعيفة والمتقطعة (بدون إعادة بناء عند تغيير الإعدادات)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setLevelOptions([]);
    setBufferSeconds(0);
    lastBufferPushRef.current = 0;
    fragNetworkErrorCountRef.current = 0;
    lowLatencyDemotedRef.current = false;
    setBandwidthMbps(null);
    setStreamError(null);
    setReconnectingAttempt(0);
    isFragLoadingRef.current = false;
    fragLoadingStartedAtRef.current = 0;
    lastMediaRecoverRef.current = { ts: 0, swapped: false };
    lastStepDownAtRef.current = 0;
    lastPlaybackClockRef.current = { videoTime: 0, wallMs: Date.now() };

    if (!effectivePlaybackUrl) {
      video.removeAttribute('src');
      video.load();
      setLoadingStream(false);
      return;
    }

    const isDirectMp4 = /\.mp4(\?|$)/i.test(effectivePlaybackUrl);
    const requiresMasterProxy =
      !isDirectMp4 && effectivePlaybackUrl.includes('.playback.live-video.net');
    const shouldUseProxy = useHlsProxyFallback || requiresMasterProxy;
    const targetStreamUrl = shouldUseProxy
      ? `/api/hls-proxy?url=${encodeURIComponent(effectivePlaybackUrl)}${useHlsProxyFallback ? '&proxyAll=1' : ''}`
      : effectivePlaybackUrl;
    setLoadingStream(true);

    if (isDirectMp4) {
      video.src = targetStreamUrl;
      const onMp4Loaded = () => {
        setLoadingStream(false);
        setHasRenderedFrame(true);
        setProxyError(null);
        setStreamError(null);
        setActiveQuality('MP4');
        codecHintRef.current = 'MP4 H.264';
        video.playbackRate = playbackRateRef.current;
        void attemptUnmutedPlayRef.current(video);
      };
      const onMp4Error = () => {
        if (!shouldUseProxy && !useHlsProxyFallback) {
          setUseHlsProxyFallback(true);
          return;
        }
        setLoadingStream(false);
        setStreamError(langRef.current === 'ar' ? 'تعذر تشغيل المقطع المسجل.' : 'Unable to play recorded clip.');
      };
      video.addEventListener('loadedmetadata', onMp4Loaded);
      video.addEventListener('error', onMp4Error);
      return () => {
        video.removeEventListener('loadedmetadata', onMp4Loaded);
        video.removeEventListener('error', onMp4Error);
      };
    }

    const weakNetMode =
      networkProfileRef.current === 'weak-saver' ||
      (networkProfileRef.current === 'auto' && isConnectionWeakRef.current);
    const lowLatency =
      networkProfileRef.current === 'low-latency' ||
      (networkProfileRef.current === 'auto' &&
        lowLatencyCfgRef.current &&
        !isConnectionWeakRef.current &&
        !lowLatencyDemotedRef.current);

    const configuredMaxBuffer = maxBufferCfgRef.current;
    const maxBufferSec = weakNetMode
      ? Math.max(60, configuredMaxBuffer)
      : lowLatency
        ? Math.min(26, configuredMaxBuffer)
        : configuredMaxBuffer;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: lowLatency,
        startLevel: 0,
        abrEwmaDefaultEstimate: 320_000,
        abrEwmaFastLive: 1.8,
        abrEwmaSlowLive: 6.0,
        abrEwmaFastVoD: 2.2,
        abrEwmaSlowVoD: 7.0,
        abrBandWidthFactor: weakNetMode ? 0.62 : 0.7,
        abrBandWidthUpFactor: weakNetMode ? 0.45 : 0.55,
        maxBufferLength: maxBufferSec,
        maxMaxBufferLength: Math.max(maxBufferSec * 2, 120),
        maxBufferSize: 80 * 1000 * 1000,
        backBufferLength: isReplayModeRef.current ? 90 : 40,
        liveSyncDurationCount: lowLatency ? 2 : weakNetMode ? 6 : 5,
        liveMaxLatencyDurationCount: lowLatency ? 10 : weakNetMode ? 28 : 18,
        liveSyncOnStallIncrease: 1.5,
        maxBufferHole: 1.5,
        nudgeOffset: 0.25,
        nudgeMaxRetry: 20,
        maxFragLookUpTolerance: 0.25,
        highBufferWatchdogPeriod: 2,
        manifestLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 5500,
            maxLoadTimeMs: 11000,
            timeoutRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 2200, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 2200, backoff: 'exponential' },
          },
        },
        playlistLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 5500,
            maxLoadTimeMs: 11000,
            timeoutRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 2200, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 2200, backoff: 'exponential' },
          },
        },
        fragLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 5000,
            maxLoadTimeMs: 11000,
            timeoutRetry: { maxNumRetry: 3, retryDelayMs: 250, maxRetryDelayMs: 2000, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 2800, backoff: 'exponential' },
          },
        },
        xhrSetup: (xhr) => {
          xhr.withCredentials = false;
        },
      });

      hls.subtitleDisplay = captionsRef.current;
      if (!captionsRef.current) {
        hls.subtitleTrack = -1;
      }
      hls.loadSource(targetStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        reconnectCountRef.current = 0;
        fragNetworkErrorCountRef.current = 0;
        setReconnectingAttempt(0);
        setLoadingStream(false);
        setProxyError(null);
        setStreamError(null);

        const mapped: QualityLevelOption[] = data.levels
          .map((lvl, index) => ({
            index,
            label: lvl.height
              ? `${lvl.height}p${lvl.frameRate && lvl.frameRate >= 50 ? '60' : ''}`
              : `Level ${index + 1}`,
            bitrate: lvl.bitrate,
          }))
          .sort((a, b) => (b.bitrate || parseInt(b.label, 10) || 0) - (a.bitrate || parseInt(a.label, 10) || 0));

        setLevelOptions(mapped);

        const ascIndices = getSortedLevelIndicesAsc(data.levels);
        const preferred = defaultQualityRef.current;
        const weakNow =
          networkProfileRef.current === 'weak-saver' ||
          (networkProfileRef.current === 'auto' && isConnectionWeakRef.current);

        if (preferred && preferred !== 'Auto') {
          const match = mapped.find((m) => m.label === preferred);
          if (match) {
            hls.currentLevel = match.index;
            setSelectedQuality(match.label);
            setActiveQuality(match.label);
          }
        } else if (weakNow && ascIndices.length > 0) {
          // إبقاء ABR نشطاً مع سقف أمان منخفض وبداية فورية من أقل دقة
          const lowestIdx = ascIndices[0];
          const safeCapIdx =
            networkProfileRef.current === 'weak-saver'
              ? lowestIdx
              : ascIndices[Math.min(1, ascIndices.length - 1)];
          hls.currentLevel = -1;
          hls.autoLevelCapping = safeCapIdx;
          hls.nextLevel = lowestIdx;
          const lowestOpt = mapped.find((m) => m.index === lowestIdx);
          if (lowestOpt) setActiveQuality(lowestOpt.label);
          setAdaptationState('step-down');
        } else {
          hls.currentLevel = -1;
          hls.autoLevelCapping = -1;
          if (ascIndices.length > 0) {
            // انطلاقة فورية سريعة من أقل جودة ثم تصاعد تلقائي ذكي حسب سرعة الخط
            const starterIdx = ascIndices[0];
            hls.nextLevel = starterIdx;
            const starterOpt = mapped.find((m) => m.index === starterIdx);
            if (starterOpt) setActiveQuality(starterOpt.label);
          }
        }

        if (!captionsRef.current) {
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
        }
        video.playbackRate = playbackRateRef.current;
        void attemptUnmutedPlayRef.current(video);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        const lvl = hls.levels[data.level];
        if (lvl) {
          if (lvl.height) {
            setActiveQuality(`${lvl.height}p${lvl.frameRate && lvl.frameRate >= 50 ? '60' : ''}`);
          }
          if (lvl.bitrate) {
            latestFragBitrateKbpsRef.current = Math.round(lvl.bitrate / 1000);
          }
          if (lvl.videoCodec || lvl.audioCodec) {
            codecHintRef.current =
              [lvl.videoCodec?.split('.')[0], lvl.audioCodec?.split('.')[0]]
                .filter(Boolean)
                .join(' / ')
                .toUpperCase() || 'H.264 / AAC';
          }
        }
      });

      hls.on(Hls.Events.FRAG_LOADING, () => {
        isFragLoadingRef.current = true;
        fragLoadingStartedAtRef.current = Date.now();
      });

      hls.on(Hls.Events.FRAG_LOAD_EMERGENCY_ABORTED, () => {
        isFragLoadingRef.current = false;
        if (selectedQualityRef.current === 'Auto' && !isLockedRef.current && hls.levels.length > 1) {
          const asc = getSortedLevelIndicesAsc(hls.levels);
          hls.autoLevelCapping = asc[0];
          hls.nextLevel = asc[0];
          setAdaptationState('step-down');
        }
      });

      hls.on(Hls.Events.FRAG_LOADED, (_e, data) => {
        isFragLoadingRef.current = false;
        reconnectCountRef.current = 0;
        fragNetworkErrorCountRef.current = 0;
        setReconnectingAttempt(0);
        setLoadingStream(false);
        setHasRenderedFrame(true);
        const stats = data.frag?.stats;
        if (stats) {
          if (typeof stats.total === 'number' && stats.total > 0) {
            dataConsumedBytesRef.current += stats.total;
          }
          if (stats.total && stats.loading.end > stats.loading.start) {
            const downloadSec = Math.max(0.02, (stats.loading.end - stats.loading.start) / 1000);
            const mbps = (stats.total * 8) / (downloadSec * 1_000_000);
            const rounded = Number(Math.min(120, Math.max(0.1, mbps)).toFixed(2));
            setBandwidthMbps(rounded);
            const fragDur = data.frag?.duration || 0;
            if (fragDur > 0) {
              latestFragBitrateKbpsRef.current = Math.round((stats.total * 8) / (fragDur * 1000));
              // إذا استغرق تحميل القطعة وقتاً قريباً من مدتها، نخفّض الجودة استباقياً قبل نفاد المخزن المؤقت
              const now = Date.now();
              if (
                downloadSec > fragDur * 0.88 &&
                selectedQualityRef.current === 'Auto' &&
                !isLockedRef.current &&
                smartContinuityRef.current &&
                hls.levels.length > 1 &&
                now - lastStepDownAtRef.current > 5000
              ) {
                const asc = getSortedLevelIndicesAsc(hls.levels);
                const curPos = asc.indexOf(hls.currentLevel);
                if (curPos > 0) {
                  const lowerIdx = asc[curPos - 1];
                  hls.autoLevelCapping = lowerIdx;
                  hls.nextAutoLevel = lowerIdx;
                  lastStepDownAtRef.current = now;
                  setAdaptationState('step-down');
                }
              }
            }
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR
          ) {
            // تخفيض الكمون المنخفض تلقائياً في وضع التلقائي عند أول تباطؤ لحماية الاستقرار
            if (networkProfileRef.current === 'auto' && !lowLatencyDemotedRef.current) {
              lowLatencyDemotedRef.current = true;
              hls.config.lowLatencyMode = false;
              hls.config.liveSyncDurationCount = 6;
              hls.config.liveMaxLatencyDurationCount = 24;
            }
            if (selectedQualityRef.current === 'Auto' && !isLockedRef.current && hls.levels.length > 1) {
              const asc = getSortedLevelIndicesAsc(hls.levels);
              const curPos = asc.indexOf(hls.currentLevel);
              const targetIdx = curPos > 0 ? asc[curPos - 1] : asc[0];
              hls.autoLevelCapping = targetIdx;
              hls.nextAutoLevel = targetIdx;
              lastStepDownAtRef.current = Date.now();
              setAdaptationState('step-down');
            }
            if (
              data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR
            ) {
              fragNetworkErrorCountRef.current += 1;
              if (fragNetworkErrorCountRef.current >= 2 && !useHlsProxyFallback) {
                fragNetworkErrorCountRef.current = 0;
                setUseHlsProxyFallback(true);
              }
            }
          }
          return;
        }

        isFragLoadingRef.current = false;

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          const now = Date.now();
          if (now - lastMediaRecoverRef.current.ts < 4500 && !lastMediaRecoverRef.current.swapped) {
            lastMediaRecoverRef.current = { ts: now, swapped: true };
            hls.swapAudioCodec();
            hls.recoverMediaError();
          } else {
            lastMediaRecoverRef.current = { ts: now, swapped: false };
            hls.recoverMediaError();
          }
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (isBrowserOfflineRef.current || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            setIsBrowserOffline(true);
            setLoadingStream(false);
            return;
          }

          if (!useHlsProxyFallback) {
            setUseHlsProxyFallback(true);
            return;
          }

          if (reconnectCountRef.current < maxReconnectsRef.current) {
            reconnectCountRef.current += 1;
            totalReconnectsRef.current += 1;
            const attempt = reconnectCountRef.current;
            setReconnectingAttempt(attempt);

            if (hls.levels.length > 1 && selectedQualityRef.current === 'Auto' && !isLockedRef.current) {
              const asc = getSortedLevelIndicesAsc(hls.levels);
              hls.autoLevelCapping = asc[0];
              hls.nextLevel = asc[0];
              setAdaptationState('step-down');
            }

            const delayMs = Math.min(4500, Math.round(450 * Math.pow(1.35, attempt - 1)));
            reconnectTimerRef.current = window.setTimeout(() => {
              if (attempt === 4 && !isReplayModeRef.current) {
                refreshFnRef.current(true);
              } else {
                const curPos =
                  video.currentTime > 0 && !isReplayModeRef.current
                    ? Math.max(0, video.currentTime)
                    : -1;
                hls.startLoad(curPos);
              }
            }, delayMs);
            return;
          }

          setReconnectingAttempt(0);
          setLoadingStream(false);
          setStreamError(
            langRef.current === 'ar'
              ? 'انقطع الاتصال بالشبكة تماماً — اضغط لإعادة ربط البث.'
              : 'Network connection dropped — tap to reconnect stream.'
          );
          return;
        }

        setLoadingStream(false);
        setStreamError(langRef.current === 'ar' ? 'حدث خطأ في فك تشفير البث.' : 'Stream playback error.');
      });

      hlsRef.current = hls;
      return () => {
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        isFragLoadingRef.current = false;
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = targetStreamUrl;
      const onLoaded = () => {
        setLoadingStream(false);
        setHasRenderedFrame(true);
        setProxyError(null);
        codecHintRef.current = 'Apple Native HLS';
        video.playbackRate = playbackRateRef.current;
        void attemptUnmutedPlayRef.current(video);
      };
      const onError = () => {
        if (!useHlsProxyFallback) {
          setUseHlsProxyFallback(true);
          return;
        }
        setLoadingStream(false);
        setStreamError(langRef.current === 'ar' ? 'تعذر تشغيل تدفق HLS.' : 'Unable to play HLS stream.');
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      return () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
      };
    } else {
      setLoadingStream(false);
      setStreamError(langRef.current === 'ar' ? 'المتصفح لا يدعم تشغيل HLS.' : 'HLS playback is not supported in this browser.');
    }
  }, [effectivePlaybackUrl, useHlsProxyFallback, reloadNonce]);

  // ضبط إعدادات الشبكة والمخزن المؤقت لحظياً دون إتلاف أو إعادة تحميل البث النشط
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;

    const weakNetMode =
      networkProfile === 'weak-saver' || (networkProfile === 'auto' && isConnectionWeak);
    const lowLatency =
      networkProfile === 'low-latency' ||
      (networkProfile === 'auto' && Boolean(siteConfig?.scriptHlsLowLatency) && !isConnectionWeak);

    const configuredMaxBuffer = Math.min(90, Math.max(20, Number(siteConfig?.hlsMaxBufferSec ?? 45)));
    const targetMaxBuffer = weakNetMode
      ? Math.max(60, configuredMaxBuffer)
      : lowLatency
        ? Math.min(26, configuredMaxBuffer)
        : configuredMaxBuffer;

    hls.config.lowLatencyMode = lowLatency;
    hls.config.maxBufferLength = targetMaxBuffer;
    hls.config.maxMaxBufferLength = Math.max(targetMaxBuffer * 2, 120);
    hls.config.abrBandWidthFactor = weakNetMode ? 0.65 : 0.85;
    hls.config.abrBandWidthUpFactor = weakNetMode ? 0.45 : 0.68;
    hls.config.liveSyncDurationCount = lowLatency ? 2 : weakNetMode ? 5 : 4;
    hls.config.liveMaxLatencyDurationCount = lowLatency ? 8 : 24;

    if (!isLocked && selectedQuality === 'Auto' && hls.levels.length > 1) {
      const asc = getSortedLevelIndicesAsc(hls.levels);
      if (networkProfile === 'weak-saver') {
        hls.currentLevel = -1;
        hls.autoLevelCapping = asc[0];
        hls.nextAutoLevel = asc[0];
        setAdaptationState('step-down');
      } else if (weakNetMode) {
        hls.currentLevel = -1;
        hls.autoLevelCapping = asc[Math.min(1, asc.length - 1)];
        setAdaptationState('step-down');
      } else {
        hls.currentLevel = -1;
        hls.autoLevelCapping = -1;
        setAdaptationState('stable');
      }
    }
  }, [
    networkProfile,
    isConnectionWeak,
    smartContinuity,
    selectedQuality,
    isLocked,
    siteConfig?.scriptHlsLowLatency,
    siteConfig?.hlsMaxBufferSec,
    levelOptions,
  ]);

  // فرض تشغيل/إغلاق مسارات الترجمة المدمجة (Closed Captions / TextTracks)
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.subtitleDisplay = effectiveCaptions;
      if (!effectiveCaptions) {
        hlsRef.current.subtitleTrack = -1;
      }
    }
    if (!video || !video.textTracks) return;
    const syncTracks = () => {
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const track = video.textTracks[i];
        if (track) {
          track.mode = effectiveCaptions ? 'showing' : 'disabled';
        }
      }
    };
    syncTracks();
    const onAddTrack = () => syncTracks();
    video.textTracks.addEventListener?.('addtrack', onAddTrack);
    return () => {
      video.textTracks.removeEventListener?.('addtrack', onAddTrack);
    };
  }, [effectiveCaptions, effectivePlaybackUrl]);

  // حارس التجمد الذكي ومراقب التليميتري اللحظي كل ثانية (مُحسَّن لمنع إعادة التصيير كل ثانية)
  useEffect(() => {
    if (!effectivePlaybackUrl) return;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const hls = hlsRef.current;
      const now = Date.now();
      let currentBuffer = 0;

      if (video && video.buffered.length > 0) {
        for (let i = 0; i < video.buffered.length; i += 1) {
          const s = video.buffered.start(i);
          const e = video.buffered.end(i);
          if (video.currentTime >= s - 0.5 && video.currentTime <= e) {
            currentBuffer = Math.max(0, Number((e - video.currentTime).toFixed(1)));
            break;
          }
        }
        if (currentBuffer === 0) {
          const lastEnd = video.buffered.end(video.buffered.length - 1);
          currentBuffer = Math.max(0, Number((lastEnd - video.currentTime).toFixed(1)));
        }
      }

      if (
        Math.abs(currentBuffer - lastBufferPushRef.current) >= 0.5 ||
        (currentBuffer <= 2.5 && currentBuffer !== lastBufferPushRef.current)
      ) {
        lastBufferPushRef.current = currentBuffer;
        setBufferSeconds(currentBuffer);
      }

      // حارس فك التجمّد: يتخطى الفجوات المخزنة بلطف ولا يصفّر التخزين عند التحميل النشط
      if (
        video &&
        userIntentPlayingRef.current &&
        !video.paused &&
        !video.ended &&
        !streamErrorRef.current &&
        !isBrowserOfflineRef.current
      ) {
        if (Math.abs(video.currentTime - lastPlaybackClockRef.current.videoTime) > 0.05) {
          lastPlaybackClockRef.current = { videoTime: video.currentTime, wallMs: now };
        } else {
          const stuckMs = now - lastPlaybackClockRef.current.wallMs;
          let jumpedGap = false;
          if (stuckMs > 1800 && video.buffered.length > 0) {
            for (let i = 0; i < video.buffered.length; i += 1) {
              const s = video.buffered.start(i);
              const e = video.buffered.end(i);
              if (s > video.currentTime + 0.05 && e > s + 0.25) {
                video.currentTime = s + 0.08;
                lastPlaybackClockRef.current = { videoTime: s + 0.08, wallMs: now };
                jumpedGap = true;
                break;
              }
            }
          }

          if (!jumpedGap && stuckMs > 4500) {
            const loadingActiveFrag =
              isFragLoadingRef.current && now - fragLoadingStartedAtRef.current < 10500;

            if (hls && hls.levels.length > 1 && selectedQualityRef.current === 'Auto' && !isLockedRef.current) {
              const asc = getSortedLevelIndicesAsc(hls.levels);
              hls.autoLevelCapping = asc[0];
              hls.nextAutoLevel = asc[0];
              setAdaptationState('step-down');
            }

            if (!loadingActiveFrag && hls && currentBuffer < 0.25 && video.readyState < 3) {
              try {
                const startAt =
                  stuckMs > 7500 || isReplayModeRef.current || video.currentTime <= 0
                    ? -1
                    : Math.max(0, video.currentTime);
                hls.startLoad(startAt);
              } catch {
                // تجاهل
              }
            }
            lastPlaybackClockRef.current = { videoTime: video.currentTime, wallMs: now };
          }
        }
      }

      // التكيف الذكي التلقائي للعرض الترددي باستخدام ترتيب البت الحقيقي
      if (isLockedRef.current) {
        if (adaptationStateRef.current !== 'locked') setAdaptationState('locked');
      } else if (smartContinuityRef.current && selectedQualityRef.current === 'Auto' && hls && hls.levels.length >= 2) {
        const asc = getSortedLevelIndicesAsc(hls.levels);
        const lowestIdx = asc[0];
        const safeMidIdx = asc[Math.min(1, asc.length - 1)];
        const bw = latestBandwidthRef.current;

        if (networkProfileRef.current === 'weak-saver') {
          hls.autoLevelCapping = lowestIdx;
          if (adaptationStateRef.current !== 'step-down') setAdaptationState('step-down');
        } else if (currentBuffer < 4.5 && bw !== null && bw < 3.0) {
          hls.autoLevelCapping = safeMidIdx;
          if (adaptationStateRef.current !== 'step-down') setAdaptationState('step-down');
        } else if (
          currentBuffer >= 14 &&
          (bw === null || bw >= 6.5) &&
          !isConnectionWeakRef.current &&
          now - lastStepDownAtRef.current > 10000
        ) {
          hls.autoLevelCapping = -1;
          if (adaptationStateRef.current !== 'stable') setAdaptationState('stable');
        }
      }

      // تحديث قراءات FPS وإطارات العرض في الذاكرة أولاً
      let fpsVal: number | null = null;
      let totalFrames = 0;
      let droppedFrames = 0;
      if (video && typeof video.getVideoPlaybackQuality === 'function') {
        const q = video.getVideoPlaybackQuality();
        totalFrames = q.totalVideoFrames || 0;
        droppedFrames = q.droppedVideoFrames || 0;
        if (frameSampleRef.current.timeMs > 0) {
          const dt = (now - frameSampleRef.current.timeMs) / 1000;
          const df = totalFrames - frameSampleRef.current.frames;
          if (dt >= 0.5 && df >= 0) {
            fpsVal = Math.min(120, Math.round(df / dt));
          }
        }
        frameSampleRef.current = { frames: totalFrames, timeMs: now };
      }
      const dropRatePct = totalFrames > 0 ? Number(((droppedFrames / totalFrames) * 100).toFixed(2)) : 0;

      let latencySec: number | null = null;
      if (!isReplayMode && video) {
        if (hls && typeof hls.latency === 'number' && Number.isFinite(hls.latency) && hls.latency > 0) {
          latencySec = Number(hls.latency.toFixed(1));
        } else if (hls && hls.liveSyncPosition && video.currentTime > 0) {
          latencySec = Math.max(0, Number((hls.liveSyncPosition - video.currentTime).toFixed(1)));
        }
      }

      const bwHist = [...bandwidthHistoryRef.current, latestBandwidthRef.current ?? 0].slice(-30);
      const bufHist = [...bufferHistoryRef.current, currentBuffer].slice(-30);
      bandwidthHistoryRef.current = bwHist;
      bufferHistoryRef.current = bufHist;

      const conn = getNavigatorConnection();
      const networkType = conn?.effectiveType || (navigator.onLine ? 'online' : 'offline');
      const rttMs = typeof conn?.rtt === 'number' && conn.rtt > 0 ? Math.round(conn.rtt) : null;

      let score = 100;
      if (currentBuffer < 2) score -= 25;
      else if (currentBuffer < 4.5) score -= 12;
      if (dropRatePct > 5) score -= 25;
      else if (dropRatePct > 1.5) score -= 10;
      if (totalReconnectsRef.current > 0) {
        score -= Math.min(35, totalReconnectsRef.current * 12);
      }
      if (reconnectingAttemptRef.current > 0) score -= 20;
      const stabilityScore = Math.max(5, Math.min(100, Math.round(score)));

      const routeMode: StreamTelemetrySnapshot['routeMode'] = /\.mp4(\?|$)/i.test(effectivePlaybackUrl)
        ? 'mp4'
        : useHlsProxyFallback
          ? 'proxy'
          : Hls.isSupported()
            ? 'direct'
            : 'native';

      const resString =
        video && video.videoWidth > 0 && video.videoHeight > 0
          ? `${video.videoWidth}×${video.videoHeight}`
          : activeQualityRef.current;

      const audioDesc = isMutedRef.current
        ? isAr
          ? 'مكتوم'
          : 'Muted'
        : `${Math.round(volumeRef.current * 100)}%${audioPresetRef.current !== 'normal' ? ` · ${audioPresetRef.current.toUpperCase()}` : ''}`;

      const nextSnapshot: StreamTelemetrySnapshot = {
        downloadMbps: latestBandwidthRef.current,
        bitrateKbps: latestFragBitrateKbpsRef.current,
        bandwidthHistory: bwHist,
        bufferHistory: bufHist,
        resolution: resString,
        fps: fpsVal,
        droppedFrames,
        totalFrames,
        dropRatePct,
        bufferSeconds: currentBuffer,
        latencySec,
        dataConsumedBytes: dataConsumedBytesRef.current,
        networkType,
        rttMs,
        stabilityScore,
        routeMode,
        reconnectCount: totalReconnectsRef.current,
        activeQuality: activeQualityRef.current,
        codecHint: codecHintRef.current,
        audioState: audioDesc,
        adaptationState: adaptationStateRef.current,
        networkProfile: networkProfileRef.current,
      };
      telemetryRef.current = nextSnapshot;

      if (!compactRef.current && telemetryOpenRef.current) {
        setTelemetry(nextSnapshot);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [effectivePlaybackUrl, useHlsProxyFallback, isReplayMode, isAr]);

  // مزامنة الصوت وسرعة التشغيل دون إعادة استدعاء video.play() عند تحريك شريط الصوت
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = isMuted;
    video.volume = volume;
    video.playbackRate = playbackRate;
  }, [isMuted, volume, playbackRate]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectivePlaybackUrl) return;
    if (isPlaying) {
      audioCtxRef.current?.resume().catch(() => {});
      video.play().catch(() => {
        if (!video.muted && !isInPipRef.current && document.visibilityState === 'visible') {
          video.muted = true;
          setIsMuted(true);
          if (!mutedExternalRef.current) {
            setAutoplayBlockedMuted(true);
          }
          video.play().catch(() => {});
        }
      });
    } else {
      video.pause();
    }
  }, [isPlaying, effectivePlaybackUrl]);

  const handleSeekTo = useCallback(
    (target: number) => {
      const video = videoRef.current;
      if (!video || !effectivePlaybackUrl) return;
      const minBound = seekStart;
      const maxBound = Math.max(seekStart, seekEnd);
      if (maxBound <= minBound) return;
      const clamped = Math.max(minBound, Math.min(maxBound, target));
      video.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [effectivePlaybackUrl, seekStart, seekEnd]
  );

  const handleSkip = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video || !effectivePlaybackUrl) return;
      handleSeekTo(video.currentTime + deltaSeconds);
      setTapSkipFeedback(deltaSeconds < 0 ? 'back' : 'fwd');
      scheduleUiTimeout(() => setTapSkipFeedback(null), 650);
    },
    [effectivePlaybackUrl, handleSeekTo, scheduleUiTimeout]
  );

  const handleJumpToLive = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setPlaybackRate(1);
    if (hlsRef.current && hlsRef.current.liveSyncPosition) {
      video.currentTime = hlsRef.current.liveSyncPosition;
      setCurrentTime(hlsRef.current.liveSyncPosition);
    } else if (seekEnd > seekStart) {
      const edge = Math.max(seekStart, seekEnd - 2);
      video.currentTime = edge;
      setCurrentTime(edge);
    }
    setUserPlaying(true);
  }, [seekStart, seekEnd, setUserPlaying]);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    const video = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;
    if (!container) return;

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      setShowQualityMenu(false);
      setShowToolsMenu(false);
      if (container.requestFullscreen) {
        await container.requestFullscreen().catch(() => {
          video?.webkitEnterFullscreen?.();
        });
      } else if (video?.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & {
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
      webkitSupportsPresentationMode?: (mode: string) => boolean;
    }) | null;
    if (!video || !effectivePlaybackUrl) return;

    try {
      audioCtxRef.current?.resume().catch(() => {});
      if (userIntentPlayingRef.current && video.paused) {
        await video.play().catch(() => {});
      }

      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }

      if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
        return;
      }

      if (typeof video.webkitSetPresentationMode === 'function') {
        const nextMode =
          video.webkitPresentationMode === 'picture-in-picture'
            ? 'inline'
            : 'picture-in-picture';
        if (
          !video.webkitSupportsPresentationMode ||
          video.webkitSupportsPresentationMode(nextMode)
        ) {
          video.webkitSetPresentationMode(nextMode);
          return;
        }
      }

      setSnapshotNotice(
        lang === 'ar'
          ? 'صورة داخل صورة غير مدعومة في هذا المتصفح'
          : 'Picture-in-Picture is not supported in this browser'
      );
      scheduleUiTimeout(() => setSnapshotNotice(null), 2400);
    } catch {
      setSnapshotNotice(
        lang === 'ar'
          ? 'تأكد من تشغيل البث أولاً أو تفعيل صلاحية النافذة العائمة'
          : 'Start playback first or allow Picture-in-Picture'
      );
      scheduleUiTimeout(() => setSnapshotNotice(null), 2400);
    }
  }, [effectivePlaybackUrl, lang, scheduleUiTimeout]);

  // تكامل MediaSession للتحكم من نافذة PiP وشاشة القفل وإبقاء جلسة الصوت نشطة
  useEffect(() => {
    if (compact || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const ms = navigator.mediaSession;
    const title = isReplayMode
      ? activeReplay?.title || channel.displayName
      : channel.title || channel.displayName;
    const artist = channel.characterName
      ? `${channel.displayName} · ${channel.characterName}`
      : channel.displayName;
    const album = siteConfig?.siteName || 'احداث ريسبكت';
    const artworkSrc =
      activeReplay?.thumbnailUrl || channel.thumbnailUrl || channel.avatarUrl || STAGE_BACKDROP_URL;

    if (typeof MediaMetadata !== 'undefined') {
      try {
        ms.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: [
            { src: artworkSrc, sizes: '512x512', type: 'image/jpeg' },
            { src: artworkSrc, sizes: '256x256', type: 'image/jpeg' },
          ],
        });
      } catch {
        // بعض المتصفحات ترفض بعض صيغ الصور
      }
    }

    ms.playbackState = effectivePlaybackUrl ? (isPlaying ? 'playing' : 'paused') : 'none';

    const safeHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // الإجراء غير مدعوم
      }
    };

    safeHandler('play', () => {
      setUserPlaying(true);
      audioCtxRef.current?.resume().catch(() => {});
      videoRef.current?.play().catch(() => {});
    });

    safeHandler('pause', () => {
      setUserPlaying(false);
      videoRef.current?.pause();
    });

    safeHandler('seekbackward', allowDvr ? () => handleSkip(-10) : null);
    safeHandler('seekforward', allowDvr ? () => handleSkip(10) : null);

    return () => {
      safeHandler('play', null);
      safeHandler('pause', null);
      safeHandler('seekbackward', null);
      safeHandler('seekforward', null);
    };
  }, [
    compact,
    channel.title,
    channel.displayName,
    channel.characterName,
    channel.thumbnailUrl,
    channel.avatarUrl,
    activeReplay?.title,
    activeReplay?.thumbnailUrl,
    isReplayMode,
    siteConfig?.siteName,
    effectivePlaybackUrl,
    isPlaying,
    allowDvr,
    handleSkip,
    setUserPlaying,
  ]);

  // حارس استمرارية الصوت والتشغيل داخل PiP وعند مغادرة التطبيق والعودة
  useEffect(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      webkitPresentationMode?: string;
    }) | null;
    if (!video || !effectivePlaybackUrl) return;

    const scheduleRecoveryPlay = () => {
      clearResumeRetryTimers();
      const delays = [90, 380, 1100];
      resumeRetryTimersRef.current = delays.map((delayMs) =>
        window.setTimeout(() => {
          if (!userIntentPlayingRef.current) return;
          audioCtxRef.current?.resume().catch(() => {});
          if (video.paused && !video.ended) {
            video.play().catch(() => {});
          }
        }, delayMs)
      );
    };

    const onEnterPip = () => {
      isInPipRef.current = true;
      setIsInPip(true);
      audioCtxRef.current?.resume().catch(() => {});
      if (userIntentPlayingRef.current) {
        video.play().catch(() => {});
        scheduleRecoveryPlay();
      }
    };

    const onLeavePip = () => {
      isInPipRef.current = false;
      setIsInPip(false);
      if (userIntentPlayingRef.current) {
        audioCtxRef.current?.resume().catch(() => {});
        if (video.paused && !video.ended) {
          video.play().catch(() => {});
          scheduleRecoveryPlay();
        }
      }
    };

    const onWebkitPresentation = () => {
      const pipActive = video.webkitPresentationMode === 'picture-in-picture';
      isInPipRef.current = pipActive;
      setIsInPip(pipActive);
      if (userIntentPlayingRef.current) {
        audioCtxRef.current?.resume().catch(() => {});
        if (video.paused && !video.ended) {
          video.play().catch(() => {});
          scheduleRecoveryPlay();
        }
      }
    };

    const onNativePlay = () => {
      clearResumeRetryTimers();
      userIntentPlayingRef.current = true;
      setIsPlaying(true);
      audioCtxRef.current?.resume().catch(() => {});
    };

    const onNativePause = () => {
      if (!userIntentPlayingRef.current || video.ended) {
        setIsPlaying(false);
        return;
      }

      if (isInPipRef.current || document.visibilityState === 'hidden') {
        audioCtxRef.current?.resume().catch(() => {});
        video.play().catch(() => {});
        scheduleRecoveryPlay();
      } else {
        setIsPlaying(false);
        userIntentPlayingRef.current = false;
      }
    };

    const onVisibilityOrFocus = () => {
      if (!userIntentPlayingRef.current) return;
      audioCtxRef.current?.resume().catch(() => {});

      if (document.visibilityState === 'hidden') {
        if (isInPipRef.current && video.paused && !video.ended) {
          video.play().catch(() => {});
          scheduleRecoveryPlay();
        }
        return;
      }

      if (hlsRef.current && video.paused) {
        try {
          hlsRef.current.startLoad();
        } catch {
          // تجاهل في حال عدم الحاجة
        }
      }
      if (video.paused && !video.ended) {
        video.play().catch(() => {});
        scheduleRecoveryPlay();
      }
    };

    video.addEventListener('enterpictureinpicture', onEnterPip);
    video.addEventListener('leavepictureinpicture', onLeavePip);
    video.addEventListener('webkitpresentationmodechanged', onWebkitPresentation);
    video.addEventListener('play', onNativePlay);
    video.addEventListener('pause', onNativePause);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pageshow', onVisibilityOrFocus);

    return () => {
      clearResumeRetryTimers();
      video.removeEventListener('enterpictureinpicture', onEnterPip);
      video.removeEventListener('leavepictureinpicture', onLeavePip);
      video.removeEventListener('webkitpresentationmodechanged', onWebkitPresentation);
      video.removeEventListener('play', onNativePlay);
      video.removeEventListener('pause', onNativePause);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onVisibilityOrFocus);
    };
  }, [effectivePlaybackUrl, clearResumeRetryTimers]);

  // التقاط لقطة شاشة لإطار البث الحالي كصورة PNG
  const handleSnapshotFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          if (!useHlsProxyFallback) {
            setUseHlsProxyFallback(true);
          }
          setSnapshotNotice(
            lang === 'ar' ? 'جرّب بعد تفعيل البروكسي' : 'Retrying via safe proxy...'
          );
          scheduleUiTimeout(() => setSnapshotNotice(null), 2200);
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `respect-live-${channel.slug}-${Date.now()}.png`;
        link.href = objectUrl;
        link.click();
        scheduleUiTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        setSnapshotNotice(lang === 'ar' ? 'تم حفظ لقطة الإطار' : 'Frame captured');
        scheduleUiTimeout(() => setSnapshotNotice(null), 2000);
      }, 'image/png');
    } catch {
      if (!useHlsProxyFallback) {
        setUseHlsProxyFallback(true);
      }
      setSnapshotNotice(
        lang === 'ar' ? 'جرّب بعد تفعيل البروكسي' : 'Retrying via safe proxy...'
      );
      scheduleUiTimeout(() => setSnapshotNotice(null), 2200);
    }
  }, [channel.slug, lang, useHlsProxyFallback, scheduleUiTimeout]);

  const hotkeysEnabled = siteConfig?.scriptHotkeys !== false;
  useEffect(() => {
    if (compact || !hotkeysEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (e.code === 'Space' || key === 'k') {
        e.preventDefault();
        setUserPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft' || key === 'j') {
        e.preventDefault();
        if (allowDvr) handleSkip(-10);
      } else if (e.key === 'ArrowRight' || key === 'l') {
        e.preventDefault();
        if (allowDvr) handleSkip(10);
      } else if (key === 'm') {
        e.preventDefault();
        mediaUnlocker.markUnlocked();
        setIsMuted((prev) => {
          const next = !prev;
          if (!next) {
            setAutoplayBlockedMuted(false);
            onUserUnmute?.();
          }
          return next;
        });
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (key === 'p') {
        e.preventDefault();
        togglePiP();
      } else if (key === 't' && onToggleTheater) {
        e.preventDefault();
        onToggleTheater();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compact, hotkeysEnabled, allowDvr, handleSkip, onToggleTheater, onUserUnmute, toggleFullscreen, togglePiP, setUserPlaying]);

  // معالجة اللمس والنقر بدقة مع فك أي حظر صوتي فوراً عند النقر
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!effectivePlaybackUrl) return;
    if (autoplayBlockedMuted && !mutedExternalRef.current) {
      handleOneTapUnmute(e);
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'center' | 'right' =
      relX < 0.32 ? 'left' : relX > 0.68 ? 'right' : 'center';

    const now = Date.now();
    const isDouble = now - lastTapRef.current.time < 290 && lastTapRef.current.side === side;

    if (isDouble && !compact) {
      lastTapRef.current = { time: 0, side: 'center' };
      if (side === 'left' && allowDvr) {
        handleSkip(-10);
        return;
      }
      if (side === 'right' && allowDvr) {
        handleSkip(10);
        return;
      }
      toggleFullscreen();
      return;
    }

    lastTapRef.current = { time: now, side };

    if (isFullscreen) {
      if (fsControlsVisible) {
        setFsControlsVisible(false);
        setShowQualityMenu(false);
        setShowToolsMenu(false);
      } else {
        revealFsControlsTemporarily();
      }
    } else if (!compact) {
      setUserPlaying((p) => !p);
    }
  };

  const handleSelectQuality = (opt: QualityLevelOption | 'Auto') => {
    if (opt === 'Auto') {
      setSelectedQuality('Auto');
      setIsLocked(false);
      if (hlsRef.current) {
        const asc = getSortedLevelIndicesAsc(hlsRef.current.levels);
        const cap =
          networkProfile === 'weak-saver' && asc.length > 0 ? asc[0] : -1;
        hlsRef.current.autoLevelCapping = cap;
        hlsRef.current.currentLevel = -1;
      }
      setAdaptationState(networkProfile === 'weak-saver' ? 'step-down' : 'stable');
    } else {
      setSelectedQuality(opt.label);
      setActiveQuality(opt.label);
      if (hlsRef.current) {
        hlsRef.current.currentLevel = opt.index;
      }
    }
    setShowQualityMenu(false);
  };

  const handleBestQuality = () => {
    const best = levelOptions[0];
    if (best) {
      setSelectedQuality(best.label);
      setActiveQuality(best.label);
      if (hlsRef.current) {
        hlsRef.current.currentLevel = best.index;
      }
    }
    setIsLocked(true);
    setAdaptationState('locked');
    setShowQualityMenu(false);
  };

  const toggleLock = () => {
    const next = !isLocked;
    setIsLocked(next);
    if (next) {
      if (selectedQuality === 'Auto' && levelOptions.length > 0) {
        const match = levelOptions.find((l) => l.label === activeQuality) || levelOptions[0];
        setSelectedQuality(match.label);
        if (hlsRef.current) hlsRef.current.currentLevel = match.index;
      }
      setAdaptationState('locked');
    } else {
      setSelectedQuality('Auto');
      if (hlsRef.current) {
        const asc = getSortedLevelIndicesAsc(hlsRef.current.levels);
        hlsRef.current.autoLevelCapping =
          networkProfile === 'weak-saver' && asc.length > 0 ? asc[0] : -1;
        hlsRef.current.currentLevel = -1;
      }
      setAdaptationState(networkProfile === 'weak-saver' ? 'step-down' : 'stable');
    }
  };

  const handleLoadCustomHls = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customHlsInput.trim();
    if (!trimmed.startsWith('https://')) {
      setStreamError(lang === 'ar' ? 'يجب أن يبدأ رابط البث بـ https://' : 'Stream URL must start with https://');
      return;
    }
    mediaUnlocker.markUnlocked();
    setStreamError(null);
    setProxyError(null);
    setUseHlsProxyFallback(false);
    setOverrideHlsUrl(trimmed);
    setUserPlaying(true);
  };

  const cycleSpeed = () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
  };

  const cycleSleepTimer = () => {
    const steps = [0, 15, 30, 60];
    const currentIdx = steps.findIndex((s) => sleepMinutes <= s);
    const next = steps[(currentIdx + 1) % steps.length] ?? 0;
    setSleepMinutes(next);
  };

  const adaptationLabel = useMemo(() => {
    if (isReplayMode) return activeReplay?.kind === 'clip' ? t.clipsLabel : t.vodsLabel;
    if (networkProfile === 'weak-saver') return isAr ? 'حماية الشبكة الضعيفة' : 'Weak-Net Shield';
    if (adaptationState === 'locked') return isAr ? 'مثبّتة' : 'Locked';
    if (adaptationState === 'step-down') return isAr ? 'تخفيف ذكي' : 'Stepping Down';
    if (adaptationState === 'step-up') return isAr ? 'ترقية ذكية' : 'Stepping Up';
    return isAr ? 'مستقر' : 'Stable';
  }, [adaptationState, activeReplay?.kind, isReplayMode, isAr, networkProfile, t.clipsLabel, t.vodsLabel]);

  const visualFilterClass =
    visualPreset === 'bright'
      ? 'brightness-115 contrast-105'
      : visualPreset === 'vivid'
        ? 'brightness-105 contrast-125 saturate-115'
        : visualPreset === 'night'
          ? 'brightness-90 contrast-95'
          : 'brightness-100 contrast-100';

  const customStageBg = sanitizeMediaUrl(siteConfig?.playerStageBgUrl);
  const coverImage =
    activeReplay?.thumbnailUrl ||
    customStageBg ||
    (channel.thumbnailUrl && !thumbBroken ? channel.thumbnailUrl : STAGE_BACKDROP_URL);
  const stageBgPosX = Math.min(100, Math.max(0, Number(siteConfig?.playerStagePosX ?? 50)));
  const stageBgPosY = Math.min(100, Math.max(0, Number(siteConfig?.playerStagePosY ?? 50)));
  const stageBgOpacity = Math.min(100, Math.max(10, Number(siteConfig?.playerStageOpacity ?? 35))) / 100;
  const watermarkText = (siteConfig?.siteWatermarkText || '').trim();
  const hasSeekRange = seekEnd > seekStart + 1;
  const behindLiveSec = Math.max(0, seekEnd - currentTime);
  const isBehindLive = !isReplayMode && !isVodDuration && behindLiveSec > 8;

  // قائمة التحكم المشتركة
  const renderControlsDeck = (insideFullscreen: boolean) => (
    <div
      onClick={(e) => e.stopPropagation()}
      className={
        insideFullscreen
          ? `absolute inset-x-3 bottom-3 z-30 rounded-2xl bg-black/75 rf-glass border border-white/15 px-3.5 py-2.5 space-y-2 transition-all duration-200 ${
              fsControlsVisible || !isPlaying || showQualityMenu || showToolsMenu
                ? 'opacity-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 translate-y-3 pointer-events-none'
            }`
          : 'rf-surface rounded-2xl px-3 sm:px-4 py-2.5 space-y-2'
      }
    >
      {/* شريط التقديم والتأخير الزمني DVR/VOD */}
      {!compact && allowDvr && hasSeekRange && (
        <div className="flex items-center gap-2.5 text-[11px] font-tabular" dir="ltr">
          <span className="min-w-[46px] text-center opacity-90">
            {isVodDuration || isReplayMode
              ? formatMediaTime(currentTime)
              : isBehindLive
                ? `-${formatMediaTime(behindLiveSec)}`
                : 'LIVE'}
          </span>
          <input
            type="range"
            min={seekStart}
            max={seekEnd}
            step={0.5}
            value={Math.min(seekEnd, Math.max(seekStart, currentTime))}
            onChange={(e) => handleSeekTo(parseFloat(e.target.value))}
            aria-label="Seek timeline"
            className="rf-range flex-1 accent-[#8C00FF] cursor-pointer h-1.5 bg-[#7A00FF]/25 rounded-full"
          />
          <span className="min-w-[46px] text-center opacity-70">
            {isVodDuration || isReplayMode
              ? formatMediaTime(seekEnd)
              : formatMediaTime(seekEnd - seekStart)}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              mediaUnlocker.primeVideoElementSync(videoRef.current, volumeRef.current, isMuted);
              setUserPlaying((p) => !p);
            }}
            className={`min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
              insideFullscreen
                ? 'bg-white/12 hover:bg-white/22 text-white'
                : 'rf-btn-primary'
            }`}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <PauseIcon className="w-5 h-5" /> : <PlayIcon className="w-5 h-5" />}
          </button>

          {!compact && allowDvr && (
            <>
              <button
                type="button"
                onClick={() => handleSkip(-10)}
                title={t.rewind10}
                className={`min-h-[42px] sm:min-h-[36px] px-2.5 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
                  insideFullscreen
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                -10s
              </button>
              <button
                type="button"
                onClick={() => handleSkip(10)}
                title={t.forward10}
                className={`min-h-[42px] sm:min-h-[36px] px-2.5 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
                  insideFullscreen
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                +10s
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              mediaUnlocker.markUnlocked();
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (!nextMuted) {
                setAutoplayBlockedMuted(false);
                onUserUnmute?.();
              }
            }}
            className={`min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
              insideFullscreen
                ? 'bg-white/10 hover:bg-white/20 text-white'
                : 'rf-surface-soft hover:border-purple-400/50'
            }`}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <MuteIcon className="w-5 h-5 text-amber-400" /> : <VolumeIcon className="w-5 h-5" />}
          </button>

          {!compact && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                mediaUnlocker.markUnlocked();
                const val = parseFloat(e.target.value);
                setVolume(val);
                if (val > 0 && isMuted) {
                  setIsMuted(false);
                  setAutoplayBlockedMuted(false);
                  onUserUnmute?.();
                }
              }}
              aria-label="Volume"
              className="rf-range w-16 sm:w-20 accent-[#8C00FF] cursor-pointer hidden sm:block bg-[#7A00FF]/25 rounded-full"
            />
          )}

          {!compact && allowDvr && isBehindLive && (
            <button
              type="button"
              onClick={handleJumpToLive}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0"
            >
              {t.jumpToLive}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 relative">
          {!compact && allowSpeed && (
            <button
              type="button"
              onClick={cycleSpeed}
              title={t.speedLabel}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
                insideFullscreen
                  ? 'bg-white/10 hover:bg-white/20 text-white'
                  : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              {playbackRate}x
            </button>
          )}

          {!compact && allowSnapshot && (
            <button
              type="button"
              onClick={handleSnapshotFrame}
              title={t.snapshotFrame}
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
                insideFullscreen
                  ? 'bg-white/10 hover:bg-white/20 text-white'
                  : 'rf-surface-soft hover:border-purple-400/50'
              }`}
              aria-label={t.snapshotFrame}
            >
              <CameraIcon className="w-4 h-4" />
            </button>
          )}

          {!compact && allowCaptionsPolicy && (
            <button
              type="button"
              onClick={handleToggleCaptions}
              title={effectiveCaptions ? `${t.captionsLabel}: ON` : `${t.captionsLabel}: OFF`}
              aria-label={t.captionsLabel}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                effectiveCaptions
                  ? 'rf-btn-primary'
                  : insideFullscreen
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              <CaptionsIcon className="w-4 h-4" />
              <span className="hidden md:inline">{effectiveCaptions ? 'CC ON' : 'CC OFF'}</span>
            </button>
          )}

          {!compact && onSaveBookmark && (
            <button
              type="button"
              onClick={() => {
                onSaveBookmark(currentTime, effectivePlaybackUrl);
                setBookmarkSavedFlash(true);
                scheduleUiTimeout(() => setBookmarkSavedFlash(false), 1200);
              }}
              title={t.saveMoment}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                bookmarkSavedFlash
                  ? 'bg-emerald-500 text-slate-950'
                  : insideFullscreen
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              <SparkIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t.saveMoment}</span>
            </button>
          )}

          {!compact && (allowAudioBoost || allowSleep) && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu((s) => !s);
                  setShowQualityMenu(false);
                }}
                className={`min-w-[36px] min-h-[36px] px-2 rounded-xl flex items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                  audioPreset !== 'normal' || visualPreset !== 'standard' || sleepMinutes > 0
                    ? 'rf-btn-primary'
                    : insideFullscreen
                      ? 'bg-white/10 hover:bg-white/20 text-white'
                      : 'rf-surface-soft hover:border-purple-400/50'
                }`}
                aria-label="Studio Audio & Video Tools"
              >
                <SlidersIcon className="w-4 h-4" />
              </button>

              {showToolsMenu && (
                <div className="absolute bottom-11 end-0 w-64 rounded-2xl bg-[#1A191E]/95 rf-glass border border-[#C9A8FF]/25 p-3 shadow-2xl space-y-3 z-40 text-xs text-white">
                  {allowAudioBoost && (
                    <div className="space-y-1.5">
                      <div className="font-bold text-purple-200 flex items-center gap-1.5">
                        <ZapIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span>{t.audioBoost}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['normal', isAr ? 'عادي' : 'Normal'],
                            ['voice', isAr ? 'صوت واضح' : 'Voice'],
                            ['bass', 'Bass'],
                            ['boost150', '150%'],
                            ['boost200', '200%'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => applyAudioBoostPreset(id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                              audioPreset === id
                                ? 'bg-[#7A00FF] text-white'
                                : 'bg-white/10 hover:bg-white/20 text-purple-100'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <div className="font-bold text-purple-200">{t.videoFilters}</div>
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
                          onClick={() => setVisualPreset(id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                            visualPreset === id
                              ? 'bg-[#7A00FF] text-white'
                              : 'bg-white/10 hover:bg-white/20 text-purple-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {allowSleep && (
                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <span className="font-bold text-purple-200">{t.sleepTimer}</span>
                      <button
                        type="button"
                        onClick={cycleSleepTimer}
                        className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-tabular font-bold"
                      >
                        {sleepMinutes > 0 ? `${sleepMinutes}m` : isAr ? 'إيقاف' : 'Off'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {!compact && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowQualityMenu((v) => !v);
                  setShowToolsMenu(false);
                }}
                className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
                  insideFullscreen
                    ? 'bg-white/12 hover:bg-white/22 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                {selectedQuality === 'Auto' ? `Auto · ${activeQuality}` : selectedQuality}
              </button>

              {showQualityMenu && (
                <div className="absolute bottom-11 end-0 w-56 rounded-2xl bg-[#1A191E]/95 rf-glass border border-[#C9A8FF]/25 p-2 shadow-2xl space-y-1 z-40 text-xs text-white">
                  <button
                    type="button"
                    onClick={handleBestQuality}
                    className="w-full text-start px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 font-bold"
                  >
                    ★ {t.bestQuality}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectQuality('Auto')}
                    className={`w-full text-start px-3 py-1.5 rounded-xl transition-colors ${
                      selectedQuality === 'Auto' ? 'bg-[#7A00FF] text-white' : 'hover:bg-white/10'
                    }`}
                  >
                    {t.qualityAuto}
                  </button>
                  {levelOptions.map((lvl) => (
                    <button
                      key={lvl.index}
                      type="button"
                      onClick={() => handleSelectQuality(lvl)}
                      className={`w-full text-start px-3 py-1.5 rounded-xl font-tabular transition-colors ${
                        selectedQuality === lvl.label ? 'bg-[#7A00FF] text-white' : 'hover:bg-white/10'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                  <div className="pt-1 mt-1 border-t border-white/10 flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] text-purple-200">{t.lockQuality}</span>
                    <button
                      type="button"
                      onClick={toggleLock}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 ${
                        isLocked ? 'bg-amber-500 text-black' : 'bg-white/10 text-white'
                      }`}
                    >
                      <LockIcon className="w-3 h-3" />
                      <span>{isLocked ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {!compact && (
            <button
              type="button"
              onClick={() => setAspectMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-semibold hidden sm:inline-flex items-center transition-colors whitespace-nowrap shrink-0 ${
                insideFullscreen
                  ? 'bg-white/10 hover:bg-white/20 text-white'
                  : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              {aspectMode === 'cover' ? t.aspectFill : t.aspectFit}
            </button>
          )}

          {!compact && (
            <button
              type="button"
              onClick={togglePiP}
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
                isInPip
                  ? 'rf-btn-primary'
                  : insideFullscreen
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'rf-surface-soft hover:border-purple-400/50'
              }`}
              aria-label="Picture in Picture"
              title={isAr ? 'صورة داخل صورة (استمرار الصوت)' : 'Picture in Picture'}
            >
              <PipIcon className="w-4 h-4" />
            </button>
          )}

          {!compact && onToggleTheater && !insideFullscreen && (
            <button
              type="button"
              onClick={onToggleTheater}
              className={`min-w-[36px] min-h-[36px] hidden sm:flex items-center justify-center rounded-xl transition-colors ${
                isTheater ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/50'
              }`}
              aria-label={isTheater ? t.exitTheaterMode : t.theaterMode}
            >
              <TheaterIcon className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
              insideFullscreen
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'rf-surface-soft hover:border-purple-400/50'
            }`}
            aria-label="Fullscreen"
          >
            <FullscreenIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-2.5">
      {/* شريط معلومات البث الفوري + زر لوحة فحص الشبكة */}
      {!compact && !isFullscreen && (
        <div className="rf-surface rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-bold">
              {isReplayMode ? (
                <ClockIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : isChannelLive ? (
                <span className="rs-eq-bars shrink-0" aria-hidden="true">
                  <span className="rs-eq-bar" />
                  <span className="rs-eq-bar" />
                  <span className="rs-eq-bar" />
                </span>
              ) : (
                <ClockIcon className="w-3.5 h-3.5 text-purple-400/70 shrink-0" />
              )}
              <span>
                {isReplayMode
                  ? activeReplay?.kind === 'clip'
                    ? t.clipsLabel
                    : t.vodsLabel
                  : isChannelLive
                    ? t.liveBadge
                    : t.offlineBadge}
              </span>
            </span>

            {!isReplayMode && showViewers && (
              <span className="inline-flex items-center gap-1.5 font-bold font-tabular text-purple-900 dark:text-purple-100">
                <EyeIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
                <span>{liveViewers.toLocaleString()}</span>
                <span className="font-normal opacity-75">{t.viewers}</span>
                {channel.viewerDelta1h !== 0 && (
                  <span
                    className={`font-tabular text-[11px] ${
                      channel.viewerDelta1h > 0 ? 'text-emerald-500' : 'text-rose-400'
                    }`}
                  >
                    {channel.viewerDelta1h > 0 ? `+${channel.viewerDelta1h}` : channel.viewerDelta1h}
                  </span>
                )}
              </span>
            )}

            {!isReplayMode && isChannelLive && (
              <span className="inline-flex items-center gap-1 font-tabular text-purple-800/80 dark:text-purple-200/80">
                <ClockIcon className="w-3.5 h-3.5 opacity-75" />
                <span>{uptimeText}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-purple-800/85 dark:text-purple-200/85">
            {showTelemetry && effectivePlaybackUrl && (
              <button
                type="button"
                onClick={() => {
                  setTelemetryOpen((o) => {
                    const next = !o;
                    if (next) setTelemetry(telemetryRef.current);
                    return next;
                  });
                }}
                className={`min-h-[38px] px-3 py-1 rounded-xl font-bold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  telemetryOpen
                    ? 'rf-btn-primary'
                    : 'rf-surface-soft hover:border-purple-400/50'
                }`}
              >
                <SignalIcon className="w-3.5 h-3.5" />
                <span className="font-tabular">{activeQuality}</span>
                {telemetryOpen && (
                  <>
                    <span className="hidden sm:inline opacity-80 font-tabular">
                      · {telemetry.stabilityScore}%
                    </span>
                    {telemetry.fps !== null && (
                      <span className="hidden md:inline opacity-80 font-tabular">
                        · {telemetry.fps}fps
                      </span>
                    )}
                  </>
                )}
              </button>
            )}

            {isReplayMode && onExitReplay ? (
              <button
                type="button"
                onClick={onExitReplay}
                className="px-3 py-1 rounded-xl rf-btn-primary text-[11px] font-bold whitespace-nowrap"
              >
                {t.backToLive}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => refreshChannelStatus(true)}
                disabled={refreshing}
                className="px-2.5 py-1 rounded-xl rf-surface-soft hover:border-purple-400/50 font-semibold flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
              >
                <RefreshIcon className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{t.refreshStream}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* مسرح الفيديو النظيف */}
      <div
        ref={containerRef}
        onMouseMove={() => {
          if (isFullscreen && effectivePlaybackUrl) revealFsControlsTemporarily();
        }}
        onClick={handleStageTap}
        className={`relative w-full aspect-video overflow-hidden bg-black group select-none ${
          isFullscreen
            ? 'rounded-none border-0'
            : 'rounded-3xl border border-[#C9A8FF]/20 shadow-2xl bg-[#0D0D0F]'
        }`}
      >
        <video
          ref={videoRef}
          crossOrigin={
            useHlsProxyFallback ||
            isDirectCorsReadyUrl(effectivePlaybackUrl) ||
            effectivePlaybackUrl?.includes('.playback.live-video.net')
              ? 'anonymous'
              : undefined
          }
          preload="auto"
          playsInline
          autoPlay
          muted={isMuted}
          onContextMenu={(e) => {
            if (siteConfig?.scriptRightClickGuard) {
              e.preventDefault();
            }
          }}
          disableRemotePlayback={false}
          {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
          className={`w-full h-full bg-black block transition-[filter] duration-200 ${visualFilterClass} ${
            aspectMode === 'cover' ? 'object-cover' : 'object-contain'
          }`}
        />

        {watermarkText && !compact && effectivePlaybackUrl && (
          <div className="absolute top-3 end-3 z-10 pointer-events-none px-2.5 py-1 rounded-lg bg-black/45 border border-white/10 text-[10px] font-bold text-white/75 tracking-wide">
            {watermarkText}
          </div>
        )}

        {/* زر ذكي لفك الكتم بضغطة واحدة فقط إذا حظر المتصفح صوت التشغيل عند فتح الرابط مباشرة */}
        {autoplayBlockedMuted && effectivePlaybackUrl && !mutedExternal && (
          <button
            type="button"
            onClick={handleOneTapUnmute}
            className="absolute top-4 start-1/2 -translate-x-1/2 z-30 min-h-[42px] px-4 py-2 rounded-2xl rf-btn-primary text-xs font-extrabold flex items-center gap-2 shadow-2xl rs-pulse-glow rf-enter"
          >
            <VolumeIcon className="w-4 h-4" />
            <span>{isAr ? 'اضغط لتفعيل الصوت الكامل' : 'Tap to Unmute Full Audio'}</span>
          </button>
        )}

        {/* وميض تقديم/ترجيع بالنقر المزدوج */}
        {tapSkipFeedback && (
          <div
            className={`absolute top-1/2 -translate-y-1/2 z-30 pointer-events-none px-4 py-2 rounded-2xl bg-black/75 rf-glass text-white font-tabular text-sm font-bold ${
              tapSkipFeedback === 'back' ? 'left-6' : 'right-6'
            }`}
          >
            {tapSkipFeedback === 'back' ? '« -10s' : '+10s »'}
          </div>
        )}

        {/* إشعار التقاط اللقطة */}
        {snapshotNotice && (
          <div className="absolute top-4 start-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold shadow-lg">
            {snapshotNotice}
          </div>
        )}

        {/* تنبيه انقطاع الشبكة مع استئناف تلقائي عند العودة */}
        {isBrowserOffline && effectivePlaybackUrl && (
          <div className="absolute top-3 start-3 z-20 px-3 py-1.5 rounded-xl bg-amber-500/90 text-slate-950 text-[11px] font-bold flex items-center gap-2 pointer-events-none shadow-lg">
            <SignalIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isAr
                ? 'انقطع اتصال الإنترنت — سيُستأنف البث تلقائياً فور عودة الشبكة'
                : 'Internet offline — playback will resume automatically'}
            </span>
          </div>
        )}

        {/* شريط التوصيل العائم غير الحاجز للرؤية عند استعادة البث للشبكات الضعيفة */}
        {hasRenderedFrame &&
          !isBrowserOffline &&
          (loadingStream || reconnectingAttempt > 0) &&
          effectivePlaybackUrl &&
          !streamError && (
            <div className="absolute top-3 start-3 z-20 px-3 py-1.5 rounded-xl bg-black/75 rf-glass border border-[#C9A8FF]/30 text-white text-[11px] font-bold flex items-center gap-2 pointer-events-none">
              <span className="w-3 h-3 rounded-full border-2 border-[#8C00FF] border-t-transparent animate-spin" />
              <span>
                {reconnectingAttempt > 0
                  ? isAr
                    ? `استعادة تلقائية (${reconnectingAttempt}/${maxReconnects})...`
                    : `Auto-reconnecting (${reconnectingAttempt}/${maxReconnects})...`
                  : isAr
                    ? 'تخزين ذكي للشبكة...'
                    : 'Smart network buffer...'}
              </span>
            </div>
          )}

        {/* واجهة التحميل الأولي أو عدم اتصال القناة */}
        {!effectivePlaybackUrl && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 flex flex-col items-center justify-center p-4 sm:p-6 text-center bg-[#0D0D0F]"
          >
            <img
              src={coverImage}
              alt={channel.displayName}
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => setThumbBroken(true)}
              style={{
                objectPosition: `${stageBgPosX}% ${stageBgPosY}%`,
                opacity: stageBgOpacity,
              }}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none grayscale-[55%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0F] via-[#170746]/80 to-[#0D0D0F]/65" />

            <div className="relative z-10 max-w-md w-full space-y-3.5 text-white">
              <div className="text-lg sm:text-xl font-display-rf font-extrabold text-white drop-shadow">
                {refreshing || (isChannelLive && !proxyError)
                  ? isAr
                    ? 'جاري الاتصال بالبث المباشر...'
                    : 'Connecting to live stream...'
                  : isChannelLive
                    ? isAr
                      ? 'تعذر فتح تدفق البث حالياً'
                      : 'Stream temporarily unavailable'
                    : isAr
                      ? 'القناة غير متصلة الآن'
                      : 'Channel Offline'}
              </div>
              <p className="text-xs sm:text-sm text-purple-100/85 leading-relaxed">
                {refreshing || (isChannelLive && !proxyError)
                  ? isAr
                    ? `يتم الآن تحضير بث ${channel.displayName} للتشغيل الفوري...`
                    : `Preparing ${channel.displayName} live stream...`
                  : proxyError ||
                    (isAr
                      ? `${channel.displayName} لا يبث حالياً. يمكنك تحديث الحالة، أو مشاهدة اللقطات والبثوث المسجلة بالأسفل.`
                      : `${channel.displayName} is not live right now. Refresh or watch recorded clips and broadcasts below.`)}
              </p>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => refreshChannelStatus(true)}
                  disabled={refreshing}
                  className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2 disabled:opacity-60"
                >
                  <RefreshIcon className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{t.refreshStream}</span>
                </button>
              </div>

              {!compact && (
                <form onSubmit={handleLoadCustomHls} className="pt-3 border-t border-purple-300/20 flex gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={customHlsInput}
                    onChange={(e) => setCustomHlsInput(e.target.value)}
                    placeholder={t.testCustomHlsPlaceholder}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0D0D0F]/85 border border-[#C9A8FF]/25 text-xs text-white placeholder:text-[#A9A3C2]/60 focus:outline-none focus:border-[#8C00FF]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-[#7A00FF]/35 hover:bg-[#7A00FF]/55 border border-[#C9A8FF]/30 text-xs font-bold whitespace-nowrap transition-colors"
                  >
                    {t.loadCustomHls}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* خطأ تدفق HLS */}
        {streamError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-20 bg-[#0D0D0F]/92 rf-glass flex flex-col items-center justify-center gap-3 p-5 text-center text-white"
          >
            <p className="text-xs sm:text-sm text-rose-200 max-w-md">{streamError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  reconnectCountRef.current = 0;
                  setStreamError(null);
                  setProxyError(null);
                  setNetworkProfile('weak-saver');
                  if (isReplayMode && activeReplay) {
                    setUseHlsProxyFallback((p) => !p);
                    setReloadNonce((n) => n + 1);
                  } else {
                    setUseHlsProxyFallback((p) => !p);
                    setOverrideHlsUrl(null);
                    refreshChannelStatus(true);
                  }
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold"
              >
                {t.refreshStream}
              </button>
              {isReplayMode && onExitReplay && (
                <button
                  type="button"
                  onClick={onExitReplay}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-purple-500/25 hover:bg-purple-500/40 text-xs font-bold transition-colors"
                >
                  {t.backToLive}
                </button>
              )}
            </div>
          </div>
        )}

        {/* مؤشر التحميل الأولي قبل ظهور أول إطار */}
        {!hasRenderedFrame && (loadingStream || reconnectingAttempt > 0) && effectivePlaybackUrl && !streamError && (
          <div className="absolute inset-0 z-20 bg-[#0D0D0F]/80 rf-glass flex flex-col items-center justify-center gap-3 text-white p-6 pointer-events-none">
            <div className="w-10 h-10 rounded-full border-2 border-[#8C00FF] border-t-transparent animate-spin" />
            <p className="text-xs font-medium text-[#C9A8FF] text-center">
              {reconnectingAttempt > 0
                ? isAr
                  ? `جاري استعادة البث (${reconnectingAttempt}/${maxReconnects})...`
                  : `Reconnecting stream (${reconnectingAttempt}/${maxReconnects})...`
                : t.prebuffering}
            </p>
            <div className="w-48 space-y-1.5 animate-pulse">
              <div className="h-1.5 rounded-full bg-[#C9A8FF]/25" />
              <div className="h-1.5 w-32 mx-auto rounded-full bg-[#C9A8FF]/15" />
            </div>
          </div>
        )}

        {(effectivePlaybackUrl && (isFullscreen || compact)) && renderControlsDeck(true)}
      </div>

      {/* شريط التحكم الدائم */}
      {effectivePlaybackUrl && !isFullscreen && !compact && renderControlsDeck(false)}

      {/* شريط الملخص اللحظي السريع أسفل المشغّل */}
      {!compact && !isFullscreen && showTelemetry && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-purple-800/80 dark:text-[#A9A3C2]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <SignalIcon className="w-3.5 h-3.5 text-[#7A00FF] dark:text-[#C9A8FF]" />
              <span>
                {t.adaptationIndicator}: {adaptationLabel}
              </span>
            </span>
            {effectivePlaybackUrl && (
              <>
                <span className="font-tabular opacity-85">
                  {t.bufferHealth}: {bufferSeconds}s
                </span>
                {bandwidthMbps !== null && (
                  <span className="font-tabular opacity-85" dir="ltr">
                    {bandwidthMbps} Mbps
                  </span>
                )}
              </>
            )}
            {audioPreset !== 'normal' && (
              <span className="font-bold text-amber-500">EQ: {audioPreset.toUpperCase()}</span>
            )}
            {sleepMinutes > 0 && (
              <span className="font-tabular font-bold text-purple-600 dark:text-purple-300">
                ⏱ {sleepMinutes}m
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {effectivePlaybackUrl && (
              <button
                type="button"
                onClick={() =>
                  setNetworkProfile((p) => (p === 'weak-saver' ? 'auto' : 'weak-saver'))
                }
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  networkProfile === 'weak-saver' || isConnectionWeak
                    ? 'bg-amber-500/20 text-amber-500 dark:text-amber-300'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                {networkProfile === 'weak-saver'
                  ? isAr
                    ? 'وضع الشبكة الضعيفة: ON'
                    : 'Weak-Net Mode: ON'
                  : isAr
                    ? 'حماية الشبكة الضعيفة'
                    : 'Weak-Net Saver'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSmartContinuity((v) => !v)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                smartContinuity
                  ? 'bg-[#7A00FF]/18 text-[#7A00FF] dark:text-[#C9A8FF]'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {t.smartContinuity}: {smartContinuity ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      )}

      {/* لوحة الفحص والتليميتري العميقة القابلة للفتح */}
      {!compact && !isFullscreen && showTelemetry && telemetryOpen && effectivePlaybackUrl && (
        <PlayerTelemetryPanel
          telemetry={telemetry}
          lang={lang}
          useProxy={useHlsProxyFallback}
          onChangeNetworkProfile={(profile) => setNetworkProfile(profile)}
          onToggleProxyRoute={() => setUseHlsProxyFallback((v) => !v)}
          onReconnect={() => {
            reconnectCountRef.current = 0;
            setStreamError(null);
            setProxyError(null);
            if (isReplayMode) {
              setReloadNonce((n) => n + 1);
            } else {
              refreshChannelStatus(true);
            }
          }}
          onClose={() => setTelemetryOpen(false)}
        />
      )}
    </div>
  );
};

export const SmartPlayer = React.memo(SmartPlayerInner);
