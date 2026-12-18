/**
 * RESPECT LIVE — Adaptive Stream Resilience Engine
 * Pure, framework-agnostic streaming algorithms engineered for
 * weak Wi-Fi, packet-lossy cellular links, micro-outages, and low-end devices.
 */

export type NetworkProfile = 'auto' | 'survivor' | 'weak-saver' | 'low-latency';
export type LinkQualityClass = 'excellent' | 'good' | 'jittery' | 'weak' | 'critical' | 'offline';
export type RouteKind = 'direct' | 'proxy';

export interface DeviceCapabilityProfile {
  isLowEnd: boolean;
  isUltraLowEnd: boolean;
  deviceMemoryGb: number | null;
  hardwareCores: number | null;
  saveData: boolean;
  maxBufferSizeBytes: number;
  maxBufferLengthCapSec: number;
  backBufferCapSec: number;
  /** Suggested max video height on low-end CPUs/RAM to prevent thermal throttling & OOM */
  deviceMaxHeightCap: number | null;
  preferWorker: boolean;
}

export interface BandwidthSample {
  bytes: number;
  ttfbMs: number;
  transferMs: number;
  totalMs: number;
  fragDurationSec?: number;
}

export interface LevelInfo {
  index: number;
  bitrate: number;
  height: number;
  frameRate?: number;
}

export interface AbrDecision {
  targetLevelIndex: number;
  reason: 'stable' | 'step-down-runway' | 'step-down-danger' | 'step-up-healthy' | 'cap-device' | 'cap-profile' | 'locked';
  shouldCap: boolean;
}

export function parseJwtExpiryMs(urlStr: string | null | undefined): number | null {
  if (!urlStr) return null;
  try {
    const token = new URL(urlStr).searchParams.get('token');
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as { exp?: unknown };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0) {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

export function isDirectCorsReadyHost(urlStr: string | null | undefined): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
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

export function isAllowlistedProxyTarget(urlStr: string | null | undefined): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.live-video.net') ||
      host === 'stream.kick.com' ||
      host.endsWith('.stream.kick.com') ||
      host === 'clips.kick.com' ||
      host.endsWith('.clips.kick.com') ||
      host.endsWith('.kick.com')
    );
  } catch {
    return false;
  }
}

export function unwrapProxiedUrl(urlStr: string): string | null {
  if (!urlStr.includes('/api/hls-proxy?')) return null;
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(urlStr, origin);
    const target = parsed.searchParams.get('url');
    return target && target.startsWith('https://') ? target : null;
  } catch {
    return null;
  }
}

