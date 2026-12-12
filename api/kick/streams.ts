import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchKickStreamsReal,
  sanitizeSlug,
  setSecurityHeaders,
} from '../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const langFilter = reqUrl.searchParams.get('lang') || 'all';
  const categoryFilter = reqUrl.searchParams.get('category') || 'all';
  const sort = reqUrl.searchParams.get('sort') || 'viewers';
  const liveOnly = reqUrl.searchParams.get('liveOnly') === '1';
  const all = reqUrl.searchParams.get('all') === '1' || reqUrl.searchParams.get('size') === 'all';
  const batch = Math.max(0, Number(reqUrl.searchParams.get('batch') || '0') || 0);
  const size = Math.min(60, Math.max(1, Number(reqUrl.searchParams.get('size') || '32') || 32));
  const slugsRaw = reqUrl.searchParams.get('slugs') || '';
  const slugs = slugsRaw
    ? slugsRaw
        .split(',')
        .map((s) => sanitizeSlug(s))
        .filter((s): s is string => Boolean(s))
    : undefined;

  const data = await fetchKickStreamsReal({
    langFilter,
    categoryFilter,
    sort,
    slugs,
    batch,
    size,
    liveOnly,
    all,
  });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
  res.end(JSON.stringify(data));
}
