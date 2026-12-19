import Hls from 'hls.js';
import type {
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from 'hls.js';
import {
  AdaptiveBandwidthEstimator,
  RouteCircuitBreaker,
  RouteKind,
  getUrlIdentityKey,
  isAllowlistedProxyTarget,
  isDirectCorsReadyHost,
  unwrapProxiedUrl,
} from './streamResilienceEngine';

export interface ResilientLoaderDeps {
  circuitBreaker: RouteCircuitBreaker;
  bandwidthEstimator: AdaptiveBandwidthEstimator;
  getBufferAheadSec: () => number;
  getForceProxy: () => boolean;
  /** Returns the freshest rotated master playbackUrl so JWT renewals never destroy Hls */
  getLatestMasterUrl?: () => string | null;
  onRouteFailover?: (from: RouteKind, to: RouteKind, isHedge: boolean) => void;
  onAuthError?: (statusCode: number) => void;
}

function swapFreshMasterTokenIfMatch(rawUrl: string, freshMasterUrl: string | null | undefined): string {
  if (!freshMasterUrl) return rawUrl;
  const freshId = getUrlIdentityKey(freshMasterUrl);
  const reqId = getUrlIdentityKey(rawUrl);
  if (!freshId || !reqId || freshId !== reqId) return rawUrl;

  if (rawUrl.includes('/api/hls-proxy?')) {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
      const parsed = new URL(rawUrl, origin);
      const currentTarget = parsed.searchParams.get('url');
      if (currentTarget === freshMasterUrl) return rawUrl;
      parsed.searchParams.set('url', freshMasterUrl);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return rawUrl;
    }
  }

  return freshMasterUrl;
}

function buildAlternateUrl(rawUrl: string): {
  primaryRoute: RouteKind;
  alternateUrl: string | null;
  alternateRoute: RouteKind | null;
  rawTargetUrl: string;
} {
  if (rawUrl.includes('/api/hls-proxy?')) {
    const unwrapped = unwrapProxiedUrl(rawUrl);
    if (unwrapped && isDirectCorsReadyHost(unwrapped)) {
      return {
        primaryRoute: 'proxy',
        alternateUrl: unwrapped,
        alternateRoute: 'direct',
        rawTargetUrl: unwrapped,
      };
    }
    return {
      primaryRoute: 'proxy',
      alternateUrl: null,
      alternateRoute: null,
      rawTargetUrl: unwrapped || rawUrl,
    };
  }

  if (isAllowlistedProxyTarget(rawUrl)) {
    return {
      primaryRoute: 'direct',
      alternateUrl: `/api/hls-proxy?url=${encodeURIComponent(rawUrl)}`,
      alternateRoute: 'proxy',
      rawTargetUrl: rawUrl,
    };
  }

  return {
    primaryRoute: 'direct',
    alternateUrl: null,
    alternateRoute: null,
    rawTargetUrl: rawUrl,
  };
}

function isRetryableNetworkStatus(code: number): boolean {
  return code === 0 || code === 408 || code === 425 || code === 429 || (code >= 500 && code <= 504);
}

/**
 * Custom hls.js Loader providing:
 * 1) Per-route Circuit Breaker (routes around degraded direct CDN or proxy instantly)
 * 2) Adaptive Tail-Latency Request Hedging (races alternate route in parallel when stalled)
 * 3) Single-Request Transparent Failover (recovers individual fragments without destroying Hls)
 * 4) Seamless Master JWT Token Rotation (swaps fresh signed token without rebuilding Hls)
 * 5) True TTFB vs Transfer separation fed straight into AdaptiveBandwidthEstimator
 */
