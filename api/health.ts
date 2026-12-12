import type { IncomingMessage, ServerResponse } from 'node:http';
import { PROXY_URL, RESPECT_ROSTER, setSecurityHeaders } from './_lib/kickShared.ts';

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const aiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      ok: true,
      service: 'RESPECT COMMUNITY',
      proxyUrl: PROXY_URL,
      workerConfigured: true,
      proxyChain: ['cloudflare-worker', 'kick-web'],
      rosterSize: RESPECT_ROSTER.length,
      aiConfigured,
      timestamp: new Date().toISOString(),
    })
  );
}
