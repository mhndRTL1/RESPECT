import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { uploadCommunityMedia } from '../../lib/communityMediaUpload';
import { CommunityQuestion, QuestionCategory, QuestionReply } from '../../types/community';

interface QASectionProps {
  onOpenAuth: () => void;
  onSelectMember: (uid: string) => void;
  deepLinkQuestionId?: string | null;
}

const QUESTION_CATEGORIES: QuestionCategory[] = ['عام', 'Respect', 'تقنية', 'اقتراحات'];

export const QASection: React.FC<QASectionProps> = ({
  onOpenAuth,
  onSelectMember,
  deepLinkQuestionId,
}) => {
  const { firebaseUser, isVerified, isAdmin, isModerator, isBanned, isMuted, hasPermission } =
    useAuth();
  const {
    settings,
    questions,
    questionsLoading,
    createQuestion,
    fetchQuestionReplies,
    addQuestionReply,
    markQuestionAcceptedReply,
    setOfficialReply,
    deleteQuestionReply,
    togglePinQuestion,
    toggleQuestionClosed,
    deleteQuestion,
  } = useCommunity();

  const [showAsk, setShowAsk] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [askCategory, setAskCategory] = useState<QuestionCategory>('عام');
  const [pinOnCreate, setPinOnCreate] = useState(false);
  const [creating, setCreating] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<'all' | QuestionCategory>('all');
  const [sortBy, setSortBy] = useState<'latest' | 'mostReplies' | 'unanswered'>('latest');

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    deepLinkQuestionId ? { [deepLinkQuestionId]: true } : {}
  );
  const [repliesMap, setRepliesMap] = useState<Record<string, QuestionReply[]>>({});
  const [loadingRepliesId, setLoadingRepliesId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyMedia, setReplyMedia] = useState<Record<string, string>>({});
  const [uploadingReplyMediaId, setUploadingReplyMediaId] = useState<string | null>(null);
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [officialDrafts, setOfficialDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!deepLinkQuestionId) return;
    let active = true;
    setExpandedIds((prev) => ({ ...prev, [deepLinkQuestionId]: true }));
    setLoadingRepliesId(deepLinkQuestionId);
    fetchQuestionReplies(deepLinkQuestionId)
      .then((list) => {
        if (active) setRepliesMap((prev) => ({ ...prev, [deepLinkQuestionId]: list }));
      })
      .catch(() => {
        // Ignore deep-link prefetch failure
      })
      .finally(() => {
        if (active) setLoadingRepliesId(null);
      });
    return () => {
      active = false;
    };
  }, [deepLinkQuestionId, fetchQuestionReplies]);

  const canPin = hasPermission('pinMessages');
  const canModerate = hasPermission('deleteOrHideContent');
  const canAsk =
    settings.allowMemberDiscussions || isAdmin || hasPermission('publishAnnouncements');

  const visibleQuestions = useMemo(() => {
    const base = questions.filter((q) => {
      if (categoryFilter !== 'all' && (q.category || 'عام') !== categoryFilter) return false;
      if (sortBy === 'unanswered' && (q.repliesCount || 0) > 0) return false;
      return true;
    });
    if (sortBy === 'mostReplies') {
      return [...base].sort((a, b) => (b.repliesCount || 0) - (a.repliesCount || 0));
    }
    return base;
  }, [questions, categoryFilter, sortBy]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCreating(true);
    try {
      await createQuestion({ title, body, category: askCategory, isPinned: pinOnCreate });
      setTitle('');
      setBody('');
      setAskCategory('عام');
      setPinOnCreate(false);
      setShowAsk(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر نشر السؤال.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleReplies = async (questionId: string) => {
    const currentlyOpen = Boolean(expandedIds[questionId]);
    if (currentlyOpen) {
      setExpandedIds((prev) => ({ ...prev, [questionId]: false }));
      return;
    }
    setExpandedIds((prev) => ({ ...prev, [questionId]: true }));
    setLoadingRepliesId(questionId);
    setErrorMsg('');
    try {
      const list = await fetchQuestionReplies(questionId);
      setRepliesMap((prev) => ({ ...prev, [questionId]: list }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل الردود.');
    } finally {
      setLoadingRepliesId(null);
    }
  };

  const handleUploadReplyImage = async (
    questionId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingReplyMediaId(questionId);
    try {
      const up = await uploadCommunityMedia(file, firebaseUser.uid, 'uploads');
      if (up.mediaType === 'image') {
        setReplyMedia((prev) => ({ ...prev, [questionId]: up.url }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رفع صورة الرد.');
    } finally {
      setUploadingReplyMediaId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent, questionId: string) => {
    e.preventDefault();
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    const text = (replyDrafts[questionId] || '').trim();
    const mediaUrl = replyMedia[questionId] || '';
    if (!text && !mediaUrl) return;

    setSendingReplyId(questionId);
    setErrorMsg('');
    try {
      const created = await addQuestionReply(questionId, text, mediaUrl);
      setReplyDrafts((prev) => ({ ...prev, [questionId]: '' }));
      setReplyMedia((prev) => ({ ...prev, [questionId]: '' }));
      setRepliesMap((prev) => ({
        ...prev,
        [questionId]: [...(prev[questionId] || []), created],
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال الرد.');
    } finally {
      setSendingReplyId(null);
    }
  };

  const handleDeleteReply = async (questionId: string, replyId: string) => {
    setErrorMsg('');
    try {
      await deleteQuestionReply(questionId, replyId);
      setRepliesMap((prev) => ({
        ...prev,
        [questionId]: (prev[questionId] || []).filter((r) => r.id !== replyId),
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف الرد.');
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

  const formatDate = (item: CommunityQuestion | QuestionReply) => {
    if (!item.createdAt?.toDate) return 'الآن';
    return new Intl.DateTimeFormat('ar-SA', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(item.createdAt.toDate());
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#19181F] border border-white/10 p-4">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#F5F4F9] flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#9730FF] shrink-0" />
            <span>سؤال وجواب المجتمع</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            اطرح سؤالك ليشارك الأعضاء والإدارة الإجابة أسفله مع تحديد أفضل إجابة.
          </p>
        </div>

        {canAsk && !isBanned && !isMuted && (
          <button
            type="button"
            onClick={() => {
              if (!isVerified) {
                onOpenAuth();
                return;
              }
              setShowAsk((v) => !v);
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            {showAsk ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showAsk ? 'إغلاق' : 'اكتب سؤالاً'}</span>
          </button>
        )}
      </div>

      {/* Categories (#44) + Sort (#46) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-[#9730FF] border-[#9730FF] text-white'
                : 'bg-[#19181F] border-white/10 text-zinc-300'
            }`}
          >
            الكل
          </button>
          {QUESTION_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#9730FF] border-[#9730FF] text-white'
                  : 'bg-[#19181F] border-white/10 text-zinc-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'latest' | 'mostReplies' | 'unanswered')}
          className="rounded-xl bg-[#19181F] border border-white/10 px-3 py-1.5 text-xs text-white focus:outline-none"
        >
          <option value="latest">الأحدث</option>
          <option value="mostReplies">الأكثر ردوداً</option>
          <option value="unanswered">بدون ردود</option>
        </select>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {showAsk && (
        <form
          onSubmit={handleAsk}
          className="rounded-2xl bg-[#19181F] border border-[#9730FF]/40 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap gap-1.5">
            {QUESTION_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAskCategory(cat)}
                className={`px-3 py-1 rounded-xl text-xs font-bold ${
                  askCategory === cat ? 'bg-[#9730FF] text-white' : 'bg-[#08080B] text-zinc-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <input
            type="text"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="اكتب سؤالك هنا بوضوح..."
            className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white placeholder:text-zinc-600"
          />
          <textarea
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="تفاصيل إضافية (اختياري)..."
            className="w-full rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3.5 text-sm text-white placeholder:text-zinc-600"
          />
          {canPin && (
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinOnCreate}
                onChange={(e) => setPinOnCreate(e.target.checked)}
                className="accent-[#9730FF] w-4 h-4"
              />
              <span>تثبيت السؤال في الأعلى</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAsk(false)}
              className="min-h-[42px] px-4 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[42px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-50 text-xs sm:text-sm font-semibold text-white cursor-pointer"
            >
              {creating ? 'جاري النشر...' : 'نشر السؤال'}
            </button>
          </div>
        </form>
      )}

      {questionsLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-[#19181F] animate-pulse" />
          ))}
        </div>
      ) : visibleQuestions.length === 0 ? (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-10 text-center space-y-2">
          <HelpCircle className="w-8 h-8 text-[#9730FF]/70 mx-auto" />
          <p className="text-sm font-semibold text-[#F5F4F9]">لا توجد أسئلة مطابقة حالياً</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleQuestions.map((q) => {
            const isExpanded = Boolean(expandedIds[q.id]);
            const replies = repliesMap[q.id] || [];
            const displayedCount = Math.max(q.repliesCount || 0, replies.length);
            const isOwner = firebaseUser?.uid === q.authorId;
            const canToggleClosed = isOwner || canModerate || isAdmin;

            return (
              <article
                key={q.id}
                className={`rounded-2xl bg-[#19181F] border p-4 sm:p-5 space-y-3 ${
                  q.isPinned ? 'border-[#9730FF]/50' : 'border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectMember(q.authorId)}
                    className="flex items-center gap-2.5 text-right min-w-0 cursor-pointer group"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#08080B] border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                      {q.authorAvatar ? (
                        <img
                          src={q.authorAvatar}
                          alt={q.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-4 h-4 text-[#9730FF]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-bold text-[#F5F4F9] group-hover:text-[#9730FF] transition-colors truncate">
                          {q.authorName}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-[#C084FC]">
                          {q.category || 'عام'}
                        </span>
                        {q.authorRole !== 'member' && (
                          <span className="text-[#9730FF] font-semibold">
                            · {q.authorRole === 'admin' ? 'الإدارة' : 'مشرف'}
                          </span>
                        )}
                        {q.isPinned && (
                          <span className="inline-flex items-center gap-1 text-[#9730FF] font-semibold">
                            · <Pin className="w-3 h-3" /> مثبّت
                          </span>
                        )}
                        {q.isClosed && (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                            · <Lock className="w-3 h-3" /> مغلق
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono-num">{formatDate(q)}</div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/?view=group&q=${encodeURIComponent(q.id)}`;
                        void navigator.clipboard?.writeText(url);
                        setCopiedId(q.id);
                        setTimeout(() => setCopiedId(null), 1500);
                      }}
                      title="نسخ رابط السؤال"
                      className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    {copiedId === q.id && (
                      <span className="text-[10px] text-emerald-400">نُسخ</span>
                    )}

                    {canPin && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSafeModAction(
                            () => togglePinQuestion(q.id, q.isPinned),
                            'تعذر تغيير التثبيت.'
                          )
                        }
                        className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-[#9730FF] hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                      >
                        {q.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {canToggleClosed && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSafeModAction(
                            () => toggleQuestionClosed(q.id, q.isClosed),
                            'تعذر تغيير حالة الردود.'
                          )
                        }
                        className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                      >
                        {q.isClosed ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {(isOwner || canModerate) && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSafeModAction(() => deleteQuestion(q.id), 'تعذر حذف السؤال.')
                        }
                        className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-red-400 hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9] leading-snug break-words">
                    {q.title}
                  </h3>
                  {q.body && (
                    <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                      {q.body}
                    </p>
                  )}
                </div>

                {q.officialReply && (
                  <div className="rounded-xl bg-[#9730FF]/12 border border-[#9730FF]/45 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#C084FC]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>رد رسمي مثبت · {q.officialReply.authorName}</span>
                    </div>
                    <p className="text-xs text-white whitespace-pre-wrap">{q.officialReply.text}</p>
                  </div>
                )}

                <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleToggleReplies(q.id)}
                    className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      isExpanded
                        ? 'bg-[#9730FF]/18 border-[#9730FF]/50 text-[#9730FF]'
                        : 'bg-[#08080B] hover:bg-white/5 border-white/10 text-zinc-200'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4 text-[#9730FF]" />
                    <span>{isExpanded ? 'إخفاء الردود' : `الردود (${displayedCount})`}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {!isExpanded && !q.isClosed && (
                    <button
                      type="button"
                      onClick={() => handleToggleReplies(q.id)}
                      className="text-xs font-semibold text-[#9730FF] hover:underline cursor-pointer"
                    >
                      أضف رداً
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="rounded-xl bg-[#08080B]/70 border border-white/10 p-3 sm:p-4 space-y-3">
                    {canPin && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const txt = (officialDrafts[q.id] || '').trim();
                          if (!txt) return;
                          void handleSafeModAction(async () => {
                            await setOfficialReply('questions', q.id, txt);
                            setOfficialDrafts((p) => ({ ...p, [q.id]: '' }));
                          }, 'تعذر حفظ الرد الرسمي.');
                        }}
                        className="flex gap-2 pb-2 border-b border-white/10"
                      >
                        <input
                          type="text"
                          value={officialDrafts[q.id] || ''}
                          onChange={(e) =>
                            setOfficialDrafts((p) => ({ ...p, [q.id]: e.target.value }))
                          }
                          placeholder="تثبيت رد رسمي من الإدارة على هذا السؤال..."
                          className="flex-1 rounded-xl bg-[#19181F] border border-[#9730FF]/35 px-3 py-1.5 text-xs text-white"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-xl bg-[#9730FF] text-xs font-bold text-white"
                        >
                          رد رسمي
                        </button>
                      </form>
                    )}

                    {loadingRepliesId === q.id ? (
                      <div className="py-4 text-center text-xs text-zinc-400 inline-flex items-center justify-center gap-2 w-full">
                        <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                        <span>جاري تحميل الردود...</span>
                      </div>
                    ) : replies.length === 0 ? (
                      <p className="text-xs text-zinc-500 text-center py-2">
                        لا توجد ردود حتى الآن — شارك أول إجابة!
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-96 overflow-y-auto">
                        {replies.map((rep) => {
                          const canDelReply = firebaseUser?.uid === rep.authorId || canModerate;
                          const isAccepted = q.acceptedReplyId === rep.id;
                          return (
                            <div
                              key={rep.id}
                              className={`rounded-xl border p-3 space-y-1.5 ${
                                isAccepted
                                  ? 'bg-emerald-500/10 border-emerald-500/45'
                                  : 'bg-[#19181F] border-white/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onSelectMember(rep.authorId)}
                                  className="flex flex-wrap items-center gap-2 text-xs text-right cursor-pointer min-w-0"
                                >
                                  <span className="font-bold text-[#F5F4F9] hover:text-[#9730FF] truncate">
                                    {rep.authorName}
                                  </span>
                                  {rep.authorRole !== 'member' && (
                                    <span className="text-[#9730FF] font-semibold shrink-0">
                                      {rep.authorRole === 'admin' ? 'الإدارة' : 'مشرف'}
                                    </span>
                                  )}
                                  {isAccepted && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-lg">
                                      <CheckCircle2 className="w-3 h-3" />
                                      أفضل إجابة
                                    </span>
                                  )}
                                  <span className="text-[11px] text-zinc-500 font-mono-num shrink-0">
                                    {formatDate(rep)}
                                  </span>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  {(isOwner || canModerate) && !isAccepted && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSafeModAction(
                                          () => markQuestionAcceptedReply(q.id, rep.id),
                                          'تعذر تحديد أفضل إجابة.'
                                        )
                                      }
                                      title="تحديد كأفضل إجابة"
                                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-emerald-500/20 text-[10px] text-emerald-300 cursor-pointer"
                                    >
                                      أفضل إجابة
                                    </button>
                                  )}
                                  {canDelReply && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteReply(q.id, rep.id)}
                                      className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                                {rep.body}
                              </p>
                              {rep.mediaUrl && (
                                <img
                                  src={rep.mediaUrl}
                                  alt=""
                                  className="max-h-44 rounded-xl border border-white/10"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {q.isClosed ? (
                      <p className="text-xs text-amber-400 text-center py-1">
                        تم إغلاق الردود على هذا السؤال.
                      </p>
                    ) : !isVerified ? (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="w-full min-h-[42px] rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white cursor-pointer"
                      >
                        سجّل الدخول وأكّد بريدك للرد على السؤال
                      </button>
                    ) : isBanned || isMuted ? (
                      <p className="text-xs text-red-400 text-center">
                        حسابك مقيد أو مكتوم عن الرد حالياً.
                      </p>
                    ) : (
                      <form onSubmit={(e) => handleSendReply(e, q.id)} className="space-y-2">
                        {replyMedia[q.id] && (
                          <div className="relative inline-block">
                            <img
                              src={replyMedia[q.id]}
                              alt=""
                              className="max-h-32 rounded-xl border border-white/10"
                            />
                            <button
                              type="button"
                              onClick={() => setReplyMedia((p) => ({ ...p, [q.id]: '' }))}
                              className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <div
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
                            void handleUploadReplyImage(q.id, synthetic);
                          }}
                          className="flex items-center gap-2"
                        >
                          <label
                            title="اختر صورة أو اسحبها وأفلتها هنا"
                            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#19181F] border border-white/10 hover:border-[#9730FF]/50 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
                          >
                            {uploadingReplyMediaId === q.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              hidden
                              onChange={(e) => handleUploadReplyImage(q.id, e)}
                            />
                          </label>
                          <input
                            type="text"
                            maxLength={1200}
                            value={replyDrafts[q.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            onPaste={(e) => {
                              const items = e.clipboardData?.items;
                              if (!items) return;
                              for (let i = 0; i < items.length; i += 1) {
                                if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
                                  const file = items[i].getAsFile();
                                  if (file) {
                                    e.preventDefault();
                                    const synthetic = {
                                      target: { files: [file], value: '' },
                                    } as unknown as React.ChangeEvent<HTMLInputElement>;
                                    void handleUploadReplyImage(q.id, synthetic);
                                    break;
                                  }
                                }
                              }
                            }}
                            placeholder="اكتب ردك أو اسحب صورة وأفلتها هنا..."
                            className="flex-1 min-h-[42px] rounded-xl bg-[#19181F] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-xs sm:text-sm text-white placeholder:text-zinc-500"
                          />
                          <button
                            type="submit"
                            disabled={
                              sendingReplyId === q.id ||
                              (!(replyDrafts[q.id] || '').trim() && !replyMedia[q.id])
                            }
                            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-40 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                          >
                            {sendingReplyId === q.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
