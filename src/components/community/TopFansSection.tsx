import React, { useEffect, useState } from 'react';
import { Award, Clock, Crown, RefreshCw, ShieldAlert, Trophy, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';

interface TopFansSectionProps {
  onSelectMember: (uid: string) => void;
}

type LeaderboardRange = 'all' | 'weekly' | 'monthly';

export const TopFansSection: React.FC<TopFansSectionProps> = ({ onSelectMember }) => {
  const { isAdmin } = useAuth();
  const { topFansBoard, topFansLoading, refreshTopFans } = useCommunity();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [range, setRange] = useState<LeaderboardRange>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const nextRefreshMs = topFansBoard?.nextRefreshAt?.toMillis?.() ?? 0;
  const remainingSec = Math.max(0, Math.floor((nextRefreshMs - nowMs) / 1000));
  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  const countdownText = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const updatedLabel = topFansBoard?.updatedAt?.toDate
    ? new Intl.DateTimeFormat('ar-SA', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      }).format(topFansBoard.updatedAt.toDate())
    : 'بانتظار التحديث الأول';

  const handleForceRefresh = async () => {
    setErrorMsg('');
    setRefreshing(true);
    try {
      await refreshTopFans(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث لوحة المتصدرين.');
    } finally {
      setRefreshing(false);
    }
  };

  const entries =
    range === 'weekly'
      ? topFansBoard?.weeklyEntries || topFansBoard?.entries || []
      : range === 'monthly'
      ? topFansBoard?.monthlyEntries || topFansBoard?.entries || []
      : topFansBoard?.entries || [];

  const monthlyList = topFansBoard?.monthlyEntries || topFansBoard?.entries || [];
  const seasonChampion = monthlyList[0];
  const currentSeasonLabel = new Intl.DateTimeFormat('ar-SA', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(nowMs));

  const podiumEntries = entries.length >= 3 ? entries.slice(0, 3) : [];
  const listEntries = entries.length >= 3 ? entries.slice(3) : entries;
  const listStartRank = entries.length >= 3 ? 4 : 1;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#121118] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#F5F4F9] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#9730FF] shrink-0" />
              <span>لوحة المتصدرين (Top Fans)</span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              ترتيب أكثر الأعضاء تفاعلاً ومشاركة في القروب والمنشورات — يتجدد تلقائياً كل ساعتين.
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={refreshing}
              onClick={handleForceRefresh}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-transform duration-150 active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'جاري التحديث...' : 'تحديث فوري'}</span>
            </button>
          )}
        </div>

        {/* Timeframe tabs (#35) */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'الترتيب العام (كل ساعتين)'],
              ['weekly', 'متصدرو الأسبوع'],
              ['monthly', 'متصدرو الشهر'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRange(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition duration-150 active:scale-95 cursor-pointer ${
                range === id
                  ? 'bg-[#9730FF] border-[#9730FF] text-white'
                  : 'bg-[#08080B] border-white/10 text-zinc-300 hover:border-white/25'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#08080B] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="text-zinc-400">آخر تحديث:</span>
            <span className="font-mono-num text-[#F5F4F9] font-semibold">{updatedLabel}</span>
          </div>
          <div className="rounded-xl bg-[#08080B] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="text-zinc-400 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#9730FF]" />
              <span>التحديث القادم خلال:</span>
            </span>
            <span className="font-mono-num text-[#9730FF] font-bold" dir="ltr">
              {nextRefreshMs > nowMs ? countdownText : 'جاهز للتحديث'}
            </span>
          </div>
        </div>
      </div>

      {/* Seasonal Mastery Monthly Spotlight (#8) */}
      {seasonChampion && (
        <div className="rounded-2xl bg-[#121118] border border-[#9730FF]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#9730FF]/15 border border-[#9730FF]/40 flex items-center justify-center shrink-0 text-[#9730FF]">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#9730FF] flex items-center gap-1.5">
                <span>موسم التميز الشهري</span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-300">{currentSeasonLabel}</span>
              </div>
              <p className="text-xs text-zinc-400 truncate mt-0.5">
                يتصدر الموسم حالياً{' '}
                <button
                  type="button"
                  onClick={() => onSelectMember(seasonChampion.uid)}
                  className="font-bold text-white hover:text-[#9730FF] transition-colors cursor-pointer"
                >
                  {seasonChampion.displayName}
                </button>{' '}
                بإجمالي {seasonChampion.score} نقطة تفاعل
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {monthlyList.slice(0, 3).map((m, idx) => (
              <button
                key={m.uid}
                type="button"
                onClick={() => onSelectMember(m.uid)}
                title={`#${idx + 1} ${m.displayName}`}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                  idx === 0
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                    : idx === 1
                    ? 'bg-zinc-300/10 border-zinc-400/35 text-zinc-200'
                    : 'bg-orange-500/15 border-orange-400/40 text-orange-300'
                }`}
              >
                #{idx + 1} {m.displayName.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Member of the Week Highlight (#37) */}
      {topFansBoard?.memberOfWeekName && topFansBoard.memberOfWeekUid && (
        <button
          type="button"
          onClick={() => onSelectMember(topFansBoard.memberOfWeekUid!)}
          className="w-full rounded-2xl bg-[#121118] border border-amber-400/35 p-4 flex items-center justify-between gap-3 text-right hover:border-amber-300 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-400/50 overflow-hidden flex items-center justify-center shrink-0">
              {topFansBoard.memberOfWeekAvatar ? (
                <img
                  src={topFansBoard.memberOfWeekAvatar}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Crown className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-amber-300 inline-flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" /> عضو الأسبوع المميّز
              </p>
              <p className="text-sm font-extrabold text-white truncate">
                {topFansBoard.memberOfWeekName}
              </p>
            </div>
          </div>
          {typeof topFansBoard.memberOfWeekScore === 'number' && (
            <span className="font-mono-num text-sm font-extrabold text-amber-300 shrink-0">
              {topFansBoard.memberOfWeekScore} نقطة
            </span>
          )}
        </button>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {topFansLoading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-[#121118] animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl bg-[#121118] border border-white/10 p-10 text-center space-y-2">
          <Award className="w-8 h-8 text-[#9730FF]/70 mx-auto" />
          <p className="text-sm font-semibold text-[#F5F4F9]">لا توجد نقاط تفاعل مسجلة بعد</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Stylized Gold / Silver / Bronze Top-3 Podium (#11) */}
          {podiumEntries.length === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              {[
                { entry: podiumEntries[1], rank: 2 as const, orderClass: 'sm:order-1' },
                { entry: podiumEntries[0], rank: 1 as const, orderClass: 'sm:order-2' },
                { entry: podiumEntries[2], rank: 3 as const, orderClass: 'sm:order-3' },
              ].map(({ entry, rank, orderClass }) => {
                const isGold = rank === 1;
                const isSilver = rank === 2;
                const borderAccent = isGold
                  ? 'border-amber-400/50 bg-[#14121A] sm:pb-6'
                  : isSilver
                  ? 'border-zinc-300/35 bg-[#121118]'
                  : 'border-orange-400/40 bg-[#121118]';
                const badgeAccent = isGold
                  ? 'bg-amber-400/20 border-amber-400/55 text-amber-300'
                  : isSilver
                  ? 'bg-zinc-300/15 border-zinc-300/40 text-zinc-200'
                  : 'bg-orange-500/15 border-orange-400/45 text-orange-300';
                const rankLabel = isGold ? 'المركز الذهبي #1' : isSilver ? 'المركز الفضي #2' : 'المركز البرونزي #3';

                return (
                  <button
                    key={entry.uid}
                    type="button"
                    onClick={() => onSelectMember(entry.uid)}
                    className={`${orderClass} rounded-2xl border p-4 text-center flex flex-col items-center gap-2.5 transition-all duration-150 hover:border-[#9730FF] active:scale-[0.99] cursor-pointer ${borderAccent}`}
                  >
                    <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-extrabold inline-flex items-center gap-1 ${badgeAccent}`}>
                      {isGold && <Crown className="w-3 h-3" />}
                      <span>{rankLabel}</span>
                    </span>

                    <div
                      className={`w-14 h-14 rounded-full bg-[#08080B] border-2 overflow-hidden flex items-center justify-center ${
                        isGold
                          ? 'border-amber-400/70'
                          : isSilver
                          ? 'border-zinc-300/60'
                          : 'border-orange-400/60'
                      }`}
                    >
                      {entry.avatarUrl ? (
                        <img
                          src={entry.avatarUrl}
                          alt={entry.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 text-[#9730FF]" />
                      )}
                    </div>

                    <div className="min-w-0 w-full">
                      <div className="text-sm font-extrabold text-[#F5F4F9] truncate">
                        {entry.displayName}
                      </div>
                      <div className="font-mono-num text-base font-black text-[#9730FF] mt-0.5">
                        {entry.score} نقطة
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono-num mt-1">
                        {entry.messagesCount} رسالة · {entry.postsCount} منشور
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Ranked #4+ Entries (or all if fewer than 3) */}
          {listEntries.length > 0 && (
            <div className="space-y-2.5">
              {listEntries.map((entry, idx) => {
                const rank = listStartRank + idx;
                const rankStyle =
                  rank === 1
                    ? 'bg-amber-400/20 text-amber-300 border-amber-400/50'
                    : rank === 2
                    ? 'bg-zinc-300/15 text-zinc-200 border-zinc-300/40'
                    : 'bg-[#08080B] text-zinc-400 border-white/10';

                return (
                  <button
                    key={entry.uid}
                    type="button"
                    onClick={() => onSelectMember(entry.uid)}
                    className="w-full rounded-2xl border bg-[#121118] border-white/10 hover:border-white/25 p-3.5 sm:p-4 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl border font-mono-num text-sm font-extrabold flex items-center justify-center shrink-0 ${rankStyle}`}
                      >
                        {rank === 1 ? <Crown className="w-4 h-4" /> : `#${rank}`}
                      </div>

                      <div className="w-10 h-10 rounded-full bg-[#08080B] border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                        {entry.avatarUrl ? (
                          <img
                            src={entry.avatarUrl}
                            alt={entry.displayName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-4 h-4 text-[#9730FF]" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-bold text-[#F5F4F9] truncate">
                          <span className="truncate">{entry.displayName}</span>
                          {entry.role !== 'member' && (
                            <span className="text-[11px] text-[#9730FF] font-semibold shrink-0">
                              ({entry.role === 'admin' ? 'إدارة' : 'مشرف'})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400 mt-0.5 font-mono-num">
                          <span>رسائل: {entry.messagesCount}</span>
                          <span>منشورات: {entry.postsCount}</span>
                          <span>إعجابات: {entry.likesReceived}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="font-mono-num text-base sm:text-lg font-extrabold text-[#9730FF]">
                        {entry.score}
                      </div>
                      <div className="text-[10px] text-zinc-500">نقطة</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
