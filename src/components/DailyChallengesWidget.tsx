import React, { useMemo } from 'react';
import { Award, CheckCircle2 } from 'lucide-react';
import { Language } from '../types';

const CHALLENGES_KEY = 'rf_daily_challenges_v1';

interface DailyState {
  day: string;
  watch10: boolean;
  visitedCommunity: boolean;
  hasFavorite: boolean;
  usedShortLink: boolean;
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function markDailyChallenge(field: keyof Omit<DailyState, 'day'>) {
  try {
    const day = getTodayKey();
    const raw = localStorage.getItem(CHALLENGES_KEY);
    const cur: DailyState = raw ? JSON.parse(raw) : { day, watch10: false, visitedCommunity: false, hasFavorite: false, usedShortLink: false };
    const next: DailyState = cur.day === day ? { ...cur, [field]: true } : { day, watch10: false, visitedCommunity: false, hasFavorite: false, usedShortLink: false, [field]: true };
    localStorage.setItem(CHALLENGES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

interface DailyChallengesWidgetProps {
  lang: Language;
  watchMinutes: number;
  favoritesCount: number;
}

export const DailyChallengesWidget: React.FC<DailyChallengesWidgetProps> = ({
  lang,
  watchMinutes,
  favoritesCount,
}) => {
  const isAr = lang === 'ar';

  const state = useMemo<DailyState>(() => {
    const day = getTodayKey();
    try {
      const raw = localStorage.getItem(CHALLENGES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DailyState;
        if (parsed.day === day) return parsed;
      }
    } catch {
      // ignore
    }
    return { day, watch10: false, visitedCommunity: false, hasFavorite: false, usedShortLink: false };
  }, []);

  const items = [
    {
      label: isAr ? 'شاهد 10 دقائق على الأقل' : 'Watch at least 10 minutes',
      pts: 25,
      done: state.watch10 || watchMinutes >= 10,
    },
    {
      label: isAr ? 'أضف قناة إلى المفضلة' : 'Add a channel to favorites',
      pts: 20,
      done: state.hasFavorite || favoritesCount > 0,
    },
    {
      label: isAr ? 'شارك في قسم المجتمع' : 'Visit the Community tab',
      pts: 20,
      done: state.visitedCommunity,
    },
  ];

  const earned = items.reduce((a, it) => a + (it.done ? it.pts : 0), 0);
  const totalPts = items.reduce((a, it) => a + it.pts, 0);

  return (
    <div className="rf-surface rounded-2xl p-4 space-y-2.5 border border-[#8C00FF]/20">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
          <Award className="w-4 h-4 text-amber-300" />
          <span>{isAr ? 'التحديات اليومية للمشاهد' : 'Daily Viewer Challenges'}</span>
        </div>
        <span className="font-tabular text-xs font-bold text-[#2EE6A6]">
          {earned} / {totalPts} {isAr ? 'نقطة' : 'pts'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {items.map((it) => (
          <div
            key={it.label}
            className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold ${
              it.done
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                : 'bg-black/20 border-white/10 opacity-80'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${it.done ? 'text-[#2EE6A6]' : 'opacity-35'}`} />
              <span className="truncate">{it.label}</span>
            </div>
            <span className="font-tabular text-[10px] shrink-0">+{it.pts}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
