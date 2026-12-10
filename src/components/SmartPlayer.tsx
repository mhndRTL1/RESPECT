import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { fetchKickChannel } from '../lib/kickApi';
import heroRoyalStageImg from '../assets/images/hero_royal_stage_1796593178939.jpg';
import { KickReplayItem, KickStreamItem, Language, SiteConfig } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { sanitizeMediaUrl } from './admin/adminShared';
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
}

type VideoVisualPreset = 'standard' | 'bright' | 'vivid' | 'night';
type AudioEqPreset = 'normal' | 'voice' | 'bass' | 'boost150' | 'boost200';

const STAGE_BACKDROP_URL = heroRoyalStageImg;
const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const reconnectCountRef = useRef(0);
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

  // Web Audio API للتحكم بالمضخم والـ EQ عند طلب المستخدم
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);

  const [pinnedStreamUrl, setPinnedStreamUrl] = useState<string | null>(channel.playbackUrl);
  const pinnedStreamUrlRef = useRef<string | null>(channel.playbackUrl);
  pinnedStreamUrlRef.current = pinnedStreamUrl;
  const [overrideHlsUrl, setOverrideHlsUrl] = useState<string | null>(null);
  const [useHlsProxyFallback, setUseHlsProxyFallback] = useState(false);

  const [isPlaying, setIsPlaying] = useState(true);
  const userIntentPlayingRef = useRef(true);
  const isInPipRef = useRef(false);
  const resumeRetryTimersRef = useRef<number[]>([]);
  const [isInPip, setIsInPip] = useState(false);
  const [isMuted, setIsMuted] = useState(mutedExternal);
  const [volume, setVolume] = useState(0.85);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [aspectMode, setAspectMode] = useState<'contain' | 'cover'>(
    siteConfig?.playerDefaultAspect || 'contain'
  );
  const [visualPreset, setVisualPreset] = useState<VideoVisualPreset>('standard');
  const [audioPreset, setAudioPreset] = useState<AudioEqPreset>('normal');
  const [selectedQuality, setSelectedQuality] = useState(
    defaultQuality || siteConfig?.playerDefaultQuality || 'Auto'
  );
  const [activeQuality, setActiveQuality] = useState('Auto');
  const [isLocked, setIsLocked] = useState(false);
  const [smartContinuity, setSmartContinuity] = useState(smartContinuityDefault);
  const [levelOptions, setLevelOptions] = useState<QualityLevelOption[]>([]);
  const [bufferSeconds, setBufferSeconds] = useState(0);
  const [loadingStream, setLoadingStream] = useState(false);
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
  const [fsControlsVisible, setFsControlsVisible] = useState(false);
  const [tapSkipFeedback, setTapSkipFeedback] = useState<'back' | 'fwd' | null>(null);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [customHlsInput, setCustomHlsInput] = useState('');
  const [thumbBroken, setThumbBroken] = useState(false);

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

  const scheduleUiTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      uiTimersRef.current.delete(id);
      fn();
    }, ms);
    uiTimersRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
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
  const maxReconnects = Math.max(1, Math.min(20, siteConfig?.autoReconnectLimit ?? 6));

  const handleToggleCaptions = useCallback(() => {
    if (!allowCaptionsPolicy) return;
    const next = !effectiveCaptions;
    setLocalCaptions(next);
    onToggleCaptions?.(next);
  }, [allowCaptionsPolicy, effectiveCaptions, onToggleCaptions]);

  const isReplayMode = Boolean(activeReplay?.playbackUrl);
  const effectivePlaybackUrl = activeReplay?.playbackUrl || overrideHlsUrl || pinnedStreamUrl;

  useEffect(() => {
    setIsMuted(mutedExternal);
  }, [mutedExternal]);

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

  // عند تغيير القناة فقط يتم إعادة ضبط الحالة وتثبيت الرابط الجديد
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
      reconnectCountRef.current = 0;
      setThumbBroken(false);
      setUserPlaying(true);
      setPlaybackRate(1);
      setCurrentTime(0);
      setSeekStart(0);
      setSeekEnd(0);
      setShowQualityMenu(false);
      setShowToolsMenu(false);
    } else if (!pinnedStreamUrlRef.current && channel.playbackUrl) {
      setPinnedStreamUrl(channel.playbackUrl);
    }
  }, [channel.slug, channel.playbackUrl, channel.viewersCount, channel.isLive, setUserPlaying]);

  useEffect(() => {
    setUseHlsProxyFallback(false);
    setStreamError(null);
    setReconnectingAttempt(0);
    setCurrentTime(0);
    setSeekStart(0);
    setSeekEnd(0);
    setUserPlaying(true);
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

      // تفعيل نفس النطاق عند الضرورة حتى يعمل Web Audio بأمان دون كتم CORS
      if (!useHlsProxyFallback) {
        setUseHlsProxyFallback(true);
      }

      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    [useHlsProxyFallback]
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

        if (res.channel.playbackUrl && (forceReloadStream || !pinnedStreamUrl)) {
          setPinnedStreamUrl(res.channel.playbackUrl);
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

  // مزامنة هادئة لعدد المشاهدين كل 90 ثانية (تخضع للتحكم بالسكربتات)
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

  // مزامنة التوقيت وشريط DVR
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectivePlaybackUrl) return;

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
    };

    video.addEventListener('timeupdate', syncTimeline);
    video.addEventListener('progress', syncTimeline);
    video.addEventListener('durationchange', syncTimeline);
    video.addEventListener('loadedmetadata', syncTimeline);
    video.addEventListener('seeked', syncTimeline);

    return () => {
      video.removeEventListener('timeupdate', syncTimeline);
      video.removeEventListener('progress', syncTimeline);
      video.removeEventListener('durationchange', syncTimeline);
      video.removeEventListener('loadedmetadata', syncTimeline);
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

  // تهيئة hls.js فائقة الاستقرار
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
    setBandwidthMbps(null);
    setStreamError(null);
    setReconnectingAttempt(0);

    if (!effectivePlaybackUrl) {
      video.removeAttribute('src');
      video.load();
      setLoadingStream(false);
      return;
    }

    const isDirectMp4 = /\.mp4(\?|$)/i.test(effectivePlaybackUrl);
    const shouldUseProxy = useHlsProxyFallback;
    const targetStreamUrl = shouldUseProxy
      ? `/api/hls-proxy?url=${encodeURIComponent(effectivePlaybackUrl)}`
      : effectivePlaybackUrl;
    setLoadingStream(true);

    if (isDirectMp4) {
      video.src = targetStreamUrl;
      const onMp4Loaded = () => {
        setLoadingStream(false);
        setProxyError(null);
        setStreamError(null);
        setActiveQuality('MP4');
        video.playbackRate = playbackRateRef.current;
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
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

    const lowLatency = Boolean(siteConfig?.scriptHlsLowLatency);
    const maxBufferSec = Math.min(90, Math.max(15, Number(siteConfig?.hlsMaxBufferSec ?? 45)));

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: lowLatency,
        maxBufferLength: maxBufferSec,
        maxMaxBufferLength: Math.max(maxBufferSec * 2, 60),
        backBufferLength: isReplayMode ? 90 : 60,
        liveSyncDurationCount: lowLatency ? 2 : 4,
        liveMaxLatencyDurationCount: lowLatency ? 8 : 16,
        maxBufferHole: 0.5,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 10,
        highBufferWatchdogPeriod: 3,
        fragLoadingMaxRetry: 8,
        fragLoadingRetryDelay: 450,
        fragLoadingTimeOut: 18000,
        manifestLoadingMaxRetry: 6,
        manifestLoadingRetryDelay: 450,
        manifestLoadingTimeOut: 14000,
        levelLoadingTimeOut: 14000,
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
          }))
          .sort((a, b) => parseInt(b.label, 10) - parseInt(a.label, 10));

        setLevelOptions(mapped);
        const preferred = defaultQualityRef.current;
        if (preferred && preferred !== 'Auto') {
          const match = mapped.find((m) => m.label === preferred);
          if (match) {
            hls.currentLevel = match.index;
            setSelectedQuality(match.label);
            setActiveQuality(match.label);
          }
        }
        if (!captionsRef.current) {
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
        }
        video.playbackRate = playbackRateRef.current;
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          setActiveQuality(`${lvl.height}p${lvl.frameRate && lvl.frameRate >= 50 ? '60' : ''}`);
        }
      });

      hls.on(Hls.Events.FRAG_LOADED, (_e, data) => {
        reconnectCountRef.current = 0;
        setReconnectingAttempt(0);
        const stats = data.frag?.stats;
        if (stats && stats.total && stats.loading.end > stats.loading.start) {
          const durationSec = (stats.loading.end - stats.loading.start) / 1000;
          const mbps = (stats.total * 8) / (durationSec * 1_000_000);
          setBandwidthMbps(Number(Math.min(120, Math.max(0.2, mbps)).toFixed(1)));
        }
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (!shouldUseProxy && !useHlsProxyFallback) {
            setUseHlsProxyFallback(true);
            return;
          }

          if (reconnectCountRef.current < maxReconnects) {
            reconnectCountRef.current += 1;
            const attempt = reconnectCountRef.current;
            setReconnectingAttempt(attempt);
            const delayMs = Math.min(4000, attempt * 750);
            reconnectTimerRef.current = window.setTimeout(() => {
              if (attempt === 4 && !isReplayMode) {
                refreshFnRef.current(true);
              } else {
                hls.startLoad();
              }
            }, delayMs);
            return;
          }

          setReconnectingAttempt(0);
          setLoadingStream(false);
          setStreamError(
            langRef.current === 'ar'
              ? 'انقطع البث بسبب تقلب الاتصال — اضغط لإعادة الاتصال.'
              : 'Stream connection lost — tap to reconnect.'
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
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = targetStreamUrl;
      const onLoaded = () => {
        setLoadingStream(false);
        setProxyError(null);
        video.playbackRate = playbackRateRef.current;
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      };
      const onError = () => {
        if (!shouldUseProxy && !useHlsProxyFallback) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePlaybackUrl, useHlsProxyFallback, maxReconnects, siteConfig?.scriptHlsLowLatency, siteConfig?.hlsMaxBufferSec]);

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

  // مراقبة صحة المخزن المؤقت والاستمرارية الذكية
  useEffect(() => {
    if (!effectivePlaybackUrl) return;
    const interval = setInterval(() => {
      const video = videoRef.current;
      let currentBuffer = 0;
      if (video && video.buffered.length > 0) {
        const end = video.buffered.end(video.buffered.length - 1);
        currentBuffer = Math.max(0, Number((end - video.currentTime).toFixed(1)));
      }
      setBufferSeconds(currentBuffer);

      if (isLocked) {
        setAdaptationState('locked');
        return;
      }

      if (!smartContinuity || selectedQuality !== 'Auto' || !hlsRef.current || levelOptions.length < 2) {
        setAdaptationState('stable');
        return;
      }

      const hls = hlsRef.current;
      const lowestIdx = levelOptions[levelOptions.length - 1]?.index;
      if (currentBuffer > 0 && currentBuffer < 5 && bandwidthMbps !== null && bandwidthMbps < 3.5 && lowestIdx !== undefined) {
        hls.autoLevelCapping = lowestIdx;
        setAdaptationState('step-down');
      } else if (currentBuffer >= 12 && (bandwidthMbps === null || bandwidthMbps >= 8)) {
        hls.autoLevelCapping = -1;
        setAdaptationState('step-up');
      } else {
        setAdaptationState('stable');
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [effectivePlaybackUrl, isLocked, smartContinuity, selectedQuality, levelOptions, bandwidthMbps]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectivePlaybackUrl) return;
    video.muted = isMuted;
    video.volume = volume;
    video.playbackRate = playbackRate;
    if (isPlaying) {
      audioCtxRef.current?.resume().catch(() => {});
      video.play().catch(() => {
        if (!video.muted && !isInPipRef.current && document.visibilityState === 'visible') {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        }
      });
    } else {
      video.pause();
    }
  }, [isPlaying, isMuted, volume, playbackRate, effectivePlaybackUrl]);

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

  // التقاط لقطة شاشة لإطار البث الحالي كصورة PNG بدون حظر الذاكرة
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
        link.download = `respect-fans-${channel.slug}-${Date.now()}.png`;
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
        setIsMuted((prev) => {
          const next = !prev;
          if (!next) onUserUnmute?.();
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

  // معالجة اللمس والنقر بدقة بدون أي تعارض بين touchstart و click
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!effectivePlaybackUrl) return;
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
      // في الوضع العادي: نقرة واحدة على الفيديو توقف/تشغّل بسلاسة، بينما شريط التحكم السفلي ثابت دائماً!
      setUserPlaying((p) => !p);
    }
  };

  const handleSelectQuality = (opt: QualityLevelOption | 'Auto') => {
    if (opt === 'Auto') {
      setSelectedQuality('Auto');
      setIsLocked(false);
      setAdaptationState('stable');
      if (hlsRef.current) {
        hlsRef.current.autoLevelCapping = -1;
        hlsRef.current.currentLevel = -1;
      }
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
      setAdaptationState('stable');
      if (hlsRef.current) hlsRef.current.currentLevel = -1;
    }
  };

  const handleLoadCustomHls = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customHlsInput.trim();
    if (!trimmed.startsWith('https://')) {
      setStreamError(lang === 'ar' ? 'يجب أن يبدأ رابط البث بـ https://' : 'Stream URL must start with https://');
      return;
    }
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
    if (adaptationState === 'locked') return lang === 'ar' ? 'مثبّتة' : 'Locked';
    if (adaptationState === 'step-down') return lang === 'ar' ? 'تخفيف ذكي' : 'Stepping Down';
    if (adaptationState === 'step-up') return lang === 'ar' ? 'ترقية ذكية' : 'Stepping Up';
    return lang === 'ar' ? 'مستقر' : 'Stable';
  }, [adaptationState, activeReplay?.kind, isReplayMode, lang, t.clipsLabel, t.vodsLabel]);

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

  // قائمة التحكم المشتركة بين الشريط الثابت أسفل الفيديو وشريط ملء الشاشة
  const renderControlsDeck = (insideFullscreen: boolean) => (
    <div
      onClick={(e) => e.stopPropagation()}
      className={
        insideFullscreen
          ? `absolute inset-x-3 bottom-3 z-30 rounded-2xl bg-black/70 rf-glass border border-white/15 px-3.5 py-2.5 space-y-2 transition-all duration-200 ${
              fsControlsVisible || !isPlaying || showQualityMenu || showToolsMenu
                ? 'opacity-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 translate-y-3 pointer-events-none'
            }`
          : 'rf-surface rf-glass rounded-2xl px-3 sm:px-4 py-2.5 space-y-2'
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
            className="flex-1 accent-[#6C2BD9] cursor-pointer h-1.5"
          />
          <span className="min-w-[46px] text-center opacity-70">
            {isVodDuration || isReplayMode
              ? formatMediaTime(seekEnd)
              : formatMediaTime(seekEnd - seekStart)}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* أزرار التشغيل والصوت والتقديم/الترجيع */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setUserPlaying((p) => !p)}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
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
                className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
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
                className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-tabular font-bold transition-colors whitespace-nowrap shrink-0 ${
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
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (!nextMuted) onUserUnmute?.();
            }}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
              insideFullscreen
                ? 'bg-white/10 hover:bg-white/20 text-white'
                : 'rf-surface-soft hover:border-purple-400/50'
            }`}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <MuteIcon className="w-5 h-5" /> : <VolumeIcon className="w-5 h-5" />}
          </button>

          {!compact && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setVolume(val);
                if (val > 0 && isMuted) {
                  setIsMuted(false);
                  onUserUnmute?.();
                }
              }}
              aria-label="Volume"
              className="w-16 sm:w-20 accent-[#6C2BD9] cursor-pointer hidden sm:block"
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

        {/* أدوات الجودة والصورة واللقطة والملء */}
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

          {/* قائمة مضخم الصوت وإضاءة الفيديو ومؤقت الإيقاف */}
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
                <div className="absolute bottom-11 end-0 w-64 rounded-2xl bg-[#1A0D36]/95 rf-glass border border-purple-300/25 p-3 shadow-2xl space-y-3 z-40 text-xs text-white">
                  {allowAudioBoost && (
                    <div className="space-y-1.5">
                      <div className="font-bold text-purple-200 flex items-center gap-1.5">
                        <ZapIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span>{t.audioBoost}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['normal', lang === 'ar' ? 'عادي' : 'Normal'],
                            ['voice', lang === 'ar' ? 'صوت واضح' : 'Voice'],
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
                                ? 'bg-[#6C2BD9] text-white'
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
                          ['standard', lang === 'ar' ? 'افتراضي' : 'Default'],
                          ['bright', lang === 'ar' ? 'إضاءة +20%' : 'Bright'],
                          ['vivid', lang === 'ar' ? 'تباين حاد' : 'Vivid'],
                          ['night', lang === 'ar' ? 'مريح للعين' : 'Night Soft'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setVisualPreset(id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                            visualPreset === id
                              ? 'bg-[#6C2BD9] text-white'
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
                        {sleepMinutes > 0 ? `${sleepMinutes}m` : lang === 'ar' ? 'إيقاف' : 'Off'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* منتقي الجودة */}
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
                <div className="absolute bottom-11 end-0 w-56 rounded-2xl bg-[#1A0D36]/95 rf-glass border border-purple-300/25 p-2 shadow-2xl space-y-1 z-40 text-xs text-white">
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
                      selectedQuality === 'Auto' ? 'bg-[#6C2BD9] text-white' : 'hover:bg-white/10'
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
                        selectedQuality === lvl.label ? 'bg-[#6C2BD9] text-white' : 'hover:bg-white/10'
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
              title={lang === 'ar' ? 'صورة داخل صورة (استمرار الصوت)' : 'Picture in Picture'}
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
      {/* شريط البث الثابت الظاهر دائماً بدون الحاجة لأي ضغطة مطولة */}
      {!compact && !isFullscreen && (
        <div className="rf-surface rf-glass rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  isReplayMode
                    ? 'bg-amber-400'
                    : isChannelLive
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-purple-400/50'
                }`}
              />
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
                <EyeIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC]" />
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

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-purple-800/80 dark:text-purple-200/80">
            {showTelemetry && effectivePlaybackUrl && (
              <>
                <span className="font-tabular font-bold text-[#6C2BD9] dark:text-[#C4B5FD]">
                  {activeQuality}
                </span>
                <span className="hidden sm:inline font-tabular">
                  {t.bufferHealth}: {bufferSeconds}s
                </span>
                {bandwidthMbps !== null && (
                  <span className="hidden md:inline font-tabular">{bandwidthMbps} Mbps</span>
                )}
              </>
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
            : 'rounded-3xl border border-purple-500/20 shadow-2xl bg-[#090312]'
        }`}
      >
        <video
          ref={videoRef}
          crossOrigin={useHlsProxyFallback ? 'anonymous' : undefined}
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

        {/* وميض تقديم/ترجيع بالنقر المزدوج */}
        {tapSkipFeedback && (
          <div
            className={`absolute top-1/2 -translate-y-1/2 z-30 pointer-events-none px-4 py-2 rounded-2xl bg-black/70 rf-glass text-white font-tabular text-sm font-bold ${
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

        {/* واجهة التحميل أو عدم اتصال القناة */}
        {!effectivePlaybackUrl && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 flex flex-col items-center justify-center p-4 sm:p-6 text-center bg-[#120726]"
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
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D071A] via-[#1C0D38]/80 to-[#0D071A]/50" />

            <div className="relative z-10 max-w-md w-full space-y-3.5 text-white">
              <div className="text-lg sm:text-xl font-display-rf font-extrabold text-white drop-shadow">
                {refreshing || (isChannelLive && !proxyError)
                  ? lang === 'ar'
                    ? 'جاري الاتصال بالبث المباشر...'
                    : 'Connecting to live stream...'
                  : isChannelLive
                    ? lang === 'ar'
                      ? 'تعذر فتح تدفق البث حالياً'
                      : 'Stream temporarily unavailable'
                    : lang === 'ar'
                      ? 'القناة غير متصلة الآن'
                      : 'Channel Offline'}
              </div>
              <p className="text-xs sm:text-sm text-purple-100/85 leading-relaxed">
                {refreshing || (isChannelLive && !proxyError)
                  ? lang === 'ar'
                    ? `يتم الآن تحضير بث ${channel.displayName} للتشغيل الفوري...`
                    : `Preparing ${channel.displayName} live stream...`
                  : proxyError ||
                    (lang === 'ar'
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
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#0D071A]/75 border border-purple-300/25 text-xs text-white placeholder:text-purple-200/50 focus:outline-none focus:border-[#C084FC]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-purple-500/35 hover:bg-purple-500/55 border border-purple-300/30 text-xs font-bold whitespace-nowrap transition-colors"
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
            className="absolute inset-0 z-20 bg-[#0D071A]/90 rf-glass flex flex-col items-center justify-center gap-3 p-5 text-center text-white"
          >
            <p className="text-xs sm:text-sm text-rose-200 max-w-md">{streamError}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  reconnectCountRef.current = 0;
                  setStreamError(null);
                  setProxyError(null);
                  setUseHlsProxyFallback(false);
                  if (isReplayMode && activeReplay) {
                    setUseHlsProxyFallback(true);
                  } else {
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

        {/* مؤشر تحميل هيكلية (Skeleton) أو إعادة اتصال */}
        {(loadingStream || reconnectingAttempt > 0) && effectivePlaybackUrl && !streamError && (
          <div className="absolute inset-0 z-20 bg-[#0D071A]/70 rf-glass flex flex-col items-center justify-center gap-3 text-white p-6 pointer-events-none">
            <div className="w-10 h-10 rounded-full border-2 border-[#A855F7] border-t-transparent animate-spin" />
            <p className="text-xs font-medium text-purple-100 text-center">
              {reconnectingAttempt > 0
                ? lang === 'ar'
                  ? `جاري استعادة البث (${reconnectingAttempt}/${maxReconnects})...`
                  : `Reconnecting stream (${reconnectingAttempt}/${maxReconnects})...`
                : t.prebuffering}
            </p>
            <div className="w-48 space-y-1.5 animate-pulse">
              <div className="h-1.5 rounded-full bg-purple-300/25" />
              <div className="h-1.5 w-32 mx-auto rounded-full bg-purple-300/15" />
            </div>
          </div>
        )}

        {/* أزرار التحكم داخل ملء الشاشة فقط أو في الوضع المصغر للمشاهدة المتعددة */}
        {effectivePlaybackUrl && (isFullscreen || compact) && renderControlsDeck(true)}
      </div>

      {/* شريط التحكم الثابت الدائم أسفل الفيديو في الوضع الطبيعي ووضع السينما */}
      {effectivePlaybackUrl && !isFullscreen && !compact && renderControlsDeck(false)}

      {/* شريط جودة التكيف والبيانات أسفل لوحة التحكم */}
      {!compact && !isFullscreen && showTelemetry && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-purple-800/75 dark:text-purple-200/75">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <SignalIcon className="w-3.5 h-3.5 text-[#6C2BD9] dark:text-[#C084FC]" />
              <span>
                {t.adaptationIndicator}: {adaptationLabel}
              </span>
            </span>
            {audioPreset !== 'normal' && (
              <span className="font-bold text-amber-500">EQ: {audioPreset.toUpperCase()}</span>
            )}
            {sleepMinutes > 0 && (
              <span className="font-tabular font-bold text-purple-600 dark:text-purple-300">
                ⏱ {sleepMinutes}m
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSmartContinuity((v) => !v)}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
              smartContinuity
                ? 'bg-[#6C2BD9]/15 text-[#6C2BD9] dark:text-[#C4B5FD]'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            {t.smartContinuity}: {smartContinuity ? 'ON' : 'OFF'}
          </button>
        </div>
      )}
    </div>
  );
};

export const SmartPlayer = React.memo(SmartPlayerInner);
