import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  extractThumbnailUrl,
  fetchKickAnyThroughProxyOrDirect,
  sanitizeSlug,
  setSecurityHeaders,
} from '../../../_lib/kickShared';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setSecurityHeaders(res);
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const parts = reqUrl.pathname.split('/').filter(Boolean);
  const channelIdx = parts.indexOf('channel');
  const rawUser =
    (channelIdx >= 0 && parts[channelIdx + 1] ? decodeURIComponent(parts[channelIdx + 1]) : '') ||
    reqUrl.searchParams.get('slug') ||
    '';
  const slug = sanitizeSlug(rawUser);

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');

  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'اسم المستخدم غير صالح', vods: [], clips: [] }));
    return;
  }

  const sortParam = reqUrl.searchParams.get('sort') === 'date' ? 'date' : 'view';
  const [videosData, clipsData] = await Promise.all([
    fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/videos`,
      `vods:${slug}`
    ),
    fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/clips?cursor=0&sort=${sortParam}&time=all`,
      `clips:${slug}:${sortParam}`
    ),
  ]);

  const rawVideos = Array.isArray(videosData) ? (videosData as Array<Record<string, unknown>>) : [];
  const vods = rawVideos
    .filter((v) => !v.is_live)
    .slice(0, 18)
    .map((v) => {
      const videoObj = (v.video && typeof v.video === 'object' ? v.video : {}) as Record<string, unknown>;
      const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : String(v.id || '');
      const cats = Array.isArray(v.categories) ? (v.categories as Array<Record<string, unknown>>) : [];
      const rawSource =
        typeof v.source === 'string' && v.source.startsWith('https://')
          ? v.source
          : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
            ? videoObj.s3
            : null;
      const durationMs = typeof v.duration === 'number' ? v.duration : 0;
      const durationSec = durationMs > 10000 ? Math.round(durationMs / 1000) : Math.round(durationMs);

      return {
        id: uuid || String(v.id || ''),
        kind: 'vod' as const,
        channelSlug: slug,
        title: typeof v.session_title === 'string' && v.session_title.trim() ? v.session_title : slug,
        category: typeof cats[0]?.name === 'string' ? cats[0].name : 'Live Replay',
        durationSec,
        views: typeof v.views === 'number' ? v.views : typeof videoObj.views === 'number' ? videoObj.views : 0,
        thumbnailUrl: extractThumbnailUrl(v.thumbnail),
        playbackUrl: rawSource,
        externalUrl: uuid ? `https://kick.com/${slug}/videos/${uuid}` : `https://kick.com/${slug}/videos`,
        createdAt: typeof v.created_at === 'string' ? v.created_at : new Date().toISOString(),
      };
    });

  const clipsObj = (clipsData && typeof clipsData === 'object' && !Array.isArray(clipsData) ? clipsData : {}) as {
    clips?: Array<Record<string, unknown>>;
  };
  const rawClips = Array.isArray(clipsObj.clips) ? clipsObj.clips : [];
  const clips = rawClips.slice(0, 20).map((c) => {
    const catObj = (c.category && typeof c.category === 'object' ? c.category : null) as Record<string, unknown> | null;
    const creatorObj = (c.creator && typeof c.creator === 'object' ? c.creator : null) as Record<string, unknown> | null;
    const playbackUrl =
      (typeof c.video_url === 'string' && c.video_url.startsWith('https://') ? c.video_url : null) ||
      (typeof c.clip_url === 'string' && c.clip_url.startsWith('https://') ? c.clip_url : null);
    const id = typeof c.id === 'string' ? c.id : String(c.id || '');
    return {
      id,
      kind: 'clip' as const,
      channelSlug: slug,
      title: typeof c.title === 'string' && c.title.trim() ? c.title : slug,
      category: typeof catObj?.name === 'string' ? catObj.name : 'Clip',
      durationSec: typeof c.duration === 'number' ? Math.round(c.duration) : 30,
      views: typeof c.view_count === 'number' ? c.view_count : typeof c.views === 'number' ? c.views : 0,
      thumbnailUrl: typeof c.thumbnail_url === 'string' ? c.thumbnail_url : '',
      playbackUrl,
      externalUrl: `https://kick.com/${slug}/clips/${id}`,
      createdAt: typeof c.created_at === 'string' ? c.created_at : new Date().toISOString(),
      creatorName: typeof creatorObj?.username === 'string' ? creatorObj.username : undefined,
    };
  });

  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, vods, clips }));
}
