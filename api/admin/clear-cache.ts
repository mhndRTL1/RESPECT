import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  clearSharedCache,
  setSecurityHeaders,
  verifyAdminBearerToken,
} from '../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const authResult = await verifyAdminBearerToken(authHeader);
  if (!authResult.ok) {
    res.statusCode = authResult.status;
    res.end(JSON.stringify({ ok: false, error: authResult.error || 'Unauthorized' }));
    return;
  }

  const clearedEntries = clearSharedCache();
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      clearedEntries,
      timestamp: new Date().toISOString(),
    })
  );
}
