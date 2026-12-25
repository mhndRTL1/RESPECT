import dns from 'node:dns/promises';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { handleHlsProxyRequest } from './hlsProxyCore.ts';
import {
  clearSecurityAlerts,
  getSecurityAlerts,
  recordSecurityAlert,
  registerCommunityRoutes,
} from './communityRoutes.ts';
import { buildAnalyticsInsights } from './analyticsInsights.ts';
import { registerSiteStateRoutes } from './siteStateRoutes.ts';
import { handleCronTickRequest } from './cronTick.ts';
import {
  getAutoBackupStatus,
  readBackupFileForDownload,
  restoreFromAutoBackup,
  runAutoBackup,
} from './autoBackup.ts';
import {
  PROXY_URL,
  RESPECT_ROSTER,
  RESPECT_ROSTER_MAP,
  clearSharedCache,
  fetchKickChannelChatReal,
  fetchKickChannelReal,
  fetchKickLiveDvrReal,
  fetchKickReplaysReal,
  fetchKickStreamsReal,
  isPrivateOrLocalHost,
  sanitizeSlug,
  searchKickChannelsReal,
  setSecurityHeaders,
  verifyAdminBearerToken,
  verifyUserBearerToken,
} from './kickShared.ts';
import {
  buildCalendarDayReport,
  buildDaily24hReport,
  dispatchBroadcastPush,
  exportAnalyticsBackup,
  getNotificationFeedSnapshot,
  getPublicVapidKey,
  getPushStats,
  getStatsHistory,
  getStreamerStatsHistory,
  hydrateAnalyticsFromFirestore,
  importAnalyticsBackupMergeOnly,
  removePushSubscription,
  renderDailyReportSvg,
  sendTestPushToEndpoint,
  triggerDailyReportCheck,
  updatePushPreferencesByEndpoint,
  upsertPushSubscription,
  type PushNotificationKind,
  type ServerNotificationMode,
} from './analyticsAndPush.ts';
import {
  deleteDeliveryLog,
  getAdminNotificationsOverview,
  getDeliveryLogById,
  listDeliveryLogs,
  routeNotificationEvent,
  runPushSelfDiagnosis,
  savePlatformNotificationSettings,
  verifyAndHandleKickWebhook,
  type NotificationAudience,
} from './notificationRouter.ts';

