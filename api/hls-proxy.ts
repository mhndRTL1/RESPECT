import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchAllowedHlsUpstream,
  isAllowedHlsUrl,
  isDangerousUpstreamMime,
  resolveHlsMediaContentType,
  resolveSignedHlsUri,
  setSecurityHeaders,
} from './_lib/kickShared';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 25 * 1024 * 1024;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawUrl = reqUrl.searchParams.get('url') || '';
  const parsed = isAllowedHlsUrl(rawUrl);
  if (!parsed) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'رابط البث غير مسموح به' }));
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const upstreamHeaders: Record<string, string> = {
      Origin: 'https://kick.com',
      Referer: 'https://kick.com/',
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
              const safeProxied = resolveSignedHlsUri(uri, base, finalUrl);
              return safeProxied ? `URI="${safeProxied}"` : 'URI=""';
            });
          }
          return resolveSignedHlsUri(trimmed, base, finalUrl) || '';
        })
        .join('\n');
      res.end(rewritten);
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
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'تعذر جلب تدفق البث' }));
  } finally {
    clearTimeout(timeout);
  }
}
