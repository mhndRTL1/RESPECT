import { createApiApp } from './_lib/createApiApp.ts';

// Single consolidated Vercel Serverless Function (1/12 Hobby plan limit)
// serving every /api/* route with full parity against server.ts.
const app = createApiApp({ addApiNotFound: true });

export default app;
