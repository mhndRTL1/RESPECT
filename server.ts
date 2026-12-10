import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  PROXY_URL,
  RESPECT_ROSTER,
  RESPECT_ROSTER_MAP,
  clearSharedCache,
  extractThumbnailUrl,
  fetchAllowedHlsUpstream,
  fetchKickAnyThroughProxyOrDirect,
  fetchKickChannelReal,
  fetchKickStreamsReal,
  isAllowedHlsUrl,
  isDangerousUpstreamMime,
  resolveSignedHlsUri,
  sanitizeSlug,
  searchKickChannelsReal,
  setSecurityHeaders,
  verifyAdminBearerToken,
} from './api/_lib/kickShared';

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
  const hlsRateLimiter = createRateLimiter(240, 60_000);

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
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/kick/streams', async (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'viewers';
    const liveOnly = req.query.liveOnly === '1';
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
    const videosUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/videos`;
    const clipsUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/clips?cursor=0&sort=${sortParam}&time=all`;

    const [videosData, clipsData] = await Promise.all([
      fetchKickAnyThroughProxyOrDirect(videosUrl, `vods:${slug}`),
      fetchKickAnyThroughProxyOrDirect(clipsUrl, `clips:${slug}:${sortParam}`),
    ]);

    const rawVideos = Array.isArray(videosData) ? (videosData as Array<Record<string, unknown>>) : [];
    const vods = rawVideos
      .filter((v) => !v.is_live)
      .slice(0, 18)
      .map((v) => {
        const videoObj = (v.video && typeof v.video === 'object' ? v.video : {}) as Record<string, unknown>;
        const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : String(v.id || '');
        const cats = Array.isArray(v.categories) ? (v.categories as Array<Record<string, unknown>>) : [];
        const thumbUrl = extractThumbnailUrl(v.thumbnail);
        const rawSource =
          typeof v.source === 'string' && v.source.startsWith('https://')
            ? v.source
            : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
              ? videoObj.s3
              : null;
        const durationMs = typeof v.duration === 'number' ? v.duration : 0;
        const durationSec = durationMs > 10000 ? Math.round(durationMs / 1000) : Math.round(durationMs);

        return {
          id: uuid || String(v.id || ''),
          kind: 'vod' as const,
          channelSlug: slug,
          title: typeof v.session_title === 'string' && v.session_title.trim() ? v.session_title : slug,
          category: typeof cats[0]?.name === 'string' ? cats[0].name : 'Live Replay',
          durationSec,
          views: typeof v.views === 'number' ? v.views : typeof videoObj.views === 'number' ? videoObj.views : 0,
          thumbnailUrl: thumbUrl,
          playbackUrl: rawSource,
          externalUrl: uuid ? `https://kick.com/${slug}/videos/${uuid}` : `https://kick.com/${slug}/videos`,
          createdAt: typeof v.created_at === 'string' ? v.created_at : new Date().toISOString(),
        };
      });

    const clipsPayload = (clipsData && typeof clipsData === 'object' ? clipsData : {}) as {
      clips?: Array<Record<string, unknown>>;
    };
    const rawClips = Array.isArray(clipsPayload.clips) ? clipsPayload.clips : [];
    const clips = rawClips.slice(0, 20).map((c) => {
      const catObj = (c.category && typeof c.category === 'object' ? c.category : null) as Record<
        string,
        unknown
      > | null;
      const creatorObj = (c.creator && typeof c.creator === 'object' ? c.creator : null) as Record<
        string,
        unknown
      > | null;
      const playbackUrl =
        (typeof c.video_url === 'string' && c.video_url.startsWith('https://') ? c.video_url : null) ||
        (typeof c.clip_url === 'string' && c.clip_url.startsWith('https://') ? c.clip_url : null);
      const id = typeof c.id === 'string' ? c.id : String(c.id || '');

      return {
        id,
        kind: 'clip' as const,
        channelSlug: slug,
        title: typeof c.title === 'string' && c.title.trim() ? c.title : slug,
        category: typeof catObj?.name === 'string' ? catObj.name : 'Clip',
        durationSec: typeof c.duration === 'number' ? Math.round(c.duration) : 30,
        views:
          typeof c.view_count === 'number'
            ? c.view_count
            : typeof c.views === 'number'
              ? c.views
              : 0,
        thumbnailUrl: typeof c.thumbnail_url === 'string' ? c.thumbnail_url : '',
        playbackUrl,
        externalUrl: `https://kick.com/${slug}/clips/${id}`,
        createdAt: typeof c.created_at === 'string' ? c.created_at : new Date().toISOString(),
        creatorName: typeof creatorObj?.username === 'string' ? creatorObj.username : undefined,
      };
    });

    res.json({ ok: true, vods, clips });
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

  // بروكسي HLS محصّن ضد SSRF و MIME الخطرة وتجاوز حجم الميديا
  app.get('/api/hls-proxy', hlsRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const parsed = isAllowedHlsUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'رابط البث غير مسموح به' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    try {
      const upstreamHeaders: Record<string, string> = {
        Origin: 'https://kick.com',
        Referer: 'https://kick.com/',
      };
      if (typeof req.headers.range === 'string' && req.headers.range.startsWith('bytes=')) {
        upstreamHeaders.Range = req.headers.range;
      }

      const { res: upstreamRes, finalUrl } = await fetchAllowedHlsUpstream(
        parsed,
        upstreamHeaders,
        controller.signal
      );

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
      res.setHeader('Content-Type', isPlaylist ? 'application/vnd.apple.mpegurl' : rawContentType);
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
                const safeProxied = resolveSignedHlsUri(uri, base, finalUrl);
                return safeProxied ? `URI="${safeProxied}"` : 'URI=""';
              });
            }
            return resolveSignedHlsUri(trimmed, base, finalUrl) || '';
          })
          .join('\n');
        res.send(rewritten);
        return;
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      if (arrayBuf.byteLength > MAX_SEGMENT_BYTES) {
        res.status(413).end();
        return;
      }
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ error: 'تعذر جلب تدفق البث' });
    } finally {
      clearTimeout(timeout);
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
