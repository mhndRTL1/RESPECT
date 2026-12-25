import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  flushAnalyticsToFirestore,
  hydrateAnalyticsFromFirestore,
  hydrateLivePushStateFromFirestore,
  hydrateNotificationMetaFromFirestore,
  hydratePushSubscriptionsFromFirestore,
  triggerDailyReportCheck,
  waitForPendingLivePushDispatch,
} from './analyticsAndPush.ts';
import { refreshFullRosterSnapshot, setSecurityHeaders } from './kickShared.ts';
import { recordCronRunMeta } from './notificationRouter.ts';

const MIN_TICK_INTERVAL_MS = 45_000;
const ROSTER_TIMEOUT_MS = 7_000;

let lastTickAt = 0;
let lastSummary: {
  liveCount: number;
  totalChannels: number;
  dailyReportTriggered: boolean;
  livePushSent?: number;
  lastRunAt: string;
} | null = null;

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeEquals(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function extractProvidedSecret(req: IncomingMessage): string {
  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  const headerSecret = req.headers['x-cron-secret'];
  if (typeof headerSecret === 'string' && headerSecret.trim()) {
    return headerSecret.trim();
  }

  if (process.env.ALLOW_CRON_QUERY_SECRET === 'true') {
    try {
      const parsedUrl = new URL(req.url || '/api/cron/tick', 'http://localhost');
      const querySecret = parsedUrl.searchParams.get('secret');
      if (querySecret && querySecret.trim()) {
        return querySecret.trim();
      }
    } catch {
      // ignore malformed URL
    }
  }

  return '';
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    timer.unref?.();
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export async function handleCronTickRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const configuredSecret = (process.env.CRON_SECRET || '').trim();
  const authProtected = configuredSecret.length > 0;
  if (authProtected) {
    const provided = extractProvidedSecret(req);
    if (!provided || !constantTimeEquals(provided, configuredSecret)) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }
  }

  if (req.method === 'HEAD') {
    res.statusCode = 200;
    res.end();
    return;
  }

  const now = Date.now();
  const elapsedMs = now - lastTickAt;
  if (lastTickAt > 0 && elapsedMs < MIN_TICK_INTERVAL_MS) {
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        throttled: true,
        authProtected,
        nextAllowedInSec: Math.ceil((MIN_TICK_INTERVAL_MS - elapsedMs) / 1000),
        lastSummary,
        timestamp: new Date(now).toISOString(),
      })
    );
    return;
  }

  lastTickAt = now;

  try {
    // Hydrate persistent state BEFORE fetching roster so serverless cold starts
    // immediately detect real offline->live transitions and never re-send daily reports.
    await Promise.all([
      withTimeout(hydrateAnalyticsFromFirestore(false), 2_500, {
        ok: false,
        daysMerged: 0,
        snapshotsMerged: 0,
      }),
      withTimeout(hydratePushSubscriptionsFromFirestore(true), 2_500, {
        ok: false,
        loaded: 0,
      }),
      withTimeout(hydrateLivePushStateFromFirestore(true), 2_500, undefined),
      withTimeout(hydrateNotificationMetaFromFirestore(true), 2_500, undefined),
    ]);

    const streams = await withTimeout(refreshFullRosterSnapshot(true), ROSTER_TIMEOUT_MS, []);
    const liveCount = streams.filter((s) => s.isLive).length;
    const totalChannels = streams.length;

    // Await live push fanout before finishing response so Vercel serverless never kills it mid-flight
    const livePushResult = await withTimeout(waitForPendingLivePushDispatch(), 6_000, {
      sent: 0,
      failed: 0,
      removed: 0,
      eventsSent: 0,
    });

    const dailyResult = await withTimeout(triggerDailyReportCheck(false, true), 5_000, {
      triggered: false,
      deduplicated: false,
      report: null as unknown as Awaited<ReturnType<typeof triggerDailyReportCheck>>['report'],
    });

    const persistResult = await withTimeout(flushAnalyticsToFirestore(true), 3_000, {
      ok: false,
      dailySaved: false,
      hourlySaved: false,
    });

    const completedAt = new Date().toISOString();
    void recordCronRunMeta(liveCount);
    lastSummary = {
      liveCount,
      totalChannels,
      dailyReportTriggered: Boolean(dailyResult.triggered),
      livePushSent: livePushResult.sent,
      lastRunAt: completedAt,
    };

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        throttled: false,
        authProtected,
        liveCount,
        totalChannels,
        persistedToFirestore: persistResult.ok,
        dailyReportTriggered: Boolean(dailyResult.triggered),
        dailyReportDeduplicated: Boolean(dailyResult.deduplicated),
        liveEventsSent: livePushResult.eventsSent,
        livePushSent: livePushResult.sent,
        pushSent: (dailyResult.pushResult?.sent ?? 0) + livePushResult.sent,
        timestamp: completedAt,
      })
    );
  } catch {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        ok: false,
        error: 'Cron tick failed',
        timestamp: new Date().toISOString(),
      })
    );
  }
}
