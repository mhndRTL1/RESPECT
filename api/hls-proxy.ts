import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleHlsProxyRequest } from './_lib/hlsProxyCore.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawUrl = reqUrl.searchParams.get('url') || '';
  const proxyAll = reqUrl.searchParams.get('proxyAll') === '1';
  await handleHlsProxyRequest(req, res, rawUrl, proxyAll);
}