/** Strips query string to compare master playlist identity across JWT rotations */
export function getUrlIdentityKey(urlStr: string | null | undefined): string | null {
  if (!urlStr) return null;
  try {
    const unwrapped = unwrapProxiedUrl(urlStr) || urlStr;
    const parsed = new URL(unwrapped);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

/**
 * Contiguous forward buffer calculation (fixes gap-illusion bug where a hole
 * caused fallback to lastEnd - currentTime).
 */
export function computeAccurateBufferAhead(
  buffered: { length: number; start: (i: number) => number; end: (i: number) => number } | null | undefined,
  currentTime: number
): { contiguousSec: number; gapAheadSec: number | null; nextRangeStartSec: number | null } {
  if (!buffered || buffered.length === 0 || !Number.isFinite(currentTime)) {
    return { contiguousSec: 0, gapAheadSec: null, nextRangeStartSec: null };
  }

  let nextGapStart: number | null = null;
  for (let i = 0; i < buffered.length; i += 1) {
    const s = buffered.start(i);
    const e = buffered.end(i);
    if (currentTime >= s - 0.15 && currentTime <= e) {
      return {
        contiguousSec: Math.max(0, Number((e - currentTime).toFixed(2))),
        gapAheadSec: null,
        nextRangeStartSec: null,
      };
    }
    if (s > currentTime + 0.15 && (nextGapStart === null || s < nextGapStart)) {
      nextGapStart = s;
    }
  }

  return {
    contiguousSec: 0,
    gapAheadSec: nextGapStart !== null ? Number((nextGapStart - currentTime).toFixed(2)) : null,
    nextRangeStartSec: nextGapStart,
  };
}

export function detectDeviceProfile(): DeviceCapabilityProfile {
  if (typeof navigator === 'undefined') {
    return {
      isLowEnd: false,
      isUltraLowEnd: false,
      deviceMemoryGb: null,
      hardwareCores: null,
      saveData: false,
      maxBufferSizeBytes: 60 * 1000 * 1000,
      maxBufferLengthCapSec: 60,
      backBufferCapSec: 30,
      deviceMaxHeightCap: null,
      preferWorker: true,
    };
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    connection?: { saveData?: boolean };
  };

  const mem = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : null;
  const cores =
    typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : null;
  const saveData = Boolean(nav.connection?.saveData);

  const isUltraLowEnd = Boolean((mem !== null && mem <= 2) || (cores !== null && cores <= 2));
  const isLowEnd = Boolean(
    isUltraLowEnd ||
      (mem !== null && mem <= 4) ||
      (cores !== null && cores <= 4) ||
      saveData
  );

  if (isUltraLowEnd) {
    return {
      isLowEnd: true,
      isUltraLowEnd: true,
      deviceMemoryGb: mem,
      hardwareCores: cores,
      saveData,
      maxBufferSizeBytes: 24 * 1000 * 1000,
      maxBufferLengthCapSec: 32,
      backBufferCapSec: 10,
      deviceMaxHeightCap: 720,
      preferWorker: false,
    };
  }

  if (isLowEnd) {
    return {
      isLowEnd: true,
      isUltraLowEnd: false,
      deviceMemoryGb: mem,
      hardwareCores: cores,
      saveData,
      maxBufferSizeBytes: 38 * 1000 * 1000,
      maxBufferLengthCapSec: 45,
      backBufferCapSec: 16,
      deviceMaxHeightCap: saveData ? 480 : null,
      preferWorker: true,
    };
  }

  return {
    isLowEnd: false,
    isUltraLowEnd: false,
    deviceMemoryGb: mem,
    hardwareCores: cores,
    saveData,
    maxBufferSizeBytes: 70 * 1000 * 1000,
    maxBufferLengthCapSec: 60,
    backBufferCapSec: 30,
    deviceMaxHeightCap: null,
    preferWorker: true,
  };
}

/**
 * Dual-timescale EWMA bandwidth + RTT jitter + buffer drain velocity estimator.
 * Rejects browser cache hits & tiny control segments to prevent bitrate thrashing.
 */
export class AdaptiveBandwidthEstimator {
  private fastMbps: number | null = null;
  private slowMbps: number | null = null;
  private ttfbEmaMs: number | null = null;
  private jitterEmaMs = 0;
  private lastBufferSample: { sec: number; ts: number } | null = null;
  private drainVelocity = 0;
  private stallStreak = 0;
  private healthyFragStreak = 0;

  public reset(initialMbps?: number | null): void {
    this.fastMbps = initialMbps ?? null;
    this.slowMbps = initialMbps ?? null;
    this.ttfbEmaMs = null;
    this.jitterEmaMs = 0;
    this.lastBufferSample = null;
    this.drainVelocity = 0;
    this.stallStreak = 0;
    this.healthyFragStreak = 0;
  }

  public recordSample(sample: BandwidthSample): { accepted: boolean; safeMbps: number | null } {
    const ttfb = Math.max(0, Number.isFinite(sample.ttfbMs) ? sample.ttfbMs : 0);
    if (ttfb >= 10 && ttfb <= 30_000) {
      if (this.ttfbEmaMs === null) {
        this.ttfbEmaMs = ttfb;
        this.jitterEmaMs = 0;
      } else {
        const diff = Math.abs(ttfb - this.ttfbEmaMs);
        this.ttfbEmaMs = this.ttfbEmaMs * 0.78 + ttfb * 0.22;
        this.jitterEmaMs = this.jitterEmaMs * 0.75 + diff * 0.25;
      }
    }

    if (sample.bytes < 16_384 || sample.transferMs < 35) {
      return { accepted: false, safeMbps: this.getSafeBandwidthMbps() };
    }

    const effectiveSec = Math.max(0.04, sample.transferMs / 1000);
    const instantMbps = Math.min(120, Math.max(0.05, (sample.bytes * 8) / (effectiveSec * 1_000_000)));

    if (this.fastMbps === null || this.slowMbps === null) {
      this.fastMbps = instantMbps;
      this.slowMbps = instantMbps;
    } else {
      const fastAlpha = instantMbps < this.fastMbps ? 0.4 : 0.22;
      const slowAlpha = instantMbps < this.slowMbps ? 0.18 : 0.12;
      this.fastMbps = this.fastMbps * (1 - fastAlpha) + instantMbps * fastAlpha;
      this.slowMbps = this.slowMbps * (1 - slowAlpha) + instantMbps * slowAlpha;
    }

    if (sample.fragDurationSec && sample.fragDurationSec > 0) {
      const ratio = (sample.totalMs / 1000) / sample.fragDurationSec;
      if (ratio <= 0.72) {
        this.healthyFragStreak += 1;
        this.stallStreak = Math.max(0, this.stallStreak - 1);
      } else if (ratio >= 1.05) {
        this.healthyFragStreak = 0;
        this.stallStreak += 1;
      }
    } else {
      this.healthyFragStreak += 1;
    }

    return { accepted: true, safeMbps: this.getSafeBandwidthMbps() };
  }

  public recordStall(): void {
    this.stallStreak += 1;
    this.healthyFragStreak = 0;
    if (this.fastMbps !== null) {
      this.fastMbps = Math.max(0.08, this.fastMbps * 0.65);
    }
  }

  public updateBufferTrend(bufferSec: number, nowMs: number): number {
    if (this.lastBufferSample) {
      const dt = (nowMs - this.lastBufferSample.ts) / 1000;
      if (dt >= 0.4 && dt <= 10) {
        const instantDrain = (this.lastBufferSample.sec - bufferSec) / dt;
        if (Math.abs(instantDrain) < 3) {
          this.drainVelocity = this.drainVelocity * 0.7 + instantDrain * 0.3;
        }
      }
    }
    this.lastBufferSample = { sec: bufferSec, ts: nowMs };
    return Number(this.drainVelocity.toFixed(2));
  }

  public getSafeBandwidthMbps(): number | null {
    if (this.fastMbps === null || this.slowMbps === null) return null;
    const base = Math.min(this.fastMbps, this.slowMbps);
    const jitterPenalty =
      this.ttfbEmaMs && this.ttfbEmaMs > 0
        ? Math.min(0.35, (this.jitterEmaMs / Math.max(80, this.ttfbEmaMs)) * 0.25)
        : 0;
    return Number(Math.max(0.05, base * (1 - jitterPenalty)).toFixed(2));
  }

  public getFastMbps(): number | null {
    return this.fastMbps !== null ? Number(this.fastMbps.toFixed(2)) : null;
  }

  public getTtfbMs(): number | null {
    return this.ttfbEmaMs !== null ? Math.round(this.ttfbEmaMs) : null;
  }

  public getJitterMs(): number {
    return Math.round(this.jitterEmaMs);
  }

  public getDrainVelocity(): number {
    return Number(this.drainVelocity.toFixed(2));
  }

  public getStallStreak(): number {
    return this.stallStreak;
  }

  public getHealthyStreak(): number {
    return this.healthyFragStreak;
  }

  public classifyLink(isOnline: boolean): LinkQualityClass {
    if (!isOnline) return 'offline';
    const bw = this.getSafeBandwidthMbps();
    const ttfb = this.ttfbEmaMs ?? 0;
    const jitter = this.jitterEmaMs;

    if (this.stallStreak >= 3 || (bw !== null && bw < 0.45)) return 'critical';
    if (this.stallStreak >= 1 || (bw !== null && bw < 1.25)) return 'weak';
    if (jitter > 450 || ttfb > 1400) return 'jittery';
    if (bw !== null && bw >= 6.5 && jitter < 180 && ttfb < 550) return 'excellent';
    return 'good';
  }
}

export class RouteCircuitBreaker {
  private stats: Record<
    RouteKind,
    { failStreak: number; openUntilMs: number; ttfbEmaMs: number; successes: number; failures: number }
  > = {
    direct: { failStreak: 0, openUntilMs: 0, ttfbEmaMs: 450, successes: 0, failures: 0 },
    proxy: { failStreak: 0, openUntilMs: 0, ttfbEmaMs: 650, successes: 0, failures: 0 },
  };

  public hedgedWins = 0;
  public failoverSaves = 0;

  public reset(): void {
    this.stats = {
      direct: { failStreak: 0, openUntilMs: 0, ttfbEmaMs: 450, successes: 0, failures: 0 },
      proxy: { failStreak: 0, openUntilMs: 0, ttfbEmaMs: 650, successes: 0, failures: 0 },
    };
    this.hedgedWins = 0;
    this.failoverSaves = 0;
  }

  public isOpen(route: RouteKind, nowMs = Date.now()): boolean {
    return nowMs < this.stats[route].openUntilMs;
  }

  public recordSuccess(route: RouteKind, ttfbMs: number): void {
    const s = this.stats[route];
    s.failStreak = 0;
    s.openUntilMs = 0;
    s.successes += 1;
    if (ttfbMs >= 5 && ttfbMs <= 30_000) {
      s.ttfbEmaMs = s.ttfbEmaMs * 0.8 + ttfbMs * 0.2;
    }
  }

  public recordFailure(route: RouteKind, nowMs = Date.now()): void {
    const s = this.stats[route];
    s.failStreak += 1;
    s.failures += 1;
    if (s.failStreak >= 2) {
      const cooldownMs = Math.min(45_000, 8000 * Math.pow(2, s.failStreak - 2));
      s.openUntilMs = nowMs + cooldownMs;
    }
  }

  public recordHedgeWin(): void {
    this.hedgedWins += 1;
  }

  public recordFailoverSave(): void {
    this.failoverSaves += 1;
  }

  public pickPrimaryRoute(preferredRoute: RouteKind, nowMs = Date.now()): RouteKind {
    const alternate: RouteKind = preferredRoute === 'direct' ? 'proxy' : 'direct';
    if (this.isOpen(preferredRoute, nowMs) && !this.isOpen(alternate, nowMs)) {
      return alternate;
    }
    return preferredRoute;
  }

  public getHedgeDelayMs(route: RouteKind, bufferSec: number): number {
    const ema = this.stats[route].ttfbEmaMs;
    const base = Math.max(1600, Math.min(4200, Math.round(ema * 2.6)));
    if (bufferSec < 3.0) {
      return Math.max(1400, Math.min(2600, Math.round(base * 0.72)));
    }
    return base;
  }
}

export class PredictiveAbrController {
  private lastStepDownAtMs = 0;
  private lastStepUpAtMs = 0;

  public reset(): void {
    this.lastStepDownAtMs = 0;
    this.lastStepUpAtMs = 0;
  }

  public static sortLevelsAsc(levels: LevelInfo[]): LevelInfo[] {
    return [...levels].sort(
      (a, b) => a.height * 10_000_000 + a.bitrate - (b.height * 10_000_000 + b.bitrate)
    );
  }

  public static resolveActiveLevel(
    levels: LevelInfo[],
    currentLevel: number,
    loadLevel: number,
    nextLoadLevel: number
  ): number {
    if (currentLevel >= 0 && currentLevel < levels.length) return currentLevel;
    if (loadLevel >= 0 && loadLevel < levels.length) return loadLevel;
    if (nextLoadLevel >= 0 && nextLoadLevel < levels.length) return nextLoadLevel;
    return -1;
  }

  public decide(params: {
    levels: LevelInfo[];
    currentLevelIndex: number;
    bufferSec: number;
    safeBandwidthMbps: number | null;
    drainVelocity: number;
    jitterMs: number;
    ttfbMs: number | null;
    healthyStreak: number;
    networkProfile: NetworkProfile;
    deviceProfile: DeviceCapabilityProfile;
    isLocked: boolean;
    dropRatePct: number;
    avgFragDurationSec?: number;
    nowMs?: number;
  }): AbrDecision {
    const now = params.nowMs ?? Date.now();
    const asc = PredictiveAbrController.sortLevelsAsc(params.levels);
    if (asc.length === 0) {
      return { targetLevelIndex: -1, reason: 'stable', shouldCap: false };
    }
    if (params.isLocked) {
      return { targetLevelIndex: params.currentLevelIndex, reason: 'locked', shouldCap: false };
    }

    const lowest = asc[0];
    if (params.networkProfile === 'survivor' || params.networkProfile === 'weak-saver') {
      return { targetLevelIndex: lowest.index, reason: 'cap-profile', shouldCap: true };
    }

    let maxAllowedIdx = asc.length - 1;
    if (params.deviceProfile.deviceMaxHeightCap) {
      for (let i = asc.length - 1; i >= 0; i -= 1) {
        if (asc[i].height <= params.deviceProfile.deviceMaxHeightCap) {
          maxAllowedIdx = i;
          break;
        }
      }
      if (maxAllowedIdx < 0) maxAllowedIdx = 0;
    }

    const curPosRaw = asc.findIndex((l) => l.index === params.currentLevelIndex);
    const curPos = curPosRaw >= 0 ? curPosRaw : Math.min(1, maxAllowedIdx);

    // Enforce hard device height cap immediately before ABR cooldowns
    if (curPos > maxAllowedIdx) {
      this.lastStepDownAtMs = now;
      return { targetLevelIndex: asc[maxAllowedIdx].index, reason: 'cap-device', shouldCap: true };
    }

    if (params.dropRatePct > 12 && curPos > 0 && now - this.lastStepDownAtMs > 6000) {
      this.lastStepDownAtMs = now;
      return { targetLevelIndex: asc[curPos - 1].index, reason: 'cap-device', shouldCap: true };
    }

    const fragDur = params.avgFragDurationSec && params.avgFragDurationSec > 0 ? params.avgFragDurationSec : 2.0;
    const safeBps = params.safeBandwidthMbps !== null ? params.safeBandwidthMbps * 1_000_000 : null;
    const rttMarginSec = Math.min(1.5, ((params.ttfbMs ?? 300) + params.jitterMs * 1.2) / 1000);

    if (
      (params.bufferSec < 2.2 || (params.bufferSec < 4.5 && params.drainVelocity > 0.35)) &&
      curPos > 0 &&
      now - this.lastStepDownAtMs > 3500
    ) {
      this.lastStepDownAtMs = now;
      return { targetLevelIndex: asc[curPos - 1].index, reason: 'step-down-danger', shouldCap: true };
    }

    if (safeBps !== null && safeBps > 0) {
      const budgetFactor = params.bufferSec >= 10 ? 0.85 : params.bufferSec >= 5 ? 0.7 : 0.52;
      const effectiveBps = safeBps * budgetFactor;
      let bestPos = 0;
      for (let i = 0; i <= maxAllowedIdx; i += 1) {
        const lvl = asc[i];
        const bitrate = lvl.bitrate > 0 ? lvl.bitrate : 600_000;
        const estDownloadSec = (bitrate * fragDur) / effectiveBps;
        const totalEstSec = estDownloadSec + rttMarginSec * 0.45;
        if (totalEstSec <= fragDur * 1.15 && estDownloadSec < Math.max(fragDur, params.bufferSec * 0.65)) {
          bestPos = i;
        }
      }

      if (bestPos < curPos && now - this.lastStepDownAtMs > 5000) {
        const step = curPos - bestPos >= 2 && params.bufferSec < 4 ? 2 : 1;
        this.lastStepDownAtMs = now;
        return {
          targetLevelIndex: asc[Math.max(0, curPos - step)].index,
          reason: 'step-down-runway',
          shouldCap: true,
        };
      }

      if (
        bestPos > curPos &&
        params.bufferSec >= 8.0 &&
        params.drainVelocity <= 0.1 &&
        params.healthyStreak >= 3 &&
        now - this.lastStepUpAtMs > 10_000 &&
        now - this.lastStepDownAtMs > 10_000
      ) {
        this.lastStepUpAtMs = now;
        return {
          targetLevelIndex: asc[Math.min(maxAllowedIdx, curPos + 1)].index,
          reason: 'step-up-healthy',
          shouldCap: maxAllowedIdx < asc.length - 1,
        };
      }
    }

    if (maxAllowedIdx < asc.length - 1) {
      return {
        targetLevelIndex: asc[Math.min(curPos, maxAllowedIdx)].index,
        reason: 'cap-device',
        shouldCap: true,
      };
    }

    return { targetLevelIndex: -1, reason: 'stable', shouldCap: false };
  }
}

export function computeBufferGuardPlaybackRate(params: {
  enabled: boolean;
  isReplayMode: boolean;
  userRate: number;
  bufferSec: number;
  latencySec: number | null;
  targetSyncSec: number;
  networkProfile: NetworkProfile;
  drainVelocity: number;
}): number {
  if (!params.enabled || params.isReplayMode || Math.abs(params.userRate - 1) > 0.01) {
    return params.userRate;
  }

  if (params.bufferSec > 0 && (params.bufferSec < 3.0 || (params.bufferSec < 4.8 && params.drainVelocity > 0.25))) {
    return 0.95;
  }
  if (params.networkProfile === 'survivor' && params.bufferSec < 5.5) {
    return 0.96;
  }

  if (
    params.latencySec !== null &&
    params.bufferSec >= 9.0 &&
    params.drainVelocity <= 0.05 &&
    params.networkProfile !== 'survivor' &&
    params.networkProfile !== 'weak-saver' &&
    params.latencySec > params.targetSyncSec + 6.5
  ) {
    return 1.04;
  }

  return 1.0;
}

export class DecoderHealthMonitor {
  private lastFrames = 0;
  private lastProgressMs = 0;
  private freezeCount = 0;

  public reset(): void {
    this.lastFrames = 0;
    this.lastProgressMs = 0;
    this.freezeCount = 0;
  }

  public check(params: {
    totalFrames: number;
    isPlaying: boolean;
    bufferSec: number;
    nowMs: number;
  }): { frozen: boolean; freezeCount: number } {
    if (!params.isPlaying || params.bufferSec < 1.2) {
      this.lastFrames = params.totalFrames;
      this.lastProgressMs = params.nowMs;
      return { frozen: false, freezeCount: this.freezeCount };
    }
    if (this.lastProgressMs === 0 || params.totalFrames > this.lastFrames) {
      this.lastFrames = params.totalFrames;
      this.lastProgressMs = params.nowMs;
      return { frozen: false, freezeCount: this.freezeCount };
    }
    if (params.totalFrames > 0 && params.nowMs - this.lastProgressMs > 6500) {
      this.lastProgressMs = params.nowMs;
      this.freezeCount += 1;
      return { frozen: true, freezeCount: this.freezeCount };
    }
    return { frozen: false, freezeCount: this.freezeCount };
  }
}

export function computeResilienceScore(params: {
  bufferSec: number;
  dropRatePct: number;
  totalReconnects: number;
  isReconnecting: boolean;
  jitterMs: number;
  drainVelocity: number;
}): number {
  let score = 100;
  if (params.bufferSec < 1.5) score -= 30;
  else if (params.bufferSec < 3.5) score -= 14;
  if (params.dropRatePct > 8) score -= 24;
  else if (params.dropRatePct > 2) score -= 10;
  if (params.totalReconnects > 0) score -= Math.min(30, params.totalReconnects * 10);
  if (params.isReconnecting) score -= 18;
  if (params.jitterMs > 400) score -= 12;
  else if (params.jitterMs > 220) score -= 5;
  if (params.drainVelocity > 0.35) score -= 10;
  return Math.max(5, Math.min(100, Math.round(score)));
}