export function createResilientHlsLoaderClass(
  deps: ResilientLoaderDeps
): typeof Hls.DefaultConfig.loader {
  const BaseLoader = Hls.DefaultConfig.loader;

  return class ResilientHlsLoader implements Loader<LoaderContext> {
    public context!: LoaderContext;
    public stats: LoaderStats;

    private primaryLoader: Loader<LoaderContext> | null = null;
    private hedgeLoader: Loader<LoaderContext> | null = null;
    private hedgeTimer: number | null = null;
    private settled = false;
    private aborted = false;
    private winnerPicked = false;
    private config: HlsConfig;

    constructor(config: HlsConfig) {
      this.config = config;
      const tmp = new BaseLoader(config);
      this.stats = tmp.stats;
      tmp.destroy();
    }

    public destroy(): void {
      this.aborted = true;
      this.settled = true;
      this.clearHedgeTimer();
      this.primaryLoader?.destroy();
      this.hedgeLoader?.destroy();
      this.primaryLoader = null;
      this.hedgeLoader = null;
    }

    public abort(): void {
      this.aborted = true;
      this.settled = true;
      this.clearHedgeTimer();
      this.primaryLoader?.abort();
      this.hedgeLoader?.abort();
    }

    public getCacheAge(): number | null {
      return this.primaryLoader?.getCacheAge?.() ?? this.hedgeLoader?.getCacheAge?.() ?? null;
    }

    public getResponseHeader(name: string): string | null {
      return (
        this.primaryLoader?.getResponseHeader?.(name) ??
        this.hedgeLoader?.getResponseHeader?.(name) ??
        null
      );
    }

    private clearHedgeTimer(): void {
      if (this.hedgeTimer !== null) {
        window.clearTimeout(this.hedgeTimer);
        this.hedgeTimer = null;
      }
    }

    public load(
      context: LoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>
    ): void {
      this.context = context;
      this.settled = false;
      this.aborted = false;
      this.winnerPicked = false;

      // Seamlessly apply rotated master JWT token on any matching manifest request
      const effectiveRequestUrl = swapFreshMasterTokenIfMatch(
        context.url,
        deps.getLatestMasterUrl?.()
      );

      const resolved = buildAlternateUrl(effectiveRequestUrl);
      let primaryUrl = effectiveRequestUrl;
      let primaryRoute: RouteKind = resolved.primaryRoute;
      let alternateUrl: string | null = resolved.alternateUrl;
      let alternateRoute: RouteKind | null = resolved.alternateRoute;

      const forceProxy = deps.getForceProxy();
      if (forceProxy && primaryRoute === 'direct' && alternateUrl && alternateRoute === 'proxy') {
        primaryUrl = alternateUrl;
        primaryRoute = 'proxy';
        alternateUrl = isDirectCorsReadyHost(resolved.rawTargetUrl) ? resolved.rawTargetUrl : null;
        alternateRoute = alternateUrl ? 'direct' : null;
      } else if (alternateUrl && alternateRoute) {
        const picked = deps.circuitBreaker.pickPrimaryRoute(primaryRoute);
        if (picked !== primaryRoute) {
          const prevPrimary = primaryUrl;
          const prevRoute = primaryRoute;
          primaryUrl = alternateUrl;
          primaryRoute = alternateRoute;
          alternateUrl = prevPrimary;
          alternateRoute = prevRoute;
        }
      }

      const startedAtMs = performance.now();
      let failoverStarted = false;
      let hedgeStarted = false;

      const recordMetrics = (stats: LoaderStats, route: RouteKind, isFrag: boolean) => {
        const totalMs = Math.max(1, stats.loading.end - stats.loading.start);
        const ttfbMs =
          stats.loading.first > stats.loading.start
            ? Math.max(1, stats.loading.first - stats.loading.start)
            : Math.min(totalMs, Math.max(1, totalMs * 0.5));
        const transferMs =
          stats.loading.end > stats.loading.first && stats.loading.first > 0
            ? Math.max(1, stats.loading.end - stats.loading.first)
            : totalMs;

        deps.circuitBreaker.recordSuccess(route, ttfbMs);
        if (isFrag || stats.total >= 16_384) {
          deps.bandwidthEstimator.recordSample({
            bytes: stats.total || stats.loaded || 0,
            ttfbMs,
            transferMs,
            totalMs,
            fragDurationSec: (context as { frag?: { duration?: number } }).frag?.duration,
          });
        }
      };

      const isMediaFragment = context.responseType === 'arraybuffer';

      const launchAttempt = (
        url: string,
        route: RouteKind,
        role: 'primary' | 'hedge' | 'failover'
      ) => {
        if (this.aborted || this.settled) return;
        const loader = new BaseLoader(this.config);
        const attemptContext: LoaderContext = { ...context, url };

        if (role === 'primary') {
          this.primaryLoader = loader;
        } else {
          this.hedgeLoader = loader;
        }

        let gotFirstByte = false;
        const wrappedCallbacks: LoaderCallbacks<LoaderContext> = {
          onSuccess: (response, stats, _ctx, networkDetails) => {
            if (this.aborted || this.settled || this.winnerPicked) {
              loader.destroy();
              return;
            }
            this.winnerPicked = true;
            this.settled = true;
            this.clearHedgeTimer();
            this.stats = stats;

            if (role === 'hedge') {
              deps.circuitBreaker.recordHedgeWin();
              deps.onRouteFailover?.(primaryRoute, route, true);
              this.primaryLoader?.abort();
            } else if (role === 'failover') {
              deps.circuitBreaker.recordFailoverSave();
              deps.onRouteFailover?.(primaryRoute, route, false);
            } else {
              this.hedgeLoader?.abort();
            }

            recordMetrics(stats, route, isMediaFragment);
            callbacks.onSuccess(response, stats, { ...context, url: response.url || url }, networkDetails);
          },

          onProgress: (stats, _ctx, data, networkDetails) => {
            if (this.aborted || this.settled || this.winnerPicked) return;
            gotFirstByte = true;
            if (role === 'primary') {
              this.stats = stats;
              if (!hedgeStarted) {
                this.clearHedgeTimer();
              }
            }
            if (role === 'primary' || (role === 'hedge' && !this.primaryLoader)) {
              callbacks.onProgress?.(stats, attemptContext, data, networkDetails);
            }
          },

          onError: (error, _ctx, networkDetails, stats) => {
            if (this.aborted || this.settled || this.winnerPicked) {
              loader.destroy();
              return;
            }

            const code = error?.code || 0;
            if (code === 401 || code === 403) {
              deps.onAuthError?.(code);
              this.settled = true;
              this.clearHedgeTimer();
              callbacks.onError(error, context, networkDetails, stats);
              return;
            }

            deps.circuitBreaker.recordFailure(route);
            if (isMediaFragment) {
              deps.bandwidthEstimator.recordStall();
            }

            if (
              role === 'primary' &&
              alternateUrl &&
              alternateRoute &&
              !failoverStarted &&
              !hedgeStarted &&
              isRetryableNetworkStatus(code)
            ) {
              failoverStarted = true;
              this.clearHedgeTimer();
              launchAttempt(alternateUrl, alternateRoute, 'failover');
              return;
            }

            if (role === 'primary' && hedgeStarted && this.hedgeLoader) {
              this.primaryLoader = null;
              return;
            }

            if (role === 'hedge' && this.primaryLoader) {
              this.hedgeLoader = null;
              return;
            }

            this.settled = true;
            this.clearHedgeTimer();
            callbacks.onError(error, context, networkDetails, stats);
          },

          onTimeout: (stats, _ctx, networkDetails) => {
            if (this.aborted || this.settled || this.winnerPicked) {
              loader.destroy();
              return;
            }
            deps.circuitBreaker.recordFailure(route);
            if (isMediaFragment) {
              deps.bandwidthEstimator.recordStall();
            }

            if (
              role === 'primary' &&
              alternateUrl &&
              alternateRoute &&
              !failoverStarted &&
              !hedgeStarted
            ) {
              failoverStarted = true;
              this.clearHedgeTimer();
              launchAttempt(alternateUrl, alternateRoute, 'failover');
              return;
            }

            if (role === 'primary' && hedgeStarted && this.hedgeLoader) {
              this.primaryLoader = null;
              return;
            }

            if (role === 'hedge' && this.primaryLoader) {
              this.hedgeLoader = null;
              return;
            }

            this.settled = true;
            this.clearHedgeTimer();
            callbacks.onTimeout(stats, context, networkDetails);
          },
        };

        loader.load(attemptContext, config, wrappedCallbacks);

        if (role === 'primary' && alternateUrl && alternateRoute && !isMediaFragment) {
          const hedgeDelayMs = deps.circuitBreaker.getHedgeDelayMs(
            primaryRoute,
            deps.getBufferAheadSec()
          );
          this.hedgeTimer = window.setTimeout(() => {
            if (
              this.aborted ||
              this.settled ||
              this.winnerPicked ||
              gotFirstByte ||
              hedgeStarted ||
              failoverStarted ||
              performance.now() - startedAtMs < hedgeDelayMs - 50
            ) {
              return;
            }
            hedgeStarted = true;
            launchAttempt(alternateUrl, alternateRoute, 'hedge');
          }, hedgeDelayMs);
        } else if (role === 'primary' && alternateUrl && alternateRoute && isMediaFragment) {
          // Never double-download heavy video segments on weak/slow/jittery links!
          // Only hedge segments if measured throughput is fast AND buffer is getting tight.
          const buf = deps.getBufferAheadSec();
          const bwMbps = deps.bandwidthEstimator.getSafeBandwidthMbps();
          const linkClass = deps.bandwidthEstimator.classifyLink(true);
          const canSafelyHedgeSegment =
            bwMbps !== null &&
            bwMbps >= 3.5 &&
            (linkClass === 'good' || linkClass === 'excellent') &&
            buf < 2.8;
          if (canSafelyHedgeSegment) {
            const hedgeDelayMs = Math.max(
              4200,
              deps.circuitBreaker.getHedgeDelayMs(primaryRoute, buf)
            );
            this.hedgeTimer = window.setTimeout(() => {
              if (
                this.aborted ||
                this.settled ||
                this.winnerPicked ||
                gotFirstByte ||
                hedgeStarted ||
                failoverStarted
              ) {
                return;
              }
              hedgeStarted = true;
              launchAttempt(alternateUrl, alternateRoute, 'hedge');
            }, hedgeDelayMs);
          }
        }
      };

      launchAttempt(primaryUrl, primaryRoute, 'primary');
    }
  } as unknown as typeof Hls.DefaultConfig.loader;
}
