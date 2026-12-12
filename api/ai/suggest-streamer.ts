import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI, Type } from '@google/genai';
import {
  RESPECT_ROSTER,
  RESPECT_ROSTER_MAP,
  fetchKickStreamsReal,
  setSecurityHeaders,
} from '../_lib/kickShared.ts';

interface StreamCandidate {
  slug: string;
  displayName: string;
  characterName?: string;
  title: string;
  category: string;
  viewersCount: number;
  language: string;
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maxBytes = 256 * 1024;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw) as unknown;
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', (err) => reject(err));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { ok: false, error: 'Payload too large' });
    return;
  }

  const mood = typeof body.mood === 'string' ? body.mood.trim().slice(0, 200) : '';
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (!mood) {
    sendJson(res, 400, {
      ok: false,
      error: lang === 'ar' ? 'يرجى كتابة أو اختيار مزاجك أولاً.' : 'Please enter or pick a mood first.',
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    sendJson(res, 503, {
      ok: false,
      error:
        lang === 'ar'
          ? 'خدمة الذكاء الاصطناعي غير مفعلة بعد — يرجى إضافة GEMINI_API_KEY في الأسرار.'
          : 'Gemini AI is not configured yet — add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  let candidates: StreamCandidate[] = [];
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
    sendJson(res, 404, {
      ok: false,
      error:
        lang === 'ar'
          ? 'لا توجد قنوات حية متاحة للاختيار منها حالياً.'
          : 'No live Kick channels available to match right now.',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const requestParams = {
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        userMood: mood,
        responseLanguage: lang === 'ar' ? 'Arabic' : 'English',
        liveChannels: candidates,
      }),
      config: {
        systemInstruction:
          'You are RESPECT FANS concierge. Pick the best matching live Kick.com channel from the provided liveChannels array for the userMood. Never invent a slug outside liveChannels. Write reason and moodMatchTag in the requested responseLanguage concisely and naturally.',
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

    sendJson(res, 200, {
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
    sendJson(res, 502, {
      ok: false,
      error:
        lang === 'ar'
          ? `تعذر الحصول على اقتراح من الذكاء الاصطناعي: ${msg}`
          : `AI suggestion failed: ${msg}`,
    });
  }
}
