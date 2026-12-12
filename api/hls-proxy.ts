import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  fetchAllowedHlsUpstream,
  isAllowedHlsUrl,
  isDangerousUpstreamMime,
  resolveHlsMediaContentType,
  resolveSignedHlsUri,
  setSecurityHeaders,
} from './_lib/kickShared.ts';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 25 * 1024 * 1024;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawUrl = reqUrl.searchParams.get('url') || '';
  const proxyAll = reqUrl.searchParams.get('proxyAll') === '1';
  const parsed = isAllowedHlsUrl(rawUrl);
  if (!parsed) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'رابط البث غير مسموح به' }));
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
    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      upstreamHeaders.Range = rangeHeader;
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
      res.statusCode = upstreamRes.status;
      res.end();
      return;
    }

    const rawContentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
    if (isDangerousUpstreamMime(rawContentType)) {
      res.statusCode = 415;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Unsupported media type from upstream' }));
      return;
    }

    const isPlaylist =
      rawContentType.toLowerCase().includes('mpegurl') || finalUrl.pathname.endsWith('.m3u8');
    const maxAllowedBytes = isPlaylist ? MAX_PLAYLIST_BYTES : MAX_SEGMENT_BYTES;
    const declaredLen = Number(upstreamRes.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLen) && declaredLen > maxAllowedBytes) {
      res.statusCode = 413;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Upstream media payload exceeds size limit' }));
      return;
    }

    res.statusCode = upstreamRes.status;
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
        res.statusCode = 413;
        res.end();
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
      res.end(rewritten);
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
      res.statusCode = 413;
      res.end();
      return;
    }
    res.end(Buffer.from(arrayBuf));
  } catch {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'تعذر جلب تدفق البث' }));
    } else {
      res.end();
    }
  } finally {
    clearTimers();
  }
}
