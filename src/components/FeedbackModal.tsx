import React, { useRef, useState } from 'react';
import { Bug, CheckCircle2, ImagePlus, Lightbulb, Loader2, MessageSquarePlus, X } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { uploadCommunityMedia } from '../lib/communityMediaUpload';
import { emitNotificationEvent } from '../lib/pushNotifications';
import { Language } from '../types';

interface FeedbackModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onRequireSignIn?: () => void;
}

type FeedbackKind = 'suggestion' | 'bug' | 'note';

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  lang,
  onClose,
  onRequireSignIn,
}) => {
  const isAr = lang === 'ar';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [kind, setKind] = useState<FeedbackKind>('suggestion');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const user = auth.currentUser;
    if (!user) {
      onRequireSignIn?.();
      return;
    }
    if (images.length >= 3) {
      setErrorMsg(isAr ? 'الحد الأقصى 3 صور.' : 'Maximum 3 images.');
      return;
    }
    setUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadCommunityMedia(file, user.uid, 'uploads');
      setImages((prev) => [...prev, uploaded.url].slice(0, 3));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : isAr ? 'تعذر رفع الصورة.' : 'Failed to upload image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) {
      onRequireSignIn?.();
      return;
    }
    const cleanTitle = title.trim();
    const cleanMsg = message.trim();
    if (cleanTitle.length < 3 || cleanMsg.length < 5) {
      setErrorMsg(isAr ? 'اكتب عنواناً ووصفاً واضحاً.' : 'Please enter a title and description.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const kindTag = kind === 'bug' ? '[خلل]' : kind === 'note' ? '[ملاحظة]' : '[اقتراح]';
      const imgsSuffix = images.length > 0 ? `\n\n[IMAGES]: ${images.join(',')}` : '';
      const maxBodyLen = Math.max(200, 1490 - imgsSuffix.length);
      const description = `${cleanMsg.slice(0, maxBodyLen)}${imgsSuffix}`;
      const reqId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(db, 'featureRequests', reqId), {
        id: reqId,
        title: `${kindTag} ${cleanTitle}`.slice(0, 140),
        description,
        authorId: user.uid,
        authorName: (user.displayName || user.email?.split('@')[0] || 'عضو ريسبكت').slice(0, 60),
        status: 'قيد المراجعة',
        adminNote: '',
        upvotesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void emitNotificationEvent({
        type: 'admin_feedback',
        refId: reqId,
        title: `${kindTag} ${cleanTitle}`.slice(0, 120),
        body: `${(user.displayName || user.email?.split('@')[0] || 'عضو').slice(0, 40)}: ${cleanMsg.slice(0, 220)}`,
      });
      setSubmitted(true);
      setTitle('');
      setMessage('');
      setImages([]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message.includes('permission')
          ? isAr
            ? 'يرجى تأكيد بريدك الإلكتروني أولاً لإرسال الملاحظات.'
            : 'Please verify your email first to submit feedback.'
          : isAr
            ? 'تعذر الإرسال حالياً، حاول مرة أخرى.'
            : 'Failed to submit feedback.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setSubmitted(false);
    setErrorMsg('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={resetAndClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-[#151220] border border-[#9730FF]/40 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MessageSquarePlus className="w-5 h-5 text-[#C9A8FF]" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                {isAr ? 'اقتراح أو إبلاغ عن خلل' : 'Suggest Feature / Report Bug'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isAr ? 'تصل رسالتك وصورك مباشرة لصندوق الإدارة' : 'Sent directly to the admin inbox with images'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[34px] min-h-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-[#2EE6A6] mx-auto" />
            <h3 className="text-base font-extrabold text-white">
              {isAr ? 'شكراً لك! وصلت رسالتك للإدارة' : 'Thank you! Your message was sent'}
            </h3>
            <p className="text-xs text-zinc-400">
              {isAr ? 'سيتم مراجعتها والرد عليها في أقرب وقت.' : 'Our team will review it shortly.'}
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="min-h-[40px] px-6 rounded-xl rf-btn-primary text-xs font-bold cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'suggestion' as const, label: isAr ? 'اقتراح' : 'Idea', icon: Lightbulb },
                  { id: 'bug' as const, label: isAr ? 'خلل / مشكلة' : 'Bug', icon: Bug },
                  { id: 'note' as const, label: isAr ? 'ملاحظة' : 'Note', icon: MessageSquarePlus },
                ]
              ).map((item) => {
                const Icon = item.icon;
                const active = kind === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setKind(item.id)}
                    className={`min-h-[40px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#7A00FF] border-[#C9A8FF]/55 text-white'
                        : 'bg-[#0C0A14] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isAr ? 'عنوان مختصر للرسالة...' : 'Short title...'}
              className="w-full min-h-[42px] rounded-xl bg-[#0C0A14] border border-white/12 focus:border-[#9730FF] focus:outline-none px-3.5 text-xs sm:text-sm text-white"
            />

            <textarea
              required
              minLength={5}
              maxLength={1100}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={isAr ? 'اشرح فكرتك أو تفاصيل المشكلة...' : 'Describe your idea or issue...'}
              className="w-full rounded-xl bg-[#0C0A14] border border-white/12 focus:border-[#9730FF] focus:outline-none p-3.5 text-xs sm:text-sm text-white"
            />

            {/* Attach up to 3 images */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading || images.length >= 3}
                  onClick={() => fileRef.current?.click()}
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
                    void handleUpload(synthetic);
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#0C0A14] hover:bg-white/5 border border-dashed border-purple-400/35 hover:border-[#9730FF] text-xs font-semibold text-[#C9A8FF] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>
                    {uploading
                      ? isAr
                        ? 'جاري الرفع...'
                        : 'Uploading...'
                      : isAr
                        ? `إرفاق صورة (${images.length}/3)`
                        : `Attach Image (${images.length}/3)`}
                  </span>
                </button>
                <span className="text-[10px] text-zinc-500">PNG · JPG · WEBP</span>
              </div>

              {images.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {images.map((url, idx) => (
                    <div key={url} className="relative w-16 h-16 rounded-xl overflow-hidden border border-white/15">
                      <img src={url} alt={`مرفق ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((u) => u !== url))}
                        className="absolute top-0.5 end-0.5 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                        aria-label="حذف الصورة"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[40px] px-4 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting || uploading}
                className="min-h-[40px] px-5 rounded-xl rf-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isAr ? 'إرسال للإدارة' : 'Send to Admin'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
