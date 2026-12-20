import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { getFirebaseWebApiKey, verifyAdminBearerToken } from './kickShared.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const BANNER_FILE = path.join(DATA_DIR, 'scheduled-banner.json');
const POLL_FILE = path.join(DATA_DIR, 'quick-poll.json');
const PROGRESS_FILE = path.join(DATA_DIR, 'user-progress.json');

interface ScheduledBannerState {
  text: string;
  until: string; // ISO or datetime-local string, empty = no expiry
  updatedAt: string;
}

interface QuickPollState {
  id: string;
  questionAr: string;
  questionEn: string;
  optionsAr: string[];
  optionsEn: string[];
  counts: number[];
  voterHashes: Record<string, { choiceIdx: number; ts: number }>;
  updatedAt: string;
}

interface UserDailyProgress {
  day: string;
  watch10: boolean;
  visitedCommunity: boolean;
  hasFavorite: boolean;
  usedShortLink: boolean;
}

interface UserUsageState {
  liveSec: number;
  vodSec: number;
  clipSec: number;
  sessions: number;
  updatedAt: string;
}

interface UserProgressRecord {
  daily: UserDailyProgress;
  usage: UserUsageState;
  updatedAt: number;
}

type ProgressStore = Record<string, UserProgressRecord>;

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // ignore
  }
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  try {
    ensureDataDir();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    // ignore write failures on read-only FS
  }
}

function defaultPollState(): QuickPollState {
  return {
    id: `poll_${Date.now()}`,
    questionAr: 'استطلاع سريع: كيف تجربتك مع الموقع؟',
    questionEn: 'Quick poll: How is your experience on the site?',
    optionsAr: ['ممتاز وسلس', 'جيد ويحتاج تحسينات بسيطة', 'يحتاج تطوير'],
    optionsEn: ['Great & smooth', 'Good, minor tweaks needed', 'Needs work'],
    counts: [0, 0, 0],
    voterHashes: {},
    updatedAt: new Date().toISOString(),
  };
}

let bannerState: ScheduledBannerState = readJsonSafe<ScheduledBannerState>(BANNER_FILE, {
  text: '',
  until: '',
  updatedAt: new Date().toISOString(),
});

let pollState: QuickPollState = readJsonSafe<QuickPollState>(POLL_FILE, defaultPollState());
if (!Array.isArray(pollState.counts) || pollState.counts.length < 2) {
  pollState = defaultPollState();
}

let progressStore: ProgressStore = readJsonSafe<ProgressStore>(PROGRESS_FILE, {});

function hashVoterKey(raw: string): string {
  return crypto.createHash('sha256').update(`rf_poll:${raw}`).digest('hex').slice(0, 24);
}

function getActiveBannerPayload(): { text: string; until: string; active: boolean; updatedAt: string } {
  const text = (bannerState.text || '').trim();
  if (!text) {
    return { text: '', until: '', active: false, updatedAt: bannerState.updatedAt };
  }
  if (bannerState.until) {
    const exp = Date.parse(bannerState.until);
    if (Number.isFinite(exp) && exp <= Date.now()) {
      bannerState = { text: '', until: '', updatedAt: new Date().toISOString() };
      writeJsonAtomic(BANNER_FILE, bannerState);
      return { text: '', until: '', active: false, updatedAt: bannerState.updatedAt };
    }
  }
  return { text, until: bannerState.until || '', active: true, updatedAt: bannerState.updatedAt };
}

function sanitizePollPublic(voterHash?: string) {
  const totalVotes = pollState.counts.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  const myChoice =
    voterHash && pollState.voterHashes && pollState.voterHashes[voterHash]
      ? pollState.voterHashes[voterHash].choiceIdx
      : null;
  return {
    id: pollState.id,
    questionAr: pollState.questionAr,
    questionEn: pollState.questionEn,
    optionsAr: pollState.optionsAr,
    optionsEn: pollState.optionsEn,
    counts: pollState.counts,
    totalVotes,
    myChoice,
    updatedAt: pollState.updatedAt,
  };
}

async function resolveVerifiedUid(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;
  try {
    const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!r.ok) return null;
    const json = (await r.json()) as { users?: Array<{ localId?: string }> };
    return json.users?.[0]?.localId || null;
  } catch {
    return null;
  }
}

