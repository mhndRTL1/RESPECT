import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { Language } from '../types';

const DISMISS_KEY = 'rf_quick_poll_dismiss_v2';
const DEVICE_KEY = 'rf_poll_device_id_v1';

interface PollPayload {
  id: string;
  questionAr: string;
  questionEn: string;
  optionsAr: string[];
  optionsEn: string[];
  counts: number[];
  totalVotes: number;
  myChoice: number | null;
}

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing && existing.length >= 8) return existing;
    const next = `dev_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_KEY, next);
    return next;
  } catch {
    return '';
  }
}

interface QuickCommunityPollBannerProps {
  lang: Language;
}

export const QuickCommunityPollBanner: React.FC<QuickCommunityPollBannerProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [poll, setPoll] = useState<PollPayload | null>(null);
  const [dismissedId, setDismissedId] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) || '';
    } catch {
      return '';
    }
  });
  const [voting, setVoting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const deviceKey = getOrCreateDeviceId();
        const headers: Record<string, string> = {};
        const user = auth.currentUser;
        if (user) {
          const token = await user.getIdToken().catch(() => '');
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(
          `/api/community/quick-poll?deviceKey=${encodeURIComponent(deviceKey)}`,
          { headers }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { ok?: boolean; poll?: PollPayload };
        if (active && json.ok && json.poll) {
          setPoll(json.poll);
        }
      } catch {
        // ignore network errors gracefully
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (!poll || dismissedId === poll.id) return null;

  const options = isAr ? poll.optionsAr : poll.optionsEn;
  const question = isAr ? poll.questionAr : poll.questionEn;
  const hasVoted = typeof poll.myChoice === 'number' && poll.myChoice >= 0;

  const choose = async (choiceIdx: number) => {
    if (voting) return;
    setVoting(true);
    try {
      const deviceKey = getOrCreateDeviceId();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const user = auth.currentUser;
      if (user) {
        const token = await user.getIdToken().catch(() => '');
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/community/quick-poll/vote', {
        method: 'POST',
        headers,
        body: JSON.stringify({ choiceIdx, deviceKey }),
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; poll?: PollPayload };
        if (json.ok && json.poll) setPoll(json.poll);
      }
    } catch {
      // ignore
    } finally {
      setVoting(false);
    }
  };

  const dismiss = () => {
    setDismissedId(poll.id);
    try {
      localStorage.setItem(DISMISS_KEY, poll.id);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rf-surface rounded-2xl px-4 py-3 border border-[#8C00FF]/25 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold min-w-0">
          {hasVoted ? (
            <CheckCircle2 className="w-4 h-4 text-[#2EE6A6] shrink-0" />
          ) : (
            <BarChart3 className="w-4 h-4 text-[#C9A8FF] shrink-0" />
          )}
          <span className="truncate">{question}</span>
          {poll.totalVotes > 0 && (
            <span className="text-[10px] font-tabular opacity-65 shrink-0">
              ({poll.totalVotes} {isAr ? 'صوت' : 'votes'})
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={isAr ? 'إخفاء الاستطلاع' : 'Dismiss poll'}
          className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {!hasVoted ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {options.map((opt, idx) => (
            <button
              key={opt}
              type="button"
              disabled={voting}
              onClick={() => choose(idx)}
              className="min-h-[32px] px-3 rounded-lg rf-surface-soft hover:bg-[#7A00FF]/35 text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
            >
              {opt}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {options.map((opt, idx) => {
            const count = poll.counts[idx] || 0;
            const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
            const mine = poll.myChoice === idx;
            return (
              <button
                key={opt}
                type="button"
                disabled={voting}
                onClick={() => choose(idx)}
                className={`relative overflow-hidden rounded-xl border px-3 py-2 text-start text-[11px] cursor-pointer transition-colors ${
                  mine
                    ? 'border-[#2EE6A6]/50 bg-[#2EE6A6]/10 font-bold'
                    : 'border-white/10 bg-black/20 hover:border-white/25'
                }`}
              >
                <div
                  className={`absolute inset-y-0 start-0 transition-all duration-300 ${
                    mine ? 'bg-[#2EE6A6]/20' : 'bg-[#7A00FF]/20'
                  }`}
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between gap-2">
                  <span className="truncate">{opt}</span>
                  <span className="font-tabular shrink-0">{pct}%</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
