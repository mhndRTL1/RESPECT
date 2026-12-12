import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchKickChannelChatReal,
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
  res.setHeader('Cache-Control', 'no-store');

  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'اسم المستخدم غير صالح', messages: [] }));
    return;
  }

  const rawChannelId = Number(reqUrl.searchParams.get('channelId') || '0');
  const channelIdHint = Number.isFinite(rawChannelId) && rawChannelId > 0 ? rawChannelId : null;
  const result = await fetchKickChannelChatReal(slug, channelIdHint);

  res.statusCode = result.ok ? 200 : 502;
  res.end(JSON.stringify(result));
}
