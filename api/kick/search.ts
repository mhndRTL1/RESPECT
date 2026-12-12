import type { IncomingMessage, ServerResponse } from 'node:http';
import { searchKickChannelsReal, setSecurityHeaders } from '../_lib/kickShared.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawQ = reqUrl.searchParams.get('q') || '';
  const data = await searchKickChannelsReal(rawQ);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}
