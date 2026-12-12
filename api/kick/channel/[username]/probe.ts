import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchKickChannelReal,
  sanitizeSlug,
  setSecurityHeaders,
} from '../../../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const segments = reqUrl.pathname.split('/').filter(Boolean);
  const pathSlug =
    segments.length >= 2 && segments[segments.length - 1] === 'probe'
      ? decodeURIComponent(segments[segments.length - 2])
      : '';
  const rawSlug = reqUrl.searchParams.get('slug') || pathSlug;
  const slug = sanitizeSlug(rawSlug);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'Invalid channel slug' }));
    return;
  }

  const started = Date.now();
  const result = await fetchKickChannelReal(slug);
  const latencyMs = Date.now() - started;

  res.end(
    JSON.stringify({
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
    })
  );
}
