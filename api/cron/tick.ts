import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleCronTickRequest } from '../_lib/cronTick.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleCronTickRequest(req, res);
}
