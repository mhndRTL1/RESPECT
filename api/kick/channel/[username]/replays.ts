import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchKickReplaysReal,
  sanitizeSlug,
  setSecurityHeaders,
} from '../../../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const parts = reqUrl.pathname.split('/').filter(Boolean);
  const channelIdx = parts.indexOf('channel');
  const rawUser =
    (channelIdx >= 0 && parts[channelIdx + 1] ? decodeURIComponent(parts[channelIdx + 1]) : '') ||
    reqUrl.searchParams.get('slug') ||
    '';
  const slug = sanitizeSlug(rawUser);

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');

  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'اسم المستخدم غير صالح', vods: [], clips: [] }));
    return;
  }

  const sortParam = reqUrl.searchParams.get('sort') === 'date' ? 'date' : 'view';
  const result = await fetchKickReplaysReal(slug, sortParam);
  res.statusCode = 200;
  res.end(JSON.stringify(result));
}
