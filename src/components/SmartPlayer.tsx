import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { fetchKickChannel, fetchKickLiveDvr, KickLiveDvrInfo } from '../lib/kickApi';
import { mediaUnlocker } from '../lib/mediaUnlocker';
import {
  AdaptiveBandwidthEstimator,
  DecoderHealthMonitor,
  NetworkProfile,
  PredictiveAbrController,
  RouteCircuitBreaker,
  computeAccurateBufferAhead,
  computeBufferGuardPlaybackRate,
  computeResilienceScore,
  detectDeviceProfile,
  isDirectCorsReadyHost,
  parseJwtExpiryMs,
} from '../lib/streamResilienceEngine';
import { createResilientHlsLoaderClass } from '../lib/resilientHlsLoader';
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
import { PlayerHudOverlay, PlayerHudQualityOption } from './PlayerHudOverlay';
import {
  RefreshIcon,
  RespectHexBadge,
  RespectSkylineBackdrop,
  RespectStackedWordmark,
  SignalIcon,
  VolumeIcon,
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
  isAdmin?: boolean;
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
  liveChannels?: KickStreamItem[];
  onSwitchChannel?: (ch: KickStreamItem) => void;
  overlayChatEnabled?: boolean;
  overlayChatOpen?: boolean;
  onToggleOverlayChat?: () => void;
  overlayChatSlot?: React.ReactNode;
}

interface QualityLevelOption {
  index: number;
  label: string;
  bitrate?: number;
}

type VideoVisualPreset = 'standard' | 'bright' | 'vivid' | 'night';
type AudioEqPreset = 'normal' | 'voice' | 'bass' | 'boost150' | 'boost200';

interface NavigatorConnectionLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getNavigatorConnection(): NavigatorConnectionLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike & { type?: string };
    mozConnection?: NavigatorConnectionLike & { type?: string };
    webkitConnection?: NavigatorConnectionLike & { type?: string };
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

const VOD_POS_KEY = 'rf_vod_pos_v1';
const NET_QUALITY_KEY = 'rf_net_quality_v1';
const LAST_CHANNEL_KEY = 'rf_last_channel_v1';
const PLAYER_USAGE_KEY = 'rf_player_usage_v1';
const PLAYER_USER_PREFS_KEY = 'rf_player_user_prefs_v1';

interface PlayerUserPrefs {
  networkProfile?: NetworkProfile;
  smartContinuity?: boolean;
  playbackRate?: number;
  aspectMode?: 'contain' | 'cover';
  visualPreset?: VideoVisualPreset;
  audioPreset?: AudioEqPreset;
}

