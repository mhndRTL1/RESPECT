import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { createApiApp } from './api/_lib/createApiApp.ts';
import { startAutoBackupScheduler } from './api/_lib/autoBackup.ts';
import {
  RESPECT_ROSTER_MAP,
  fetchKickChannelReal,
  sanitizeSlug,
  startRosterBackgroundWarming,
} from './api/_lib/kickShared.ts';
import {
  hydrateAnalyticsFromFirestore,
  startDailyReportScheduler,
} from './api/_lib/analyticsAndPush.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp({ addApiNotFound: true });

  startRosterBackgroundWarming();
  startDailyReportScheduler();

  const RESERVED_SHORT_PATHS = new Set([
    'api',
    'assets',
    'src',
    'memes',
    'home',
    'player',
    'community',
    'favorites',
    'stats',
    'notifications',
    'profile',
    'settings',
    'admin',
    'about',
    'node_modules',
    'public',
    'manifest',
    'sw',
    'robots',
    'sitemap',
  ]);

  const escapeHtmlAttr = (val: string): string =>
    val
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const injectShortUrlMeta = async (html: string, rawSlug: string, req: express.Request): Promise<string> => {
    const slug = sanitizeSlug(rawSlug);
    if (!slug) return html;
    const roster = RESPECT_ROSTER_MAP.get(slug);
    let title = roster
      ? `${roster.displayName}${roster.characterName ? ` (${roster.characterName})` : ''} — RESPECT ZONE`
      : `${slug} — RESPECT ZONE`;
    let description = roster
      ? `شاهد بث ${roster.displayName} المباشر عبر منصة RESPECT ZONE بجودة عالية وترجيع كامل.`
      : `شاهد قناة ${slug} عبر منصة RESPECT ZONE للبث المباشر.`;
    let imageUrl = roster?.avatarUrl || '';
    try {
      const chRes = await fetchKickChannelReal(slug);
      if (chRes.ok && chRes.channel) {
        const ch = chRes.channel;
        title = `${ch.isLive ? '🔴 مباشر · ' : ''}${ch.displayName} — RESPECT ZONE`;
        description = ch.isLive
          ? `${ch.title || ch.displayName} · ${ch.viewersCount.toLocaleString()} مشاهد الآن على RESPECT ZONE`
          : `قناة ${ch.displayName} على RESPECT ZONE — تابع البثوث والإعادات لحظة بلحظة.`;
        imageUrl = ch.thumbnailUrl || ch.avatarUrl || imageUrl;
      }
    } catch {
      // Keep roster metadata fallback cleanly
    }

    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const canonicalUrl = host ? `${proto}://${host}/${encodeURIComponent(slug)}` : `/${encodeURIComponent(slug)}`;

    const safeTitle = escapeHtmlAttr(title);
    const safeDesc = escapeHtmlAttr(description);
    const safeImg = imageUrl && /^https:\/\//i.test(imageUrl) ? escapeHtmlAttr(imageUrl) : '';
    const safeUrl = escapeHtmlAttr(canonicalUrl);

    let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    out = out.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    );
    out = out.replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    );
    out = out.replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    );
    const extraMeta = [
      `<meta property="og:url" content="${safeUrl}" />`,
      safeImg ? `<meta property="og:image" content="${safeImg}" />` : '',
      safeImg ? `<meta name="twitter:image" content="${safeImg}" />` : '',
      `<meta name="twitter:title" content="${safeTitle}" />`,
      `<meta name="twitter:description" content="${safeDesc}" />`,
    ]
      .filter(Boolean)
      .join('\n    ');
    out = out.replace('</head>', `    ${extraMeta}\n  </head>`);
    return out;
  };

  const matchShortSlug = (reqPath: string): string | null => {
    const clean = reqPath.replace(/^\/+|\/+$/g, '');
    if (!clean || clean.includes('/') || clean.includes('.') || clean.startsWith('@')) return null;
    if (RESERVED_SHORT_PATHS.has(clean.toLowerCase())) return null;
    return sanitizeSlug(clean);
  };

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.get('*', async (req, res, next) => {
      const slug = matchShortSlug(req.path);
      if (!slug) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withMeta = await injectShortUrlMeta(transformed, slug, req);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(withMeta);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', async (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(404).send('Build not found');
        return;
      }
      const slug = matchShortSlug(req.path);
      if (slug) {
        try {
          const html = fs.readFileSync(indexFile, 'utf-8');
          const withMeta = await injectShortUrlMeta(html, slug, req);
          res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(withMeta);
          return;
        } catch {
          // Fall through to standard index.html
        }
      }
      res.sendFile(indexFile);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RESPECT ZONE server listening on port ${PORT}`);
    startAutoBackupScheduler();
    void hydrateAnalyticsFromFirestore(true)
      .then((r) => {
        if (r.ok && (r.daysMerged > 0 || r.snapshotsMerged > 0)) {
          console.log(
            `[Analytics] Hydrated permanent history from Firestore (+${r.daysMerged} days, +${r.snapshotsMerged} hourly snapshots)`
          );
        }
      })
      .catch(() => {});
  });
}

startServer();
