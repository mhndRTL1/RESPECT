import type { Express, NextFunction, Request, Response } from 'express';
import dns from 'dns/promises';
import net from 'net';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { isPrivateOrLocalHost } from './kickShared.ts';
import { dispatchBroadcastPush } from './analyticsAndPush.ts';
import { routeNotificationEvent } from './notificationRouter.ts';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

interface AuthenticatedRequest extends Request {
  firebaseUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
  };
}

interface GifSearchItem {
  id: string;
  title: string;
  previewUrl: string;
  mediaUrl: string;
  source: 'tenor' | '7tv' | 'imgflip';
}

const ALLOWED_SERVED_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/mpeg',
]);

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
    }
  } catch {
    // Config missing
  }
  return {};
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.toLowerCase().trim();
  if (clean.startsWith('::ffff:')) {
    return isPrivateIpAddress(clean.slice(7));
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkCommunityRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > 4000) {
    for (const [k, v] of rateBuckets) {
      if (now >= v.resetAt) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

export interface SecurityAlertEntry {
  id: string;
  ip: string;
  path: string;
  status: number;
  reason: string;
  count: number;
  firstAt: string;
  lastAt: string;
}

const SECURITY_ALERTS_FILE = path.resolve(process.cwd(), '.data', 'security-alerts.json');

function loadPersistedAlerts(): Map<string, SecurityAlertEntry> {
  const map = new Map<string, SecurityAlertEntry>();
  try {
    if (fs.existsSync(SECURITY_ALERTS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SECURITY_ALERTS_FILE, 'utf8')) as SecurityAlertEntry[];
      if (Array.isArray(raw)) {
        raw.slice(0, 150).forEach((entry) => {
          if (entry && entry.ip && entry.path && typeof entry.status === 'number') {
            map.set(`${entry.ip}|${entry.path}|${entry.status}`, entry);
          }
        });
      }
    }
  } catch {
    // ignore corrupt alert file
  }
  return map;
}

let alertsWriteTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistAlerts(): void {
  if (alertsWriteTimer) return;
  alertsWriteTimer = setTimeout(() => {
    alertsWriteTimer = null;
    try {
      const dir = path.dirname(SECURITY_ALERTS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${SECURITY_ALERTS_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Array.from(securityAlertsMap.values()).slice(0, 150)), 'utf8');
      fs.renameSync(tmp, SECURITY_ALERTS_FILE);
    } catch {
      // ignore disk errors
    }
  }, 400);
  if (typeof alertsWriteTimer.unref === 'function') alertsWriteTimer.unref();
}

const securityAlertsMap = loadPersistedAlerts();

export function recordSecurityAlert(ipRaw: string, reqPath: string, status: number, reason: string): void {
  const ip = (ipRaw || 'unknown').slice(0, 64);
  const pathClean = (reqPath || '/').slice(0, 120);
  const key = `${ip}|${pathClean}|${status}`;
  const nowIso = new Date().toISOString();
  const existing = securityAlertsMap.get(key);
  if (existing) {
    existing.count += 1;
    existing.lastAt = nowIso;
    existing.reason = reason.slice(0, 120);
    schedulePersistAlerts();
    return;
  }
  if (securityAlertsMap.size >= 150) {
    const oldestKey = securityAlertsMap.keys().next().value;
    if (oldestKey !== undefined) securityAlertsMap.delete(oldestKey);
  }
  securityAlertsMap.set(key, {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ip,
    path: pathClean,
    status,
    reason: reason.slice(0, 120),
    count: 1,
    firstAt: nowIso,
    lastAt: nowIso,
  });
  schedulePersistAlerts();
}

export function getSecurityAlerts(): SecurityAlertEntry[] {
  return Array.from(securityAlertsMap.values()).sort((a, b) =>
    b.lastAt.localeCompare(a.lastAt)
  );
}

export function clearSecurityAlerts(): void {
  securityAlertsMap.clear();
  schedulePersistAlerts();
}

export function registerCommunityRoutes(
  app: Express,
  getGeminiClient: () => GoogleGenAI | null
): void {
  const firebaseConfig = loadFirebaseConfig();
  const mediaAssetCache = new Map<string, { contentType: string; buffer: Buffer }>();
  const gifQueryCache = new Map<string, { items: GifSearchItem[]; expiresAt: number }>();

  const verifyFirebaseAuth = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
      return;
    }
    const apiKey = firebaseConfig.apiKey;
    if (!apiKey) {
      res.status(503).json({ error: 'خدمة التحقق غير متوفرة مؤقتاً.' });
      return;
    }
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
          signal: AbortSignal.timeout(6000),
        }
      );
      if (!lookupRes.ok) {
        res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
        return;
      }
      const data = (await lookupRes.json()) as {
        users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
      };
      const user = data.users?.[0];
      if (!user?.localId) {
        res.status(401).json({ error: 'رمز المصادقة غير صالح.' });
        return;
      }
      req.firebaseUser = {
        uid: user.localId,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
      };
      next();
    } catch {
      res.status(502).json({ error: 'تعذر التحقق من الجلسة حالياً.' });
    }
  };

  const FOUNDER_ADMIN_EMAIL = 'respect.mhnd@gmail.com';

  const verifyModeratorOrAdmin = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    await verifyFirebaseAuth(req, res, async () => {
      const user = req.firebaseUser;
      if (!user?.uid) {
        recordSecurityAlert(req.ip || req.socket.remoteAddress || 'unknown', req.originalUrl || req.path, 401, 'Missing verified user session');
        res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
        return;
      }
      const extraAdmins = (process.env.EXTRA_ADMIN_EMAILS || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const allowedAdmins = new Set([FOUNDER_ADMIN_EMAIL, ...extraAdmins]);
      if (user.emailVerified && user.email && allowedAdmins.has(user.email.toLowerCase())) {
        next();
        return;
      }
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const { projectId, firestoreDatabaseId } = firebaseConfig;
      if (!projectId || !firestoreDatabaseId || !token) {
        res.status(403).json({ error: 'هذا الإجراء متاح للمشرفين والمسؤولين فقط.' });
        return;
      }
      const headers = { Authorization: `Bearer ${token}` };
      const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
      try {
        const [adminRes, userRes] = await Promise.all([
          fetch(`${base}/admins/${encodeURIComponent(user.uid)}`, {
            headers,
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${base}/users/${encodeURIComponent(user.uid)}`, {
            headers,
            signal: AbortSignal.timeout(4000),
          }),
        ]);
        if (adminRes.ok) {
          const adminJson = (await adminRes.json()) as {
            fields?: { expiresAt?: { timestampValue?: string } };
          };
          const expIso = adminJson.fields?.expiresAt?.timestampValue;
          if (!expIso || Date.parse(expIso) > Date.now()) {
            next();
            return;
          }
        }
        if (userRes.ok) {
          const docJson = (await userRes.json()) as {
            fields?: { role?: { stringValue?: string } };
          };
          const role = docJson.fields?.role?.stringValue || '';
          if (user.emailVerified && (role === 'admin' || role === 'moderator')) {
            next();
            return;
          }
        }
        recordSecurityAlert(req.ip || req.socket.remoteAddress || 'unknown', req.originalUrl || req.path, 403, `Non-staff UID ${user.uid.slice(0, 12)}`);
        res.status(403).json({ error: 'هذا الإجراء متاح للمشرفين والمسؤولين فقط.' });
      } catch {
        res.status(502).json({ error: 'تعذر التحقق من صلاحيات المشرف حالياً.' });
      }
    });
  };

  function normalizeServedContentType(raw: string): string {
    const base = raw.split(';')[0].trim().toLowerCase();
    if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'audio/aac') return 'audio/mp4';
    if (base === 'audio/mp3') return 'audio/mpeg';
    if (base === 'audio/opus') return 'audio/ogg';
    return base;
  }

  function sendMediaWithRange(
    req: Request,
    res: Response,
    contentType: string,
    buffer: Buffer
  ): void {
    const total = buffer.byteLength;
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=/i.test(rangeHeader)) {
      const spec = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim();
      const [startStr, endStr] = spec.split('-');
      let start = startStr ? Number.parseInt(startStr, 10) : NaN;
      let end = endStr ? Number.parseInt(endStr, 10) : NaN;

      if (Number.isNaN(start) && !Number.isNaN(end)) {
        start = Math.max(0, total - end);
        end = total - 1;
      } else {
        if (Number.isNaN(start)) start = 0;
        if (Number.isNaN(end) || end >= total) end = total - 1;
      }

      if (start < 0 || start >= total || end < start) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }

      const chunk = buffer.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunk.byteLength));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(chunk);
      return;
    }

    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(buffer);
  }

  // Serve community media assets stored in Firestore fallback (/media/{mediaId})
  app.get('/api/media/:mediaId', async (req: Request, res: Response) => {
    const mediaId = String(req.params.mediaId || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,100}$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }
    const cached = mediaAssetCache.get(mediaId);
    if (cached) {
      sendMediaWithRange(req, res, cached.contentType, cached.buffer);
      return;
    }
    const { projectId, firestoreDatabaseId, apiKey } = firebaseConfig;
    if (!projectId || !firestoreDatabaseId || !apiKey) {
      res.status(503).json({ error: 'Media service unavailable.' });
      return;
    }
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/media/${encodeURIComponent(
        mediaId
      )}?key=${encodeURIComponent(apiKey)}`;
      const docRes = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
      if (!docRes.ok) {
        res.status(docRes.status === 404 ? 404 : 502).end();
        return;
      }
      const docJson = (await docRes.json()) as {
        fields?: {
          contentType?: { stringValue?: string };
          dataBase64?: { stringValue?: string };
        };
      };
      const contentType = normalizeServedContentType(docJson.fields?.contentType?.stringValue || '');
      const dataBase64 = docJson.fields?.dataBase64?.stringValue || '';
      if (!ALLOWED_SERVED_MEDIA_TYPES.has(contentType) || !dataBase64) {
        res.status(404).end();
        return;
      }
      const buffer = Buffer.from(dataBase64, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 2 * 1024 * 1024) {
        res.status(buffer.byteLength === 0 ? 404 : 413).end();
        return;
      }
      if (mediaAssetCache.size >= 80) {
        const oldestKey = mediaAssetCache.keys().next().value;
        if (oldestKey) mediaAssetCache.delete(oldestKey);
      }
      mediaAssetCache.set(mediaId, { contentType, buffer });
      sendMediaWithRange(req, res, contentType, buffer);
    } catch {
      res.status(502).end();
    }
  });

  async function fetchRealGifs(rawQuery: string): Promise<GifSearchItem[]> {
    const cleanQ = rawQuery.trim().slice(0, 60);
    const cacheKey = cleanQ.toLowerCase() || '__trending__';
    const cached = gifQueryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.items;
    }

    const results: GifSearchItem[] = [];
    const seenIds = new Set<string>();

    try {
      const tenorUrl = cleanQ
        ? `https://tenor.com/search/${encodeURIComponent(cleanQ)}-gifs`
        : 'https://tenor.com/trending';
      const tenorHtml = await fetch(tenorUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RespectCommunityBot/1.0)' },
        signal: AbortSignal.timeout(4500),
      }).then((r) => (r.ok ? r.text() : ''));

      const matchedUrls =
        tenorHtml.match(
          /https?:\/\/media\d*\.tenor\.com\/m?\/?[A-Za-z0-9_-]{8,24}\/[A-Za-z0-9_.-]+\.(?:gif|webp)/g
        ) || [];
      const byTenorId = new Map<string, { gif?: string; webp?: string; slug: string }>();
      for (const u of matchedUrls) {
        const m = u.match(/tenor\.com\/(?:m\/)?([A-Za-z0-9_-]{8,24})\/([A-Za-z0-9_.-]+)\.(gif|webp)$/);
        if (!m) continue;
        const [, id, slug, ext] = m;
        const entry = byTenorId.get(id) || { slug };
        if (ext === 'gif' && (!entry.gif || u.includes('AAAAC'))) {
          entry.gif = u.replace(/^http:\/\//, 'https://');
        }
        if (ext === 'webp' && !entry.webp) {
          entry.webp = u.replace(/^http:\/\//, 'https://');
        }
        byTenorId.set(id, entry);
      }
      for (const [id, entry] of byTenorId.entries()) {
        const best = entry.gif || entry.webp;
        if (!best || seenIds.has(id)) continue;
        seenIds.add(id);
        results.push({
          id: `tenor_${id}`,
          title: entry.slug.replace(/-/g, ' ').slice(0, 60),
          previewUrl: entry.webp || best,
          mediaUrl: best,
          source: 'tenor',
        });
        if (results.length >= 24) break;
      }
    } catch {
      // Fallback to 7TV / Imgflip
    }

    try {
      const emoteQuery = cleanQ && /^[a-zA-Z0-9\s_-]+$/.test(cleanQ) ? cleanQ : 'hype';
      const gqlRes = await fetch('https://7tv.io/v3/gql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `{ emotes(query: "${emoteQuery.replace(/"/g, '')}", limit: 12, page: 1) { items { id name animated host { url } } } }`,
        }),
        signal: AbortSignal.timeout(3500),
      });
      if (gqlRes.ok) {
        const gql = (await gqlRes.json()) as {
          data?: { emotes?: { items?: Array<{ id: string; name: string; host?: { url?: string } }> } };
        };
        for (const item of gql.data?.emotes?.items || []) {
          if (!item.id || !item.host?.url || seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          const baseHost = item.host.url.startsWith('//') ? `https:${item.host.url}` : item.host.url;
          results.push({
            id: `7tv_${item.id}`,
            title: item.name.slice(0, 40),
            previewUrl: `${baseHost}/2x.webp`,
            mediaUrl: `${baseHost}/3x.webp`,
            source: '7tv',
          });
        }
      }
    } catch {
      // Ignore 7TV error
    }

    if (results.length < 18) {
      try {
        const imgRes = await fetch('https://api.imgflip.com/get_memes', {
          signal: AbortSignal.timeout(3500),
        });
        if (imgRes.ok) {
          const imgJson = (await imgRes.json()) as {
            data?: { memes?: Array<{ id: string; name: string; url: string }> };
          };
          const memes = imgJson.data?.memes || [];
          const qLower = cleanQ.toLowerCase();
          const filtered = qLower ? memes.filter((m) => m.name.toLowerCase().includes(qLower)) : memes;
          for (const m of (filtered.length > 0 ? filtered : memes).slice(0, 12)) {
            if (!m.url || seenIds.has(m.id)) continue;
            seenIds.add(m.id);
            const safeHttps = m.url.replace(/^http:\/\//, 'https://');
            results.push({
              id: `imgflip_${m.id}`,
              title: m.name.slice(0, 50),
              previewUrl: safeHttps,
              mediaUrl: safeHttps,
              source: 'imgflip',
            });
          }
        }
      } catch {
        // Ignore Imgflip error
      }
    }

    if (gifQueryCache.size > 150) {
      const oldest = gifQueryCache.keys().next().value;
      if (oldest) gifQueryCache.delete(oldest);
    }
    gifQueryCache.set(cacheKey, { items: results.slice(0, 36), expiresAt: Date.now() + 300_000 });
    return results.slice(0, 36);
  }

  app.get('/api/gifs/trending', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkCommunityRateLimit(`gifs:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'تم تجاوز حد البحث عن GIFs مؤقتاً.' });
      return;
    }
    const items = await fetchRealGifs('');
    res.json({ ok: true, items });
  });

  app.get('/api/gifs/search', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkCommunityRateLimit(`gifs:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'تم تجاوز حد البحث عن GIFs مؤقتاً.' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const items = await fetchRealGifs(q);
    res.json({ ok: true, query: q, items });
  });

  // Safe External Link Preview (strict SSRF + DNS private IP block)
  app.post('/api/link-preview', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.firebaseUser?.uid || 'anon';
    if (!checkCommunityRateLimit(`preview:${uid}`, 20, 60_000)) {
      res.status(429).json({ error: 'تم تجاوز حد معاينة الروابط، حاول بعد دقيقة.' });
      return;
    }
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 500) {
      res.status(400).json({ error: 'الرابط غير صالح.' });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'صيغة الرابط غير صحيحة.' });
      return;
    }
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
      res.status(400).json({ error: 'البروتوكول غير مسموح.' });
      return;
    }
    if (isPrivateOrLocalHost(parsed.hostname.toLowerCase())) {
      res.status(403).json({ error: 'الرابط محظور لأسباب أمنية.' });
      return;
    }
    try {
      const addresses = await dns.lookup(parsed.hostname, { all: true });
      if (addresses.length === 0 || addresses.some((a) => isPrivateIpAddress(a.address))) {
        res.status(403).json({ error: 'العنوان الداخلي غير مسموح.' });
        return;
      }
      const resp = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; RespectLinkPreview/1.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('text/html')) {
        res.json({ title: parsed.hostname, url: parsed.toString() });
        return;
      }
      const html = (await resp.text()).slice(0, 65_536);
      const ogMatch =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,140})["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']{1,140})["'][^>]+property=["']og:title["']/i);
      const titleMatch = html.match(/<title[^>]*>([^<]{1,140})<\/title>/i);
      const rawTitle = (ogMatch?.[1] || titleMatch?.[1] || parsed.hostname)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      res.json({ title: rawTitle || parsed.hostname, url: parsed.toString() });
    } catch {
      res.json({ title: parsed.hostname, url: parsed.toString() });
    }
  });

  // AI Draft Post for Community Admins/Moderators
  app.post('/api/ai/draft-post', verifyModeratorOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid || 'anon';
      if (!checkCommunityRateLimit(`ai:${uid}`, 15, 60_000)) {
        res.status(429).json({ error: 'تم تجاوز حد استخدام المساعد الذكي، يرجى الانتظار دقيقة.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي غير مفعّل في إعدادات الخادم.' });
        return;
      }
      const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
      const tone = typeof req.body?.tone === 'string' ? req.body.tone.trim().slice(0, 60) : 'احترافي وحماسي';
      if (idea.length < 4 || idea.length > 600) {
        res.status(400).json({ error: 'يرجى كتابة فكرة المنشور بين 4 و 600 حرف.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `حوّل الفكرة التالية إلى منشور مجتمع احترافي باللغة العربية لمنصة "مجتمع ريسبكت | RESPECT ZONE":\n\nالفكرة: ${idea}\nالنبرة المطلوبة: ${tone}`,
        config: {
          systemInstruction:
            'أنت محرر محتوى محترف لمجتمع ريسبكت الرسمي (RESPECT ZONE). اكتب بالعربية الفصحى السلسة والواضحة دون حشو أو مبالغة. اقترح تصنيفاً دقيقاً من: news, announcement, stream, update, discussion، ووسوماً مختصرة بحد أقصى 4 وسوم بدون رمز #.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'عنوان جذاب ومختصر للمنشور (حتى 120 حرفاً).' },
              content: { type: Type.STRING, description: 'نص المنشور المنظم والواضح للأعضاء.' },
              category: { type: Type.STRING, description: 'واحد فقط من: news, announcement, stream, update, discussion' },
              notificationSummary: { type: Type.STRING, description: 'ملخص قصير جداً للإشعار الفوري (حتى 100 حرف).' },
              tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'من 1 إلى 4 وسوم قصيرة بدون #.' },
            },
            required: ['title', 'content', 'category', 'notificationSummary', 'tags'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        content?: string;
        category?: string;
        notificationSummary?: string;
        tags?: string[];
      };
      const allowedCategories = ['news', 'announcement', 'stream', 'update', 'discussion'];
      const safeCategory = allowedCategories.includes(parsed.category || '') ? parsed.category : 'announcement';
      const safeTags = Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === 'string').slice(0, 4).map((t) => t.slice(0, 28))
        : [];
      res.json({
        title: (parsed.title || idea).slice(0, 140),
        content: (parsed.content || idea).slice(0, 4500),
        category: safeCategory,
        notificationSummary: (parsed.notificationSummary || parsed.title || idea).slice(0, 140),
        tags: safeTags,
      });
    } catch {
      res.status(500).json({ error: 'تعذر إنشاء المسودة الذكية حالياً، يرجى المحاولة مجدداً.' });
    }
  });

  // AI Smart Digest
  app.post('/api/ai/smart-digest', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || 'unknown';
      if (!checkCommunityRateLimit(`digest:${clientIp}`, 15, 60_000)) {
        res.status(429).json({ error: 'تم تجاوز الحد المسموح، حاول بعد دقيقة.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي غير مفعّل في إعدادات الخادم.' });
        return;
      }
      const postsInput = Array.isArray(req.body?.posts) ? req.body.posts.slice(0, 8) : [];
      if (postsInput.length === 0) {
        res.status(400).json({ error: 'لا توجد منشورات كافية لتوليد الملخص.' });
        return;
      }
      const sanitizedPosts = postsInput
        .map((item: unknown) => {
          if (!item || typeof item !== 'object') return null;
          const record = item as Record<string, unknown>;
          const title = typeof record.title === 'string' ? record.title.slice(0, 140) : '';
          const category = typeof record.category === 'string' ? record.category.slice(0, 24) : 'news';
          const content = typeof record.content === 'string' ? record.content.slice(0, 300) : '';
          return title ? `[${category}] ${title}: ${content}` : null;
        })
        .filter(Boolean)
        .join('\n---\n');
      if (!sanitizedPosts) {
        res.status(400).json({ error: 'تنسيق المنشورات غير صالح.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `لخّص أحدث نشاطات مجتمع ريسبكت (RESPECT ZONE) التالية في 3 نقاط عربية مركزة وواضحة تمنح العضو فكرة سريعة عمّا فاته:\n\n${sanitizedPosts}`,
        config: {
          systemInstruction:
            'أنت مساعد مجتمع ذكي في مجتمع ريسبكت (RESPECT ZONE). قدم ملخصاً عملياً سريعاً بدون مقدمات طويلة، في 3 نقاط قصيرة باللغة العربية.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING, description: 'عنوان سريع للملخص' },
              highlights: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'من 2 إلى 4 نقاط تلخيصية واضحة' },
            },
            required: ['headline', 'highlights'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        headline?: string;
        highlights?: string[];
      };
      res.json({
        headline: (parsed.headline || 'ملخص مجتمع ريسبكت').slice(0, 120),
        highlights: Array.isArray(parsed.highlights)
          ? parsed.highlights.filter((h): h is string => typeof h === 'string').slice(0, 4)
          : [],
      });
    } catch {
      res.status(500).json({ error: 'تعذر توليد الملخص الذكي حالياً.' });
    }
  });

  // AI Moderation Report Triage
  app.post('/api/ai/triage-report', verifyModeratorOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid || 'anon';
      if (!checkCommunityRateLimit(`triage:${uid}`, 20, 60_000)) {
        res.status(429).json({ error: 'تم تجاوز حد استخدام فرز البلاغات الذكي مؤقتاً.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي غير مفعّل.' });
        return;
      }
      const summary = typeof req.body?.summary === 'string' ? req.body.summary.slice(0, 600) : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.slice(0, 40) : 'general';
      if (!summary) {
        res.status(400).json({ error: 'ملخص البلاغ مطلوب.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `قيّم بلاغ المستخدم التالي في مجتمع ريسبكت:\nالفئة: ${category}\nالملخص: ${summary}`,
        config: {
          systemInstruction:
            'أنت مشرف أمان ذكي في مجتمع ريسبكت. حدد الأولوية (high أو medium أو low)، واكتب توصية عملية قصيرة بالعربية للمشرف.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              priority: { type: Type.STRING, description: 'high أو medium أو low' },
              recommendation: { type: Type.STRING, description: 'توصية عملية قصيرة بالعربية للمشرف.' },
            },
            required: ['priority', 'recommendation'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        priority?: string;
        recommendation?: string;
      };
      const priority =
        parsed.priority === 'high' || parsed.priority === 'low' ? parsed.priority : 'medium';
      res.json({
        priority,
        recommendation: (parsed.recommendation || 'يرجى مراجعة البلاغ يدوياً والتأكد من مطابقته لقوانين المجتمع.').slice(0, 260),
      });
    } catch {
      res.status(500).json({ error: 'تعذر تحليل البلاغ حالياً.' });
    }
  });

  // AI Weekly Digest
  app.post('/api/ai/weekly-digest', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || 'unknown';
      if (!checkCommunityRateLimit(`weekly:${clientIp}`, 12, 60_000)) {
        res.status(429).json({ error: 'تم تجاوز الحد المسموح، حاول لاحقاً.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي غير مفعّل في إعدادات الخادم.' });
        return;
      }
      const threads = Array.isArray(req.body?.threads) ? req.body.threads.slice(0, 8) : [];
      const posts = Array.isArray(req.body?.posts) ? req.body.posts.slice(0, 8) : [];
      const totalClips = Number(req.body?.clipsCount || 0);
      const totalLive = Number(req.body?.liveCount || 0);
      const totalViewers = Number(req.body?.totalViewers || 0);

      const contextText = [
        `القنوات المباشرة الآن: ${totalLive}، إجمالي المشاهدين: ${totalViewers}، عدد اللقطات: ${totalClips}`,
        ...posts.map((p: Record<string, unknown>) => `منشور: ${String(p?.title || '').slice(0, 120)}`),
        ...threads.map((t: Record<string, unknown>) => `تحليل: ${String(t?.title || '').slice(0, 120)}`),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `اكتب نشرة أسبوعية حماسية ومركزة بالعربية لمجتمع ريسبكت (RESPECT ZONE) بناءً على:\n${contextText}`,
        config: {
          systemInstruction:
            'أنت محرر النشرة الأسبوعية لمجتمع ريسبكت (RESPECT ZONE). قدم عنواناً جذاباً و3 إلى 4 نقاط تلخيصية واضحة وخاتمة مشجعة قصيرة.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
              closing: { type: Type.STRING },
            },
            required: ['headline', 'bullets', 'closing'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        headline?: string;
        bullets?: string[];
        closing?: string;
      };
      res.json({
        headline: (parsed.headline || 'ملخص أسبوع مجتمع ريسبكت').slice(0, 140),
        bullets: Array.isArray(parsed.bullets)
          ? parsed.bullets.filter((b): b is string => typeof b === 'string').slice(0, 5)
          : [],
        closing: (parsed.closing || 'تابعوا البثوث والمنافسات القادمة في مجتمع ريسبكت!').slice(0, 200),
      });
    } catch {
      res.status(500).json({ error: 'تعذر توليد النشرة الأسبوعية حالياً.' });
    }
  });

  // Voice Note Speech-to-Text Transcription (#25)
  app.post('/api/ai/transcribe-voice', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid || 'anon';
      if (!checkCommunityRateLimit(`transcribe:${uid}`, 15, 60_000)) {
        res.status(429).json({ ok: false, error: 'تم تجاوز الحد المسموح لتحويل الصوت، انتظر قليلاً.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ ok: false, error: 'خدمة تحويل الصوت غير مفعّلة على الخادم حالياً.' });
        return;
      }

      const rawMediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
      let audioBuffer: Buffer | null = null;
      let mimeType = 'audio/webm';

      // Strictly allow only internal /api/media/{id} assets to eliminate SSRF risks
      const localMatch = rawMediaUrl.match(/^(?:https?:\/\/[^/]+)?\/api\/media\/([a-zA-Z0-9_-]{4,100})$/);
      if (localMatch) {
        const mediaId = localMatch[1];
        const cached = mediaAssetCache.get(mediaId);
        if (cached && cached.contentType.startsWith('audio/')) {
          audioBuffer = cached.buffer;
          mimeType = cached.contentType;
        } else {
          const { projectId, firestoreDatabaseId, apiKey } = firebaseConfig;
          if (!projectId || !firestoreDatabaseId || !apiKey) {
            res.status(503).json({ ok: false, error: 'خدمة الوسائط غير متوفرة حالياً.' });
            return;
          }
          const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            projectId
          )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/media/${encodeURIComponent(
            mediaId
          )}?key=${encodeURIComponent(apiKey)}`;
          const docRes = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
          if (!docRes.ok) {
            res.status(404).json({ ok: false, error: 'لم يتم العثور على الملف الصوتي.' });
            return;
          }
          const docJson = (await docRes.json()) as {
            fields?: {
              dataBase64?: { stringValue?: string };
              contentType?: { stringValue?: string };
            };
          };
          const ct = normalizeServedContentType(docJson.fields?.contentType?.stringValue || '');
          const b64 = docJson.fields?.dataBase64?.stringValue || '';
          if (!b64 || !ALLOWED_SERVED_MEDIA_TYPES.has(ct) || !ct.startsWith('audio/')) {
            res.status(400).json({ ok: false, error: 'الملف المحدد ليس بصمة صوتية مدعومة.' });
            return;
          }
          const buf = Buffer.from(b64, 'base64');
          if (buf.byteLength > 650 * 1024) {
            res.status(413).json({ ok: false, error: 'حجم البصمة الصوتية أكبر من الحد المسموح للتحويل.' });
            return;
          }
          audioBuffer = buf;
          mimeType = ct;
          mediaAssetCache.set(mediaId, { contentType: ct, buffer: buf });
        }
      } else {
        res.status(400).json({ ok: false, error: 'رابط البصمة الصوتية غير مدعوم للتحويل التلقائي.' });
        return;
      }

      if (!audioBuffer || audioBuffer.byteLength === 0) {
        res.status(400).json({ ok: false, error: 'البصمة الصوتية فارغة.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: 'فرّغ الكلام الموجود في هذه البصمة الصوتية حرفياً وبوضوح باللغة الأصلية للمتحدث (غالباً العربية أو الإنجليزية) بدون مقدمات أو تعليقات إضافية. إذا كان الصوت غير واضح أو صامتاً اكتب: [صوت غير واضح].',
              },
              {
                inlineData: {
                  mimeType,
                  data: audioBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
      });

      const transcript = (response.text || '').trim().slice(0, 1200);
      if (!transcript) {
        res.json({ ok: true, transcript: '[صوت غير واضح]' });
        return;
      }
      res.json({ ok: true, transcript });
    } catch {
      res.status(502).json({ ok: false, error: 'تعذر تحويل البصمة الصوتية إلى نص حالياً.' });
    }
  });

  // Authenticated Staff Push Fan-out for Community Hub (announcements, posts, Kick live detections)
  app.post('/api/community/push-notification', verifyModeratorOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid || 'staff';
      if (!checkCommunityRateLimit(`comm_push:${uid}`, 20, 60_000)) {
        res.status(429).json({ ok: false, error: 'تم تجاوز حد إرسال إشعارات الخلفية مؤقتاً.' });
        return;
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
      const message = typeof body.body === 'string' ? body.body.trim().slice(0, 400) : '';
      const notificationId =
        typeof body.notificationId === 'string' ? body.notificationId.trim().slice(0, 100) : undefined;
      const type =
        body.type === 'live' || body.type === 'system' || body.type === 'broadcast'
          ? body.type
          : 'broadcast';
      const channelSlug =
        typeof body.channelSlug === 'string'
          ? body.channelSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64)
          : undefined;
      const sessionKey =
        typeof body.sessionKey === 'string'
          ? body.sessionKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
          : undefined;
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      const safeUrl =
        rawUrl.startsWith('/') && !rawUrl.startsWith('//')
          ? rawUrl.slice(0, 260)
          : channelSlug
            ? `/${encodeURIComponent(channelSlug)}`
            : '/?view=community';
      const rawImage = typeof body.image === 'string' ? body.image.trim() : '';
      const safeImage =
        rawImage.startsWith('https://') && /^https:\/\/([a-z0-9-]+\.)*kick\.com\//i.test(rawImage)
          ? rawImage.slice(0, 300)
          : undefined;

      if (!title || !message) {
        res.status(400).json({ ok: false, error: 'العنوان ونص الإشعار مطلوبان.' });
        return;
      }

      const result = await routeNotificationEvent({
        eventId: notificationId,
        type,
        source: 'admin',
        title,
        body: message,
        url: safeUrl,
        channelSlug,
        image: safeImage,
        audience: type === 'live' && channelSlug ? 'channel_subscribers' : 'broadcast_custom',
      });
      res.json(result);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذر إرسال إشعارات الخلفية حالياً.' });
    }
  });

  // Authenticated Event Trigger Route for Member Actions (channel requests, feedback, posts, replies, mentions, DMs)
  app.post('/api/notifications/event', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid;
      if (!uid) {
        res.status(401).json({ ok: false, error: 'Authentication required' });
        return;
      }
      if (!checkCommunityRateLimit(`notif_evt:${uid}`, 20, 60_000)) {
        res.status(429).json({ ok: false, error: 'تم تجاوز حد إرسال الإشعارات مؤقتاً.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const eventType = typeof body.type === 'string' ? body.type : '';
      const rawTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
      const rawBody = typeof body.body === 'string' ? body.body.trim().slice(0, 320) : '';
      const rawRefId = typeof body.refId === 'string' ? body.refId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) : '';
      const rawChannelSlug =
        typeof body.channelSlug === 'string'
          ? body.channelSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64)
          : undefined;

      if (eventType === 'admin_request') {
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `req_${rawRefId}` : undefined,
          type: 'admin_request',
          source: 'user_event',
          title: rawTitle || 'طلب إضافة قناة جديدة',
          body: rawBody || `تم تقديم طلب قناة جديد${rawChannelSlug ? `: @${rawChannelSlug}` : ''}`,
          url: '/?view=admin',
          channelSlug: rawChannelSlug,
          audience: 'staff_by_permission',
          requiredPermission: 'channels',
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      if (eventType === 'admin_feedback') {
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `fb_${rawRefId}` : undefined,
          type: 'admin_feedback',
          source: 'user_event',
          title: rawTitle || 'اقتراح أو بلاغ مشكلة جديد',
          body: rawBody || 'وصل بلاغ أو اقتراح جديد في منصة RESPECT ZONE.',
          url: '/?view=community',
          audience: 'staff_by_permission',
          requiredPermission: 'feedback',
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      if (eventType === 'dm') {
        const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim().slice(0, 128) : '';
        if (!targetUid || targetUid === uid) {
          res.status(400).json({ ok: false, error: 'Invalid DM recipient' });
          return;
        }
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `dm_${rawRefId}` : undefined,
          type: 'dm',
          source: 'user_event',
          title: rawTitle || 'رسالة خاصة جديدة',
          body: rawBody || 'لديك رسالة جديدة في الخاص.',
          url: '/?view=community',
          audience: 'user_uids',
          targetUids: [targetUid],
          excludeUid: uid,
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      if (eventType === 'reply') {
        const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim().slice(0, 128) : '';
        if (!targetUid || targetUid === uid) {
          res.json({ ok: true, sent: 0, inAppCreated: 0 });
          return;
        }
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `rep_${rawRefId}` : undefined,
          type: 'reply',
          source: 'user_event',
          title: rawTitle || 'رد جديد على منشورك',
          body: rawBody || 'قام عضو بالرد في المجتمع.',
          url: '/?view=community',
          audience: 'user_uids',
          targetUids: [targetUid],
          excludeUid: uid,
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      if (eventType === 'mention') {
        const targetUids = Array.isArray(body.targetUids)
          ? body.targetUids
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0 && x !== uid)
              .map((x) => x.trim().slice(0, 128))
              .slice(0, 5)
          : [];
        if (targetUids.length === 0) {
          res.json({ ok: true, sent: 0, inAppCreated: 0 });
          return;
        }
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `men_${rawRefId}` : undefined,
          type: 'mention',
          source: 'user_event',
          title: rawTitle || 'ذكرك أحد الأعضاء في المجتمع',
          body: rawBody || 'افتح المجتمع لمشاهدة المنشن.',
          url: '/?view=community',
          audience: 'user_uids',
          targetUids,
          excludeUid: uid,
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      if (eventType === 'community_post') {
        const result = await routeNotificationEvent({
          eventId: rawRefId ? `post_${rawRefId}` : undefined,
          type: 'community_post',
          source: 'user_event',
          title: rawTitle || 'منشور جديد في مجتمع RESPECT',
          body: rawBody || 'شاهد آخر مشاركة في المجتمع الآن.',
          url: '/?view=community',
          audience: 'all',
          excludeUid: uid,
        });
        res.json({ ok: true, sent: result.sent, inAppCreated: result.inAppCreated });
        return;
      }

      res.status(400).json({ ok: false, error: 'Unsupported notification event type' });
    } catch {
      res.status(500).json({ ok: false, error: 'تعذر معالجة حدث الإشعار حالياً.' });
    }
  });
}
