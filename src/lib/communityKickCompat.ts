import { KickChannel } from '../types/community';
import { RESPECT_ROSTER } from '../data/respectRoster';

export const PRESET_KICK_STREAMERS: readonly string[] = RESPECT_ROSTER.map((s) => s.slug);

export function formatCompactCount(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return Math.round(num).toLocaleString('en-US');
}

export function sortKickChannels(channels: KickChannel[]): KickChannel[] {
  return [...channels].sort((a, b) => {
    const aLive = a.isLive ? 1 : 0;
    const bLive = b.isLive ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    if (aLive === 1) {
      const vDiff = (b.viewerCount || 0) - (a.viewerCount || 0);
      if (vDiff !== 0) return vDiff;
    }
    return (b.followersCount || 0) - (a.followersCount || 0);
  });
}