export function runSiteStateMaintenance(): { expiredBannerCleared: boolean; prunedVoters: number; prunedProgress: number } {
  let expiredBannerCleared = false;
  if (bannerState.text && bannerState.until) {
    const exp = Date.parse(bannerState.until);
    if (Number.isFinite(exp) && exp <= Date.now()) {
      bannerState = { text: '', until: '', updatedAt: new Date().toISOString() };
      writeJsonAtomic(BANNER_FILE, bannerState);
      expiredBannerCleared = true;
    }
  }

  const voterEntries = Object.entries(pollState.voterHashes || {});
  let prunedVoters = 0;
  if (voterEntries.length > 5000) {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const kept: Record<string, { choiceIdx: number; ts: number }> = {};
    for (const [k, v] of voterEntries) {
      if (v.ts >= cutoff) kept[k] = v;
      else prunedVoters += 1;
    }
    if (prunedVoters > 0) {
      pollState.voterHashes = kept;
      writeJsonAtomic(POLL_FILE, pollState);
    }
  }

  const progEntries = Object.entries(progressStore);
  let prunedProgress = 0;
  const progCutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  for (const [uid, rec] of progEntries) {
    if (!rec || typeof rec.updatedAt !== 'number' || rec.updatedAt < progCutoff) {
      delete progressStore[uid];
      prunedProgress += 1;
    }
  }
  if (prunedProgress > 0) {
    writeJsonAtomic(PROGRESS_FILE, progressStore);
  }

  return { expiredBannerCleared, prunedVoters, prunedProgress };
}

