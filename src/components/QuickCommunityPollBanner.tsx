import React, { useState } from 'react';
import { BarChart3, CheckCircle2, X } from 'lucide-react';
import { Language } from '../types';

const DISMISS_KEY = 'rf_quick_poll_v1';

interface QuickCommunityPollBannerProps {
  lang: Language;
}

export const QuickCommunityPollBanner: React.FC<QuickCommunityPollBannerProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [voted, setVoted] = useState<string | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}') as { choice?: string; dismissed?: boolean };
      if (saved.dismissed) return '__dismissed__';
      return saved.choice || null;
    } catch {
      return null;
    }
  });

  if (voted === '__dismissed__') return null;

  const choose = (choice: string) => {
    setVoted(choice);
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify({ choice, dismissed: false, ts: Date.now() }));
    } catch {
      // ignore
    }
  };

  const dismiss = () => {
    setVoted('__dismissed__');
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify({ dismissed: true, ts: Date.now() }));
    } catch {
      // ignore
    }
  };

  const options = isAr
    ? ['ممتاز وسلس', 'جيد ويحتاج تحسينات بسيطة', 'يحتاج تطوير']
    : ['Great & smooth', 'Good, minor tweaks needed', 'Needs work'];

  return (
    <div className="rf-surface rounded-2xl px-4 py-3 border border-[#8C00FF]/25 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs font-bold min-w-0">
        {voted ? (
          <CheckCircle2 className="w-4 h-4 text-[#2EE6A6] shrink-0" />
        ) : (
          <BarChart3 className="w-4 h-4 text-[#C9A8FF] shrink-0" />
        )}
        <span className="truncate">
          {voted
            ? isAr
              ? `شكراً لرأيك! اخترت: "${voted}"`
              : `Thanks for voting: "${voted}"`
            : isAr
              ? 'استطلاع سريع: كيف تجربتك مع التحديث الجديد؟'
              : 'Quick poll: How is the new experience?'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!voted &&
          options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => choose(opt)}
              className="min-h-[30px] px-2.5 rounded-lg rf-surface-soft hover:bg-[#7A00FF]/35 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              {opt}
            </button>
          ))}
        <button
          type="button"
          onClick={dismiss}
          aria-label={isAr ? 'إخفاء الاستطلاع' : 'Dismiss poll'}
          className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
