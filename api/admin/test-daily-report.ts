import type { IncomingMessage, ServerResponse } from 'node:http';
import { triggerDailyReportCheck } from '../_lib/analyticsAndPush.ts';
import { setSecurityHeaders, verifyAdminBearerToken } from '../_lib/kickShared.ts';

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 1024 * 64) {
        req.destroy();
        resolve({});
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (!text) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(text);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const authResult = await verifyAdminBearerToken(authHeader);
  if (!authResult.ok) {
    res.statusCode = authResult.status;
    res.end(JSON.stringify({ ok: false, error: authResult.error || 'Unauthorized' }));
    return;
  }

  const body = (req as unknown as { body?: Record<string, unknown> }).body;
  const parsedBody =
    body && typeof body === 'object' ? body : await readJsonBody(req);
  const sendPush = parsedBody.sendPush !== false;

  try {
    const result = await triggerDailyReportCheck(true, sendPush);
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, ...result }));
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to generate daily report',
      })
    );
  }
}