export function registerSiteStateRoutes(app: Express): void {
  // Periodic background maintenance every 6 hours
  const timer = setInterval(() => {
    try {
      runSiteStateMaintenance();
    } catch {
      // ignore
    }
  }, 6 * 60 * 60 * 1000);
  if (typeof timer.unref === 'function') timer.unref();

  // --- Global Scheduled Banner (visible to ALL visitors) ---
  app.get('/api/site/scheduled-banner', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.json({ ok: true, banner: getActiveBannerPayload() });
  });

  app.post('/api/admin/scheduled-banner', async (req: Request, res: Response) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 160) : '';
    const rawUntil = typeof req.body?.until === 'string' ? req.body.until.trim().slice(0, 40) : '';
    if (rawUntil && Number.isNaN(Date.parse(rawUntil))) {
      res.status(400).json({ ok: false, error: 'صيغة تاريخ الانتهاء غير صالحة.' });
      return;
    }
    bannerState = {
      text: rawText,
      until: rawUntil,
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(BANNER_FILE, bannerState);
    res.json({ ok: true, banner: getActiveBannerPayload() });
  });

  // --- Global Quick Community Poll (shared counts + admin reset/edit) ---
  app.get('/api/community/quick-poll', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = await resolveVerifiedUid(req.headers.authorization);
    const deviceKey = typeof req.query.deviceKey === 'string' ? req.query.deviceKey.trim().slice(0, 64) : '';
    const voterHash = uid ? hashVoterKey(`uid:${uid}`) : deviceKey ? hashVoterKey(`dev:${deviceKey}`) : undefined;
    res.json({ ok: true, poll: sanitizePollPublic(voterHash) });
  });

  app.post('/api/community/quick-poll/vote', async (req: Request, res: Response) => {
    const choiceIdx = Number(req.body?.choiceIdx);
    if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= pollState.counts.length) {
      res.status(400).json({ ok: false, error: 'خيار التصويت غير صالح.' });
      return;
    }
    const uid = await resolveVerifiedUid(req.headers.authorization);
    const deviceKey = typeof req.body?.deviceKey === 'string' ? req.body.deviceKey.trim().slice(0, 64) : '';
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
    const rawKey = uid ? `uid:${uid}` : deviceKey ? `dev:${deviceKey}` : `ip:${ip}`;
    const vHash = hashVoterKey(rawKey);

    const prev = pollState.voterHashes[vHash];
    if (prev && prev.choiceIdx === choiceIdx) {
      res.json({ ok: true, poll: sanitizePollPublic(vHash), alreadyVoted: true });
      return;
    }
    if (prev && prev.choiceIdx >= 0 && prev.choiceIdx < pollState.counts.length) {
      pollState.counts[prev.choiceIdx] = Math.max(0, (pollState.counts[prev.choiceIdx] || 0) - 1);
    }
    pollState.counts[choiceIdx] = (pollState.counts[choiceIdx] || 0) + 1;
    pollState.voterHashes[vHash] = { choiceIdx, ts: Date.now() };
    pollState.updatedAt = new Date().toISOString();
    writeJsonAtomic(POLL_FILE, pollState);
    res.json({ ok: true, poll: sanitizePollPublic(vHash) });
  });

  app.post('/api/admin/quick-poll/reset', async (req: Request, res: Response) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const questionAr =
      typeof req.body?.questionAr === 'string' && req.body.questionAr.trim()
        ? req.body.questionAr.trim().slice(0, 140)
        : pollState.questionAr;
    const questionEn =
      typeof req.body?.questionEn === 'string' && req.body.questionEn.trim()
        ? req.body.questionEn.trim().slice(0, 140)
        : pollState.questionEn;
    const rawOptsAr = Array.isArray(req.body?.optionsAr)
      ? req.body.optionsAr
          .map((o: unknown) => String(o || '').trim().slice(0, 50))
          .filter(Boolean)
          .slice(0, 4)
      : pollState.optionsAr;
    const optionsAr = rawOptsAr.length >= 2 ? rawOptsAr : pollState.optionsAr;
    const optionsEn = Array.isArray(req.body?.optionsEn) && req.body.optionsEn.length === optionsAr.length
      ? req.body.optionsEn.map((o: unknown) => String(o || '').trim().slice(0, 50))
      : optionsAr;

    pollState = {
      id: `poll_${Date.now()}`,
      questionAr,
      questionEn,
      optionsAr,
      optionsEn,
      counts: optionsAr.map(() => 0),
      voterHashes: {},
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(POLL_FILE, pollState);
    res.json({ ok: true, poll: sanitizePollPublic() });
  });

  // --- Signed-in User Progress Sync (Daily Challenges + Player Usage) ---
  app.get('/api/user/progress', async (req: Request, res: Response) => {
    const uid = await resolveVerifiedUid(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'تسجيل الدخول مطلوب لمزامنة التقدم.' });
      return;
    }
    const rec = progressStore[uid] || null;
    res.json({ ok: true, progress: rec });
  });

  app.post('/api/user/progress', async (req: Request, res: Response) => {
    const uid = await resolveVerifiedUid(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'تسجيل الدخول مطلوب لحفظ التقدم.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const existing = progressStore[uid] || {
      daily: { day: today, watch10: false, visitedCommunity: false, hasFavorite: false, usedShortLink: false },
      usage: { liveSec: 0, vodSec: 0, clipSec: 0, sessions: 0, updatedAt: new Date().toISOString() },
      updatedAt: Date.now(),
    };

    const incomingDaily = req.body?.daily;
    if (incomingDaily && typeof incomingDaily === 'object') {
      const baseDaily: UserDailyProgress =
        existing.daily.day === today
          ? existing.daily
          : { day: today, watch10: false, visitedCommunity: false, hasFavorite: false, usedShortLink: false };
      existing.daily = {
        day: today,
        watch10: baseDaily.watch10 || Boolean(incomingDaily.watch10),
        visitedCommunity: baseDaily.visitedCommunity || Boolean(incomingDaily.visitedCommunity),
        hasFavorite: baseDaily.hasFavorite || Boolean(incomingDaily.hasFavorite),
        usedShortLink: baseDaily.usedShortLink || Boolean(incomingDaily.usedShortLink),
      };
    }

    const incomingUsage = req.body?.usage;
    if (incomingUsage && typeof incomingUsage === 'object') {
      const safeNum = (v: unknown, cur: number) =>
        typeof v === 'number' && Number.isFinite(v) && v >= cur && v <= 50_000_000 ? Math.floor(v) : cur;
      existing.usage = {
        liveSec: safeNum(incomingUsage.liveSec, existing.usage.liveSec),
        vodSec: safeNum(incomingUsage.vodSec, existing.usage.vodSec),
        clipSec: safeNum(incomingUsage.clipSec, existing.usage.clipSec),
        sessions: safeNum(incomingUsage.sessions, existing.usage.sessions),
        updatedAt: new Date().toISOString(),
      };
    }

    existing.updatedAt = Date.now();
    progressStore[uid] = existing;
    writeJsonAtomic(PROGRESS_FILE, progressStore);
    res.json({ ok: true, progress: existing });
  });
}
