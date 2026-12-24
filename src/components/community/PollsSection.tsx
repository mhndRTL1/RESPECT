import React, { useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Lock,
  Pin,
  PinOff,
  Plus,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { uploadCommunityMedia } from '../../lib/communityMediaUpload';
import { CommunityPoll } from '../../types/community';

interface PollsSectionProps {
  onOpenAuth: () => void;
  onSelectMember: (uid: string) => void;
}

export const PollsSection: React.FC<PollsSectionProps> = ({ onOpenAuth, onSelectMember }) => {
  const { firebaseUser, isVerified, isAdmin, isModerator, isBanned, isMuted, hasPermission } =
    useAuth();
  const {
    settings,
    polls,
    pollsLoading,
    votedPollOptions,
    createPoll,
    votePoll,
    togglePinPoll,
    togglePollStatus,
    deletePoll,
  } = useCommunity();

  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [pinOnCreate, setPinOnCreate] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [hideResultsUntilVoted, setHideResultsUntilVoted] = useState(false);
  const [durationHours, setDurationHours] = useState<number>(168);
  const [creating, setCreating] = useState(false);

  const [multiDrafts, setMultiDrafts] = useState<Record<string, number[]>>({});
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const canPin = hasPermission('pinMessages');
  const canDeleteOrHide = hasPermission('deleteOrHideContent');
  const canCreatePoll =
    settings.allowMemberDiscussions ||
    isAdmin ||
    hasPermission('publishAnnouncements') ||
    hasPermission('manageNewsAndStreams');

  const getOptionCount = (poll: CommunityPoll, idx: number): number => {
    switch (idx) {
      case 0:
        return poll.c0 || 0;
      case 1:
        return poll.c1 || 0;
      case 2:
        return poll.c2 || 0;
      case 3:
        return poll.c3 || 0;
      case 4:
        return poll.c4 || 0;
      case 5:
        return poll.c5 || 0;
      default:
        return 0;
    }
  };

  const handleAddOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingCover(true);
    setErrorMsg('');
    try {
      const up = await uploadCommunityMedia(file, firebaseUser.uid, 'uploads');
      if (up.mediaType === 'image') setCoverUrl(up.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رفع صورة التصويت.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCreating(true);
    try {
      await createPoll({
        question,
        options,
        isPinned: pinOnCreate,
        coverUrl,
        allowMultiple,
        hideResultsUntilVoted,
        durationHours,
      });
      setQuestion('');
      setOptions(['', '']);
      setCoverUrl('');
      setAllowMultiple(false);
      setHideResultsUntilVoted(false);
      setDurationHours(168);
      setPinOnCreate(false);
      setShowCreate(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء التصويت.');
    } finally {
      setCreating(false);
    }
  };

  const handleVoteSingle = async (pollId: string, optionIndex: number) => {
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    setErrorMsg('');
    setVotingPollId(pollId);
    try {
      await votePoll(pollId, optionIndex);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل صوتك.');
    } finally {
      setVotingPollId(null);
    }
  };

  const handleVoteMultiSubmit = async (pollId: string) => {
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    const chosen = multiDrafts[pollId] || [];
    if (chosen.length === 0) return;
    setErrorMsg('');
    setVotingPollId(pollId);
    try {
      await votePoll(pollId, chosen);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل اختياراتك.');
    } finally {
      setVotingPollId(null);
    }
  };

  const handleSafeModAction = async (fn: () => Promise<void>, fallback: string) => {
    setErrorMsg('');
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallback);
    }
  };

  const formatDate = (poll: CommunityPoll) => {
    if (!poll.createdAt?.toDate) return 'الآن';
    return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(poll.createdAt.toDate());
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#19181F] border border-white/10 p-4">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#F5F4F9] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#9730FF] shrink-0" />
            <span>تصويتات مجتمع ريسبكت</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            صوّت على قرارات المجتمع واستطلاعات البثوث — يدعم الاختيار الفردي والمتعدد مع غلاف اختياري.
          </p>
        </div>

        {canCreatePoll && !isBanned && !isMuted && (
          <button
            type="button"
            onClick={() => {
              if (!isVerified) {
                onOpenAuth();
                return;
              }
              setShowCreate((v) => !v);
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showCreate ? 'إغلاق' : 'تصويت جديد'}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-[#19181F] border border-[#9730FF]/40 p-4 sm:p-5 space-y-3.5"
        >
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-300">سؤال التصويت</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="مثال: وش اللعبة اللي ودكم نبثها اليوم على KICK؟"
              className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white placeholder:text-zinc-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0];
                if (!dropped) return;
                const synthetic = {
                  target: { files: [dropped], value: '' },
                } as unknown as React.ChangeEvent<HTMLInputElement>;
                void handleCoverUpload(synthetic);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-[#08080B] border border-dashed border-[#9730FF]/45 hover:border-[#9730FF] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#C084FC]" />
              <span>
                {uploadingCover
                  ? 'جاري الرفع...'
                  : coverUrl
                    ? 'تغيير صورة الغلاف (أو اسحب وأفلت)'
                    : 'اختر صورة غلاف أو اسحبها هنا (اختياري)'}
              </span>
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleCoverUpload} />
            </label>
            {coverUrl && (
              <button
                type="button"
                onClick={() => setCoverUrl('')}
                className="text-xs text-rose-400 hover:underline cursor-pointer"
              >
                إزالة الغلاف
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-300 bg-[#08080B] border border-white/10 rounded-xl px-2.5 py-1.5">
              <Clock className="w-3.5 h-3.5 text-[#50A6FF]" />
              <select
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="bg-transparent text-white focus:outline-none"
              >
                <option value={24} className="bg-[#19181F]">24 ساعة</option>
                <option value={72} className="bg-[#19181F]">3 أيام</option>
                <option value={168} className="bg-[#19181F]">أسبوع</option>
                <option value={720} className="bg-[#19181F]">شهر</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>الخيارات (2 إلى 6)</span>
              {options.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="text-[#9730FF] hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة خيار</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`الخيار ${idx + 1}`}
                    className="flex-1 min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white placeholder:text-zinc-600"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOption(idx)}
                      aria-label="حذف الخيار"
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-[#08080B] border border-white/10 text-zinc-400 hover:text-red-400 inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowMultiple}
                onChange={(e) => setAllowMultiple(e.target.checked)}
                className="accent-[#9730FF] w-4 h-4"
              />
              <span>السماح باختيار أكثر من إجابة</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hideResultsUntilVoted}
                onChange={(e) => setHideResultsUntilVoted(e.target.checked)}
                className="accent-[#9730FF] w-4 h-4"
              />
              <span>إخفاء النتائج حتى التصويت</span>
            </label>
            {canPin && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinOnCreate}
                  onChange={(e) => setPinOnCreate(e.target.checked)}
                  className="accent-[#9730FF] w-4 h-4"
                />
                <span>تثبيت التصويت في الأعلى</span>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[42px] px-4 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={creating || uploadingCover}
              className="min-h-[42px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-50 text-xs sm:text-sm font-semibold text-white cursor-pointer"
            >
              {creating ? 'جاري النشر...' : 'نشر التصويت'}
            </button>
          </div>
        </form>
      )}

      {pollsLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-[#19181F] animate-pulse" />
          ))}
        </div>
      ) : polls.length === 0 ? (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-10 text-center space-y-2">
          <BarChart3 className="w-8 h-8 text-[#9730FF]/70 mx-auto" />
          <p className="text-sm font-semibold text-[#F5F4F9]">لا توجد تصويتات منشورة بعد</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {polls.map((poll) => {
            const myChoices = votedPollOptions[poll.id] || [];
            const hasVoted = myChoices.length > 0;
            const isOwner = firebaseUser?.uid === poll.authorId;
            const canToggleStatus = isOwner || canDeleteOrHide || isAdmin;
            const expired = Boolean(poll.closesAt?.toMillis && poll.closesAt.toMillis() < Date.now());
            const isClosed = poll.status === 'closed' || expired;
            const showResults = poll.hideResultsUntilVoted ? hasVoted || isClosed : true;
            const draftedMulti = multiDrafts[poll.id] || [];

            return (
              <article
                key={poll.id}
                className={`rounded-2xl bg-[#19181F] border p-4 sm:p-5 space-y-3.5 ${
                  poll.isPinned ? 'border-[#9730FF]/50' : 'border-white/10'
                }`}
              >
                {poll.coverUrl && (
                  <img
                    src={poll.coverUrl}
                    alt=""
                    className="w-full max-h-48 object-cover rounded-xl border border-white/10"
                  />
                )}

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                      <button
                        type="button"
                        onClick={() => onSelectMember(poll.authorId)}
                        className="font-bold text-[#F5F4F9] hover:text-[#9730FF] transition-colors cursor-pointer"
                      >
                        {poll.authorName}
                      </button>
                      {poll.authorRole !== 'member' && (
                        <span className="text-[#9730FF] font-semibold">
                          · {poll.authorRole === 'admin' ? 'الإدارة' : 'مشرف'}
                        </span>
                      )}
                      <span>·</span>
                      <span className="font-mono-num">{formatDate(poll)}</span>
                      {poll.allowMultiple && (
                        <span className="text-[#50A6FF] font-semibold">· اختيار متعدد</span>
                      )}
                      {poll.isPinned && (
                        <span className="inline-flex items-center gap-1 text-[#9730FF] font-semibold">
                          · <Pin className="w-3 h-3" /> مثبّت
                        </span>
                      )}
                      {isClosed && (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                          · <Lock className="w-3 h-3" /> مغلق
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9] leading-snug break-words">
                      {poll.question}
                    </h3>
                  </div>

                  {(canPin || canToggleStatus || isOwner || canDeleteOrHide) && (
                    <div className="flex items-center gap-1 shrink-0">
                      {canPin && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSafeModAction(
                              () => togglePinPoll(poll.id, poll.isPinned),
                              'تعذر تغيير التثبيت.'
                            )
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-[#9730FF] hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                        >
                          {poll.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {canToggleStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSafeModAction(
                              () => togglePollStatus(poll.id, poll.status),
                              'تعذر تغيير حالة التصويت.'
                            )
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                        >
                          {poll.status === 'open' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {(isOwner || canDeleteOrHide) && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSafeModAction(() => deletePoll(poll.id), 'تعذر حذف التصويت.')
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-red-400 hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {poll.optionLabels.map((label, idx) => {
                    const count = getOptionCount(poll, idx);
                    const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
                    const isSelected = myChoices.includes(idx) || draftedMulti.includes(idx);
                    const disabled = isClosed || hasVoted || votingPollId === poll.id;

                    const onOptClick = () => {
                      if (disabled) return;
                      if (poll.allowMultiple) {
                        setMultiDrafts((prev) => {
                          const cur = prev[poll.id] || [];
                          const next = cur.includes(idx)
                            ? cur.filter((x) => x !== idx)
                            : [...cur, idx];
                          return { ...prev, [poll.id]: next };
                        });
                      } else {
                        void handleVoteSingle(poll.id, idx);
                      }
                    };

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={disabled}
                        onClick={onOptClick}
                        className={`relative w-full min-h-[46px] rounded-xl border text-right overflow-hidden transition-all duration-150 active:scale-[0.98] ${
                          isSelected
                            ? 'border-[#9730FF] bg-[#08080B]'
                            : !isClosed && !hasVoted
                            ? 'border-white/10 bg-[#08080B] hover:border-[#9730FF]/60 cursor-pointer'
                            : 'border-white/10 bg-[#08080B]'
                        }`}
                      >
                        {showResults && (
                          <div
                            className={`absolute inset-y-0 right-0 transition-all duration-300 ${
                              isSelected ? 'bg-[#9730FF]/30' : 'bg-white/[0.06]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        )}
                        <div className="relative z-10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                          <span className="flex items-center gap-2 font-semibold text-[#F5F4F9] min-w-0">
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 text-[#9730FF] shrink-0" />
                            )}
                            <span className="break-words">{label}</span>
                          </span>
                          {showResults && (
                            <span className="font-mono-num text-xs font-bold text-zinc-300 shrink-0">
                              {pct}% ({count})
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {poll.allowMultiple && !hasVoted && !isClosed && (
                    <button
                      type="button"
                      disabled={draftedMulti.length === 0 || votingPollId === poll.id}
                      onClick={() => void handleVoteMultiSubmit(poll.id)}
                      className="w-full py-2.5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-40 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      تأكيد اختياراتي ({draftedMulti.length})
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                  <span className="font-mono-num">إجمالي الأصوات: {poll.totalVotes}</span>
                  <span>
                    {hasVoted
                      ? 'تم تسجيل صوتك'
                      : isClosed
                      ? 'التصويت مغلق'
                      : poll.hideResultsUntilVoted
                      ? 'النتائج مخفية حتى تصوّت'
                      : 'اضغط على أي خيار للتصويت'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
