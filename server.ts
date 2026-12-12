import express from 'express';
import path from 'path';
import fs from 'fs';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  PROXY_URL,
  RESPECT_ROSTER,
  RESPECT_ROSTER_MAP,
  clearSharedCache,
  fetchAllowedHlsUpstream,
  fetchKickChannelChatReal,
  fetchKickChannelReal,
  fetchKickReplaysReal,
  fetchKickStreamsReal,
  isAllowedHlsUrl,
  isDangerousUpstreamMime,
  resolveHlsMediaContentType,
  resolveSignedHlsUri,
  sanitizeSlug,
  searchKickChannelsReal,
  setSecurityHeaders,
  startRosterBackgroundWarming,
  verifyAdminBearerToken,
} from './api/_lib/kickShared.ts';
import {
  buildDaily24hReport,
  dispatchBroadcastPush,
  getNotificationFeedSnapshot,
  getPublicVapidKey,
  getPushStats,
  getStatsHistory,
  removePushSubscription,
  renderDailyReportSvg,
  sendTestPushToEndpoint,
  startDailyReportScheduler,
  triggerDailyReportCheck,
  updatePushPreferencesByEndpoint,
  upsertPushSubscription,
  type ServerNotificationMode,
} from './api/_lib/analyticsAndPush.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 25 * 1024 * 1024;
const MAX_RATE_KEYS = 2000;

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);

    if (!hits.has(ip) && hits.size >= MAX_RATE_KEYS) {
      for (const [k, timestamps] of hits) {
        if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] > windowMs) {
          hits.delete(k);
        }
      }
      if (hits.size >= MAX_RATE_KEYS) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }
    }

    const recent = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ ok: false, error: 'Too many requests, please slow down.' });
      return;
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    setSecurityHeaders(res);
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  const aiRateLimiter = createRateLimiter(15, 60_000);
  const pushRateLimiter = createRateLimiter(30, 60_000);
  const hlsRateLimiter = createRateLimiter(2400, 60_000);

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'RESPECT COMMUNITY',
      proxyUrl: PROXY_URL,
      workerConfigured: true,
      proxyChain: ['cloudflare-worker', 'kick-web'],
      rosterSize: RESPECT_ROSTER.length,
      aiConfigured: Boolean(getGeminiClient()),
      pushSubscriptions: getPushStats().totalSubscriptions,
      timestamp: new Date().toISOString(),
    });
  });

  startRosterBackgroundWarming();
  startDailyReportScheduler();

  // Web Push & Personalized Notification Preferences
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const stats = getPushStats();
    res.json({ ok: true, publicKey: getPublicVapidKey(), totalSubscriptions: stats.totalSubscriptions });
  });

  app.post('/api/push/subscribe', pushRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const subObj = (body.subscription && typeof body.subscription === 'object' ? body.subscription : body) as Record<
      string,
      unknown
    >;
    const endpoint = typeof subObj.endpoint === 'string' ? subObj.endpoint.trim() : '';
    const keysObj = (subObj.keys && typeof subObj.keys === 'object' ? subObj.keys : {}) as Record<string, unknown>;
    const p256dh = typeof keysObj.p256dh === 'string' ? keysObj.p256dh.trim() : '';
    const authKey = typeof keysObj.auth === 'string' ? keysObj.auth.trim() : '';
    const prefsObj = (body.preferences && typeof body.preferences === 'object' ? body.preferences : {}) as Record<
      string,
      unknown
    >;
    const mode: ServerNotificationMode | undefined =
      prefsObj.mode === 'all' || prefsObj.mode === 'selected' || prefsObj.mode === 'off'
        ? prefsObj.mode
        : undefined;

    const result = upsertPushSubscription({
      endpoint,
      keys: { p256dh, auth: authKey },
      mode,
      selectedSlugs: Array.isArray(prefsObj.selectedSlugs)
        ? prefsObj.selectedSlugs.filter((s): s is string => typeof s === 'string')
        : undefined,
      adminBroadcasts: typeof prefsObj.adminBroadcasts === 'boolean' ? prefsObj.adminBroadcasts : undefined,
      dailyReport24h: typeof prefsObj.dailyReport24h === 'boolean' ? prefsObj.dailyReport24h : undefined,
      lang: prefsObj.lang === 'en' ? 'en' : 'ar',
    });

    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/push/preferences', pushRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const prefsObj = (body.preferences && typeof body.preferences === 'object' ? body.preferences : body) as Record<
      string,
      unknown
    >;
    const mode: ServerNotificationMode | undefined =
      prefsObj.mode === 'all' || prefsObj.mode === 'selected' || prefsObj.mode === 'off'
        ? prefsObj.mode
        : undefined;

    const result = updatePushPreferencesByEndpoint({
      endpoint,
      mode,
      selectedSlugs: Array.isArray(prefsObj.selectedSlugs)
        ? prefsObj.selectedSlugs.filter((s): s is string => typeof s === 'string')
        : undefined,
      adminBroadcasts: typeof prefsObj.adminBroadcasts === 'boolean' ? prefsObj.adminBroadcasts : undefined,
      dailyReport24h: typeof prefsObj.dailyReport24h === 'boolean' ? prefsObj.dailyReport24h : undefined,
      lang: prefsObj.lang === 'en' || prefsObj.lang === 'ar' ? prefsObj.lang : undefined,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/push/unsubscribe', pushRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const removed = removePushSubscription(endpoint);
    res.json({ ok: true, removed });
  });

  app.post('/api/push/test', pushRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const result = await sendTestPushToEndpoint(endpoint, lang);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get('/api/notifications/live-feed', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getNotificationFeedSnapshot());
  });

  app.get('/api/stats/history', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const range = typeof req.query.range === 'string' ? req.query.range : '7d';
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json(getStatsHistory({ range, from, to }));
  });

  app.get('/api/stats/daily-report', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json({ ok: true, report: buildDaily24hReport(date) });
  });

  app.get('/api/stats/daily-card.svg', (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const lang = req.query.lang === 'en' ? 'en' : 'ar';
    const report = buildDaily24hReport(date);
    const svg = renderDailyReportSvg(report, lang);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(svg);
  });

  app.post('/api/admin/push-broadcast', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body.body === 'string' ? body.body.trim().slice(0, 400) : '';
    const broadcastId = typeof body.broadcastId === 'string' ? body.broadcastId.trim() : undefined;
    if (!title || !message) {
      res.status(400).json({ ok: false, error: 'Missing title or body' });
      return;
    }
    const result = await dispatchBroadcastPush(title, message, broadcastId);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/test-daily-report', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sendPush = body.sendPush !== false;
    const result = await triggerDailyReportCheck(true, sendPush);
    res.json({ ok: true, ...result });
  });

  app.get('/api/kick/streams', async (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'viewers';
    const liveOnly = req.query.liveOnly === '1';
    const all = req.query.all === '1' || req.query.size === 'all';
    const batch = typeof req.query.batch === 'string' ? Number(req.query.batch) || 0 : 0;
    const size = typeof req.query.size === 'string' ? Number(req.query.size) || 32 : 32;
    const slugsRaw = typeof req.query.slugs === 'string' ? req.query.slugs : '';
    const slugs = slugsRaw
      ? slugsRaw
          .split(',')
          .map((s) => sanitizeSlug(s))
          .filter((s): s is string => Boolean(s))
      : undefined;

    const data = await fetchKickStreamsReal({
      langFilter: lang,
      categoryFilter: category,
      sort,
      slugs,
      batch,
      size,
      liveOnly,
      all,
    });
    res.json(data);
  });

  app.get('/api/kick/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await searchKickChannelsReal(rawQ);
    res.json(data);
  });

  app.get('/api/kick/channel/:username', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }

    const result = await fetchKickChannelReal(slug);
    if (!result.ok || !result.channel) {
      res.status(result.status).json({
        ok: false,
        source: result.source,
        errorCode: result.errorCode,
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      source: result.source,
      channel: result.channel,
    });
  });

  app.post('/api/admin/clear-cache', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const clearedEntries = clearSharedCache();
    res.json({ ok: true, clearedEntries, timestamp: new Date().toISOString() });
  });

  app.get('/api/kick/channel/:username/probe', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }
    const started = Date.now();
    const result = await fetchKickChannelReal(slug);
    const latencyMs = Date.now() - started;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: result.ok,
      slug,
      latencyMs,
      status: result.status,
      source: result.source,
      isLive: Boolean(result.channel?.isLive),
      hasPlaybackUrl: Boolean(result.channel?.playbackUrl),
      chatroomId: result.channel?.chatroomId ?? null,
      viewersCount: result.channel?.viewersCount ?? 0,
      error: result.error ?? null,
    });
  });

  app.get('/api/kick/channel/:username/replays', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح', vods: [], clips: [] });
      return;
    }

    const sortParam = req.query.sort === 'date' ? 'date' : 'view';
    const result = await fetchKickReplaysReal(slug, sortParam);
    res.json(result);
  });

  app.get('/api/kick/channel/:username/chat', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح', messages: [] });
      return;
    }
    const rawChannelId = typeof req.query.channelId === 'string' ? Number(req.query.channelId) : 0;
    const channelIdHint = Number.isFinite(rawChannelId) && rawChannelId > 0 ? rawChannelId : null;
    const result = await fetchKickChannelChatReal(slug, channelIdHint);
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.post('/api/ai/suggest-streamer', aiRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const mood = typeof body.mood === 'string' ? body.mood.trim().slice(0, 200) : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    if (!mood) {
      res.status(400).json({
        ok: false,
        error: lang === 'ar' ? 'يرجى كتابة أو اختيار مزاجك أولاً.' : 'Please enter or pick a mood first.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'خدمة الذكاء الاصطناعي غير مفعلة بعد — يرجى إضافة GEMINI_API_KEY في الأسرار.'
            : 'Gemini AI is not configured yet — add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    let candidates: Array<{
      slug: string;
      displayName: string;
      characterName?: string;
      title: string;
      category: string;
      viewersCount: number;
      language: string;
    }> = [];

    if (Array.isArray(body.streams) && body.streams.length > 0) {
      candidates = body.streams
        .slice(0, 25)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const slug = String(item.slug || '').trim().toLowerCase().slice(0, 50);
          const rosterEntry = RESPECT_ROSTER_MAP.get(slug);
          return {
            slug,
            displayName: String(item.displayName || rosterEntry?.displayName || slug).slice(0, 60),
            characterName: rosterEntry?.characterName,
            title: String(item.title || '').slice(0, 120),
            category: String(item.category || 'Respect RP').slice(0, 50),
            viewersCount: Number(item.viewersCount || 0),
            language: String(item.language || 'ar').slice(0, 8),
          };
        })
        .filter((item) => item.slug.length > 0);
    }

    if (candidates.length === 0) {
      const liveFeed = await fetchKickStreamsReal({
        slugs: RESPECT_ROSTER.slice(0, 25).map((r) => r.slug),
        liveOnly: true,
      });
      candidates = liveFeed.streams.slice(0, 25).map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        characterName: s.characterName,
        title: s.title,
        category: s.category,
        viewersCount: s.viewersCount,
        language: s.language,
      }));
    }

    if (candidates.length === 0) {
      res.status(404).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'لا توجد قنوات حية متاحة للاختيار منها حالياً.'
            : 'No live Kick channels available to match right now.',
      });
      return;
    }

    try {
      const requestParams = {
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          userMood: mood,
          responseLanguage: lang === 'ar' ? 'Arabic' : 'English',
          liveChannels: candidates,
        }),
        config: {
          systemInstruction:
            'You are RESPECT FANS concierge. Pick the best matching live Kick.com channel from the provided liveChannels array for the userMood. Never invent a slug outside liveChannels. Write reason and moodMatchTag in the requested responseLanguage concisely and naturally.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedSlug: {
                type: Type.STRING,
                description: 'Exact slug from liveChannels that best matches userMood.',
              },
              moodMatchTag: {
                type: Type.STRING,
                description: 'Short 2-4 word vibe label in responseLanguage.',
              },
              reason: {
                type: Type.STRING,
                description: 'One concise sentence explaining why this live stream fits the mood.',
              },
              runnerUpSlugs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 2 alternative slugs from liveChannels.',
              },
            },
            required: ['recommendedSlug', 'moodMatchTag', 'reason', 'runnerUpSlugs'],
          },
        },
      };

      let response;
      try {
        response = await ai.models.generateContent(requestParams);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429')) {
          await new Promise((r) => setTimeout(r, 600));
          response = await ai.models.generateContent(requestParams);
        } else {
          throw firstErr;
        }
      }

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        recommendedSlug?: string;
        moodMatchTag?: string;
        reason?: string;
        runnerUpSlugs?: string[];
      };

      const validSlugs = new Set(candidates.map((c) => c.slug));
      const matchedSlug =
        parsed.recommendedSlug && validSlugs.has(parsed.recommendedSlug)
          ? parsed.recommendedSlug
          : candidates[0].slug;

      const runnerUps = Array.isArray(parsed.runnerUpSlugs)
        ? parsed.runnerUpSlugs.filter((s) => validSlugs.has(s) && s !== matchedSlug).slice(0, 2)
        : [];

      res.json({
        ok: true,
        recommendation: {
          recommendedSlug: matchedSlug,
          moodMatchTag: parsed.moodMatchTag || mood,
          reason:
            parsed.reason ||
            (lang === 'ar'
              ? 'بث مباشر متناغم مع مزاجك الآن.'
              : 'A live stream matching your current vibe.'),
          runnerUpSlugs: runnerUps,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed';
      res.status(502).json({
        ok: false,
        error:
          lang === 'ar'
            ? `تعذر الحصول على اقتراح من الذكاء الاصطناعي: ${msg}`
            : `AI suggestion failed: ${msg}`,
      });
    }
  });

  // بروكسي HLS محصّن ضد SSRF و MIME الخطرة مع بث متدفق للشبكات الضعيفة
  app.get('/api/hls-proxy', hlsRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const proxyAll = req.query.proxyAll === '1';
    const parsed = isAllowedHlsUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'رابط البث غير مسموح به' });
      return;
    }

    const controller = new AbortController();
    let ttfbTimer: NodeJS.Timeout | null = setTimeout(() => controller.abort(), 9000);
    let streamIdleTimer: NodeJS.Timeout | null = null;
    const clearTimers = () => {
      if (ttfbTimer) {
        clearTimeout(ttfbTimer);
        ttfbTimer = null;
      }
      if (streamIdleTimer) {
        clearTimeout(streamIdleTimer);
        streamIdleTimer = null;
      }
    };
    const bumpIdleTimer = () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      streamIdleTimer = setTimeout(() => controller.abort(), 15000);
    };

    req.on('close', () => {
      clearTimers();
      controller.abort();
    });

    try {
      const upstreamHeaders: Record<string, string> = {
        Origin: 'https://kick.com',
        Referer: 'https://kick.com/',
        Accept: '*/*',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      };
      if (typeof req.headers.range === 'string' && req.headers.range.startsWith('bytes=')) {
        upstreamHeaders.Range = req.headers.range;
      }

      const { res: upstreamRes, finalUrl } = await fetchAllowedHlsUpstream(
        parsed,
        upstreamHeaders,
        controller.signal
      );

      if (ttfbTimer) {
        clearTimeout(ttfbTimer);
        ttfbTimer = null;
      }

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.status(upstreamRes.status).end();
        return;
      }

      const rawContentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
      if (isDangerousUpstreamMime(rawContentType)) {
        res.status(415).json({ error: 'Unsupported media type from upstream' });
        return;
      }

      const isPlaylist =
        rawContentType.toLowerCase().includes('mpegurl') || finalUrl.pathname.endsWith('.m3u8');
      const maxAllowedBytes = isPlaylist ? MAX_PLAYLIST_BYTES : MAX_SEGMENT_BYTES;
      const declaredLen = Number(upstreamRes.headers.get('content-length') || '0');
      if (Number.isFinite(declaredLen) && declaredLen > maxAllowedBytes) {
        res.status(413).json({ error: 'Upstream media payload exceeds size limit' });
        return;
      }

      res.status(upstreamRes.status);
      res.setHeader(
        'Content-Type',
        resolveHlsMediaContentType(rawContentType, finalUrl.pathname, isPlaylist)
      );
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      const acceptRanges = upstreamRes.headers.get('accept-ranges');
      const contentRange = upstreamRes.headers.get('content-range');
      const contentLength = upstreamRes.headers.get('content-length');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength && !isPlaylist) {
        res.setHeader('Content-Length', contentLength);
      }

      if (isPlaylist) {
        bumpIdleTimer();
        const text = await upstreamRes.text();
        if (Buffer.byteLength(text, 'utf8') > MAX_PLAYLIST_BYTES) {
          res.status(413).end();
          return;
        }
        const base = new URL('.', finalUrl);
        const rewritten = text
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
                const safeProxied = resolveSignedHlsUri(uri, base, finalUrl, proxyAll);
                return safeProxied ? `URI="${safeProxied}"` : 'URI=""';
              });
            }
            return resolveSignedHlsUri(trimmed, base, finalUrl, proxyAll) || '';
          })
          .join('\n');
        res.send(rewritten);
        return;
      }

      if (upstreamRes.body) {
        const nodeStream = Readable.fromWeb(upstreamRes.body as unknown as NodeReadableStream);
        let streamedBytes = 0;
        bumpIdleTimer();
        await new Promise<void>((resolve, reject) => {
          nodeStream.on('data', (chunk: Buffer) => {
            streamedBytes += chunk.length;
            if (streamedBytes > MAX_SEGMENT_BYTES) {
              nodeStream.destroy(new Error('Segment size limit exceeded'));
              return;
            }
            bumpIdleTimer();
          });
          nodeStream.on('error', reject);
          res.on('error', reject);
          res.on('finish', resolve);
          nodeStream.pipe(res);
        });
        return;
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      if (arrayBuf.byteLength > MAX_SEGMENT_BYTES) {
        res.status(413).end();
        return;
      }
      res.send(Buffer.from(arrayBuf));
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'تعذر جلب تدفق البث' });
      } else {
        res.end();
      }
    } finally {
      clearTimers();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RESPECT FANS server listening on port ${PORT}`);
  });
}

startServer();
