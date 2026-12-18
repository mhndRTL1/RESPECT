import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  fetchAllowedHlsUpstream,
  isAllowedHlsUrl,
  isDangerousUpstreamMime,
  resolveHlsMediaContentType,
  rewriteHlsPlaylist,
} from './kickShared.ts';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 25 * 1024 * 1024;

// Bounded LRU cache for rewritten .m3u8 playlists
const PLAYLIST_FRESH_TTL_MS = 1200;
const PLAYLIST_STALE_GRACE_MS = 8000;
const PLAYLIST_CACHE_MAX_ENTRIES = 150;

interface CachedPlaylist {
  body: string;
  contentType: string;
  storedAtMs: number;
  ttfbMs: number;
  finalUrl: string;
}

interface InflightPlaylist {
  promise: Promise<CachedPlaylist>;
  abortController: AbortController;
  waiters: number;
  cancelledByUpstream: boolean;
}

const playlistCache = new Map<string, CachedPlaylist>();
const inflightPlaylists = new Map<string, InflightPlaylist>();

function getCachedPlaylist(key: string): { entry: CachedPlaylist; fresh: boolean } | null {
  const entry = playlistCache.get(key);
  if (!entry) return null;
  const ageMs = Date.now() - entry.storedAtMs;
  if (ageMs > PLAYLIST_STALE_GRACE_MS) {
    playlistCache.delete(key);
    return null;
  }
  // Refresh LRU order
  playlistCache.delete(key);
  playlistCache.set(key, entry);
  return { entry, fresh: ageMs <= PLAYLIST_FRESH_TTL_MS };
}

function setCachedPlaylist(key: string, entry: CachedPlaylist): void {
  if (playlistCache.has(key)) {
    playlistCache.delete(key);
  }
  playlistCache.set(key, entry);
  while (playlistCache.size > PLAYLIST_CACHE_MAX_ENTRIES) {
    const oldestKey = playlistCache.keys().next().value;
    if (oldestKey === undefined) break;
    playlistCache.delete(oldestKey);
  }
}

class ProxyHttpError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isNonRetryableUpstreamStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 404 || status === 410 || status === 413 || status === 415;
}

async function fetchAndRewritePlaylist(
  parsedUrl: URL,
  proxyAll: boolean,
  upstreamHeaders: Record<string, string>,
  signal: AbortSignal
): Promise<CachedPlaylist> {
  const startedAt = Date.now();
  const { res: upstream, finalUrl } = await fetchAllowedHlsUpstream(parsedUrl, upstreamHeaders, signal, 3);
  const ttfbMs = Math.max(1, Date.now() - startedAt);

  if (!upstream.ok) {
    upstream.body?.cancel().catch(() => {});
    throw new ProxyHttpError(
      upstream.status,
      'UPSTREAM_HTTP_ERROR',
      `Upstream returned status ${upstream.status}`
    );
  }

  const rawContentType = upstream.headers.get('content-type') || '';
  if (isDangerousUpstreamMime(rawContentType)) {
    upstream.body?.cancel().catch(() => {});
    throw new ProxyHttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Blocked disallowed upstream media type');
  }

  const declaredLen = Number(upstream.headers.get('content-length') || 0);
  if (declaredLen > MAX_PLAYLIST_BYTES) {
    upstream.body?.cancel().catch(() => {});
    throw new ProxyHttpError(413, 'PLAYLIST_TOO_LARGE', 'Playlist exceeded maximum allowed size');
  }

  const rawText = await upstream.text();
  if (Buffer.byteLength(rawText, 'utf8') > MAX_PLAYLIST_BYTES) {
    throw new ProxyHttpError(413, 'PLAYLIST_TOO_LARGE', 'Playlist exceeded maximum allowed size');
  }

  if (!rawText.trimStart().startsWith('#EXTM3U')) {
    throw new ProxyHttpError(502, 'INVALID_PLAYLIST', 'Upstream response was not a valid HLS playlist');
  }

  const rewritten = rewriteHlsPlaylist(rawText, finalUrl, proxyAll);
  return {
    body: rewritten,
    contentType: 'application/vnd.apple.mpegurl',
    storedAtMs: Date.now(),
    ttfbMs,
    finalUrl: finalUrl.toString(),
  };
}