function readPlayerUserPrefs(): PlayerUserPrefs {
  try {
    const raw = localStorage.getItem(PLAYER_USER_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PlayerUserPrefs>;
    const out: PlayerUserPrefs = {};
    if (
      parsed.networkProfile === 'auto' ||
      parsed.networkProfile === 'survivor' ||
      parsed.networkProfile === 'weak-saver' ||
      parsed.networkProfile === 'low-latency'
    ) {
      out.networkProfile = parsed.networkProfile;
    }
    if (typeof parsed.smartContinuity === 'boolean') {
      out.smartContinuity = parsed.smartContinuity;
    }
    if (typeof parsed.playbackRate === 'number' && parsed.playbackRate >= 0.5 && parsed.playbackRate <= 2) {
      out.playbackRate = parsed.playbackRate;
    }
    if (parsed.aspectMode === 'contain' || parsed.aspectMode === 'cover') {
      out.aspectMode = parsed.aspectMode;
    }
    if (
      parsed.visualPreset === 'standard' ||
      parsed.visualPreset === 'bright' ||
      parsed.visualPreset === 'vivid' ||
      parsed.visualPreset === 'night'
    ) {
      out.visualPreset = parsed.visualPreset;
    }
    if (
      parsed.audioPreset === 'normal' ||
      parsed.audioPreset === 'voice' ||
      parsed.audioPreset === 'bass' ||
      parsed.audioPreset === 'boost150' ||
      parsed.audioPreset === 'boost200'
    ) {
      out.audioPreset = parsed.audioPreset;
    }
    return out;
  } catch {
    return {};
  }
}

function writePlayerUserPrefsPatch(patch: Partial<PlayerUserPrefs>) {
  try {
    const next: PlayerUserPrefs = { ...readPlayerUserPrefs(), ...patch };
    (Object.keys(next) as Array<keyof PlayerUserPrefs>).forEach((k) => {
      if (next[k] === undefined) delete next[k];
    });
    if (Object.keys(next).length === 0) {
      localStorage.removeItem(PLAYER_USER_PREFS_KEY);
    } else {
      localStorage.setItem(PLAYER_USER_PREFS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
}

function clearPlayerUserPrefs() {
  try {
    localStorage.removeItem(PLAYER_USER_PREFS_KEY);
    localStorage.removeItem(NET_QUALITY_KEY);
  } catch {
    // ignore
  }
}

function detectNetworkBucket(): 'wifi' | 'cellular' {
  const conn = getNavigatorConnection() as (NavigatorConnectionLike & { type?: string }) | null;
  const rawType = String(conn?.type || '').toLowerCase();
  if (rawType === 'cellular' || rawType === 'wimax') return 'cellular';
  if (rawType === 'wifi' || rawType === 'ethernet') return 'wifi';
  const eff = String(conn?.effectiveType || '').toLowerCase();
  if (eff === '2g' || eff === 'slow-2g' || eff === '3g') return 'cellular';
  return 'wifi';
}

function readNetPreferredQuality(): string | null {
  try {
    const raw = localStorage.getItem(NET_QUALITY_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const val = map[detectNetworkBucket()];
    return typeof val === 'string' && val.trim() ? val : null;
  } catch {
    return null;
  }
}

function writeNetPreferredQuality(quality: string) {
  try {
    const raw = localStorage.getItem(NET_QUALITY_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (quality === 'Auto') {
      delete map[detectNetworkBucket()];
    } else {
      map[detectNetworkBucket()] = quality;
    }
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(NET_QUALITY_KEY);
    } else {
      localStorage.setItem(NET_QUALITY_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function readVodSavedPos(key: string): number {
  if (!key) return 0;
  try {
    const raw = localStorage.getItem(VOD_POS_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, { t: number; ts: number }>;
    const entry = map[key];
    return entry && Number.isFinite(entry.t) && entry.t > 15 ? entry.t : 0;
  } catch {
    return 0;
  }
}

function writeVodSavedPos(key: string, timeSec: number) {
  if (!key) return;
  try {
    const raw = localStorage.getItem(VOD_POS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, { t: number; ts: number }>) : {};
    if (timeSec <= 0) {
      delete map[key];
    } else {
      map[key] = { t: Math.round(timeSec), ts: Date.now() };
      const keys = Object.keys(map);
      if (keys.length > 40) {
        keys.sort((a, b) => (map[a]?.ts || 0) - (map[b]?.ts || 0));
        for (const oldKey of keys.slice(0, keys.length - 40)) delete map[oldKey];
      }
    }
    localStorage.setItem(VOD_POS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

let lastUsageSyncMs = 0;
function incrementPlayerUsage(mode: 'live' | 'dvr' | 'vod') {
  try {
    const raw = localStorage.getItem(PLAYER_USAGE_KEY);
    const data = raw
      ? (JSON.parse(raw) as { liveMin?: number; dvrMin?: number; vodMin?: number })
      : {};
    const next = {
      liveMin: Number(data.liveMin || 0) + (mode === 'live' ? 1 : 0),
      dvrMin: Number(data.dvrMin || 0) + (mode === 'dvr' ? 1 : 0),
      vodMin: Number(data.vodMin || 0) + (mode === 'vod' ? 1 : 0),
    };
    localStorage.setItem(PLAYER_USAGE_KEY, JSON.stringify(next));
    // Sync to server for signed-in users (throttled every 5 minutes)
    if (Date.now() - lastUsageSyncMs >= 5 * 60 * 1000) {
      lastUsageSyncMs = Date.now();
      import('../lib/firebase')
        .then(async ({ auth }) => {
          const user = auth.currentUser;
          if (!user) return;
          const token = await user.getIdToken();
          await fetch('/api/user/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              usage: {
                liveSec: next.liveMin * 60,
                vodSec: next.vodMin * 60,
                clipSec: next.dvrMin * 60,
                sessions: next.liveMin + next.vodMin + next.dvrMin,
              },
            }),
          });
        })
        .catch(() => {});
    }
  } catch {
    // ignore
  }
}

type HlsLevelLike = {
  bitrate?: number;
  height?: number;
  frameRate?: number;
  videoCodec?: string;
  audioCodec?: string;
};

function isVideoCapableLevel(lvl: HlsLevelLike): boolean {
  if (typeof lvl.height === 'number' && lvl.height > 0) return true;
  if (typeof lvl.videoCodec === 'string' && lvl.videoCodec.trim().length > 0) return true;
  return false;
}

function toLevelInfoList(levels: HlsLevelLike[]) {
  const hasAnyVideo = levels.some(isVideoCapableLevel);
  return levels
    .map((lvl, index) => ({
      index,
      bitrate: lvl.bitrate || 0,
      height: lvl.height || 0,
      frameRate: lvl.frameRate,
      hasVideo: isVideoCapableLevel(lvl),
    }))
    .filter((lvl) => (hasAnyVideo ? lvl.hasVideo : true))
    .map(({ index, bitrate, height, frameRate }) => ({
      index,
      bitrate,
      height,
      frameRate,
    }));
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
  isAdmin = false,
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
  liveChannels,
  onSwitchChannel,
  overlayChatEnabled = false,
  overlayChatOpen = false,
  onToggleOverlayChat,
  overlayChatSlot,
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

  // Full-broadcast Live DVR (allows rewinding 1+ hour or all the way to 00:00 of the active live stream)
  const [liveDvrInfo, setLiveDvrInfo] = useState<KickLiveDvrInfo | null>(null);
  const [isDvrMode, setIsDvrMode] = useState(false);
  const [dvrLoading, setDvrLoading] = useState(false);
  const [dvrTick, setDvrTick] = useState(0);
  const pendingDvrSeekSecRef = useRef<number | null>(null);
  const isDvrModeRef = useRef(false);
  isDvrModeRef.current = isDvrMode;

  const [isPlaying, setIsPlaying] = useState(true);
  const userIntentPlayingRef = useRef(true);
  const isInPipRef = useRef(false);
  const manualPipRef = useRef(false);
  const pipPendingRef = useRef(false);
  const hidePauseTimerRef = useRef<number | null>(null);
  const hlsStoppedOnHideRef = useRef(false);
  const resumeRetryTimersRef = useRef<number[]>([]);
  const zeroVideoSecondsRef = useRef<number>(0);
  const zeroVideoRecoveryCountRef = useRef<number>(0);
  const [disableWorkerFallback, setDisableWorkerFallback] = useState(false);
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

  const savedUserPrefsRef = useRef<PlayerUserPrefs | null>(null);
  if (savedUserPrefsRef.current === null) {
    savedUserPrefsRef.current = readPlayerUserPrefs();
  }
  const initialUserPrefs = savedUserPrefsRef.current;

  const [playbackRate, setPlaybackRate] = useState<number>(
    () => initialUserPrefs.playbackRate ?? 1
  );
  const [aspectMode, setAspectMode] = useState<'contain' | 'cover'>(
    () => initialUserPrefs.aspectMode || siteConfig?.playerDefaultAspect || 'contain'
  );
  const [visualPreset, setVisualPreset] = useState<VideoVisualPreset>(
    () => initialUserPrefs.visualPreset || 'standard'
  );
  const [audioPreset, setAudioPreset] = useState<AudioEqPreset>(
    () => initialUserPrefs.audioPreset || 'normal'
  );
  const [networkProfile, setNetworkProfile] = useState<NetworkProfile>(
    () => initialUserPrefs.networkProfile || 'auto'
  );
  const [selectedQuality, setSelectedQuality] = useState(
    () => readNetPreferredQuality() || defaultQuality || siteConfig?.playerDefaultQuality || 'Auto'
  );
  const [activeQuality, setActiveQuality] = useState('Auto');
  const [isLocked, setIsLocked] = useState(false);
  const [smartContinuity, setSmartContinuity] = useState(
    () => initialUserPrefs.smartContinuity ?? smartContinuityDefault
  );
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const [hudVisible, setHudVisible] = useState(true);
  const lastPointerTypeRef = useRef<string>('mouse');
  const [showCustomHlsForm, setShowCustomHlsForm] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const telemetryOpenRef = useRef(false);
  telemetryOpenRef.current = telemetryOpen;
  const compactRef = useRef(compact);
  compactRef.current = compact;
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
        (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.3)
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
  const proxyFallbackTriedRef = useRef<boolean>(false);
  const lastUrlForProxyResetRef = useRef<string | null>(null);
  const lastStartLoadAtRef = useRef<number>(0);
  const waitingDebounceTimerRef = useRef<number | null>(null);
  const lowLatencyDemotedRef = useRef<boolean>(false);
  const hasRenderedFrameRef = useRef<boolean>(false);
  hasRenderedFrameRef.current = hasRenderedFrame;
  const authRefreshTriedRef = useRef<boolean>(false);
  const tokenRefreshTimerRef = useRef<number | null>(null);
  const latestMasterUrlRef = useRef<string | null>(channel.playbackUrl);
  const silentTokenRefreshInFlightRef = useRef<boolean>(false);
  const deviceProfileRef = useRef(detectDeviceProfile());
  const bwEstimatorRef = useRef(new AdaptiveBandwidthEstimator());
  const circuitBreakerRef = useRef(new RouteCircuitBreaker());
  const abrControllerRef = useRef(new PredictiveAbrController());
  const decoderMonitorRef = useRef(new DecoderHealthMonitor());
  const currentBufferRef = useRef<number>(0);
  const lastAppliedMicroRateRef = useRef<number>(1.0);
  const isBehindLiveRef = useRef<boolean>(false);
  const weakConnRecoverTimerRef = useRef<number | null>(null);
  const lastDropRatePctRef = useRef<number>(0);
  const avgFragDurationRef = useRef<number>(2.0);
  const lastLatencySecRef = useRef<number | null>(null);
  const targetSyncSecRef = useRef<number>(8);
  const nativeRetryCountRef = useRef<number>(0);
  const nativeRetryTimerRef = useRef<number | null>(null);
  const useHlsProxyFallbackRef = useRef<boolean>(useHlsProxyFallback);
  useHlsProxyFallbackRef.current = useHlsProxyFallback;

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
    linkClass: 'good',
    ttfbMs: null,
    jitterMs: 0,
    drainVelocity: 0,
    microRate: 1.0,
    hedgedWins: 0,
    failoverSaves: 0,
    lowEndGuard: deviceProfileRef.current.isLowEnd,
  };
  const telemetryRef = useRef<StreamTelemetrySnapshot>(initialTelemetry);
  const [telemetry, setTelemetry] = useState<StreamTelemetrySnapshot>(initialTelemetry);

  const clearResumeRetryTimers = useCallback(() => {
    if (resumeRetryTimersRef.current.length > 0) {
      resumeRetryTimersRef.current.forEach((id) => window.clearTimeout(id));
      resumeRetryTimersRef.current = [];
    }
  }, []);

  const pauseForSystemInterrupt = useCallback(
    (stopStreamLoad = false) => {
      clearResumeRetryTimers();
      userIntentPlayingRef.current = false;
      setIsPlaying(false);
      const video = videoRef.current;
      if (video && !video.paused) {
        try {
          video.pause();
        } catch {
          // ignore
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
        audioCtxRef.current.suspend().catch(() => {});
      }
      if (stopStreamLoad && hlsRef.current) {
        try {
          hlsRef.current.stopLoad();
          hlsStoppedOnHideRef.current = true;
        } catch {
          // ignore
        }
      }
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'paused';
        } catch {
          // ignore
        }
      }
    },
    [clearResumeRetryTimers]
  );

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
    const evaluateWeak = () =>
      Boolean(
        conn.saveData ||
          conn.effectiveType === '2g' ||
          conn.effectiveType === 'slow-2g' ||
          (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.3)
      );
    const onConnChange = () => {
      const weak = evaluateWeak();
      if (weak) {
        if (weakConnRecoverTimerRef.current) {
          window.clearTimeout(weakConnRecoverTimerRef.current);
          weakConnRecoverTimerRef.current = null;
        }
        setIsConnectionWeak(true);
      } else {
        // Hysteresis: debounce recovery from weak -> normal for 6s to stop flapping
        if (!weakConnRecoverTimerRef.current) {
          weakConnRecoverTimerRef.current = window.setTimeout(() => {
            weakConnRecoverTimerRef.current = null;
            if (!evaluateWeak()) {
              setIsConnectionWeak(false);
            }
          }, 6000);
        }
      }
    };
    conn.addEventListener('change', onConnChange);
    return () => {
      if (weakConnRecoverTimerRef.current) {
        window.clearTimeout(weakConnRecoverTimerRef.current);
        weakConnRecoverTimerRef.current = null;
      }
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
  const isSeekableVodMode = isReplayMode || isDvrMode;
  const activeReplayKey = activeReplay?.id
    ? `${activeReplay.id}|${activeReplay.playbackUrl || ''}`
    : activeReplay?.playbackUrl || '';
  const effectivePlaybackUrl =
    activeReplay?.playbackUrl ||
    (isAdmin ? overrideHlsUrl : null) ||
    (isDvrMode && liveDvrInfo?.playbackUrl ? liveDvrInfo.playbackUrl : null) ||
    pinnedStreamUrl;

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
    if (siteConfig?.playerDefaultAspect && !readPlayerUserPrefs().aspectMode) {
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

  // تذكر آخر قناة تم فتحها (#18)
  useEffect(() => {
    if (compact || !channel.slug) return;
    try {
      localStorage.setItem(
        LAST_CHANNEL_KEY,
        JSON.stringify({
          slug: channel.slug,
          displayName: channel.displayName,
          avatarUrl: channel.avatarUrl || '',
          thumbnailUrl: channel.thumbnailUrl || '',
          isLive: Boolean(channel.isLive),
          ts: Date.now(),
        })
      );
    } catch {
      // ignore
    }
  }, [compact, channel.slug, channel.displayName, channel.avatarUrl, channel.thumbnailUrl, channel.isLive]);

  // عند تغيير القناة: تثبيت الرابط وإبقاء الصوت مفتوحاً تلقائياً
  useEffect(() => {
    const slugChanged = activeSlugRef.current !== channel.slug;
    activeSlugRef.current = channel.slug;
    setLiveViewers(channel.viewersCount);
    setIsChannelLive(channel.isLive);

    if (slugChanged) {
      setPinnedStreamUrl(channel.playbackUrl);
      latestMasterUrlRef.current = channel.playbackUrl;
      setOverrideHlsUrl(null);
      setLiveDvrInfo(null);
      setIsDvrMode(false);
      setDvrLoading(false);
      pendingDvrSeekSecRef.current = null;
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
      bwEstimatorRef.current.reset();
      circuitBreakerRef.current.reset();
      abrControllerRef.current.reset();
      decoderMonitorRef.current.reset();
      currentBufferRef.current = 0;
      lastAppliedMicroRateRef.current = 1.0;
      nativeRetryCountRef.current = 0;
      setThumbBroken(false);
      setUserPlaying(true);
      setPlaybackRate(1);
      setCurrentTime(0);
      setSeekStart(0);
      setSeekEnd(0);
      setSettingsOpen(false);
      setShowCustomHlsForm(false);
      setHudVisible(true);
      if (!mutedExternalRef.current) {
        setIsMuted(false);
        setAutoplayBlockedMuted(false);
      }
    } else if (!pinnedStreamUrlRef.current && channel.playbackUrl) {
      latestMasterUrlRef.current = channel.playbackUrl;
      setPinnedStreamUrl(channel.playbackUrl);
    }
  }, [channel.slug, channel.playbackUrl, channel.viewersCount, channel.isLive, setUserPlaying]);

  // Poll Kick's active live recording manifest (DVR) so viewers can rewind the entire live stream (1+ hour / 00:00)
  useEffect(() => {
    if (compact || !isChannelLive || isReplayMode || (isAdmin && overrideHlsUrl)) {
      setLiveDvrInfo(null);
      if (isReplayMode || !isChannelLive) {
        setIsDvrMode(false);
        pendingDvrSeekSecRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const ctrl = new AbortController();
    const targetSlug = channel.slug;

    const loadDvr = async () => {
      if (cancelled || document.hidden) return;
      try {
        const res = await fetchKickLiveDvr(targetSlug, ctrl.signal);
        if (cancelled || activeSlugRef.current !== targetSlug) return;
        if (res.dvr.available && res.dvr.playbackUrl) {
          setLiveDvrInfo(res.dvr);
        } else if (res.dvr.subOnly) {
          setLiveDvrInfo(res.dvr);
        } else {
          setLiveDvrInfo(null);
        }
      } catch {
        // Keep last valid DVR info on transient error
      }
    };

    void loadDvr();
    const interval = window.setInterval(loadDvr, 60_000);
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearInterval(interval);
    };
  }, [channel.slug, compact, isChannelLive, isReplayMode, isAdmin, overrideHlsUrl]);

  // Smoothly advance elapsed live DVR duration counter when live
  useEffect(() => {
    if (compact || !isChannelLive || isReplayMode || !liveDvrInfo?.available) return;
    const id = window.setInterval(() => setDvrTick((t) => (t + 1) % 100000), 10_000);
    return () => window.clearInterval(id);
  }, [compact, isChannelLive, isReplayMode, liveDvrInfo?.available]);

  useEffect(() => {
    setUseHlsProxyFallback(false);
    proxyFallbackTriedRef.current = false;
    authRefreshTriedRef.current = false;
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
    if (!activeReplayKey) {
      setPlaybackRate(1);
    }
  }, [activeReplayKey, setUserPlaying]);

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
      setHudVisible(true);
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

  const revealHudTemporarily = useCallback(() => {
    setHudVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      if (!settingsOpenRef.current && userIntentPlayingRef.current) {
        setHudVisible(false);
      }
    }, 3400);
  }, []);

  useEffect(() => {
    if (!isPlaying || settingsOpen) {
      setHudVisible(true);
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    } else if (effectivePlaybackUrl) {
      revealHudTemporarily();
    }
  }, [isPlaying, settingsOpen, effectivePlaybackUrl, revealHudTemporarily]);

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
        isDirectCorsReadyHost(effectivePlaybackUrl) ||
        Boolean(effectivePlaybackUrl?.includes('.playback.live-video.net'));
      if (!corsReady) {
        setSnapshotNotice(
          langRef.current === 'ar'
            ? 'معادل الصوت غير متاح لهذا الرابط الخارجي (تم الحفاظ على الصوت)'
            : 'EQ unavailable for this external stream (audio preserved)'
        );
        scheduleUiTimeout(() => setSnapshotNotice(null), 2600);
        return;
      }

      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current) {
          const newCtx = new Ctx();
          // عند انقطاع الصوت بسبب مكالمة هاتفية أو قفل الشاشة أو نظام التشغيل نوقف البث فوراً ولا نقاوم الإيقاف
          newCtx.addEventListener('statechange', () => {
            const st = newCtx.state as string;
            const inPip =
              isInPipRef.current ||
              manualPipRef.current ||
              pipPendingRef.current ||
              document.pictureInPictureElement === video;
            if (st === 'interrupted') {
              pauseForSystemInterrupt(document.visibilityState === 'hidden' && !inPip);
              return;
            }
          });
          audioCtxRef.current = newCtx;
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended' && document.visibilityState === 'visible') {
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
    [useHlsProxyFallback, effectivePlaybackUrl, scheduleUiTimeout, pauseForSystemInterrupt]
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
          latestMasterUrlRef.current = res.channel.playbackUrl;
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

  // تجديد استباقي صامت لتوكن البث (Kick/IVS JWT) دون هدم Hls أو إعادة تشغيل البث إطلاقاً
  useEffect(() => {
    let cancelled = false;

    const clearTimer = () => {
      if (tokenRefreshTimerRef.current) {
        window.clearTimeout(tokenRefreshTimerRef.current);
        tokenRefreshTimerRef.current = null;
      }
    };

    if (isReplayMode || overrideHlsUrl || !pinnedStreamUrl) {
      clearTimer();
      return;
    }

    // Ensure ref starts with current stream URL when first loaded
    if (!latestMasterUrlRef.current) {
      latestMasterUrlRef.current = pinnedStreamUrl;
    }

    const scheduleNext = (urlForExp: string) => {
      clearTimer();
      const expMs = parseJwtExpiryMs(urlForExp);
      if (!expMs || cancelled) return;

      const refreshInMs = Math.max(30_000, expMs - Date.now() - 90_000);
      tokenRefreshTimerRef.current = window.setTimeout(() => {
        tokenRefreshTimerRef.current = null;
        if (cancelled) return;
        const slug = activeSlugRef.current;
        void fetchKickChannel(slug)
          .then(async (res) => {
            if (cancelled || activeSlugRef.current !== slug) return;
            const nextUrl = res.channel.playbackUrl;
            setLiveViewers(res.channel.viewersCount);
            setIsChannelLive(res.channel.isLive);
            if (!nextUrl) {
              scheduleNext(urlForExp);
              return;
            }
            if (nextUrl === latestMasterUrlRef.current) {
              scheduleNext(nextUrl);
              return;
            }

            // Pre-validate refreshed manifest URL and rotate in-place via latestMasterUrlRef
            // (never calls setPinnedStreamUrl, so Hls & video buffer stay 100% uninterrupted!)
            const needsProxy =
              nextUrl.includes('.playback.live-video.net') || useHlsProxyFallbackRef.current;
            const probeUrl = needsProxy
              ? `/api/hls-proxy?url=${encodeURIComponent(nextUrl)}`
              : nextUrl;
            const controller = new AbortController();
            const probeTimer = window.setTimeout(() => controller.abort(), 6000);
            try {
              const probeRes = await fetch(probeUrl, { method: 'GET', signal: controller.signal });
              if (cancelled || activeSlugRef.current !== slug) return;
              if (probeRes.ok) {
                const text = await probeRes.text().catch(() => '');
                if (text.includes('#EXTM3U')) {
                  authRefreshTriedRef.current = false;
                  latestMasterUrlRef.current = nextUrl;
                  scheduleNext(nextUrl);
                  return;
                }
              }
            } catch {
              // Retry softly in 45s without disturbing active playback
            } finally {
              window.clearTimeout(probeTimer);
            }
            if (!cancelled) {
              tokenRefreshTimerRef.current = window.setTimeout(() => {
                if (!cancelled) scheduleNext(latestMasterUrlRef.current || urlForExp);
              }, 45_000);
            }
          })
          .catch(() => {
            if (!cancelled) {
              tokenRefreshTimerRef.current = window.setTimeout(() => {
                if (!cancelled) scheduleNext(latestMasterUrlRef.current || urlForExp);
              }, 45_000);
            }
          });
      }, refreshInMs);
    };

    scheduleNext(latestMasterUrlRef.current || pinnedStreamUrl);

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [pinnedStreamUrl, overrideHlsUrl, isReplayMode, channel.slug]);

  useEffect(() => {
    if (compact || !effectivePlaybackUrl || !isPlaying) return;
    const timer = setInterval(() => {
      onTrackWatchMinute?.();
      incrementPlayerUsage(isReplayMode ? 'vod' : isDvrMode ? 'dvr' : 'live');
    }, 60_000);
    return () => clearInterval(timer);
  }, [compact, onTrackWatchMinute, effectivePlaybackUrl, isPlaying, isReplayMode, isDvrMode]);

  // استئناف موضع VOD/الإعادة تلقائياً (#3)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isReplayMode || !activeReplayKey || compact) return;
    let restored = false;
    let lastSavedAt = 0;

    const tryRestore = () => {
      if (restored) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const saved = readVodSavedPos(activeReplayKey);
      if (saved > 15 && (dur === 0 || saved < dur - 15)) {
        try {
          video.currentTime = saved;
          setCurrentTime(saved);
          setSnapshotNotice(
            langRef.current === 'ar'
              ? `تم الاستئناف من ${Math.floor(saved / 60)}:${String(Math.floor(saved % 60)).padStart(2, '0')}`
              : `Resumed from ${Math.floor(saved / 60)}:${String(Math.floor(saved % 60)).padStart(2, '0')}`
          );
          scheduleUiTimeout(() => setSnapshotNotice(null), 2600);
        } catch {
          // ignore
        }
      }
      restored = true;
    };

    const onTimeSave = () => {
      const now = Date.now();
      if (now - lastSavedAt < 5000) return;
      lastSavedAt = now;
      const t = video.currentTime;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      if (t > 15 && (dur === 0 || t < dur - 15)) {
        writeVodSavedPos(activeReplayKey, t);
      }
    };

    const onEnded = () => writeVodSavedPos(activeReplayKey, 0);

    video.addEventListener('loadedmetadata', tryRestore);
    video.addEventListener('timeupdate', onTimeSave);
    video.addEventListener('ended', onEnded);
    if (video.readyState >= 1) tryRestore();
    return () => {
      video.removeEventListener('loadedmetadata', tryRestore);
      video.removeEventListener('timeupdate', onTimeSave);
      video.removeEventListener('ended', onEnded);
    };
  }, [isReplayMode, activeReplayKey, compact, scheduleUiTimeout]);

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
      const hasVideoDims = video.videoWidth > 0 && video.videoHeight > 0;
      const hls = hlsRef.current;
      const audioOnlySource =
        Boolean(hls && hls.levels.length > 0 && !hls.levels.some(isVideoCapableLevel));
      if (hasVideoDims || (audioOnlySource && video.readyState >= 2)) {
        zeroVideoSecondsRef.current = 0;
        setHasRenderedFrame(true);
        setLoadingStream(false);
      } else if (video.readyState >= 3) {
        setLoadingStream(false);
      }
    };

    const onVideoResize = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        zeroVideoSecondsRef.current = 0;
        clearWaitingDebounce();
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
    video.addEventListener('resize', onVideoResize);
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
      video.removeEventListener('resize', onVideoResize);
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
    if (document.visibilityState === 'visible') {
      audioCtxRef.current?.resume().catch(() => {});
    }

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
  const isSeekableVodRef = useRef(isSeekableVodMode);
  isSeekableVodRef.current = isSeekableVodMode;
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
      if (hls && userIntentPlayingRef.current && document.visibilityState === 'visible') {
        try {
          const resumePos =
            video && video.currentTime > 0 && !isSeekableVodRef.current
              ? Math.max(0, video.currentTime)
              : -1;
          hlsStoppedOnHideRef.current = false;
          hls.startLoad(resumePos);
        } catch {
          // تجاهل
        }
      }
      if (
        video &&
        userIntentPlayingRef.current &&
        document.visibilityState === 'visible' &&
        video.paused &&
        !video.ended
      ) {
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

    if (lastUrlForProxyResetRef.current !== effectivePlaybackUrl) {
      lastUrlForProxyResetRef.current = effectivePlaybackUrl;
      proxyFallbackTriedRef.current = false;
      authRefreshTriedRef.current = false;
      zeroVideoRecoveryCountRef.current = 0;
      circuitBreakerRef.current.reset();
    }

    if (nativeRetryTimerRef.current) {
      window.clearTimeout(nativeRetryTimerRef.current);
      nativeRetryTimerRef.current = null;
    }
    nativeRetryCountRef.current = 0;

    setLevelOptions([]);
    setBufferSeconds(0);
    currentBufferRef.current = 0;
    lastBufferPushRef.current = 0;
    fragNetworkErrorCountRef.current = 0;
    lowLatencyDemotedRef.current = false;
    lastStartLoadAtRef.current = 0;
    lastAppliedMicroRateRef.current = 1.0;
    bwEstimatorRef.current.reset();
    abrControllerRef.current.reset();
    decoderMonitorRef.current.reset();
    setBandwidthMbps(null);
    setStreamError(null);
    setReconnectingAttempt(0);
    isFragLoadingRef.current = false;
    fragLoadingStartedAtRef.current = 0;
    lastMediaRecoverRef.current = { ts: 0, swapped: false };
    lastStepDownAtRef.current = 0;
    zeroVideoSecondsRef.current = 0;
    hlsStoppedOnHideRef.current = false;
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
        if (!shouldUseProxy && !useHlsProxyFallback && !proxyFallbackTriedRef.current) {
          proxyFallbackTriedRef.current = true;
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

    const deviceProfile = deviceProfileRef.current;
    const isSurvivor = networkProfileRef.current === 'survivor';
    const weakNetMode =
      isSurvivor ||
      networkProfileRef.current === 'weak-saver' ||
      (networkProfileRef.current === 'auto' && isConnectionWeakRef.current);
    const lowLatency =
      networkProfileRef.current === 'low-latency' ||
      (networkProfileRef.current === 'auto' &&
        lowLatencyCfgRef.current &&
        !isConnectionWeakRef.current &&
        !lowLatencyDemotedRef.current);

    const configuredMaxBuffer = maxBufferCfgRef.current;
    const rawMaxBufferSec = isSurvivor
      ? Math.max(60, configuredMaxBuffer)
      : weakNetMode
        ? Math.max(52, configuredMaxBuffer)
        : lowLatency
          ? Math.min(28, configuredMaxBuffer)
          : Math.max(40, configuredMaxBuffer);
    const maxBufferSec = isSurvivor
      ? Math.max(Math.min(rawMaxBufferSec, deviceProfile.maxBufferLengthCapSec), 36)
      : Math.min(rawMaxBufferSec, deviceProfile.maxBufferLengthCapSec);

    const liveSyncSec = lowLatency ? 3 : isSurvivor ? 20 : weakNetMode ? 15 : 6;
    const liveMaxLatencySec = lowLatency ? 8 : isSurvivor ? 45 : weakNetMode ? 36 : 16;
    targetSyncSecRef.current = liveSyncSec;

    if (Hls.isSupported()) {
      const resilientLoaderClass = createResilientHlsLoaderClass({
        circuitBreaker: circuitBreakerRef.current,
        bandwidthEstimator: bwEstimatorRef.current,
        getBufferAheadSec: () => currentBufferRef.current,
        getForceProxy: () => useHlsProxyFallbackRef.current,
        getLatestMasterUrl: () => latestMasterUrlRef.current,
        // Keep hedging & transparent failover completely silent (tracked inside Diagnostics panel only)
        onAuthError: () => {
          if (isSeekableVodRef.current || silentTokenRefreshInFlightRef.current) return;
          silentTokenRefreshInFlightRef.current = true;
          const slug = activeSlugRef.current;
          void fetchKickChannel(slug)
            .then((res) => {
              if (activeSlugRef.current !== slug) return;
              if (res.channel.playbackUrl) {
                latestMasterUrlRef.current = res.channel.playbackUrl;
                authRefreshTriedRef.current = false;
              }
            })
            .catch(() => {
              // Handled by fatal NETWORK_ERROR recovery if stream actually stalls
            })
            .finally(() => {
              silentTokenRefreshInFlightRef.current = false;
            });
        },
      });

      const hls = new Hls({
        loader: resilientLoaderClass,
        enableWorker: !disableWorkerFallback && deviceProfile.preferWorker,
        lowLatencyMode: lowLatency,
        startLevel: -1,
        abrEwmaDefaultEstimate: isSurvivor ? 280_000 : weakNetMode ? 480_000 : 1_500_000,
        abrEwmaFastLive: 2.0,
        abrEwmaSlowLive: 7.0,
        abrEwmaFastVoD: 3.0,
        abrEwmaSlowVoD: 8.0,
        abrBandWidthFactor: isSurvivor ? 0.50 : weakNetMode ? 0.62 : 0.78,
        abrBandWidthUpFactor: isSurvivor ? 0.32 : weakNetMode ? 0.48 : 0.72,
        maxBufferLength: maxBufferSec,
        maxMaxBufferLength: Math.max(maxBufferSec * 2, isSurvivor ? 120 : 96),
        maxBufferSize: deviceProfile.maxBufferSizeBytes,
        backBufferLength: isSeekableVodRef.current
          ? 1800
          : deviceProfile.isLowEnd
            ? 900
            : 1800,
        liveBackBufferLength: isSeekableVodRef.current
          ? undefined
          : deviceProfile.isLowEnd
            ? 900
            : 1800,
        liveDurationInfinity: !isSeekableVodRef.current,
        liveSyncDuration: liveSyncSec,
        liveMaxLatencyDuration: liveMaxLatencySec,
        maxLiveSyncPlaybackRate: isSeekableVodRef.current ? 1 : lowLatency ? 1.15 : 1.08,
        liveSyncOnStallIncrease: 2,
        maxBufferHole: isSurvivor ? 1.5 : 1.0,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 15,
        maxFragLookUpTolerance: 0.35,
        highBufferWatchdogPeriod: 3,
        manifestLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: isSurvivor ? 20000 : 16000,
            maxLoadTimeMs: isSurvivor ? 36000 : 30000,
            timeoutRetry: { maxNumRetry: 7, retryDelayMs: 450, maxRetryDelayMs: 4500, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 7, retryDelayMs: 450, maxRetryDelayMs: 4500, backoff: 'exponential' },
          },
        },
        playlistLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: isSurvivor ? 20000 : 16000,
            maxLoadTimeMs: isSurvivor ? 34000 : 28000,
            timeoutRetry: { maxNumRetry: 7, retryDelayMs: 450, maxRetryDelayMs: 4500, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 7, retryDelayMs: 450, maxRetryDelayMs: 4500, backoff: 'exponential' },
          },
        },
        fragLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: isSurvivor ? 26000 : 22000,
            maxLoadTimeMs: isSurvivor ? 55000 : 45000,
            timeoutRetry: { maxNumRetry: 8, retryDelayMs: 500, maxRetryDelayMs: 5000, backoff: 'exponential' },
            errorRetry: { maxNumRetry: 8, retryDelayMs: 500, maxRetryDelayMs: 5000, backoff: 'exponential' },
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

        const hasVideoLevels = data.levels.some(isVideoCapableLevel);
        const mapped: QualityLevelOption[] = data.levels
          .map((lvl, index) => ({ lvl, index }))
          .filter(({ lvl }) => (hasVideoLevels ? isVideoCapableLevel(lvl) : true))
          .map(({ lvl, index }) => ({
            index,
            label: lvl.height
              ? `${lvl.height}p${lvl.frameRate && lvl.frameRate >= 50 ? '60' : ''}`
              : `Level ${index + 1}`,
            bitrate: lvl.bitrate,
          }))
          .sort((a, b) => (b.bitrate || parseInt(b.label, 10) || 0) - (a.bitrate || parseInt(a.label, 10) || 0));

        setLevelOptions(mapped);

        const ascLevels = PredictiveAbrController.sortLevelsAsc(toLevelInfoList(data.levels));
        const ascIndices = ascLevels.map((l) => l.index);
        const preferred = defaultQualityRef.current;
        const weakNow =
          networkProfileRef.current === 'survivor' ||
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
          const lowestIdx = ascIndices[0];
          const lockLowest =
            networkProfileRef.current === 'survivor' ||
            networkProfileRef.current === 'weak-saver';
          const safeCapIdx = lockLowest
            ? lowestIdx
            : ascIndices[Math.min(1, ascIndices.length - 1)];
          hls.currentLevel = -1;
          hls.autoLevelCapping = safeCapIdx;
          hls.nextLevel = lowestIdx;
          const lowestOpt = mapped.find((m) => m.index === lowestIdx);
          if (lowestOpt) setActiveQuality(lowestOpt.label);
          setAdaptationState('step-down');
        } else if (!isSeekableVodRef.current && ascLevels.length > 1) {
          // Start at a balanced crisp tier (~360p-480p) instead of 160p so normal links look sharp
          // immediately and ABR can climb quickly to 720p/1080p (or drop cleanly if weak).
          let startIdx = ascLevels[Math.min(1, ascLevels.length - 1)].index;
          const midCandidate = ascLevels.find((l) => l.height >= 360 && l.height <= 480);
          if (midCandidate) {
            startIdx = midCandidate.index;
          }
          hls.currentLevel = -1;
          hls.autoLevelCapping = deviceProfile.deviceMaxHeightCap
            ? ascLevels.reduce(
                (acc, lvl) => (lvl.height <= deviceProfile.deviceMaxHeightCap! ? lvl.index : acc),
                ascLevels[0].index
              )
            : -1;
          hls.startLevel = startIdx;
          hls.nextLevel = startIdx;
          const startOpt = mapped.find((m) => m.index === startIdx);
          if (startOpt) setActiveQuality(startOpt.label);
        } else if (deviceProfile.deviceMaxHeightCap && ascLevels.length > 0) {
          let capIdx = ascLevels[0].index;
          for (const lvl of ascLevels) {
            if (lvl.height <= deviceProfile.deviceMaxHeightCap) capIdx = lvl.index;
          }
          hls.currentLevel = -1;
          hls.autoLevelCapping = capIdx;
          setAdaptationState('stable');
        } else {
          hls.currentLevel = -1;
          hls.autoLevelCapping = -1;
        }

        if (!captionsRef.current) {
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
        }
        // Apply pending full-broadcast DVR jump once manifest is parsed
        if (pendingDvrSeekSecRef.current !== null) {
          const desired = Math.max(0, pendingDvrSeekSecRef.current);
          pendingDvrSeekSecRef.current = null;
          setDvrLoading(false);
          const applySeek = () => {
            if (!video) return;
            const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : desired;
            const clamped = Math.max(0, Math.min(maxDur, desired));
            try {
              video.currentTime = clamped;
              setCurrentTime(clamped);
            } catch {
              // ignore
            }
          };
          if (video.readyState >= 1) {
            applySeek();
          } else {
            video.addEventListener('loadedmetadata', applySeek, { once: true });
          }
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

      const stepDownOneSafeTier = (now: number, minGapMs = 5500) => {
        if (
          selectedQualityRef.current !== 'Auto' ||
          isLockedRef.current ||
          hls.levels.length <= 1 ||
          now - lastStepDownAtRef.current <= minGapMs
        ) {
          return;
        }
        const levelInfos = toLevelInfoList(hls.levels);
        const asc = PredictiveAbrController.sortLevelsAsc(levelInfos);
        const activeIdx = PredictiveAbrController.resolveActiveLevel(
          levelInfos,
          hls.currentLevel,
          hls.loadLevel,
          hls.nextLoadLevel
        );
        const curPos = activeIdx >= 0 ? asc.findIndex((l) => l.index === activeIdx) : -1;
        const targetIdx =
          curPos > 0
            ? asc[curPos - 1].index
            : curPos === 0
              ? asc[0].index
              : asc[Math.max(0, Math.min(1, asc.length - 1))].index;
        hls.autoLevelCapping = targetIdx;
        hls.nextAutoLevel = targetIdx;
        lastStepDownAtRef.current = now;
        setAdaptationState('step-down');
      };

      hls.on(Hls.Events.FRAG_LOAD_EMERGENCY_ABORTED, () => {
        isFragLoadingRef.current = false;
        bwEstimatorRef.current.recordStall();
        stepDownOneSafeTier(Date.now(), 4500);
      });

      hls.on(Hls.Events.FRAG_LOADED, (_e, data) => {
        isFragLoadingRef.current = false;
        reconnectCountRef.current = 0;
        fragNetworkErrorCountRef.current = 0;
        setReconnectingAttempt(0);
        setLoadingStream(false);
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          zeroVideoSecondsRef.current = 0;
          setHasRenderedFrame(true);
        }
        const stats = data.frag?.stats;
        if (stats) {
          if (typeof stats.total === 'number' && stats.total > 0) {
            dataConsumedBytesRef.current += stats.total;
          }
          const fragDur = data.frag?.duration || 0;
          if (fragDur > 0.4 && fragDur < 15) {
            avgFragDurationRef.current = avgFragDurationRef.current * 0.7 + fragDur * 0.3;
          }
          if (stats.total && stats.loading.end > stats.loading.start) {
            const safeMbps = bwEstimatorRef.current.getSafeBandwidthMbps();
            if (safeMbps !== null) {
              setBandwidthMbps(safeMbps);
            }
            if (fragDur > 0) {
              latestFragBitrateKbpsRef.current = Math.round((stats.total * 8) / (fragDur * 1000));
            }

            if (
              selectedQualityRef.current === 'Auto' &&
              !isLockedRef.current &&
              smartContinuityRef.current &&
              hls.levels.length > 1
            ) {
              const levelInfos = toLevelInfoList(hls.levels);
              const activeIdx = PredictiveAbrController.resolveActiveLevel(
                levelInfos,
                hls.currentLevel,
                hls.loadLevel,
                hls.nextLoadLevel
              );
              const decision = abrControllerRef.current.decide({
                levels: levelInfos,
                currentLevelIndex: activeIdx,
                bufferSec: currentBufferRef.current,
                safeBandwidthMbps: safeMbps,
                drainVelocity: bwEstimatorRef.current.getDrainVelocity(),
                jitterMs: bwEstimatorRef.current.getJitterMs(),
                ttfbMs: bwEstimatorRef.current.getTtfbMs(),
                healthyStreak: bwEstimatorRef.current.getHealthyStreak(),
                networkProfile: networkProfileRef.current,
                deviceProfile: deviceProfileRef.current,
                isLocked: isLockedRef.current,
                dropRatePct: lastDropRatePctRef.current,
                avgFragDurationSec: avgFragDurationRef.current,
              });
              if (
                decision.reason === 'step-down-danger' ||
                decision.reason === 'step-down-runway' ||
                decision.reason === 'cap-device' ||
                decision.reason === 'cap-profile'
              ) {
                hls.autoLevelCapping = decision.targetLevelIndex;
                hls.nextAutoLevel = decision.targetLevelIndex;
                lastStepDownAtRef.current = Date.now();
                setAdaptationState('step-down');
              } else if (decision.reason === 'step-up-healthy') {
                hls.autoLevelCapping = decision.shouldCap ? decision.targetLevelIndex : -1;
                hls.nextAutoLevel = decision.targetLevelIndex;
                setAdaptationState('step-up');
              }
            }
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        const statusCode = data.response?.code || 0;
        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR
          ) {
            const now = Date.now();
            bwEstimatorRef.current.recordStall();
            if (
              networkProfileRef.current === 'auto' &&
              !lowLatencyDemotedRef.current &&
              data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR
            ) {
              lowLatencyDemotedRef.current = true;
              hls.config.lowLatencyMode = false;
              hls.config.liveSyncDuration = 11;
              hls.config.liveMaxLatencyDuration = 26;
              targetSyncSecRef.current = 11;
            }
            stepDownOneSafeTier(now, 6500);
            const isNetLoadErr =
              data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR;
            if (isNetLoadErr) {
              const isCorsOrManifestIssue =
                statusCode === 0 ||
                data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
                data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT;
              if (isCorsOrManifestIssue) {
                fragNetworkErrorCountRef.current += 1;
              }
              // Per-request failover inside resilientHlsLoader already protects transient drops
              // without destroying Hls; only switch to full proxy mode on fatal manifest errors.
            }
          }
          return;
        }

        isFragLoadingRef.current = false;

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          const now = Date.now();
          if (now - lastMediaRecoverRef.current.ts < 2500) {
            return;
          }
          if (now - lastMediaRecoverRef.current.ts < 8000 && !lastMediaRecoverRef.current.swapped) {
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

          if (
            (statusCode === 401 || statusCode === 403) &&
            !isSeekableVodRef.current &&
            !authRefreshTriedRef.current
          ) {
            authRefreshTriedRef.current = true;
            const slug = activeSlugRef.current;
            void fetchKickChannel(slug)
              .then((res) => {
                if (activeSlugRef.current !== slug) return;
                if (res.channel.playbackUrl) {
                  latestMasterUrlRef.current = res.channel.playbackUrl;
                  authRefreshTriedRef.current = false;
                  const resumePos =
                    video.currentTime > 0 && isBehindLiveRef.current
                      ? Math.max(0, video.currentTime)
                      : -1;
                  hls.startLoad(resumePos);
                  return;
                }
                refreshFnRef.current(true);
              })
              .catch(() => {
                refreshFnRef.current(true);
              });
            return;
          }

          if (!useHlsProxyFallback && !proxyFallbackTriedRef.current) {
            proxyFallbackTriedRef.current = true;
            setUseHlsProxyFallback(true);
            return;
          }

          if (reconnectCountRef.current < maxReconnectsRef.current) {
            reconnectCountRef.current += 1;
            totalReconnectsRef.current += 1;
            const attempt = reconnectCountRef.current;
            setReconnectingAttempt(attempt);
            stepDownOneSafeTier(Date.now(), 2000);

            const delayMs = Math.min(5000, Math.round(550 * Math.pow(1.4, attempt - 1)));
            reconnectTimerRef.current = window.setTimeout(() => {
              if (attempt === 3 && !isSeekableVodRef.current) {
                refreshFnRef.current(true);
              } else {
                const curPos =
                  video.currentTime > 0 && (isSeekableVodRef.current || isBehindLiveRef.current)
                    ? Math.max(0, video.currentTime)
                    : -1;
                lastStartLoadAtRef.current = Date.now();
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
      // Apple Native HLS (iOS Safari) with bounded exponential-backoff retry, stall recovery, and token refresh
      const nativeBaseUrl = targetStreamUrl;
      video.src = nativeBaseUrl;
      const onLoaded = () => {
        nativeRetryCountRef.current = 0;
        setReconnectingAttempt(0);
        setLoadingStream(false);
        setHasRenderedFrame(true);
        setProxyError(null);
        setStreamError(null);
        codecHintRef.current = 'Apple Native HLS';
        if (pendingDvrSeekSecRef.current !== null) {
          const desired = Math.max(0, pendingDvrSeekSecRef.current);
          pendingDvrSeekSecRef.current = null;
          setDvrLoading(false);
          const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : desired;
          try {
            video.currentTime = Math.max(0, Math.min(maxDur, desired));
            setCurrentTime(video.currentTime);
          } catch {
            // ignore
          }
        }
        video.playbackRate = playbackRateRef.current;
        void attemptUnmutedPlayRef.current(video);
      };
      const scheduleNativeRetry = (forceRefreshToken = false) => {
        if (isBrowserOfflineRef.current || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
          setIsBrowserOffline(true);
          setLoadingStream(false);
          return;
        }
        if (nativeRetryTimerRef.current) return;
        const maxNativeRetries = Math.min(8, maxReconnectsRef.current);
        if (nativeRetryCountRef.current >= maxNativeRetries) {
          if (!useHlsProxyFallback && !proxyFallbackTriedRef.current) {
            proxyFallbackTriedRef.current = true;
            setUseHlsProxyFallback(true);
            return;
          }
          setReconnectingAttempt(0);
          setLoadingStream(false);
          setStreamError(
            langRef.current === 'ar'
              ? 'تعذر استمرار تشغيل البث على المتصفح — اضغط لإعادة المحاولة.'
              : 'Stream interrupted on Safari — tap to retry.'
          );
          return;
        }
        nativeRetryCountRef.current += 1;
        totalReconnectsRef.current += 1;
        const attempt = nativeRetryCountRef.current;
        setReconnectingAttempt(attempt);
        const delayMs = Math.min(6000, Math.round(700 * Math.pow(1.45, attempt - 1)));
        nativeRetryTimerRef.current = window.setTimeout(() => {
          nativeRetryTimerRef.current = null;
          if ((forceRefreshToken || attempt === 3) && !isReplayModeRef.current) {
            refreshFnRef.current(true);
            return;
          }
          const sep = nativeBaseUrl.includes('?') ? '&' : '?';
          video.src = `${nativeBaseUrl}${sep}_r=${Date.now()}`;
          video.load();
          if (userIntentPlayingRef.current) {
            void attemptUnmutedPlayRef.current(video);
          }
        }, delayMs);
      };
      const onError = () => {
        if (nativeRetryCountRef.current === 0 && !useHlsProxyFallback && !proxyFallbackTriedRef.current) {
          proxyFallbackTriedRef.current = true;
          setUseHlsProxyFallback(true);
          return;
        }
        scheduleNativeRetry(nativeRetryCountRef.current === 2);
      };
      const onNativeStalled = () => {
        if (!userIntentPlayingRef.current || video.paused || video.ended) return;
        if (currentBufferRef.current < 0.3 && video.readyState < 3) {
          scheduleNativeRetry(false);
        }
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      video.addEventListener('stalled', onNativeStalled);
      return () => {
        if (nativeRetryTimerRef.current) {
          window.clearTimeout(nativeRetryTimerRef.current);
          nativeRetryTimerRef.current = null;
        }
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        video.removeEventListener('stalled', onNativeStalled);
      };
    } else {
      setLoadingStream(false);
      setStreamError(langRef.current === 'ar' ? 'المتصفح لا يدعم تشغيل HLS.' : 'HLS playback is not supported in this browser.');
    }
  }, [effectivePlaybackUrl, useHlsProxyFallback, reloadNonce, disableWorkerFallback]);

  // ضبط إعدادات الشبكة والمخزن المؤقت لحظياً دون إتلاف أو إعادة تحميل البث النشط
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;

    const deviceProfile = deviceProfileRef.current;
    const isSurvivor = networkProfile === 'survivor';
    const weakNetMode =
      isSurvivor || networkProfile === 'weak-saver' || (networkProfile === 'auto' && isConnectionWeak);
    const lowLatency =
      networkProfile === 'low-latency' ||
      (networkProfile === 'auto' &&
        Boolean(siteConfig?.scriptHlsLowLatency) &&
        !isConnectionWeak &&
        !lowLatencyDemotedRef.current);

    if (networkProfile === 'low-latency') {
      lowLatencyDemotedRef.current = false;
    }

    const configuredMaxBuffer = Math.min(90, Math.max(20, Number(siteConfig?.hlsMaxBufferSec ?? 45)));
    const rawTargetMaxBuffer = isSurvivor
      ? Math.max(48, configuredMaxBuffer)
      : weakNetMode
        ? Math.max(42, configuredMaxBuffer)
        : lowLatency
          ? Math.min(24, configuredMaxBuffer)
          : Math.max(30, configuredMaxBuffer);
    const targetMaxBuffer = isSurvivor
      ? Math.max(Math.min(rawTargetMaxBuffer, deviceProfile.maxBufferLengthCapSec), 32)
      : Math.min(rawTargetMaxBuffer, deviceProfile.maxBufferLengthCapSec);

    hls.config.lowLatencyMode = lowLatency;
    hls.config.maxBufferLength = targetMaxBuffer;
    hls.config.maxMaxBufferLength = Math.max(targetMaxBuffer * 2, isSurvivor ? 120 : 96);
    hls.config.abrBandWidthFactor = isSurvivor ? 0.50 : weakNetMode ? 0.62 : 0.78;
    hls.config.abrBandWidthUpFactor = isSurvivor ? 0.32 : weakNetMode ? 0.48 : 0.72;
    const syncSec = lowLatency ? 3 : isSurvivor ? 20 : weakNetMode ? 15 : 6;
    hls.config.liveSyncDuration = syncSec;
    hls.config.liveMaxLatencyDuration = lowLatency ? 8 : isSurvivor ? 45 : weakNetMode ? 36 : 16;
    hls.config.maxLiveSyncPlaybackRate = isSeekableVodRef.current ? 1 : lowLatency ? 1.15 : 1.08;
    targetSyncSecRef.current = syncSec;

    if (!isLocked && selectedQuality === 'Auto' && hls.levels.length > 1) {
      const asc = PredictiveAbrController.sortLevelsAsc(toLevelInfoList(hls.levels));
      if (isSurvivor || networkProfile === 'weak-saver') {
        hls.currentLevel = -1;
        hls.autoLevelCapping = asc[0].index;
        hls.nextAutoLevel = asc[0].index;
        setAdaptationState('step-down');
      } else if (weakNetMode) {
        hls.currentLevel = -1;
        hls.autoLevelCapping = asc[Math.min(1, asc.length - 1)].index;
        setAdaptationState('step-down');
      } else if (deviceProfile.deviceMaxHeightCap) {
        let capIdx = asc[0].index;
        for (const lvl of asc) {
          if (lvl.height <= deviceProfile.deviceMaxHeightCap) capIdx = lvl.index;
        }
        hls.currentLevel = -1;
        hls.autoLevelCapping = capIdx;
        setAdaptationState('stable');
      } else if (Date.now() - lastStepDownAtRef.current > 10_000) {
        // Only lift cap if we haven't stepped down recently (prevents flapping)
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

      // Exact contiguous forward buffer (fixes gap-illusion bug)
      const bufInfo = computeAccurateBufferAhead(video?.buffered, video?.currentTime ?? 0);
      const currentBuffer = bufInfo.contiguousSec;
      currentBufferRef.current = currentBuffer;
      const drainVelocity = bwEstimatorRef.current.updateBufferTrend(currentBuffer, now);

      if (
        Math.abs(currentBuffer - lastBufferPushRef.current) >= 0.5 ||
        (currentBuffer <= 2.5 && currentBuffer !== lastBufferPushRef.current)
      ) {
        lastBufferPushRef.current = currentBuffer;
        setBufferSeconds(currentBuffer);
      }

      // قراءات الإطارات + مراقب تجمّد فك التشفير الصامت (DecoderHealthMonitor)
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
      lastDropRatePctRef.current = dropRatePct;

      // حارس فك التجمّد الذكي + اكتشاف الفجوات + تجمّد فك التشفير العتادي
      if (
        video &&
        userIntentPlayingRef.current &&
        !video.paused &&
        !video.ended &&
        !streamErrorRef.current &&
        !isBrowserOfflineRef.current
      ) {
        // مراقب فك تشفير الصورة: إذا كان الصوت والتوقيت يتقدمان بينما عرض الفيديو 0px (شاشة سوداء/صوت فقط) نعيد الربط تلقائياً
        if (
          document.visibilityState === 'visible' &&
          !isInPipRef.current &&
          video.currentTime > 1 &&
          (video.videoWidth === 0 || video.videoHeight === 0)
        ) {
          const hasVideoTrack = !hls || hls.levels.length === 0 || hls.levels.some(isVideoCapableLevel);
          if (hasVideoTrack) {
            zeroVideoSecondsRef.current += 1;
            if (zeroVideoSecondsRef.current >= 4 && zeroVideoRecoveryCountRef.current < 2) {
              zeroVideoSecondsRef.current = 0;
              zeroVideoRecoveryCountRef.current += 1;
              if (hls) {
                const videoAsc = PredictiveAbrController.sortLevelsAsc(toLevelInfoList(hls.levels));
                if (videoAsc.length > 0 && zeroVideoRecoveryCountRef.current === 1) {
                  hls.currentLevel = videoAsc[0].index;
                  hls.autoLevelCapping = -1;
                  try {
                    hls.recoverMediaError();
                  } catch {
                    // ignore
                  }
                } else {
                  setDisableWorkerFallback(true);
                  setReloadNonce((n) => n + 1);
                }
              } else {
                setReloadNonce((n) => n + 1);
              }
            }
          }
        } else if (video.videoWidth > 0 && video.videoHeight > 0) {
          zeroVideoSecondsRef.current = 0;
          if (!hasRenderedFrameRef.current) setHasRenderedFrame(true);
        }

        const decCheck = decoderMonitorRef.current.check({
          totalFrames,
          isPlaying: !video.paused && !video.ended,
          bufferSec: currentBuffer,
          nowMs: now,
        });
        if (decCheck.frozen) {
          if (decCheck.freezeCount % 2 === 1) {
            video.currentTime = video.currentTime + 0.05;
          } else if (hls) {
            try {
              hls.recoverMediaError();
              if (
                hls.levels.length > 1 &&
                selectedQualityRef.current === 'Auto' &&
                !isLockedRef.current
              ) {
                const levelInfos = toLevelInfoList(hls.levels);
                const asc = PredictiveAbrController.sortLevelsAsc(levelInfos);
                const activeIdx = PredictiveAbrController.resolveActiveLevel(
                  levelInfos,
                  hls.currentLevel,
                  hls.loadLevel,
                  hls.nextLoadLevel
                );
                const curPos = activeIdx >= 0 ? asc.findIndex((l) => l.index === activeIdx) : -1;
                const nextIdx = curPos > 0 ? asc[curPos - 1].index : asc[0].index;
                hls.autoLevelCapping = nextIdx;
                hls.nextAutoLevel = nextIdx;
                lastStepDownAtRef.current = now;
                setAdaptationState('step-down');
              }
            } catch {
              // ignore
            }
          }
        }

        if (Math.abs(video.currentTime - lastPlaybackClockRef.current.videoTime) > 0.05) {
          lastPlaybackClockRef.current = { videoTime: video.currentTime, wallMs: now };
        } else {
          const stuckMs = now - lastPlaybackClockRef.current.wallMs;
          let jumpedGap = false;
          if (
            bufInfo.nextRangeStartSec !== null &&
            (stuckMs > 3200 || (stuckMs > 1600 && currentBuffer < 0.1))
          ) {
            const targetPos = bufInfo.nextRangeStartSec + 0.08;
            video.currentTime = targetPos;
            lastPlaybackClockRef.current = { videoTime: targetPos, wallMs: now };
            jumpedGap = true;
          }

          if (!jumpedGap && stuckMs > 14000) {
            const loadingActiveFrag =
              isFragLoadingRef.current && now - fragLoadingStartedAtRef.current < 32000;

            if (
              hls &&
              hls.levels.length > 1 &&
              selectedQualityRef.current === 'Auto' &&
              !isLockedRef.current &&
              now - lastStepDownAtRef.current > 6500
            ) {
              const levelInfos = toLevelInfoList(hls.levels);
              const asc = PredictiveAbrController.sortLevelsAsc(levelInfos);
              const activeIdx = PredictiveAbrController.resolveActiveLevel(
                levelInfos,
                hls.currentLevel,
                hls.loadLevel,
                hls.nextLoadLevel
              );
              const curPos = activeIdx >= 0 ? asc.findIndex((l) => l.index === activeIdx) : -1;
              const nextIdx =
                curPos > 0
                  ? asc[curPos - 1].index
                  : curPos === 0
                    ? asc[0].index
                    : asc[Math.min(1, asc.length - 1)].index;
              hls.autoLevelCapping = nextIdx;
              hls.nextAutoLevel = nextIdx;
              lastStepDownAtRef.current = now;
              setAdaptationState('step-down');
            }

            if (
              !loadingActiveFrag &&
              hls &&
              video.networkState !== 2 &&
              currentBuffer < 0.15 &&
              video.readyState < 3 &&
              now - lastStartLoadAtRef.current > 10000
            ) {
              try {
                lastStartLoadAtRef.current = now;
                const startAt =
                  (isSeekableVodRef.current || isBehindLiveRef.current) && video.currentTime > 0
                    ? Math.max(0, video.currentTime)
                    : -1;
                hls.startLoad(startAt);
              } catch {
                // تجاهل
              }
            }
            lastPlaybackClockRef.current = { videoTime: video.currentTime, wallMs: now };
          }
        }
      }

      // التكيف الذكي التنبؤي الدوري (Predictive Buffer-Runway ABR)
      if (isLockedRef.current) {
        if (adaptationStateRef.current !== 'locked') setAdaptationState('locked');
      } else if (smartContinuityRef.current && selectedQualityRef.current === 'Auto' && hls && hls.levels.length >= 2) {
        const levelInfos = toLevelInfoList(hls.levels);
        const activeIdx = PredictiveAbrController.resolveActiveLevel(
          levelInfos,
          hls.currentLevel,
          hls.loadLevel,
          hls.nextLoadLevel
        );
        const safeBw = bwEstimatorRef.current.getSafeBandwidthMbps();
        const decision = abrControllerRef.current.decide({
          levels: levelInfos,
          currentLevelIndex: activeIdx,
          bufferSec: currentBuffer,
          safeBandwidthMbps: safeBw,
          drainVelocity,
          jitterMs: bwEstimatorRef.current.getJitterMs(),
          ttfbMs: bwEstimatorRef.current.getTtfbMs(),
          healthyStreak: bwEstimatorRef.current.getHealthyStreak(),
          networkProfile: networkProfileRef.current,
          deviceProfile: deviceProfileRef.current,
          isLocked: isLockedRef.current,
          dropRatePct,
          avgFragDurationSec: avgFragDurationRef.current,
          nowMs: now,
        });
        if (
          decision.reason === 'cap-profile' ||
          decision.reason === 'step-down-danger' ||
          decision.reason === 'step-down-runway' ||
          decision.reason === 'cap-device'
        ) {
          hls.autoLevelCapping = decision.targetLevelIndex;
          if (decision.reason !== 'cap-device') {
            hls.nextAutoLevel = decision.targetLevelIndex;
          }
          if (adaptationStateRef.current !== 'step-down') setAdaptationState('step-down');
        } else if (decision.reason === 'step-up-healthy') {
          hls.autoLevelCapping = decision.shouldCap ? decision.targetLevelIndex : -1;
          if (adaptationStateRef.current !== 'step-up') setAdaptationState('step-up');
        } else if (
          !isConnectionWeakRef.current &&
          networkProfileRef.current === 'auto' &&
          !deviceProfileRef.current.deviceMaxHeightCap &&
          currentBuffer >= 5 &&
          now - lastStepDownAtRef.current > 7_000
        ) {
          hls.autoLevelCapping = -1;
          if (adaptationStateRef.current !== 'stable') setAdaptationState('stable');
        }
      }

      let latencySec: number | null = null;
      if (!isReplayMode && video) {
        if (hls && typeof hls.latency === 'number' && Number.isFinite(hls.latency) && hls.latency > 0) {
          latencySec = Number(hls.latency.toFixed(1));
        } else if (hls && hls.liveSyncPosition && video.currentTime > 0) {
          latencySec = Math.max(0, Number((hls.liveSyncPosition - video.currentTime).toFixed(1)));
        }
      }
      lastLatencySecRef.current = latencySec;

      // Pitch-preserved Buffer-Guard Micro-Rate Shifting (disabled when user rewound DVR behind live)
      if (video && userIntentPlayingRef.current && !video.paused && !video.ended) {
        const targetMicroRate = isBehindLiveRef.current
          ? playbackRateRef.current
          : computeBufferGuardPlaybackRate({
              enabled: smartContinuityRef.current,
              isReplayMode: isSeekableVodRef.current,
              userRate: playbackRateRef.current,
              bufferSec: currentBuffer,
              latencySec,
              targetSyncSec: targetSyncSecRef.current,
              networkProfile: networkProfileRef.current,
              drainVelocity,
            });
        if (Math.abs(video.playbackRate - targetMicroRate) > 0.005) {
          const mediaEl = video as HTMLVideoElement & {
            preservesPitch?: boolean;
            webkitPreservesPitch?: boolean;
            mozPreservesPitch?: boolean;
          };
          if ('preservesPitch' in mediaEl) mediaEl.preservesPitch = true;
          if ('webkitPreservesPitch' in mediaEl) mediaEl.webkitPreservesPitch = true;
          if ('mozPreservesPitch' in mediaEl) mediaEl.mozPreservesPitch = true;
          video.playbackRate = targetMicroRate;
        }
        lastAppliedMicroRateRef.current = targetMicroRate;
      }

      const safeBwFinal = bwEstimatorRef.current.getSafeBandwidthMbps() ?? latestBandwidthRef.current;
      if (safeBwFinal !== null && safeBwFinal !== latestBandwidthRef.current) {
        setBandwidthMbps(safeBwFinal);
      }

      // Bounded ring-buffer history (mutate in place, slice only when panel is open)
      bandwidthHistoryRef.current.push(safeBwFinal ?? 0);
      if (bandwidthHistoryRef.current.length > 30) {
        bandwidthHistoryRef.current.splice(0, bandwidthHistoryRef.current.length - 30);
      }
      bufferHistoryRef.current.push(currentBuffer);
      if (bufferHistoryRef.current.length > 30) {
        bufferHistoryRef.current.splice(0, bufferHistoryRef.current.length - 30);
      }

      const conn = getNavigatorConnection();
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      const networkType = conn?.effectiveType || (isOnline ? 'online' : 'offline');
      const rttMs = typeof conn?.rtt === 'number' && conn.rtt > 0 ? Math.round(conn.rtt) : null;
      const ttfbMs = bwEstimatorRef.current.getTtfbMs();
      const jitterMs = bwEstimatorRef.current.getJitterMs();
      const linkClass = bwEstimatorRef.current.classifyLink(isOnline);

      const stabilityScore = computeResilienceScore({
        bufferSec: currentBuffer,
        dropRatePct,
        totalReconnects: totalReconnectsRef.current,
        isReconnecting: reconnectingAttemptRef.current > 0,
        jitterMs,
        drainVelocity,
      });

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
        downloadMbps: safeBwFinal,
        bitrateKbps: latestFragBitrateKbpsRef.current,
        bandwidthHistory: telemetryOpenRef.current ? [...bandwidthHistoryRef.current] : bandwidthHistoryRef.current,
        bufferHistory: telemetryOpenRef.current ? [...bufferHistoryRef.current] : bufferHistoryRef.current,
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
        linkClass,
        ttfbMs,
        jitterMs,
        drainVelocity,
        microRate: lastAppliedMicroRateRef.current,
        hedgedWins: circuitBreakerRef.current.hedgedWins,
        failoverSaves: circuitBreakerRef.current.failoverSaves,
        lowEndGuard: deviceProfileRef.current.isLowEnd,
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
      // دع MANIFEST_PARSED يبدأ التشغيل الأول لتفادي وميض التشغيل المزدوج
      if (!hasRenderedFrameRef.current && loadingStreamRef.current && hlsRef.current) {
        return;
      }
      if (hlsStoppedOnHideRef.current && hlsRef.current) {
        hlsStoppedOnHideRef.current = false;
        try {
          const resumePos =
            video.currentTime > 0 && (isSeekableVodRef.current || isBehindLiveRef.current)
              ? Math.max(0, video.currentTime)
              : -1;
          hlsRef.current.startLoad(resumePos);
        } catch {
          // ignore
        }
      }
      if (document.visibilityState === 'visible') {
        audioCtxRef.current?.resume().catch(() => {});
      }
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

  const liveDvrDurationSec = useMemo(() => {
    void dvrTick;
    if (!liveDvrInfo?.available) return 0;
    const base = liveDvrInfo.durationSec || 0;
    const elapsedSinceFetch = liveDvrInfo.fetchedAtMs
      ? Math.max(0, Math.floor((Date.now() - liveDvrInfo.fetchedAtMs) / 1000))
      : 0;
    const fromStartMs = liveDvrInfo.startedAt
      ? new Date(liveDvrInfo.startedAt).getTime()
      : channel.startedAt
        ? new Date(channel.startedAt).getTime()
        : 0;
    const fromStartedAt =
      Number.isFinite(fromStartMs) && fromStartMs > 0
        ? Math.max(0, Math.floor((Date.now() - fromStartMs) / 1000))
        : 0;
    return Math.max(base + elapsedSinceFetch, fromStartedAt);
  }, [liveDvrInfo, channel.startedAt, dvrTick]);

  const handleExitDvrToLive = useCallback(() => {
    pendingDvrSeekSecRef.current = null;
    setDvrLoading(false);
    setPlaybackRate(1);
    if (isDvrMode) {
      setIsDvrMode(false);
      setReloadNonce((n) => n + 1);
    } else {
      const video = videoRef.current;
      if (video) {
        if (hlsRef.current && hlsRef.current.liveSyncPosition) {
          video.currentTime = hlsRef.current.liveSyncPosition;
          setCurrentTime(hlsRef.current.liveSyncPosition);
        } else if (seekEnd > seekStart) {
          const edge = Math.max(seekStart, seekEnd - 2);
          video.currentTime = edge;
          setCurrentTime(edge);
        }
      }
    }
    setUserPlaying(true);
  }, [isDvrMode, seekEnd, seekStart, setUserPlaying]);

  const handleJumpToLive = useCallback(() => {
    if (isDvrMode) {
      handleExitDvrToLive();
      return;
    }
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
  }, [isDvrMode, handleExitDvrToLive, seekStart, seekEnd, setUserPlaying]);

  const handleDvrJumpBack = useCallback(
    (secondsBack: number) => {
      const video = videoRef.current;
      if (!video) return;
      const safeBack = Math.max(10, secondsBack);
      if (isDvrMode) {
        const anchor = Math.max(seekEnd, liveDvrDurationSec);
        const target = Math.max(0, Math.min(anchor, (video.currentTime || anchor) - safeBack));
        video.currentTime = target;
        setCurrentTime(target);
        setTapSkipFeedback('back');
        scheduleUiTimeout(() => setTapSkipFeedback(null), 650);
        setUserPlaying(true);
        return;
      }
      // If requested jump fits inside local HLS live back-buffer (with safety margin), seek instantly
      const localTarget = video.currentTime - safeBack;
      if (seekEnd > seekStart && localTarget >= seekStart + 10 && safeBack <= 840) {
        video.currentTime = localTarget;
        setCurrentTime(localTarget);
        setTapSkipFeedback('back');
        scheduleUiTimeout(() => setTapSkipFeedback(null), 650);
        setUserPlaying(true);
        return;
      }
      // Otherwise seamlessly switch to Kick's active full-broadcast DVR recording (.m3u8)
      if (liveDvrInfo?.available && liveDvrInfo.playbackUrl) {
        const totalEst = Math.max(liveDvrDurationSec, seekEnd - seekStart);
        const targetPos = Math.max(0, totalEst - safeBack);
        pendingDvrSeekSecRef.current = targetPos;
        setDvrLoading(true);
        setUseHlsProxyFallback(false);
        setIsDvrMode(true);
        setUserPlaying(true);
        setTapSkipFeedback('back');
        scheduleUiTimeout(() => setTapSkipFeedback(null), 650);
      } else if (seekEnd > seekStart) {
        video.currentTime = seekStart;
        setCurrentTime(seekStart);
        setTapSkipFeedback('back');
        scheduleUiTimeout(() => setTapSkipFeedback(null), 650);
      }
    },
    [isDvrMode, liveDvrInfo, liveDvrDurationSec, seekStart, seekEnd, scheduleUiTimeout, setUserPlaying]
  );

  const handleDvrJumpToStart = useCallback(() => {
    if (isDvrMode) {
      const video = videoRef.current;
      if (video) {
        video.currentTime = 0;
        setCurrentTime(0);
        setUserPlaying(true);
      }
      return;
    }
    if (liveDvrInfo?.available && liveDvrInfo.playbackUrl) {
      pendingDvrSeekSecRef.current = 0;
      setDvrLoading(true);
      setUseHlsProxyFallback(false);
      setIsDvrMode(true);
      setUserPlaying(true);
    } else if (seekEnd > seekStart) {
      const video = videoRef.current;
      if (video) {
        video.currentTime = seekStart;
        setCurrentTime(seekStart);
      }
    }
  }, [isDvrMode, liveDvrInfo, seekStart, seekEnd, setUserPlaying]);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    const video = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (!container) return;

    const orientation = (
      screen as Screen & {
        orientation?: {
          type?: string;
          lock?: (m: string) => Promise<void>;
          unlock?: () => void;
        };
      }
    ).orientation;

    const fsEl = document.fullscreenElement || doc.webkitFullscreenElement;
    if (fsEl) {
      try {
        orientation?.unlock?.();
      } catch {
        // ignore
      }
      if (document.exitFullscreen) {
        await document.exitFullscreen().catch(() => {});
      } else {
        await doc.webkitExitFullscreen?.();
      }
    } else {
      setSettingsOpen(false);
      if (container.requestFullscreen) {
        await container.requestFullscreen().catch(() => {
          video?.webkitEnterFullscreen?.();
        });
      } else if (container.webkitRequestFullscreen) {
        try {
          await container.webkitRequestFullscreen();
        } catch {
          video?.webkitEnterFullscreen?.();
        }
      } else if (video?.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
      try {
        if (window.matchMedia('(max-width: 1024px)').matches) {
          await orientation?.lock?.('landscape');
        }
      } catch {
        // orientation lock not supported on all browsers
      }
    }
  }, []);

  const toggleOrientation = useCallback(async () => {
    const orientation = (
      screen as Screen & {
        orientation?: {
          type?: string;
          lock?: (m: string) => Promise<void>;
          unlock?: () => void;
        };
      }
    ).orientation;
    const currentlyLandscape =
      window.innerWidth > window.innerHeight ||
      Boolean(orientation?.type && orientation.type.startsWith('landscape'));
    const nextMode = currentlyLandscape ? 'portrait' : 'landscape';
    try {
      if (orientation?.lock) {
        await orientation.lock(nextMode);
        setSnapshotNotice(
          langRef.current === 'ar'
            ? nextMode === 'landscape'
              ? 'تم التدوير للوضع الأفقي'
              : 'تم التدوير للوضع العمودي'
            : `Rotated to ${nextMode}`
        );
        scheduleUiTimeout(() => setSnapshotNotice(null), 1600);
        return;
      }
    } catch {
      try {
        orientation?.unlock?.();
      } catch {
        // ignore
      }
    }
    setSnapshotNotice(
      langRef.current === 'ar'
        ? 'فعّل تدوير الشاشة التلقائي في جهازك لقلب الشاشة بحرية'
        : 'Enable auto-rotate in your device settings to rotate freely'
    );
    scheduleUiTimeout(() => setSnapshotNotice(null), 2600);
  }, [scheduleUiTimeout]);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & {
      disablePictureInPicture?: boolean;
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
      webkitSupportsPresentationMode?: (mode: string) => boolean;
    }) | null;
    if (!video || !effectivePlaybackUrl) return;

    const showPipMsg = (ar: string, en: string) => {
      setSnapshotNotice(lang === 'ar' ? ar : en);
      scheduleUiTimeout(() => setSnapshotNotice(null), 2800);
    };

    try {
      audioCtxRef.current?.resume().catch(() => {});

      // الخروج النظيف إذا كانت هذه الشاشة بالفعل في وضع النافذة العائمة
      if (document.pictureInPictureElement === video) {
        manualPipRef.current = false;
        pipPendingRef.current = false;
        await document.exitPictureInPicture();
        return;
      }
      if (
        video.webkitPresentationMode === 'picture-in-picture' &&
        typeof video.webkitSetPresentationMode === 'function'
      ) {
        manualPipRef.current = false;
        pipPendingRef.current = false;
        video.webkitSetPresentationMode('inline');
        return;
      }

      if (video.readyState < 1) {
        showPipMsg(
          'انتظر لحظة حتى يبدأ تحميل البث ثم اضغط مجدداً على النافذة العائمة',
          'Wait for the stream to start loading, then tap Picture-in-Picture again'
        );
        return;
      }

      // ضمان عدم تعطيل PiP على العنصر
      try {
        video.disablePictureInPicture = false;
      } catch {
        // ignore
      }

      // تشغيل بدون await للحفاظ على صلاحية ضغطة المستخدم (User Gesture)
      if (video.paused) {
        userIntentPlayingRef.current = true;
        setIsPlaying(true);
        video.play().catch(() => {});
      }

      // Chrome / Edge / Android Chrome / WebAPK (استدعاء فوري بدون await قبله)
      if (typeof video.requestPictureInPicture === 'function' && document.pictureInPictureEnabled !== false) {
        manualPipRef.current = true;
        pipPendingRef.current = true;
        try {
          if (hidePauseTimerRef.current !== null) {
            window.clearTimeout(hidePauseTimerRef.current);
            hidePauseTimerRef.current = null;
          }
          await video.requestPictureInPicture();
          isInPipRef.current = true;
          setIsInPip(true);
          return;
        } catch (pipErr) {
          manualPipRef.current = false;
          throw pipErr;
        } finally {
          pipPendingRef.current = false;
        }
      }

      // Safari / iOS
      if (typeof video.webkitSetPresentationMode === 'function') {
        const supportsPip =
          typeof video.webkitSupportsPresentationMode !== 'function' ||
          video.webkitSupportsPresentationMode('picture-in-picture');
        if (supportsPip) {
          manualPipRef.current = true;
          pipPendingRef.current = true;
          if (hidePauseTimerRef.current !== null) {
            window.clearTimeout(hidePauseTimerRef.current);
            hidePauseTimerRef.current = null;
          }
          video.webkitSetPresentationMode('picture-in-picture');
          window.setTimeout(() => {
            pipPendingRef.current = false;
          }, 800);
          return;
        }
      }

      showPipMsg(
        'النافذة العائمة غير مدعومة داخل هذا المتصفح — جرّب فتح الموقع من Chrome أو Safari',
        'Picture-in-Picture is not supported in this browser — try Chrome or Safari'
      );
    } catch (err) {
      pipPendingRef.current = false;
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'InvalidStateError') {
        showPipMsg(
          'انتظر ظهور صورة البث أولاً ثم اضغط على النافذة العائمة',
          'Wait for the video frame to appear first, then tap Picture-in-Picture'
        );
      } else if (errName === 'NotAllowedError') {
        showPipMsg(
          'فعّل صلاحية "صورة داخل صورة" للمتصفح أو التطبيق من إعدادات الجهاز',
          'Enable Picture-in-Picture permission for this browser/app in device settings'
        );
      } else {
        showPipMsg(
          'تأكد من تشغيل البث أولاً أو تفعيل صلاحية النافذة العائمة',
          'Start playback first or allow Picture-in-Picture'
        );
      }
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
    const album = siteConfig?.siteName || 'RESPECT ZONE';
    const artworkSrc =
      activeReplay?.thumbnailUrl || channel.thumbnailUrl || channel.avatarUrl || '/icon.svg';

    if (typeof MediaMetadata !== 'undefined') {
      try {
        ms.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: [
            { src: artworkSrc, sizes: '512x512' },
            { src: artworkSrc, sizes: '256x256' },
          ],
        });
      } catch {
        // بعض المتصفحات ترفض بعض صيغ الصور
      }
    }

    ms.playbackState = effectivePlaybackUrl ? (isPlaying ? 'playing' : 'paused') : 'none';

    const safeHandler = (
      action: MediaSessionAction | 'enterpictureinpicture',
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action as MediaSessionAction, handler);
      } catch {
        // الإجراء غير مدعوم
      }
    };

    safeHandler('play', () => {
      const video = videoRef.current;
      setUserPlaying(true);
      audioCtxRef.current?.resume().catch(() => {});
      video?.play().catch(() => {});
    });

    safeHandler('pause', () => {
      pauseForSystemInterrupt(document.visibilityState === 'hidden' && !isInPipRef.current);
    });

    safeHandler('stop', () => {
      pauseForSystemInterrupt(true);
    });

    safeHandler('enterpictureinpicture', () => {
      const video = videoRef.current as (HTMLVideoElement & {
        webkitSetPresentationMode?: (mode: string) => void;
      }) | null;
      if (!video || video.readyState < 1) return;
      manualPipRef.current = true;
      pipPendingRef.current = true;
      if (hidePauseTimerRef.current !== null) {
        window.clearTimeout(hidePauseTimerRef.current);
        hidePauseTimerRef.current = null;
      }
      if (typeof video.requestPictureInPicture === 'function' && document.pictureInPictureEnabled !== false) {
        video
          .requestPictureInPicture()
          .then(() => {
            isInPipRef.current = true;
            setIsInPip(true);
          })
          .catch(() => {
            manualPipRef.current = false;
          })
          .finally(() => {
            pipPendingRef.current = false;
          });
      } else {
        pipPendingRef.current = false;
      }
    });

    safeHandler('seekbackward', allowDvr ? () => handleSkip(-10) : null);
    safeHandler('seekforward', allowDvr ? () => handleSkip(10) : null);

    return () => {
      safeHandler('play', null);
      safeHandler('pause', null);
      safeHandler('stop', null);
      safeHandler('enterpictureinpicture', null);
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
    pauseForSystemInterrupt,
  ]);

  // إدارة النافذة العائمة (PiP) وحماية الخلفية بدون قتل PiP اليدوي أو التلقائي
  useEffect(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      disablePictureInPicture?: boolean;
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
    }) | null;
    if (!video || !effectivePlaybackUrl) return;

    try {
      video.disablePictureInPicture = false;
      video.setAttribute('autopictureinpicture', '');
    } catch {
      // ignore
    }

    const clearHidePauseTimer = () => {
      if (hidePauseTimerRef.current !== null) {
        window.clearTimeout(hidePauseTimerRef.current);
        hidePauseTimerRef.current = null;
      }
    };

    const isVideoInPipNow = () =>
      document.pictureInPictureElement === video ||
      video.webkitPresentationMode === 'picture-in-picture' ||
      isInPipRef.current;

    const syncPipState = () => {
      const actuallyInPip =
        document.pictureInPictureElement === video ||
        video.webkitPresentationMode === 'picture-in-picture';
      isInPipRef.current = actuallyInPip;
      setIsInPip(actuallyInPip);
      if (!actuallyInPip && !pipPendingRef.current) {
        manualPipRef.current = false;
      }
    };

    const onEnterPip = () => {
      clearHidePauseTimer();
      pipPendingRef.current = false;
      manualPipRef.current = true;
      isInPipRef.current = true;
      setIsInPip(true);
    };

    const onLeavePip = () => {
      clearHidePauseTimer();
      isInPipRef.current = false;
      manualPipRef.current = false;
      pipPendingRef.current = false;
      setIsInPip(false);
    };

    const onWebkitPresentation = () => {
      const pipActive = video.webkitPresentationMode === 'picture-in-picture';
      isInPipRef.current = pipActive;
      setIsInPip(pipActive);
      if (pipActive) {
        clearHidePauseTimer();
        pipPendingRef.current = false;
        manualPipRef.current = true;
      } else {
        manualPipRef.current = false;
        pipPendingRef.current = false;
      }
    };

    const onNativePlay = () => {
      clearResumeRetryTimers();
      userIntentPlayingRef.current = true;
      setIsPlaying(true);
      if (document.visibilityState === 'visible') {
        audioCtxRef.current?.resume().catch(() => {});
      }
    };

    const onNativeEnded = () => {
      // When a rewound live-DVR recording catches up to the snapshot end, jump smoothly to live edge
      if (isDvrModeRef.current && !isReplayModeRef.current) {
        setIsDvrMode(false);
        setReloadNonce((n) => n + 1);
        setUserPlaying(true);
      }
    };

    // احترام الإيقاف الصريح من المستخدم أو من النظام (مكالمة / قفل)
    const onNativePause = () => {
      clearResumeRetryTimers();
      userIntentPlayingRef.current = false;
      setIsPlaying(false);
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'paused';
        } catch {
          // ignore
        }
      }
    };

    // عند مغادرة التطبيق أو التبويب: جرّب تلقائياً فتح نافذة PiP العائمة مثل يوتيوب وتيك توك، واستمر بتشغيل الصوت في الخلفية!
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearHidePauseTimer();
        if (!userIntentPlayingRef.current || video.paused || video.ended) return;
        if (isVideoInPipNow() || pipPendingRef.current || manualPipRef.current) return;
        try {
          video.disablePictureInPicture = false;
          if (
            typeof video.requestPictureInPicture === 'function' &&
            document.pictureInPictureEnabled !== false &&
            video.readyState >= 2
          ) {
            pipPendingRef.current = true;
            void video
              .requestPictureInPicture()
              .then(() => {
                isInPipRef.current = true;
                setIsInPip(true);
              })
              .catch(() => {
                // Keep playing audio in background even if browser disallows auto-PiP
              })
              .finally(() => {
                pipPendingRef.current = false;
              });
          } else if (typeof video.webkitSetPresentationMode === 'function') {
            try {
              video.webkitSetPresentationMode('picture-in-picture');
            } catch {
              // ignore
            }
          }
        } catch {
          // ignore
        }
        return;
      }
      clearHidePauseTimer();
      syncPipState();
      if (userIntentPlayingRef.current && !video.ended) {
        audioCtxRef.current?.resume().catch(() => {});
        if (video.paused) {
          void video.play().catch(() => {});
        }
      }
    };

    const onPageHideOrFreeze = () => {
      clearHidePauseTimer();
      if (!isVideoInPipNow()) {
        pauseForSystemInterrupt(true);
      }
    };

    const onWindowFocusOrShow = () => {
      clearHidePauseTimer();
      syncPipState();
    };

    syncPipState();

    video.addEventListener('enterpictureinpicture', onEnterPip);
    video.addEventListener('leavepictureinpicture', onLeavePip);
    video.addEventListener('webkitpresentationmodechanged', onWebkitPresentation);
    video.addEventListener('play', onNativePlay);
    video.addEventListener('pause', onNativePause);
    video.addEventListener('ended', onNativeEnded);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHideOrFreeze);
    document.addEventListener('freeze', onPageHideOrFreeze);
    window.addEventListener('focus', onWindowFocusOrShow);
    window.addEventListener('pageshow', onWindowFocusOrShow);

    return () => {
      clearHidePauseTimer();
      clearResumeRetryTimers();
      video.removeEventListener('enterpictureinpicture', onEnterPip);
      video.removeEventListener('leavepictureinpicture', onLeavePip);
      video.removeEventListener('webkitpresentationmodechanged', onWebkitPresentation);
      video.removeEventListener('play', onNativePlay);
      video.removeEventListener('pause', onNativePause);
      video.removeEventListener('ended', onNativeEnded);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHideOrFreeze);
      document.removeEventListener('freeze', onPageHideOrFreeze);
      window.removeEventListener('focus', onWindowFocusOrShow);
      window.removeEventListener('pageshow', onWindowFocusOrShow);
    };
  }, [effectivePlaybackUrl, clearResumeRetryTimers, pauseForSystemInterrupt, setUserPlaying]);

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
          setSnapshotNotice(
            lang === 'ar'
              ? 'تعذر حفظ اللقطة لهذا البث حالياً.'
              : 'Unable to capture a frame from this stream right now.'
          );
          scheduleUiTimeout(() => setSnapshotNotice(null), 2800);
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `respect-zone-${channel.slug}-${Date.now()}.png`;
        link.href = objectUrl;
        link.click();
        scheduleUiTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        setSnapshotNotice(lang === 'ar' ? 'تم حفظ لقطة الإطار' : 'Frame captured');
        scheduleUiTimeout(() => setSnapshotNotice(null), 2000);
      }, 'image/png');
    } catch {
      setSnapshotNotice(
        lang === 'ar'
          ? 'تعذر حفظ اللقطة لهذا البث حالياً.'
          : 'Unable to capture a frame from this stream right now.'
      );
      scheduleUiTimeout(() => setSnapshotNotice(null), 2800);
    }
  }, [channel.slug, lang, scheduleUiTimeout]);

  const hotkeysEnabled = siteConfig?.scriptHotkeys !== false;
  useEffect(() => {
    if (compact || !hotkeysEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        targetEl?.isContentEditable ||
        targetEl?.closest?.('[data-overlay-chat]')
      ) {
        return;
      }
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

  // معالجة اللمس والنقر بدقة: اللمس يظهر/يخفي شريط التحكم دون إيقاف البث الحي، والنقر بالفأرة يبدل التشغيل
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!effectivePlaybackUrl) return;
    if ((e.target as HTMLElement | null)?.closest?.('[data-overlay-chat]')) return;
    if (autoplayBlockedMuted && !mutedExternalRef.current) {
      handleOneTapUnmute(e);
    }

    if (settingsOpen) {
      setSettingsOpen(false);
      revealHudTemporarily();
      return;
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

    const isTouchPointer =
      lastPointerTypeRef.current === 'touch' || lastPointerTypeRef.current === 'pen';

    if (isTouchPointer || compact) {
      if (hudVisible && isPlaying) {
        setHudVisible(false);
      } else {
        revealHudTemporarily();
      }
    } else {
      mediaUnlocker.primeVideoElementSync(videoRef.current, volumeRef.current, isMuted);
      setUserPlaying((p) => !p);
      revealHudTemporarily();
    }
  };

  const handleSelectQuality = (opt: PlayerHudQualityOption | 'Auto') => {
    if (opt === 'Auto') {
      setSelectedQuality('Auto');
      writeNetPreferredQuality('Auto');
      setIsLocked(false);
      if (hlsRef.current) {
        const asc = PredictiveAbrController.sortLevelsAsc(toLevelInfoList(hlsRef.current.levels));
        const lockLowest = networkProfile === 'survivor' || networkProfile === 'weak-saver';
        const cap = lockLowest && asc.length > 0 ? asc[0].index : -1;
        hlsRef.current.autoLevelCapping = cap;
        hlsRef.current.currentLevel = -1;
      }
      setAdaptationState(
        networkProfile === 'survivor' || networkProfile === 'weak-saver' ? 'step-down' : 'stable'
      );
    } else {
      setSelectedQuality(opt.label);
      writeNetPreferredQuality(opt.label);
      setActiveQuality(opt.label);
      if (hlsRef.current) {
        hlsRef.current.currentLevel = opt.index;
      }
    }
    setSettingsOpen(false);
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
    setSettingsOpen(false);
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
        const asc = PredictiveAbrController.sortLevelsAsc(toLevelInfoList(hlsRef.current.levels));
        const lockLowest = networkProfile === 'survivor' || networkProfile === 'weak-saver';
        hlsRef.current.autoLevelCapping = lockLowest && asc.length > 0 ? asc[0].index : -1;
        hlsRef.current.currentLevel = -1;
      }
      setAdaptationState(
        networkProfile === 'survivor' || networkProfile === 'weak-saver' ? 'step-down' : 'stable'
      );
    }
  };

  const handleLoadCustomHls = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customHlsInput.trim();
    if (!trimmed.startsWith('https://')) {
      setStreamError(
        lang === 'ar' ? 'يجب أن يبدأ رابط البث بـ https://' : 'Stream URL must start with https://'
      );
      return;
    }
    mediaUnlocker.markUnlocked();
    setStreamError(null);
    setProxyError(null);
    setUseHlsProxyFallback(false);
    setOverrideHlsUrl(trimmed);
    setUserPlaying(true);
    setShowCustomHlsForm(false);
  };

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
    (channel.thumbnailUrl && !thumbBroken ? channel.thumbnailUrl : '');
  const stageBgPosX = Math.min(100, Math.max(0, Number(siteConfig?.playerStagePosX ?? 50)));
  const stageBgPosY = Math.min(100, Math.max(0, Number(siteConfig?.playerStagePosY ?? 50)));
  const stageBgOpacity = Math.min(100, Math.max(10, Number(siteConfig?.playerStageOpacity ?? 35))) / 100;
  const watermarkText = (siteConfig?.siteWatermarkText || '').trim();
  const hasSeekRange = seekEnd > seekStart + 1;
  const behindLiveSec = isDvrMode
    ? Math.max(0, Math.max(seekEnd, liveDvrDurationSec) - currentTime)
    : Math.max(0, seekEnd - currentTime);
  const isBehindLive = isDvrMode
    ? behindLiveSec > 8
    : !isReplayMode && !isVodDuration && behindLiveSec > 8;
  isBehindLiveRef.current = isBehindLive;

  return (
    <div className="space-y-3">
      {/* مسرح السينما الموحد */}
      <div
        ref={containerRef}
        onPointerDownCapture={(e) => {
          lastPointerTypeRef.current = e.pointerType || 'mouse';
        }}
        onMouseMove={() => {
          if (effectivePlaybackUrl && lastPointerTypeRef.current !== 'touch') {
            revealHudTemporarily();
          }
        }}
        onMouseLeave={() => {
          if (effectivePlaybackUrl && isPlaying && !settingsOpen && lastPointerTypeRef.current !== 'touch') {
            setHudVisible(false);
          }
        }}
        onClick={handleStageTap}
        className={`relative w-full aspect-video overflow-hidden bg-[#090710] group select-none ${
          isFullscreen
            ? 'rounded-none border-0'
            : 'sm:rounded-3xl border border-black/10 dark:border-white/[0.1] shadow-[0_24px_60px_-20px_rgba(11,11,15,0.8)]'
        }`}
      >
        <video
          ref={videoRef}
          crossOrigin={
            useHlsProxyFallback ||
            isDirectCorsReadyHost(effectivePlaybackUrl) ||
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
          {...({ 'x-webkit-airplay': 'allow', 'webkit-playsinline': 'true' } as Record<string, string>)}
          className={`w-full h-full bg-black block transition-[filter] duration-200 ${visualFilterClass} ${
            aspectMode === 'cover' ? 'object-cover' : 'object-contain'
          }`}
        />

        {watermarkText && !compact && effectivePlaybackUrl && (
          <div className="absolute top-14 end-4 z-10 pointer-events-none px-2.5 py-1 rounded-lg bg-black/50 border border-white/15 text-[10px] font-bold text-white/80 tracking-wide">
            {watermarkText}
          </div>
        )}

        {/* زر ذكي لفك الكتم بضغطة واحدة فقط إذا حظر المتصفح صوت التشغيل عند فتح الرابط مباشرة */}
        {autoplayBlockedMuted && effectivePlaybackUrl && !mutedExternal && (
          <button
            type="button"
            onClick={handleOneTapUnmute}
            className="absolute top-1/2 start-1/2 -translate-x-1/2 -translate-y-1/2 z-30 min-h-[46px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-2xl rs-pulse-glow rf-enter"
          >
            <VolumeIcon className="w-4 h-4" />
            <span>{isAr ? 'اضغط لتفعيل الصوت' : 'Tap to Unmute Audio'}</span>
          </button>
        )}

        {/* وميض تقديم/ترجيع بالنقر المزدوج */}
        {tapSkipFeedback && (
          <div
            className={`absolute top-1/2 -translate-y-1/2 z-30 pointer-events-none px-4 py-2 rounded-2xl bg-black/80 rf-glass text-white font-tabular text-sm font-bold border border-white/15 ${
              tapSkipFeedback === 'back' ? 'left-6' : 'right-6'
            }`}
          >
            {tapSkipFeedback === 'back' ? '« -10s' : '+10s »'}
          </div>
        )}

        {/* إشعار التقاط اللقطة أو حالة PiP (مخفي في وضع ملء الشاشة ومضبوط لمنتصف الشاشة في RTL) */}
        {snapshotNotice && !isFullscreen && (
          <div className="absolute top-14 inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
            <div className="px-4 py-1.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-bold shadow-lg max-w-[90%] text-center">
              {snapshotNotice}
            </div>
          </div>
        )}

        {/* تنبيه انقطاع الشبكة */}
        {isBrowserOffline && effectivePlaybackUrl && (
          <div className="absolute top-14 start-4 z-20 px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-[11px] font-bold flex items-center gap-2 pointer-events-none shadow-lg">
            <SignalIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isAr
                ? 'انقطع الإنترنت — سيُستأنف البث تلقائياً'
                : 'Offline — playback will resume automatically'}
            </span>
          </div>
        )}

        {/* مؤشر استعادة الاتصال فقط عند الانقطاع الفعلي — بدون إزعاج بصري أثناء التشغيل الطبيعي */}
        {hasRenderedFrame &&
          !isBrowserOffline &&
          reconnectingAttempt > 0 &&
          effectivePlaybackUrl &&
          !streamError && (
            <div className="absolute top-14 start-4 z-20 px-3 py-1.5 rounded-xl bg-black/75 rf-glass border border-white/15 text-white text-[11px] font-bold flex items-center gap-2 pointer-events-none">
              <span className="w-3 h-3 rounded-full border-2 border-[#8C00FF] border-t-transparent animate-spin" />
              <span>
                {isAr
                  ? `استعادة (${reconnectingAttempt}/${maxReconnects})...`
                  : `Reconnecting (${reconnectingAttempt}/${maxReconnects})...`}
              </span>
            </div>
          )}

        {/* مسرح القناة غير المتصلة أو جاري الاتصال — مطابق لصفحة 27 من دليل الهوية البصرية RESPECT ZONE */}
        {!effectivePlaybackUrl && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-0 flex flex-col items-center justify-center text-center bg-[#090710] overflow-hidden ${
              compact ? 'p-3' : 'p-4 sm:p-8'
            }`}
          >
            <RespectSkylineBackdrop className="absolute inset-0 w-full h-full object-cover" />

            {coverImage && (
              <img
                src={coverImage}
                alt={channel.displayName}
                referrerPolicy="no-referrer"
                decoding="async"
                onError={() => setThumbBroken(true)}
                style={{
                  objectPosition: `${stageBgPosX}% ${stageBgPosY}%`,
                  opacity: stageBgOpacity * 0.72,
                }}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none mix-blend-luminosity"
              />
            )}

            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(ellipse 82% 72% at 50% 45%, rgba(122,0,255,0.20) 0%, rgba(11,10,16,0.78) 65%, rgba(8,7,14,0.95) 100%)',
              }}
            />

            <div className={`relative z-10 w-full max-w-lg text-white ${compact ? 'space-y-2' : 'space-y-3 sm:space-y-4'}`}>
              {/* القفل البصري العلوي: خطوط أفقية + الشارة السداسية ثلاثية الأبعاد + RESPECT ZONE */}
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center justify-center gap-3 w-full">
                  <span
                    className={`h-px bg-gradient-to-r from-transparent to-[#C9A8FF]/70 ${
                      compact ? 'w-8' : 'w-12 sm:w-20'
                    }`}
                    aria-hidden="true"
                  />
                  <RespectHexBadge sizePx={compact ? 38 : 54} />
                  <span
                    className={`h-px bg-gradient-to-l from-transparent to-[#C9A8FF]/70 ${
                      compact ? 'w-8' : 'w-12 sm:w-20'
                    }`}
                    aria-hidden="true"
                  />
                </div>

                <RespectStackedWordmark
                  size={compact ? 'xs' : 'md'}
                  forceLightText
                  className="items-center text-center"
                />
              </div>

              {/* عنوان الحالة الرئيسي */}
              <div className="space-y-1">
                <h2
                  className={`font-display-rf font-extrabold text-white tracking-tight ${
                    compact ? 'text-sm sm:text-base' : 'text-lg sm:text-2xl'
                  }`}
                >
                  {refreshing || (isChannelLive && !proxyError)
                    ? isAr
                      ? 'جاري الاتصال بالبث المباشر...'
                      : 'Connecting to live stream...'
                    : isChannelLive
                      ? isAr
                        ? 'تعذر فتح تدفق البث حالياً'
                        : 'Stream temporarily unavailable'
                      : isAr
                        ? 'البث متوقف حالياً'
                        : 'Stream Offline'}
                </h2>

                {!compact && (
                  <p className="text-xs sm:text-sm font-bold text-[#C9A8FF]">
                    {refreshing || (isChannelLive && !proxyError)
                      ? isAr
                        ? `جاري تحضير بث ${channel.displayName} بأعلى جودة...`
                        : `Preparing ${channel.displayName} stream...`
                      : proxyError ||
                        (isAr
                          ? 'ترقبونا قريباً — يمكنك تحديث الحالة أو مشاهدة الإعادات بالأسفل'
                          : `${channel.displayName} is offline — stay tuned or watch VODs below`)}
                  </p>
                )}
              </div>

              {/* بطاقة القناة المدمجة + أزرار الإجراء الواضحة */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                {!compact && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/55 border border-white/15 text-xs font-bold text-white/95">
                    {channel.avatarUrl ? (
                      <img
                        src={channel.avatarUrl}
                        alt={channel.displayName}
                        referrerPolicy="no-referrer"
                        className={`w-6 h-6 rounded-full object-cover ring-1 ${
                          isChannelLive ? 'ring-emerald-400/80' : 'ring-white/25 grayscale-[30%]'
                        }`}
                      />
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-[#7A00FF]/45 flex items-center justify-center text-[10px]">
                        {channel.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate max-w-[140px]">{channel.displayName}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => refreshChannelStatus(true)}
                  disabled={refreshing}
                  className={`${
                    compact ? 'min-h-[36px] px-3 py-1 text-[11px]' : 'min-h-[44px] px-5 py-2 text-xs'
                  } rounded-xl rf-btn-primary font-bold inline-flex items-center gap-2 disabled:opacity-60`}
                >
                  <RefreshIcon className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{t.refreshStream}</span>
                </button>

                {isAdmin && !compact && (
                  <button
                    type="button"
                    onClick={() => setShowCustomHlsForm((v) => !v)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold text-white/90 transition-colors"
                  >
                    {showCustomHlsForm
                      ? isAr
                        ? 'إخفاء الرابط المخصص'
                        : 'Hide Custom HLS'
                      : isAr
                        ? 'رابط HLS مخصص'
                        : 'Custom HLS URL'}
                  </button>
                )}
              </div>

              {isAdmin && !compact && showCustomHlsForm && (
                <form
                  onSubmit={handleLoadCustomHls}
                  className="pt-1 flex flex-col sm:flex-row gap-2 max-w-sm mx-auto"
                >
                  <input
                    type="url"
                    dir="ltr"
                    value={customHlsInput}
                    onChange={(e) => setCustomHlsInput(e.target.value)}
                    placeholder={t.testCustomHlsPlaceholder}
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl bg-black/80 border border-white/20 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-[#8C00FF]"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#7A00FF] hover:bg-[#8C00FF] text-white text-xs font-bold whitespace-nowrap transition-colors"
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
            className="absolute inset-0 z-20 bg-[#0B0B0F]/92 rf-glass flex flex-col items-center justify-center gap-3.5 p-5 text-center text-white"
          >
            <p className="text-xs sm:text-sm text-rose-200 max-w-md">{streamError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  reconnectCountRef.current = 0;
                  proxyFallbackTriedRef.current = false;
                  authRefreshTriedRef.current = false;
                  setStreamError(null);
                  setProxyError(null);
                  if (isReplayMode && activeReplay) {
                    setUseHlsProxyFallback((p) => !p);
                    setReloadNonce((n) => n + 1);
                  } else {
                    setUseHlsProxyFallback((p) => !p);
                    setOverrideHlsUrl(null);
                    refreshChannelStatus(true);
                  }
                }}
                className="min-h-[44px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold inline-flex items-center gap-2"
              >
                <RefreshIcon className="w-4 h-4" />
                <span>{t.refreshStream}</span>
              </button>
              {isReplayMode && onExitReplay && (
                <button
                  type="button"
                  onClick={onExitReplay}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-bold transition-colors"
                >
                  {t.backToLive}
                </button>
              )}
            </div>
          </div>
        )}

        {/* مؤشر التحميل الأولي قبل ظهور أول إطار */}
        {!hasRenderedFrame &&
          (loadingStream || reconnectingAttempt > 0) &&
          effectivePlaybackUrl &&
          !streamError && (
            <div className="absolute inset-0 z-20 bg-[#0B0B0F]/85 rf-glass flex flex-col items-center justify-center gap-3 text-white p-6 pointer-events-none">
              <div className="w-10 h-10 rounded-full border-2 border-[#8C00FF] border-t-transparent animate-spin" />
              <p className="text-xs font-medium text-[#D6CFEC] text-center">
                {reconnectingAttempt > 0
                  ? isAr
                    ? `جاري استعادة البث (${reconnectingAttempt}/${maxReconnects})...`
                    : `Reconnecting stream (${reconnectingAttempt}/${maxReconnects})...`
                  : t.prebuffering}
              </p>
            </div>
          )}

        {/* واجهة التحكم السينمائية الموحدة داخل المشغّل */}
        {effectivePlaybackUrl && (
          <PlayerHudOverlay
            channel={channel}
            activeReplay={activeReplay}
            lang={lang}
            compact={compact}
            isFullscreen={isFullscreen}
            isTheater={isTheater}
            hasPlaybackUrl={Boolean(effectivePlaybackUrl)}
            hudVisible={hudVisible}
            isPlaying={isPlaying}
            isMuted={isMuted}
            volume={volume}
            playbackRate={playbackRate}
            aspectMode={aspectMode}
            visualPreset={visualPreset}
            audioPreset={audioPreset}
            networkProfile={networkProfile}
            smartContinuity={smartContinuity}
            useProxy={useHlsProxyFallback}
            isConnectionWeak={isConnectionWeak}
            selectedQuality={selectedQuality}
            activeQuality={activeQuality}
            isLocked={isLocked}
            levelOptions={levelOptions}
            isChannelLive={isChannelLive}
            liveViewers={liveViewers}
            uptimeText={uptimeText}
            showViewers={showViewers}
            showTelemetry={isAdmin && showTelemetry}
            isAdmin={isAdmin}
            liveDvrAvailable={Boolean(liveDvrInfo?.available)}
            liveDvrSubOnly={Boolean(liveDvrInfo?.subOnly)}
            liveDvrDurationSec={liveDvrDurationSec}
            isDvrMode={isDvrMode}
            dvrLoading={dvrLoading}
            telemetryOpen={isAdmin && telemetryOpen}
            stabilityScore={telemetry.stabilityScore}
            fps={telemetry.fps}
            bufferSeconds={bufferSeconds}
            bandwidthMbps={bandwidthMbps}
            allowDvr={allowDvr}
            allowSpeed={allowSpeed}
            allowAudioBoost={allowAudioBoost}
            allowSnapshot={allowSnapshot}
            allowSleep={allowSleep}
            allowCaptions={allowCaptionsPolicy}
            captionsActive={effectiveCaptions}
            hasSeekRange={hasSeekRange}
            seekStart={seekStart}
            seekEnd={seekEnd}
            currentTime={currentTime}
            isVodDuration={isVodDuration}
            isBehindLive={isBehindLive}
            behindLiveSec={behindLiveSec}
            sleepMinutes={sleepMinutes}
            isInPip={isInPip}
            refreshing={refreshing}
            bookmarkSavedFlash={bookmarkSavedFlash}
            settingsOpen={settingsOpen}
            onSetSettingsOpen={(open) => {
              setSettingsOpen(open);
              if (open) setHudVisible(true);
            }}
            onTogglePlay={() => {
              mediaUnlocker.primeVideoElementSync(videoRef.current, volumeRef.current, isMuted);
              setUserPlaying((p) => !p);
              revealHudTemporarily();
            }}
            onToggleMute={() => {
              mediaUnlocker.markUnlocked();
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (!nextMuted) {
                setAutoplayBlockedMuted(false);
                onUserUnmute?.();
              }
              revealHudTemporarily();
            }}
            onChangeVolume={(val) => {
              mediaUnlocker.markUnlocked();
              setVolume(val);
              if (val > 0 && isMuted) {
                setIsMuted(false);
                setAutoplayBlockedMuted(false);
                onUserUnmute?.();
              }
              revealHudTemporarily();
            }}
            onSeekTo={(val) => {
              handleSeekTo(val);
              revealHudTemporarily();
            }}
            onSkip={(delta) => {
              handleSkip(delta);
              revealHudTemporarily();
            }}
            onJumpToLive={() => {
              handleJumpToLive();
              revealHudTemporarily();
            }}
            onDvrJumpBack={(sec) => {
              handleDvrJumpBack(sec);
              revealHudTemporarily();
            }}
            onDvrJumpToStart={() => {
              handleDvrJumpToStart();
              revealHudTemporarily();
            }}
            onExitDvrToLive={() => {
              handleExitDvrToLive();
              revealHudTemporarily();
            }}
            onSelectQuality={handleSelectQuality}
            onBestQuality={handleBestQuality}
            onToggleLock={toggleLock}
            onSetPlaybackRate={(rate) => {
              setPlaybackRate(rate);
              writePlayerUserPrefsPatch({ playbackRate: rate === 1 ? undefined : rate });
            }}
            onToggleAspect={() =>
              setAspectMode((m) => {
                const next = m === 'contain' ? 'cover' : 'contain';
                writePlayerUserPrefsPatch({
                  aspectMode: next === (siteConfig?.playerDefaultAspect || 'contain') ? undefined : next,
                });
                return next;
              })
            }
            onSetVisualPreset={(preset) => {
              setVisualPreset(preset);
              writePlayerUserPrefsPatch({ visualPreset: preset === 'standard' ? undefined : preset });
            }}
            onSetAudioPreset={(preset) => {
              applyAudioBoostPreset(preset);
              writePlayerUserPrefsPatch({ audioPreset: preset === 'normal' ? undefined : preset });
            }}
            onSetSleepMinutes={setSleepMinutes}
            onSnapshotFrame={handleSnapshotFrame}
            onToggleCaptions={handleToggleCaptions}
            onSaveBookmark={
              onSaveBookmark
                ? () => {
                    onSaveBookmark(currentTime, effectivePlaybackUrl);
                    setBookmarkSavedFlash(true);
                    scheduleUiTimeout(() => setBookmarkSavedFlash(false), 1200);
                  }
                : undefined
            }
            onToggleNetworkProfile={() =>
              setNetworkProfile((p) => {
                const next = p === 'survivor' ? 'auto' : 'survivor';
                writePlayerUserPrefsPatch({ networkProfile: next === 'auto' ? undefined : next });
                return next;
              })
            }
            onSelectNetworkProfile={(profile) => {
              setNetworkProfile(profile);
              writePlayerUserPrefsPatch({ networkProfile: profile === 'auto' ? undefined : profile });
            }}
            onToggleSmartContinuity={() =>
              setSmartContinuity((v) => {
                const next = !v;
                writePlayerUserPrefsPatch({
                  smartContinuity: next === smartContinuityDefault ? undefined : next,
                });
                return next;
              })
            }
            onToggleProxy={() => setUseHlsProxyFallback((v) => !v)}
            hasCustomOverrides={
              selectedQuality !== 'Auto' ||
              isLocked ||
              networkProfile !== 'auto' ||
              smartContinuity !== smartContinuityDefault ||
              playbackRate !== 1 ||
              aspectMode !== (siteConfig?.playerDefaultAspect || 'contain') ||
              visualPreset !== 'standard' ||
              audioPreset !== 'normal' ||
              sleepMinutes > 0 ||
              useHlsProxyFallback
            }
            onResetAllToAuto={() => {
              clearPlayerUserPrefs();
              setSelectedQuality('Auto');
              setIsLocked(false);
              setNetworkProfile('auto');
              setSmartContinuity(smartContinuityDefault);
              setPlaybackRate(1);
              setAspectMode(siteConfig?.playerDefaultAspect || 'contain');
              setVisualPreset('standard');
              applyAudioBoostPreset('normal');
              setSleepMinutes(0);
              setUseHlsProxyFallback(false);
              if (hlsRef.current) {
                hlsRef.current.autoLevelCapping = -1;
                hlsRef.current.currentLevel = -1;
              }
              setAdaptationState('stable');
              setSnapshotNotice(
                lang === 'ar' ? 'تمت إعادة جميع الإعدادات إلى الوضع التلقائي' : 'All settings reset to Auto'
              );
              scheduleUiTimeout(() => setSnapshotNotice(null), 2000);
            }}
            onToggleTelemetry={() => {
              if (!isAdmin) return;
              setTelemetryOpen((o) => {
                const next = !o;
                if (next) setTelemetry(telemetryRef.current);
                return next;
              });
            }}
            onRefreshChannel={() => refreshChannelStatus(true)}
            onExitReplay={onExitReplay}
            onTogglePip={togglePiP}
            onToggleTheater={onToggleTheater}
            onToggleFullscreen={toggleFullscreen}
            onToggleOrientation={toggleOrientation}
            overlayChatEnabled={overlayChatEnabled}
            overlayChatOpen={overlayChatOpen}
            onToggleOverlayChat={onToggleOverlayChat}
            liveChannels={liveChannels}
            onSwitchChannel={onSwitchChannel}
          />
        )}

        {/* الشات العائم الزجاجي المموه داخل حاوية المشغّل نفسه حتى يعمل في ملء الشاشة والعرض العادي والمسرح */}
        {!compact && overlayChatSlot}
      </div>

      {/* لوحة الفحص والتليميتري العميقة — حصرية للمسؤولين فقط */}
      {isAdmin && !compact && !isFullscreen && showTelemetry && telemetryOpen && effectivePlaybackUrl && (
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
