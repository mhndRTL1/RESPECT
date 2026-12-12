import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchKickChannelReal,
  sanitizeSlug,
  setSecurityHeaders,
} from '../../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const segments = reqUrl.pathname.split('/').filter(Boolean);
  const rawUser = segments[segments.length - 1] || '';
  const slug = sanitizeSlug(decodeURIComponent(rawUser));

  res.setHeader('Content-Type', 'application/json');
  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'اسم المستخدم غير صالح' }));
    return;
  }

  const result = await fetchKickChannelReal(slug);
  if (!result.ok || !result.channel) {
    res.statusCode = result.status;
    res.end(
      JSON.stringify({
        ok: false,
        source: result.source,
        errorCode: result.errorCode,
        error: result.error,
      })
    );
    return;
  }

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      source: result.source,
      channel: result.channel,
    })
  );
}