const MAX_RATE_KEYS = 2000;

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);

    if (!hits.has(ip) && hits.size >= MAX_RATE_KEYS) {
      for (const [k, timestamps] of hits) {
        if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] > windowMs) {
          hits.delete(k);
        }
      }
      if (hits.size >= MAX_RATE_KEYS) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }
    }

    const recent = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ ok: false, error: 'Too many requests, please slow down.' });
      return;
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface CreateApiAppOptions {
  addApiNotFound?: boolean;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    setSecurityHeaders(res);
    next();
  });
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  const aiRateLimiter = createRateLimiter(15, 60_000);
  const pushRateLimiter = createRateLimiter(30, 60_000);
  const webhookRateLimiter = createRateLimiter(120, 60_000);
  const hlsRateLimiter = createRateLimiter(2400, 60_000);

  registerCommunityRoutes(app, getGeminiClient);
  registerSiteStateRoutes(app);

  app.get('/api/health', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const isAdminCaller = req.headers.authorization
      ? (await verifyAdminBearerToken(req.headers.authorization)).ok
      : false;
    if (isAdminCaller) {
      res.json({
        ok: true,
        service: 'RESPECT ZONE',
        proxyUrl: PROXY_URL,
        workerConfigured: true,
        proxyChain: ['cloudflare-worker', 'kick-web'],
        rosterSize: RESPECT_ROSTER.length,
        aiConfigured: Boolean(getGeminiClient()),
        pushSubscriptions: getPushStats().totalSubscriptions,
        timestamp: new Date().toISOString(),
      });
      return;
    }
    res.json({
      ok: true,
      service: 'RESPECT ZONE',
      rosterSize: RESPECT_ROSTER.length,
      timestamp: new Date().toISOString(),
    });
  });

  // Web Push & Personalized Notification Preferences
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, publicKey: getPublicVapidKey() });
  });

  app.get('/api/admin/push-stats', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      recordSecurityAlert(
        req.ip || req.socket.remoteAddress || 'unknown',
        req.originalUrl,
        authResult.status,
        authResult.error || 'Unauthorized admin access'
      );
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, totalSubscriptions: getPushStats().totalSubscriptions });
  });

  app.get('/api/admin/security-alerts', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      recordSecurityAlert(
        req.ip || req.socket.remoteAddress || 'unknown',
        req.originalUrl,
        authResult.status,
        authResult.error || 'Unauthorized security alert read'
      );
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, alerts: getSecurityAlerts() });
  });

  app.post('/api/admin/security-alerts/clear', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      recordSecurityAlert(
        req.ip || req.socket.remoteAddress || 'unknown',
        req.originalUrl,
        authResult.status,
        authResult.error || 'Unauthorized security alert clear'
      );
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    clearSecurityAlerts();
    res.json({ ok: true });
  });

  app.get('/api/admin/full-health-check', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      recordSecurityAlert(
        req.ip || req.socket.remoteAddress || 'unknown',
        req.originalUrl,
        authResult.status,
        authResult.error || 'Unauthorized health check'
      );
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const checks: Array<{
      key: string;
      labelAr: string;
      labelEn: string;
      status: 'ok' | 'warn' | 'fail';
      detail: string;
    }> = [];

    const kickStart = Date.now();
    try {
      const sample = await fetchKickChannelReal('drb7h');
      const latency = Date.now() - kickStart;
      checks.push({
        key: 'kick',
        labelAr: 'اتصال Kick API',
        labelEn: 'Kick API Connectivity',
        status: sample.ok ? 'ok' : 'warn',
        detail: sample.ok ? `${latency}ms · ${sample.source}` : `status ${sample.status}`,
      });
    } catch {
      checks.push({
        key: 'kick',
        labelAr: 'اتصال Kick API',
        labelEn: 'Kick API Connectivity',
        status: 'fail',
        detail: 'Request failed',
      });
    }

    const proxyStart = Date.now();
    try {
      const pRes = await fetch(PROXY_URL, { signal: AbortSignal.timeout(4000) });
      checks.push({
        key: 'proxy',
        labelAr: 'بروكسي البث (Cloudflare Worker)',
        labelEn: 'Stream Proxy (Cloudflare Worker)',
        status: pRes.status < 500 ? 'ok' : 'warn',
        detail: `HTTP ${pRes.status} · ${Date.now() - proxyStart}ms`,
      });
    } catch {
      checks.push({
        key: 'proxy',
        labelAr: 'بروكسي البث (Cloudflare Worker)',
        labelEn: 'Stream Proxy (Cloudflare Worker)',
        status: 'warn',
        detail: 'Unreachable (direct fallback active)',
      });
    }

    const analyticsHydrate = await hydrateAnalyticsFromFirestore(false);
    const insights = buildAnalyticsInsights();
    checks.push({
      key: 'analytics',
      labelAr: 'سجل الإحصائيات الدائم',
      labelEn: 'Permanent Analytics Store',
      status: insights.allTimeRecord.totalTrackedDays > 0 ? 'ok' : 'warn',
      detail: `${insights.allTimeRecord.totalTrackedDays} days · ${insights.allTimeRecord.totalSamples} samples${analyticsHydrate.ok ? '' : ' (local cache)'}`,
    });

    const aiReady = Boolean(getGeminiClient());
    checks.push({
      key: 'ai',
      labelAr: 'خدمات الذكاء الاصطناعي وتفريغ الصوت',
      labelEn: 'AI & Voice Transcription',
      status: aiReady ? 'ok' : 'warn',
      detail: aiReady ? 'Configured' : 'GEMINI_API_KEY not set',
    });

    const pushStats = getPushStats();
    checks.push({
      key: 'push',
      labelAr: 'إشعارات الويب (Web Push)',
      labelEn: 'Web Push Service',
      status: pushStats.vapidPublicKey ? 'ok' : 'warn',
      detail: `${pushStats.totalSubscriptions} active subscriptions`,
    });

    const alertsCount = getSecurityAlerts().reduce((acc, a) => acc + a.count, 0);
    checks.push({
      key: 'security',
      labelAr: 'تنبيهات الوصول غير المصرح',
      labelEn: 'Unauthorized Access Alerts',
      status: alertsCount > 10 ? 'warn' : 'ok',
      detail: `${alertsCount} blocked attempts`,
    });

    res.json({ ok: true, checkedAt: new Date().toISOString(), checks });
  });

  // Official Kick Webhook Receiver (RSA-SHA256 signature verified over raw body)
  app.post('/api/webhooks/kick', webhookRateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawBody =
      (req as express.Request & { rawBody?: string }).rawBody ??
      JSON.stringify(req.body || {});
    const outcome = await verifyAndHandleKickWebhook({
      rawBody,
      headers: req.headers,
    });
    res.status(outcome.status).json(outcome.body);
  });

  app.post('/api/push/subscribe', pushRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const subObj = (
      body.subscription && typeof body.subscription === 'object' ? body.subscription : body
    ) as Record<string, unknown>;
    const endpoint = typeof subObj.endpoint === 'string' ? subObj.endpoint.trim() : '';
    const keysObj = (subObj.keys && typeof subObj.keys === 'object' ? subObj.keys : {}) as Record<
      string,
      unknown
    >;
    const p256dh = typeof keysObj.p256dh === 'string' ? keysObj.p256dh.trim() : '';
    const authKey = typeof keysObj.auth === 'string' ? keysObj.auth.trim() : '';
    const prefsObj = (
      body.preferences && typeof body.preferences === 'object' ? body.preferences : {}
    ) as Record<string, unknown>;
    const mode: ServerNotificationMode | undefined =
      prefsObj.mode === 'all' || prefsObj.mode === 'selected' || prefsObj.mode === 'off'
        ? prefsObj.mode
        : undefined;

    // Bind identity ONLY from a verified Firebase Bearer token — never trust client-supplied uid/role
    let verifiedIdentity:
      | { uid: string; email: string; role: 'user' | 'moderator' | 'admin'; permissions: string[] }
      | undefined;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      const authRes = await verifyUserBearerToken(req.headers.authorization);
      if (authRes.ok && authRes.user) {
        verifiedIdentity = {
          uid: authRes.user.uid,
          email: authRes.user.email,
          role: authRes.user.role,
          permissions: authRes.user.permissions,
        };
      }
    }

    const previousEndpoint =
      typeof body.previousEndpoint === 'string' ? body.previousEndpoint.trim() : undefined;
    const result = upsertPushSubscription({
      endpoint,
      previousEndpoint,
      keys: { p256dh, auth: authKey },
      mode,
      selectedSlugs: Array.isArray(prefsObj.selectedSlugs)
        ? prefsObj.selectedSlugs.filter((s): s is string => typeof s === 'string')
        : undefined,
      adminBroadcasts: typeof prefsObj.adminBroadcasts === 'boolean' ? prefsObj.adminBroadcasts : undefined,
      dailyReport24h: typeof prefsObj.dailyReport24h === 'boolean' ? prefsObj.dailyReport24h : undefined,
      notifPosts: typeof prefsObj.notifPosts === 'boolean' ? prefsObj.notifPosts : undefined,
      notifMentions: typeof prefsObj.notifMentions === 'boolean' ? prefsObj.notifMentions : undefined,
      notifReplies: typeof prefsObj.notifReplies === 'boolean' ? prefsObj.notifReplies : undefined,
      notifDms: typeof prefsObj.notifDms === 'boolean' ? prefsObj.notifDms : undefined,
      notifAdminAlerts: typeof prefsObj.notifAdminAlerts === 'boolean' ? prefsObj.notifAdminAlerts : undefined,
      ownerUid: verifiedIdentity?.uid,
      ownerEmail: verifiedIdentity?.email,
      ownerRole: verifiedIdentity?.role,
      ownerPermissions: verifiedIdentity?.permissions,
      lang: prefsObj.lang === 'en' ? 'en' : 'ar',
    });

    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({
      ...result,
      serverConfirmed: true,
      ownerLinked: Boolean(verifiedIdentity?.uid),
    });
  });

  app.post('/api/push/preferences', pushRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const prefsObj = (
      body.preferences && typeof body.preferences === 'object' ? body.preferences : body
    ) as Record<string, unknown>;
    const mode: ServerNotificationMode | undefined =
      prefsObj.mode === 'all' || prefsObj.mode === 'selected' || prefsObj.mode === 'off'
        ? prefsObj.mode
        : undefined;

    let verifiedIdentity:
      | { uid: string; email: string; role: 'user' | 'moderator' | 'admin'; permissions: string[] }
      | undefined;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      const authRes = await verifyUserBearerToken(req.headers.authorization);
      if (authRes.ok && authRes.user) {
        verifiedIdentity = {
          uid: authRes.user.uid,
          email: authRes.user.email,
          role: authRes.user.role,
          permissions: authRes.user.permissions,
        };
      }
    }

    const result = updatePushPreferencesByEndpoint({
      endpoint,
      mode,
      selectedSlugs: Array.isArray(prefsObj.selectedSlugs)
        ? prefsObj.selectedSlugs.filter((s): s is string => typeof s === 'string')
        : undefined,
      adminBroadcasts: typeof prefsObj.adminBroadcasts === 'boolean' ? prefsObj.adminBroadcasts : undefined,
      dailyReport24h: typeof prefsObj.dailyReport24h === 'boolean' ? prefsObj.dailyReport24h : undefined,
      notifPosts: typeof prefsObj.notifPosts === 'boolean' ? prefsObj.notifPosts : undefined,
      notifMentions: typeof prefsObj.notifMentions === 'boolean' ? prefsObj.notifMentions : undefined,
      notifReplies: typeof prefsObj.notifReplies === 'boolean' ? prefsObj.notifReplies : undefined,
      notifDms: typeof prefsObj.notifDms === 'boolean' ? prefsObj.notifDms : undefined,
      notifAdminAlerts: typeof prefsObj.notifAdminAlerts === 'boolean' ? prefsObj.notifAdminAlerts : undefined,
      ownerUid: verifiedIdentity?.uid,
      ownerEmail: verifiedIdentity?.email,
      ownerRole: verifiedIdentity?.role,
      ownerPermissions: verifiedIdentity?.permissions,
      lang: prefsObj.lang === 'en' || prefsObj.lang === 'ar' ? prefsObj.lang : undefined,
    });
    res.status(result.ok ? 200 : 400).json({
      ...result,
      serverConfirmed: Boolean(result.ok && result.found),
      ownerLinked: Boolean(verifiedIdentity?.uid),
    });
  });

  app.post('/api/push/unsubscribe', pushRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const removed = removePushSubscription(endpoint);
    res.json({ ok: true, removed });
  });

  app.post('/api/push/test', pushRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const result = await sendTestPushToEndpoint(endpoint, lang);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/push/diagnose', pushRateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : undefined;
    const sendTest = body.sendTest === true;
    const wantsAdminScope = body.scope === 'admin';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    let uid: string | undefined;
    let isAdminCaller = false;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      const authRes = await verifyUserBearerToken(req.headers.authorization);
      if (authRes.ok && authRes.user) uid = authRes.user.uid;
      if (wantsAdminScope) {
        const adminRes = await verifyAdminBearerToken(req.headers.authorization);
        isAdminCaller = adminRes.ok;
      }
    }

    const diagnosis = await runPushSelfDiagnosis({
      endpoint,
      uid,
      includeServerDetails: wantsAdminScope && isAdminCaller,
    });
    let testSend: { ok: boolean; sent?: number; failed?: number; error?: string } | undefined;
    if (sendTest && endpoint) {
      testSend = await sendTestPushToEndpoint(endpoint, lang);
    }
    res.json({ ...diagnosis, ...(testSend ? { testSend } : {}) });
  });

  // Admin Notification Control Center API
  app.get('/api/admin/notifications/overview', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(await getAdminNotificationsOverview());
  });

  app.post('/api/admin/notifications/settings', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const saved = await savePlatformNotificationSettings(body);
    res.json({ ok: true, settings: saved });
  });

  app.get('/api/admin/notifications/logs', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const logs = await listDeliveryLogs({
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 80,
    });
    res.json({ ok: true, logs });
  });

  app.post('/api/admin/notifications/logs/:id/resend', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const log = getDeliveryLogById(String(req.params.id || ''));
    if (!log) {
      res.status(404).json({ ok: false, error: 'Log entry not found' });
      return;
    }
    const resent = await routeNotificationEvent({
      eventId: `${log.eventId}_re_${Date.now().toString(36)}`,
      type: log.type,
      source: 'admin',
      title: log.title,
      body: log.body,
      url: log.url,
      channelSlug: log.channelSlug,
      audience: log.audience,
      targetUids: log.targetUids,
      requiredPermission: log.requiredPermission as
        | 'channels'
        | 'feedback'
        | 'moderation'
        | 'community'
        | 'admin'
        | undefined,
      bypassCooldown: true,
      bypassGlobalToggle: true,
    });
    res.json(resent);
  });

  app.delete('/api/admin/notifications/logs/:id', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const removed = await deleteDeliveryLog(String(req.params.id || ''));
    res.json({ ok: removed });
  });

  app.post('/api/admin/notifications/send', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body.body === 'string' ? body.body.trim().slice(0, 400) : '';
    if (!title || !message) {
      res.status(400).json({ ok: false, error: 'Missing title or body' });
      return;
    }
    const allowedTypes = new Set<PushNotificationKind>([
      'live',
      'community_post',
      'broadcast',
      'mention',
      'reply',
      'dm',
      'admin_request',
      'admin_feedback',
      'daily_report',
      'system',
    ]);
    const rawType = typeof body.type === 'string' ? (body.type as PushNotificationKind) : 'broadcast';
    const type: PushNotificationKind = allowedTypes.has(rawType) ? rawType : 'broadcast';

    const allowedAudiences = new Set<NotificationAudience>([
      'all',
      'channel_subscribers',
      'broadcast_custom',
      'user_uids',
      'staff_by_permission',
    ]);
    const rawAudience = typeof body.audience === 'string' ? (body.audience as NotificationAudience) : 'broadcast_custom';
    const audience: NotificationAudience = allowedAudiences.has(rawAudience) ? rawAudience : 'broadcast_custom';

    const result = await routeNotificationEvent({
      type,
      source: 'admin',
      title,
      body: message,
      url: typeof body.url === 'string' ? body.url : undefined,
      channelSlug: typeof body.channelSlug === 'string' ? body.channelSlug : undefined,
      audience,
      targetUids: Array.isArray(body.targetUids)
        ? body.targetUids.filter((u): u is string => typeof u === 'string').slice(0, 50)
        : undefined,
      bypassCooldown: body.bypassCooldown !== false,
    });
    res.json(result);
  });

  app.get('/api/notifications/live-feed', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await getNotificationFeedSnapshot());
  });

  app.get('/api/stats/history', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await hydrateAnalyticsFromFirestore(false);
    const range = typeof req.query.range === 'string' ? req.query.range : '7d';
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json(getStatsHistory({ range, from, to }));
  });

  app.get('/api/stats/records', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await hydrateAnalyticsFromFirestore(false);
    res.json(buildAnalyticsInsights());
  });

  app.get('/api/stats/streamer', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const slug = sanitizeSlug(typeof req.query.slug === 'string' ? req.query.slug : '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'Invalid streamer slug' });
      return;
    }
    const range = typeof req.query.range === 'string' ? req.query.range : '7d';
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    res.json(getStreamerStatsHistory({ slug, range, from, to }));
  });

  app.get('/api/stats/calendar-day', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json({ ok: true, report: buildCalendarDayReport(date) });
  });

  app.get('/api/stats/daily-report', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json({ ok: true, report: buildDaily24hReport(date) });
  });

  app.get('/api/stats/daily-card.svg', (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const lang = req.query.lang === 'en' ? 'en' : 'ar';
    const report = buildDaily24hReport(date);
    const svg = renderDailyReportSvg(report, lang);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(svg);
  });

  const allowedImageHosts = [
    'kick.com',
    '.kick.com',
    '.kick-cdn.com',
    '.cloudfront.net',
    '.akamaized.net',
    '.fastly.net',
    '.amazonaws.com',
    '.jtvnw.net',
    '.googleusercontent.com',
    '.discordapp.com',
    '.discordapp.net',
    'ui-avatars.com',
  ];

  const isAllowedImageTarget = (candidate: URL): boolean => {
    if (candidate.protocol !== 'https:' || candidate.username || candidate.password) {
      return false;
    }
    const h = candidate.hostname.toLowerCase();
    if (isPrivateOrLocalHost(h)) {
      return false;
    }
    return allowedImageHosts.some((s) =>
      s.startsWith('.') ? h.endsWith(s) : h === s || h.endsWith(`.${s}`)
    );
  };

  interface CachedProxyImage {
    contentType: string;
    buffer: Buffer;
    expiresAt: number;
    staleUntil: number;
    isLiveThumb: boolean;
  }
  const IMAGE_PROXY_CACHE_MAX_ENTRIES = 60;
  const IMAGE_PROXY_CACHE_MAX_BYTES = 4.5 * 1024 * 1024;
  const imageProxyCache = new Map<string, CachedProxyImage>();
  const imageProxyInflight = new Map<
    string,
    Promise<CachedProxyImage | { status: number; error?: string }>
  >();

  const getCachedImage = (key: string, allowStale: boolean): CachedProxyImage | null => {
    const entry = imageProxyCache.get(key);
    if (!entry) return null;
    const now = Date.now();
    if (now <= entry.expiresAt || (allowStale && now <= entry.staleUntil)) {
      imageProxyCache.delete(key);
      imageProxyCache.set(key, entry);
      return entry;
    }
    if (now > entry.staleUntil) {
      imageProxyCache.delete(key);
    }
    return null;
  };

  const setCachedImage = (key: string, entry: CachedProxyImage): void => {
    if (entry.buffer.byteLength > IMAGE_PROXY_CACHE_MAX_BYTES) return;
    if (imageProxyCache.has(key)) imageProxyCache.delete(key);
    while (imageProxyCache.size >= IMAGE_PROXY_CACHE_MAX_ENTRIES) {
      const oldestKey = imageProxyCache.keys().next().value;
      if (oldestKey === undefined) break;
      imageProxyCache.delete(oldestKey);
    }
    imageProxyCache.set(key, entry);
  };

  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid URL' });
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      res.status(400).json({ ok: false, error: 'HTTPS URL required' });
      return;
    }
    if (isPrivateOrLocalHost(parsed.hostname.toLowerCase())) {
      res.status(403).json({ ok: false, error: 'Host forbidden' });
      return;
    }
    if (!isAllowedImageTarget(parsed)) {
      res.status(403).json({ ok: false, error: 'Image host not allowlisted' });
      return;
    }

    const cacheKey = parsed.toString();
    const freshHit = getCachedImage(cacheKey, false);
    if (freshHit) {
      res.setHeader('Content-Type', freshHit.contentType);
      res.setHeader('Cache-Control', freshHit.isLiveThumb ? 'public, max-age=60' : 'public, max-age=3600');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Image-Proxy-Cache', 'HIT');
      res.send(freshHit.buffer);
      return;
    }

    const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    const isLiveThumb =
      parsed.hostname.toLowerCase() === 'web.kick.com' &&
      parsed.pathname.includes('/thumbnail.jpeg');

    const resolvesToSafePublicIp = async (hostname: string): Promise<boolean> => {
      try {
        const addrs = await dns.lookup(hostname, { all: true });
        return addrs.length > 0 && addrs.every((a) => !isPrivateOrLocalHost(a.address));
      } catch {
        return false;
      }
    };

    const fetchWithHopValidation = async (
      startUrl: URL,
      extraHeaders: Record<string, string>,
      signal: AbortSignal
    ): Promise<Response | null> => {
      let current = startUrl;
      for (let hop = 0; hop < 4; hop++) {
        if (!(await resolvesToSafePublicIp(current.hostname.toLowerCase()))) {
          return null;
        }
        const resp = await fetch(current.toString(), {
          headers: {
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
            ...extraHeaders,
          },
          signal,
          redirect: 'manual',
        });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) return resp;
          let nextUrl: URL;
          try {
            nextUrl = new URL(location, current);
          } catch {
            return null;
          }
          if (!isAllowedImageTarget(nextUrl)) {
            return null;
          }
          current = nextUrl;
          continue;
        }
        return resp;
      }
      return null;
    };

    let task = imageProxyInflight.get(cacheKey);
    if (!task) {
      task = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 11_000);
        try {
          let upstream = await fetchWithHopValidation(parsed, {}, controller.signal);
          if (upstream && upstream.status === 403) {
            upstream = await fetchWithHopValidation(
              parsed,
              { Referer: 'https://kick.com/' },
              controller.signal
            );
          }
          if (upstream && upstream.status === 429) {
            const stale = getCachedImage(cacheKey, true);
            if (stale) return stale;
            return { status: 429 };
          }
          if (!upstream) {
            const stale = getCachedImage(cacheKey, true);
            if (stale) return stale;
            return { status: 403, error: 'Redirect target not allowed' };
          }
          if (!upstream.ok) {
            const stale = getCachedImage(cacheKey, true);
            if (stale) return stale;
            return { status: upstream.status };
          }
          const ct = (upstream.headers.get('content-type') || '').toLowerCase();
          if (!ct.startsWith('image/') || ct.includes('svg')) {
            return { status: 415, error: 'Unsupported image content type' };
          }
          const len = Number(upstream.headers.get('content-length') || '0');
          if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) {
            return { status: 413, error: 'Image exceeds 8MB limit' };
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.byteLength > MAX_IMAGE_BYTES) {
            return { status: 413, error: 'Image exceeds 8MB limit' };
          }
          const now = Date.now();
          const entry: CachedProxyImage = {
            contentType: ct.split(';')[0],
            buffer: buf,
            expiresAt: now + (isLiveThumb ? 120_000 : 10 * 60_000),
            staleUntil: now + (isLiveThumb ? 15 * 60_000 : 30 * 60_000),
            isLiveThumb,
          };
          setCachedImage(cacheKey, entry);
          return entry;
        } catch {
          const stale = getCachedImage(cacheKey, true);
          if (stale) return stale;
          return { status: 502 };
        } finally {
          clearTimeout(timer);
          imageProxyInflight.delete(cacheKey);
        }
      })();
      imageProxyInflight.set(cacheKey, task);
    }

    const result = await task;
    if ('buffer' in result) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', result.isLiveThumb ? 'public, max-age=60' : 'public, max-age=3600');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Image-Proxy-Cache', 'MISS');
      res.send(result.buffer);
      return;
    }
    if (result.error) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(result.status).end();
  });

  app.post('/api/admin/push-broadcast', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body.body === 'string' ? body.body.trim().slice(0, 400) : '';
    const broadcastId = typeof body.broadcastId === 'string' ? body.broadcastId.trim() : undefined;
    const type =
      body.type === 'live' || body.type === 'system' || body.type === 'broadcast'
        ? body.type
        : 'broadcast';
    const url = typeof body.url === 'string' ? body.url.trim() : undefined;
    const channelSlug = typeof body.channelSlug === 'string' ? body.channelSlug.trim() : undefined;
    const image = typeof body.image === 'string' ? body.image.trim() : undefined;
    const sessionKey = typeof body.sessionKey === 'string' ? body.sessionKey.trim() : undefined;
    if (!title || !message) {
      res.status(400).json({ ok: false, error: 'Missing title or body' });
      return;
    }
    const result = await dispatchBroadcastPush(title, message, broadcastId, {
      type,
      url,
      channelSlug,
      image,
      sessionKey,
    });
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/test-daily-report', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sendPush = body.sendPush !== false;
    const result = await triggerDailyReportCheck(true, sendPush);
    res.json({ ok: true, ...result });
  });

  app.get('/api/cron/tick', async (req, res) => {
    await handleCronTickRequest(req, res);
  });

  app.post('/api/cron/tick', async (req, res) => {
    await handleCronTickRequest(req, res);
  });

  app.get('/api/admin/backups', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...getAutoBackupStatus() });
  });

  app.post('/api/admin/backups/run', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    try {
      const backup = runAutoBackup('manual');
      res.json({ ok: true, backup, ...getAutoBackupStatus() });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Backup failed',
      });
    }
  });

  app.get('/api/admin/backups/download/:filename', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const filename = String(req.params.filename || '');
    const content = readBackupFileForDownload(filename);
    if (!content) {
      res.status(404).json({ ok: false, error: 'Backup not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  });

  app.post('/api/admin/backups/restore', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const filename = typeof body.filename === 'string' ? body.filename : '';
    const result = restoreFromAutoBackup(filename);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error || 'Restore failed' });
      return;
    }
    res.json({ ok: true, restoredFiles: result.restoredFiles, ...getAutoBackupStatus() });
  });

  app.get('/api/kick/streams', async (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'viewers';
    const liveOnly = req.query.liveOnly === '1';
    const all = req.query.all === '1' || req.query.size === 'all';
    const batch = typeof req.query.batch === 'string' ? Number(req.query.batch) || 0 : 0;
    const size = typeof req.query.size === 'string' ? Number(req.query.size) || 32 : 32;
    const slugsRaw = typeof req.query.slugs === 'string' ? req.query.slugs : '';
    const slugs = slugsRaw
      ? slugsRaw
          .split(',')
          .map((s) => sanitizeSlug(s))
          .filter((s): s is string => Boolean(s))
      : undefined;

    const data = await fetchKickStreamsReal({
      langFilter: lang,
      categoryFilter: category,
      sort,
      slugs,
      batch,
      size,
      liveOnly,
      all,
    });
    res.json(data);
  });

  app.get('/api/kick/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await searchKickChannelsReal(rawQ);
    res.json(data);
  });

  app.get('/api/kick/channel/:username', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }

    const result = await fetchKickChannelReal(slug);
    if (!result.ok || !result.channel) {
      res.status(result.status).json({
        ok: false,
        source: result.source,
        errorCode: result.errorCode,
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      source: result.source,
      channel: result.channel,
    });
  });

  app.post('/api/admin/clear-cache', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const clearedEntries = clearSharedCache();
    res.json({ ok: true, clearedEntries, timestamp: new Date().toISOString() });
  });

  app.get('/api/admin/analytics-backup', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    await hydrateAnalyticsFromFirestore(true);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="respect-zone-analytics-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.json({ ok: true, backup: exportAnalyticsBackup() });
  });

  app.post('/api/admin/analytics-restore', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const payload = body.backup && typeof body.backup === 'object' ? body.backup : body;
    const result = importAnalyticsBackupMergeOnly(payload);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get('/api/kick/channel/:username/probe', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      recordSecurityAlert(
        req.ip || req.socket.remoteAddress || 'unknown',
        req.originalUrl,
        authResult.status,
        authResult.error || 'Unauthorized probe access'
      );
      res.status(authResult.status).json({ ok: false, error: authResult.error || 'Unauthorized' });
      return;
    }
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }
    const started = Date.now();
    const result = await fetchKickChannelReal(slug);
    const latencyMs = Date.now() - started;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: result.ok,
      slug,
      latencyMs,
      status: result.status,
      source: result.source,
      isLive: Boolean(result.channel?.isLive),
      hasPlaybackUrl: Boolean(result.channel?.playbackUrl),
      chatroomId: result.channel?.chatroomId ?? null,
      viewersCount: result.channel?.viewersCount ?? 0,
      error: result.error ?? null,
    });
  });

  app.get('/api/kick/channel/:username/live-dvr', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, available: false, dvr: null, error: 'اسم المستخدم غير صالح' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await fetchKickLiveDvrReal(slug);
      res.json(result);
    } catch {
      res.status(502).json({ ok: false, available: false, dvr: null, reason: 'fetch_error' });
    }
  });

  app.get('/api/kick/channel/:username/replays', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح', vods: [], clips: [] });
      return;
    }

    const sortParam = req.query.sort === 'date' ? 'date' : 'view';
    const result = await fetchKickReplaysReal(slug, sortParam);
    res.json(result);
  });

  app.get('/api/kick/channel/:username/chat', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح', messages: [] });
      return;
    }
    const rawChannelId = typeof req.query.channelId === 'string' ? Number(req.query.channelId) : 0;
    const channelIdHint = Number.isFinite(rawChannelId) && rawChannelId > 0 ? rawChannelId : null;
    const result = await fetchKickChannelChatReal(slug, channelIdHint);
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.post('/api/ai/suggest-streamer', aiRateLimiter, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mood = typeof body.mood === 'string' ? body.mood.trim().slice(0, 200) : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    if (!mood) {
      res.status(400).json({
        ok: false,
        error: lang === 'ar' ? 'يرجى كتابة أو اختيار مزاجك أولاً.' : 'Please enter or pick a mood first.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'خدمة الذكاء الاصطناعي غير مفعلة بعد — يرجى إضافة GEMINI_API_KEY في الأسرار.'
            : 'Gemini AI is not configured yet — add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    let candidates: Array<{
      slug: string;
      displayName: string;
      characterName?: string;
      title: string;
      category: string;
      viewersCount: number;
      language: string;
    }> = [];

    if (Array.isArray(body.streams) && body.streams.length > 0) {
      candidates = body.streams
        .slice(0, 25)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const slug = String(item.slug || '').trim().toLowerCase().slice(0, 50);
          const rosterEntry = RESPECT_ROSTER_MAP.get(slug);
          return {
            slug,
            displayName: String(item.displayName || rosterEntry?.displayName || slug).slice(0, 60),
            characterName: rosterEntry?.characterName,
            title: String(item.title || '').slice(0, 120),
            category: String(item.category || 'Respect RP').slice(0, 50),
            viewersCount: Number(item.viewersCount || 0),
            language: String(item.language || 'ar').slice(0, 8),
          };
        })
        .filter((item) => item.slug.length > 0);
    }

    if (candidates.length === 0) {
      const liveFeed = await fetchKickStreamsReal({
        slugs: RESPECT_ROSTER.slice(0, 25).map((r) => r.slug),
        liveOnly: true,
      });
      candidates = liveFeed.streams.slice(0, 25).map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        characterName: s.characterName,
        title: s.title,
        category: s.category,
        viewersCount: s.viewersCount,
        language: s.language,
      }));
    }

    if (candidates.length === 0) {
      res.status(404).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'لا توجد قنوات حية متاحة للاختيار منها حالياً.'
            : 'No live Kick channels available to match right now.',
      });
      return;
    }

    try {
      const requestParams = {
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          userMood: mood,
          responseLanguage: lang === 'ar' ? 'Arabic' : 'English',
          liveChannels: candidates,
        }),
        config: {
          systemInstruction:
            'You are RESPECT ZONE concierge. Pick the best matching live Kick.com channel from the provided liveChannels array for the userMood. Never invent a slug outside liveChannels. Write reason and moodMatchTag in the requested responseLanguage concisely and naturally.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedSlug: {
                type: Type.STRING,
                description: 'Exact slug from liveChannels that best matches userMood.',
              },
              moodMatchTag: {
                type: Type.STRING,
                description: 'Short 2-4 word vibe label in responseLanguage.',
              },
              reason: {
                type: Type.STRING,
                description: 'One concise sentence explaining why this live stream fits the mood.',
              },
              runnerUpSlugs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 2 alternative slugs from liveChannels.',
              },
            },
            required: ['recommendedSlug', 'moodMatchTag', 'reason', 'runnerUpSlugs'],
          },
        },
      };

      let response;
      try {
        response = await ai.models.generateContent(requestParams);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429')) {
          await new Promise((r) => setTimeout(r, 600));
          response = await ai.models.generateContent(requestParams);
        } else {
          throw firstErr;
        }
      }

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        recommendedSlug?: string;
        moodMatchTag?: string;
        reason?: string;
        runnerUpSlugs?: string[];
      };

      const validSlugs = new Set(candidates.map((c) => c.slug));
      const matchedSlug =
        parsed.recommendedSlug && validSlugs.has(parsed.recommendedSlug)
          ? parsed.recommendedSlug
          : candidates[0].slug;

      const runnerUps = Array.isArray(parsed.runnerUpSlugs)
        ? parsed.runnerUpSlugs.filter((s) => validSlugs.has(s) && s !== matchedSlug).slice(0, 2)
        : [];

      res.json({
        ok: true,
        recommendation: {
          recommendedSlug: matchedSlug,
          moodMatchTag: parsed.moodMatchTag || mood,
          reason:
            parsed.reason ||
            (lang === 'ar'
              ? 'بث مباشر متناغم مع مزاجك الآن.'
              : 'A live stream matching your current vibe.'),
          runnerUpSlugs: runnerUps,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed';
      res.status(502).json({
        ok: false,
        error:
          lang === 'ar'
            ? `تعذر الحصول على اقتراح من الذكاء الاصطناعي: ${msg}`
            : `AI suggestion failed: ${msg}`,
      });
    }
  });

  app.get('/api/hls-proxy', hlsRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const proxyAll = req.query.proxyAll === '1';
    await handleHlsProxyRequest(req, res, rawUrl, proxyAll);
  });

  if (options.addApiNotFound !== false) {
    app.all('/api/*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({ ok: false, error: 'API endpoint not found' });
    });
  }

  return app;
}
