import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Flag,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  Pin,
  Play,
  Radio,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { uploadCommunityMedia } from '../../lib/communityMediaUpload';
import {
  CATEGORY_LABELS,
  CommunityPost,
  PLATFORM_LABELS,
  PostComment,
  SCHEMA_LIMITS,
  sanitizeSafeHttpUrl,
} from '../../types/community';

const PosterGeneratorModal = lazy(() =>
  import('./PosterGeneratorModal').then((m) => ({ default: m.PosterGeneratorModal }))
);

interface PostDetailModalProps {
  post: CommunityPost | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onSelectMember?: (uid: string) => void;
  onWatchStream?: (slug: string) => void;
}

const BOOKMARK_FOLDERS = ['عام', 'بثوث', 'أخبار', 'مهم'];

export const PostDetailModal: React.FC<PostDetailModalProps> = ({
  post,
  onClose,
  onOpenAuth,
  onSelectMember,
  onWatchStream,
}) => {
  const { firebaseUser, isVerified, isAdmin, isModerator, isBanned, isMuted, hasPermission } =
    useAuth();
  const {
    likedIds,
    bookmarkedIds,
    bookmarkFolders,
    toggleLike,
    toggleBookmark,
    moveBookmarkFolder,
    fetchComments,
    addComment,
    deleteComment,
    setOfficialReply,
    submitReport,
  } = useCommunity();

  const [comments, setComments] = useState<PostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentMediaUrl, setCommentMediaUrl] = useState('');
  const [uploadingCommentMedia, setUploadingCommentMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [officialDraft, setOfficialDraft] = useState('');
  const [savingOfficial, setSavingOfficial] = useState(false);
  const [showOfficialEditor, setShowOfficialEditor] = useState(false);
  const [showPoster, setShowPoster] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState('');

  const postId = post?.id;
  const officialReplyText = post?.officialReply?.text || '';

  useEffect(() => {
    setOfficialDraft(officialReplyText);
  }, [postId, officialReplyText]);

  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    setLoadingComments(true);
    setFeedback('');
    setShowReport(false);
    setShowOfficialEditor(false);
    setCommentMediaUrl('');
    fetchComments(postId)
      .then((list) => {
        if (!cancelled) setComments(list);
      })
      .catch(() => {
        if (!cancelled) setFeedback('تعذر تحميل التعليقات حالياً.');
      })
      .finally(() => {
        if (!cancelled) setLoadingComments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [postId, fetchComments]);

  if (!post) return null;

  const isLiked = likedIds.has(post.id);
  const isSaved = bookmarkedIds.has(post.id);
  const currentFolder = bookmarkFolders[post.id] || 'عام';
  const safeUrl = sanitizeSafeHttpUrl(post.streamUrl);
  const canDeleteComments = hasPermission('deleteOrHideContent');
  const canSetOfficialReply = hasPermission('pinMessages');

  const handleUploadCommentImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingCommentMedia(true);
    setFeedback('');
    try {
      const uploaded = await uploadCommunityMedia(file, firebaseUser.uid, 'uploads');
      if (uploaded.mediaType === 'image') {
        setCommentMediaUrl(uploaded.url);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingCommentMedia(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    if (!commentText.trim() && !commentMediaUrl) return;
    setSubmitting(true);
    setFeedback('');
    try {
      const created = await addComment(post.id, commentText, commentMediaUrl);
      setComments((prev) => [...prev, created]);
      setCommentText('');
      setCommentMediaUrl('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إضافة التعليق.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteComment(post.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر حذف التعليق.');
    }
  };

  const handleSaveOfficialReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSetOfficialReply || !officialDraft.trim()) return;
    setSavingOfficial(true);
    setFeedback('');
    try {
      await setOfficialReply('posts', post.id, officialDraft);
      setShowOfficialEditor(false);
      setFeedback('تم تثبيت الرد الرسمي بنجاح.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر حفظ الرد الرسمي.');
    } finally {
      setSavingOfficial(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    try {
      await submitReport('post', post.id, reportReason);
      setReportReason('');
      setShowReport(false);
      setFeedback('تم إرسال البلاغ للإدارة بنجاح.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إرسال البلاغ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyDeepLink = async () => {
    const link = `${window.location.origin}/?view=feed&post=${encodeURIComponent(post.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore
    }
  };

  const formattedDate = post.createdAt?.toDate
    ? new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(
        post.createdAt.toDate()
      )
    : 'الآن';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-[#19181F] border border-white/10 shadow-2xl max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 sm:p-6 border-b border-white/10 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              {post.isPinned && (
                <>
                  <span className="inline-flex items-center gap-1 text-[#9730FF] font-semibold">
                    <Pin className="w-3.5 h-3.5" />
                    مثبّت
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="text-[#F5F4F9] font-medium">{CATEGORY_LABELS[post.category]}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onSelectMember?.(post.authorId)}
                className="hover:text-[#9730FF] transition-colors cursor-pointer"
              >
                {post.authorName}
              </button>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{formattedDate}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#F5F4F9] leading-snug">
              {post.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          <p className="text-sm sm:text-base text-zinc-200 leading-relaxed whitespace-pre-wrap">
            {post.content}
          </p>

          {safeUrl && (() => {
            let postKickSlug: string | null = null;
            try {
              const u = new URL(safeUrl);
              if (u.hostname.includes('kick.com')) {
                const firstSeg = u.pathname.split('/').filter(Boolean)[0];
                if (firstSeg && /^[a-z0-9_-]{1,64}$/i.test(firstSeg)) {
                  postKickSlug = firstSeg.toLowerCase();
                }
              }
            } catch {
              // Ignore invalid url
            }

            if (postKickSlug && onWatchStream) {
              return (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onWatchStream(postKickSlug!);
                    }}
                    className="flex-1 flex items-center justify-between gap-3 rounded-xl bg-[#9730FF]/18 hover:bg-[#9730FF]/25 border border-[#9730FF]/45 p-4 text-sm text-[#F5F4F9] transition-colors cursor-pointer text-right"
                  >
                    <div className="flex items-center gap-3">
                      <Play className="w-5 h-5 text-[#9730FF] fill-current shrink-0" />
                      <div>
                        <div className="font-semibold">مشاهدة البث داخل التطبيق</div>
                        <div className="text-xs text-[#C084FC]">KICK · {postKickSlug}</div>
                      </div>
                    </div>
                    <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
                  </button>
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="فتح في KICK"
                    className="min-h-[54px] min-w-[48px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-[#50A6FF] flex items-center justify-center shrink-0"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              );
            }

            return (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl bg-[#9730FF]/15 hover:bg-[#9730FF]/20 border border-[#9730FF]/40 p-4 text-sm text-[#F5F4F9] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Radio className="w-5 h-5 text-[#9730FF] shrink-0" />
                  <div>
                    <div className="font-semibold">فتح رابط البث / المحتوى</div>
                    <div className="text-xs text-[#50A6FF]">{PLATFORM_LABELS[post.platform]}</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-zinc-300 shrink-0" />
              </a>
            );
          })()}

          {post.tags.length > 0 && (
            <div className="text-xs text-zinc-400 flex flex-wrap gap-3">
              {post.tags.map((tag) => (
                <span key={tag}>#{tag}</span>
              ))}
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!isVerified) {
                    onOpenAuth();
                    return;
                  }
                  setFeedback('');
                  try {
                    await toggleLike(post.id);
                  } catch (err) {
                    setFeedback(err instanceof Error ? err.message : 'تعذر تحديث الإعجاب.');
                  }
                }}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  isLiked
                    ? 'bg-[#9730FF]/15 border-[#9730FF]/45 text-[#9730FF]'
                    : 'bg-[#08080B] border-white/10 text-zinc-300 hover:bg-white/5'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                <span className="font-mono-num">{post.likesCount}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!isVerified) {
                    onOpenAuth();
                    return;
                  }
                  setFeedback('');
                  try {
                    await toggleBookmark(post.id);
                  } catch (err) {
                    setFeedback(err instanceof Error ? err.message : 'تعذر تحديث المحفوظات.');
                  }
                }}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-[#9730FF]/15 border-[#9730FF]/45 text-[#F5F4F9]'
                    : 'bg-[#08080B] border-white/10 text-zinc-300 hover:bg-white/5'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                <span>{isSaved ? 'محفوظ' : 'حفظ'}</span>
              </button>

              {isSaved && (
                <div className="inline-flex items-center gap-1 rounded-xl bg-[#08080B] border border-white/10 px-2.5 h-[40px] text-xs text-zinc-300">
                  <FolderOpen className="w-3.5 h-3.5 text-[#C084FC]" />
                  <select
                    value={currentFolder}
                    onChange={(e) => {
                      setFeedback('');
                      void moveBookmarkFolder(post.id, e.target.value).catch((err) =>
                        setFeedback(err instanceof Error ? err.message : 'تعذر نقل المحفوظ.')
                      );
                    }}
                    className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
                  >
                    {BOOKMARK_FOLDERS.map((f) => (
                      <option key={f} value={f} className="bg-[#19181F]">
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowPoster(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium bg-[#08080B] border border-white/10 text-zinc-300 hover:text-[#C084FC] cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>ملصق</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyDeepLink()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium bg-[#08080B] border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'تم النسخ' : 'رابط'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => (isVerified ? setShowReport((v) => !v) : onOpenAuth())}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>إبلاغ</span>
            </button>
          </div>

          {feedback && (
            <div className="rounded-xl bg-[#08080B] border border-white/10 px-3.5 py-2.5 text-xs text-zinc-300">
              {feedback}
            </div>
          )}

          {/* Official Pinned Staff Reply (#47) */}
          {post.officialReply && (
            <div className="rounded-2xl bg-[#9730FF]/12 border border-[#9730FF]/45 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#C084FC]">
                <ShieldCheck className="w-4 h-4" />
                <span>الرد الرسمي المثبّت · {post.officialReply.authorName}</span>
              </div>
              <p className="text-xs sm:text-sm text-white leading-relaxed whitespace-pre-wrap">
                {post.officialReply.text}
              </p>
            </div>
          )}

          {canSetOfficialReply && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowOfficialEditor((v) => !v)}
                className="text-xs font-semibold text-[#C084FC] hover:underline cursor-pointer"
              >
                {post.officialReply ? 'تعديل الرد الرسمي المثبت' : '+ تثبيت رد رسمي من الإدارة'}
              </button>
              {showOfficialEditor && (
                <form onSubmit={handleSaveOfficialReply} className="flex gap-2">
                  <input
                    type="text"
                    value={officialDraft}
                    onChange={(e) => setOfficialDraft(e.target.value)}
                    placeholder="اكتب الرد الرسمي المثبت..."
                    className="flex-1 rounded-xl bg-[#08080B] border border-[#9730FF]/40 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingOfficial}
                    className="px-4 py-2 rounded-xl bg-[#9730FF] text-xs font-bold text-white"
                  >
                    {savingOfficial ? '...' : 'تثبيت'}
                  </button>
                </form>
              )}
            </div>
          )}

          {showReport && (
            <form
              onSubmit={handleReport}
              className="rounded-xl bg-[#08080B] border border-white/10 p-4 space-y-3"
            >
              <label className="block text-xs font-medium text-zinc-300">سبب الإبلاغ</label>
              <textarea
                required
                minLength={3}
                maxLength={SCHEMA_LIMITS.REPORT_REASON_MAX}
                rows={2}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="اشرح المخالفة أو السبب باختصار..."
                className="w-full rounded-xl bg-[#19181F] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3 text-sm text-white placeholder:text-zinc-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReport(false)}
                  className="min-h-[38px] px-3.5 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[38px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white cursor-pointer"
                >
                  إرسال البلاغ
                </button>
              </div>
            </form>
          )}

          {/* Comments Section */}
          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F4F9]">
              <MessageSquare className="w-4 h-4 text-[#9730FF]" />
              <span>التعليقات ({comments.length})</span>
            </div>

            {isVerified && !isBanned && !isMuted ? (
              <form onSubmit={handleAddComment} className="space-y-2">
                {commentMediaUrl && (
                  <div className="relative inline-block">
                    <img
                      src={commentMediaUrl}
                      alt=""
                      className="max-h-36 rounded-xl border border-white/15"
                    />
                    <button
                      type="button"
                      onClick={() => setCommentMediaUrl('')}
                      className="absolute top-1 left-1 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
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
                    void handleUploadCommentImage(synthetic);
                  }}
                  className="flex gap-2 rounded-xl border border-dashed border-transparent focus-within:border-[#9730FF]/40"
                >
                  <label
                    title="اختر صورة أو اسحبها وأفلتها هنا"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-[#08080B] border border-white/10 hover:border-[#9730FF]/50 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
                  >
                    {uploadingCommentMedia ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                    ) : (
                      <ImageIcon className="w-4 h-4" />
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      hidden
                      onChange={handleUploadCommentImage}
                    />
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.COMMENT_MAX}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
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
                            void handleUploadCommentImage(synthetic);
                            break;
                          }
                        }
                      }
                    }}
                    placeholder="أضف تعليقك أو اسحب صورة وأفلتها هنا..."
                    className="flex-1 min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white placeholder:text-zinc-600"
                  />
                  <button
                    type="submit"
                    disabled={submitting || (!commentText.trim() && !commentMediaUrl)}
                    className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-40 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="إرسال التعليق"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full min-h-[44px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs text-zinc-300 transition-colors cursor-pointer"
              >
                {isBanned
                  ? 'حسابك محظور عن التعليق حالياً'
                  : isMuted
                  ? 'حسابك مكتوم مؤقتاً حالياً'
                  : 'سجّل الدخول وأكّد بريدك للمشاركة في التعليقات'}
              </button>
            )}

            {loadingComments ? (
              <div className="text-xs text-zinc-500 py-4 text-center">جاري تحميل التعليقات...</div>
            ) : comments.length === 0 ? (
              <div className="text-xs text-zinc-500 py-4 text-center">
                لا توجد تعليقات بعد. كن أول من يشارك رأيه.
              </div>
            ) : (
              <div className="space-y-2.5">
                {comments.map((comment) => {
                  const canDelete = canDeleteComments || comment.authorId === firebaseUser?.uid;
                  return (
                    <div
                      key={comment.id}
                      className="rounded-xl bg-[#08080B] border border-white/10 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onSelectMember?.(comment.authorId)}
                            className="font-semibold text-[#F5F4F9] hover:text-[#9730FF] transition-colors cursor-pointer"
                          >
                            {comment.authorName}
                          </button>
                          {comment.authorRole !== 'member' && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">
                                ·
                              </span>
                              <span className="text-[#9730FF] font-semibold">
                                {comment.authorRole === 'admin' ? 'الإدارة' : 'مشرف'}
                              </span>
                            </>
                          )}
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(comment.id)}
                            aria-label="حذف التعليق"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
                        {comment.content}
                      </p>
                      {comment.mediaUrl && (
                        <img
                          src={comment.mediaUrl}
                          alt=""
                          className="max-h-56 rounded-xl border border-white/10"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {showPoster && (
        <Suspense fallback={null}>
          <PosterGeneratorModal
            isOpen={showPoster}
            onClose={() => setShowPoster(false)}
            title={post.title}
            subtitle={post.content.slice(0, 260)}
            categoryLabel={CATEGORY_LABELS[post.category]}
            authorName={post.authorName}
            shareUrl={`${window.location.origin}/?view=feed&post=${encodeURIComponent(post.id)}`}
          />
        </Suspense>
      )}
    </div>
  );
};
