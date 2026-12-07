import type { IncomingMessage, ServerResponse } from 'node:http';

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

function isAllowedHlsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateHost(host)) return null;
    const allowedSuffixes = [
      '.live-video.net',
      '.kick.com',
      '.kick-video.com',
      '.akamaized.net',
      '.cloudfront.net',
      '.cloudflarestream.com',
      '.amazonaws.com',
      '.ivs.rocks',
      '.fastly.net',
      '.mux.dev',
      '.llnwd.net',
      '.edgecastcdn.net',
    ];
    if (!allowedSuffixes.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function resolveSignedHlsUri(uri: string, base: URL, parentUrl: URL): string {
  const resolved = new URL(uri, base);
  if (!uri.includes('?') && parentUrl.search && !resolved.search) {
    resolved.search = parentUrl.search;
  }
  return `/api/hls-proxy?url=${encodeURIComponent(resolved.toString())}`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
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

    const upstreamRes = await fetch(parsed.toString(), {
      headers: upstreamHeaders,
      signal: controller.signal,
    });
    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      res.statusCode = upstreamRes.status;
      res.end();
      return;
    }

    const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
    res.statusCode = upstreamRes.status;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const acceptRanges = upstreamRes.headers.get('accept-ranges');
    const contentRange = upstreamRes.headers.get('content-range');
    const contentLength = upstreamRes.headers.get('content-length');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    if (contentRange) res.setHeader('Content-Range', contentRange);
    if (contentLength && !contentType.includes('mpegurl') && !parsed.pathname.endsWith('.m3u8')) {
      res.setHeader('Content-Length', contentLength);
    }

    if (contentType.includes('mpegurl') || parsed.pathname.endsWith('.m3u8')) {
      const text = await upstreamRes.text();
      const base = new URL('.', parsed);
      const rewritten = text
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
              return `URI="${resolveSignedHlsUri(uri, base, parsed)}"`;
            });
          }
          return resolveSignedHlsUri(trimmed, base, parsed);
        })
        .join('\n');
      res.end(rewritten);
      return;
    }

    const buf = Buffer.from(await upstreamRes.arrayBuffer());
    res.end(buf);
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'تعذر جلب تدفق البث' }));
  } finally {
    clearTimeout(timeout);
  }
}
