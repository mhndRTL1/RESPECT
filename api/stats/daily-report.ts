import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildDaily24hReport } from '../_lib/analyticsAndPush.ts';
import { setSecurityHeaders } from '../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const url = new URL(req.url || '/api/stats/daily-report', 'http://localhost');
  const dateParam = url.searchParams.get('date') || undefined;

  try {
    const report = buildDaily24hReport(dateParam);
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, report }));
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load daily report',
      })
    );
  }
}