function setCommonProxyHeaders(res: ServerResponse, cacheState: string, ttfbMs?: number): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Cache, X-Upstream-TTFB-Ms, Content-Length, Content-Range');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Proxy-Cache', cacheState);
  if (typeof ttfbMs === 'number' && Number.isFinite(ttfbMs)) {
    res.setHeader('X-Upstream-TTFB-Ms', String(Math.round(ttfbMs)));
  }
}

function isLikelyPlaylistUrl(parsedUrl: URL): boolean {
  const lowerPath = parsedUrl.pathname.toLowerCase();
  return lowerPath.endsWith('.m3u8') || lowerPath.endsWith('.m3u');
}

function isLikelyImmutableSegment(parsedUrl: URL): boolean {
  const lowerPath = parsedUrl.pathname.toLowerCase();
  return (
    lowerPath.endsWith('.ts') ||
    lowerPath.endsWith('.m4s') ||
    lowerPath.endsWith('.m4a') ||
    lowerPath.endsWith('.mp4') ||
    lowerPath.endsWith('.m4v')
  );
}

export async function handleHlsProxyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  rawUrl: string,
  proxyAll = false
): Promise<void> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Missing url parameter' }));
    return;
  }

  const parsedUrl = isAllowedHlsUrl(rawUrl);
  if (!parsedUrl) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Disallowed or invalid stream URL' }));
    return;
  }

  const upstreamHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: '*/*',
  };

  const rangeHeader = req.headers.range;
  const hasRange = typeof rangeHeader === 'string' && rangeHeader.trim().length > 0;
  if (hasRange) {
    upstreamHeaders.Range = rangeHeader.trim();
  }

  // Path 1: Playlist with single-flight request coalescing + bounded LRU + stale-if-error
  if (isLikelyPlaylistUrl(parsedUrl) && !hasRange) {
    const cacheKey = `${proxyAll ? '1' : '0'}|${parsedUrl.toString()}`;
    const cached = getCachedPlaylist(cacheKey);

    if (cached && cached.fresh) {
      setCommonProxyHeaders(res, 'HIT', cached.entry.ttfbMs);
      res.statusCode = 200;
      res.setHeader('Content-Type', cached.entry.contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.end(cached.entry.body);
      return;
    }

    let entry = inflightPlaylists.get(cacheKey);
    const isCoalesced = Boolean(entry);

    if (!entry) {
      const abortController = new AbortController();
      const timeoutId = setTimeout(() => abortController.abort(), 16_000);
      const promise = fetchAndRewritePlaylist(parsedUrl, proxyAll, upstreamHeaders, abortController.signal)
        .then((result) => {
          setCachedPlaylist(cacheKey, result);
          return result;
        })
        .finally(() => {
          clearTimeout(timeoutId);
          inflightPlaylists.delete(cacheKey);
        });

      entry = {
        promise,
        abortController,
        waiters: 0,
        cancelledByUpstream: false,
      };
      inflightPlaylists.set(cacheKey, entry);
    }

    entry.waiters += 1;
    let clientClosed = false;
    const onClientClose = () => {
      if (clientClosed) return;
      clientClosed = true;
      if (entry) {
        entry.waiters = Math.max(0, entry.waiters - 1);
        // Only abort upstream if NO other client is waiting on this single-flight request
        if (entry.waiters === 0 && !res.writableEnded) {
          entry.cancelledByUpstream = true;
          entry.abortController.abort();
        }
      }
    };
    res.once('close', onClientClose);

    try {
      const result = await entry.promise;
      if (clientClosed || res.writableEnded || res.destroyed) return;
      setCommonProxyHeaders(res, isCoalesced ? 'COALESCED' : 'MISS', result.ttfbMs);
      res.statusCode = 200;
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.end(result.body);
      return;
    } catch (err) {
      if (clientClosed || res.writableEnded || res.destroyed) return;
      const httpErr = err instanceof ProxyHttpError ? err : null;
      // Never serve stale playlist on explicit auth/not-found/security errors
      if (cached && (!httpErr || !isNonRetryableUpstreamStatus(httpErr.status))) {
        setCommonProxyHeaders(res, 'STALE', cached.entry.ttfbMs);
        res.statusCode = 200;
        res.setHeader('Content-Type', cached.entry.contentType);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(cached.entry.body);
        return;
      }

      const status = httpErr?.status ?? 502;
      setCommonProxyHeaders(res, 'BYPASS');
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Unable to fetch upstream playlist' }));
      return;
    } finally {
      res.off('close', onClientClose);
    }
  }

  // Path 2: Binary media segments / ranged requests (streamed directly with abort safety)
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => abortController.abort(), 22_000);
  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.once('close', onClose);

  try {
    const startedAt = Date.now();
    const { res: upstream, finalUrl } = await fetchAllowedHlsUpstream(
      parsedUrl,
      upstreamHeaders,
      abortController.signal,
      3
    );
    const ttfbMs = Math.max(1, Date.now() - startedAt);

    if (!upstream.ok && upstream.status !== 206) {
      upstream.body?.cancel().catch(() => {});
      setCommonProxyHeaders(res, 'BYPASS', ttfbMs);
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Upstream media request failed' }));
      return;
    }

    const rawContentType = upstream.headers.get('content-type') || 'application/octet-stream';
    if (isDangerousUpstreamMime(rawContentType)) {
      upstream.body?.cancel().catch(() => {});
      res.statusCode = 415;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Disallowed upstream media type' }));
      return;
    }

    const isPlaylist =
      isLikelyPlaylistUrl(finalUrl) ||
      rawContentType.toLowerCase().includes('mpegurl');

    if (isPlaylist) {
      const declaredLen = Number(upstream.headers.get('content-length') || 0);
      if (declaredLen > MAX_PLAYLIST_BYTES) {
        upstream.body?.cancel().catch(() => {});
        res.statusCode = 413;
        res.end(JSON.stringify({ error: 'Playlist too large' }));
        return;
      }
      const rawText = await upstream.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_PLAYLIST_BYTES) {
        res.statusCode = 413;
        res.end(JSON.stringify({ error: 'Playlist too large' }));
        return;
      }
      const rewritten = rewriteHlsPlaylist(rawText, finalUrl, proxyAll);
      setCommonProxyHeaders(res, 'BYPASS', ttfbMs);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.end(rewritten);
      return;
    }

    const declaredLen = Number(upstream.headers.get('content-length') || 0);
    if (declaredLen > MAX_SEGMENT_BYTES) {
      upstream.body?.cancel().catch(() => {});
      res.statusCode = 413;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Media segment too large' }));
      return;
    }

    setCommonProxyHeaders(res, 'BYPASS', ttfbMs);
    res.statusCode = upstream.status;
    res.setHeader(
      'Content-Type',
      resolveHlsMediaContentType(rawContentType, finalUrl.pathname, false)
    );
    if (isLikelyImmutableSegment(finalUrl)) {
      res.setHeader('Cache-Control', 'private, max-age=60');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    if (hasRange) res.setHeader('Vary', 'Range');
    if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen));

    if (!upstream.body) {
      res.end();
      return;
    }

    let streamedBytes = 0;
    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream);
    nodeStream.on('data', (chunk: Buffer) => {
      streamedBytes += chunk.length;
      if (streamedBytes > MAX_SEGMENT_BYTES) {
        abortController.abort();
        nodeStream.destroy(new Error('Segment exceeded max size'));
      }
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 502;
        res.end();
      } else {
        res.destroy();
      }
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.writableEnded && !res.destroyed && !abortController.signal.aborted) {
      setCommonProxyHeaders(res, 'BYPASS');
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Upstream connection failed' }));
    }
  } finally {
    clearTimeout(timeoutId);
    res.off('close', onClose);
  }
}
