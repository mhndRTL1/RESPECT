import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, logFirestoreError, OperationType } from '../lib/firebase';
import { fetchKickChannel, sanitizeSlug } from '../lib/kickApi';
import { emitNotificationEvent } from '../lib/pushNotifications';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { CheckIcon, CloseIcon, PlusIcon, SearchIcon } from './icons/CustomIcons';

interface ChannelRequestModalProps {
  open: boolean;
  lang: Language;
  user: User | null;
  userDisplayName: string;
  isAdmin: boolean;
  onClose: () => void;
  onRequireSignIn: () => void;
  onSuccess: (title: string, body: string) => void;
}

export const ChannelRequestModal: React.FC<ChannelRequestModalProps> = ({
  open,
  lang,
  user,
  userDisplayName,
  isAdmin,
  onClose,
  onRequireSignIn,
  onSuccess,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [slugInput, setSlugInput] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [category, setCategory] = useState('Respect RP');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [verifiedInfo, setVerifiedInfo] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleVerifyKick = async () => {
    setError('');
    setVerifiedInfo('');
    const clean = sanitizeSlug(slugInput);
    if (!clean) {
      setError(isAr ? 'أدخل يوزر القناة في Kick بالأحرف الإنجليزية والأرقام فقط.' : 'Enter a valid Kick username.');
      return;
    }
    setChecking(true);
    try {
      const { channel } = await fetchKickChannel(clean);
      setDisplayName((prev) => prev.trim() || channel.displayName || clean);
      setAvatarUrl(channel.avatarUrl || channel.thumbnailUrl || '');
      if (channel.category) setCategory(channel.category);
      setVerifiedInfo(
        isAr
          ? `تم التحقق من قناة ${channel.displayName} على Kick بنجاح`
          : `Verified ${channel.displayName} on Kick.com`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : isAr ? 'تعذر التحقق من القناة' : 'Failed to verify channel');
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!user) {
      onClose();
      onRequireSignIn();
      return;
    }

    const cleanSlug = sanitizeSlug(slugInput);
    if (!cleanSlug) {
      setError(isAr ? 'اسم القناة غير صالح.' : 'Invalid channel username.');
      return;
    }
    const cleanDisplay = (displayName.trim() || cleanSlug).slice(0, 80);
    const cleanChar = (characterName.trim() || 'Respect RP').slice(0, 120);

    setSubmitting(true);
    try {
      let resolvedAvatar = avatarUrl;
      if (!resolvedAvatar) {
        const probe = await fetchKickChannel(cleanSlug).catch(() => null);
        if (probe?.channel) {
          resolvedAvatar = probe.channel.avatarUrl || probe.channel.thumbnailUrl || '';
        }
      }

      if (isAdmin) {
        await setDoc(doc(db, 'respect_streamers', cleanSlug), {
          slug: cleanSlug,
          displayName: cleanDisplay,
          characterName: cleanChar,
          category: (category.trim() || 'Respect RP').slice(0, 80),
          ...(resolvedAvatar ? { avatarUrl: resolvedAvatar.slice(0, 500) } : {}),
          priority: 100,
          addedByAdmin: true,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onSuccess(
          isAr ? 'تمت إضافة الستريمر لقائمة ريسبكت' : 'Added to Respect Roster',
          `${cleanDisplay} (${cleanChar})`
        );
      } else {
        const reqId = `req_${Date.now()}_${cleanSlug.slice(0, 20)}`;
        await setDoc(doc(db, 'channel_requests', reqId), {
          id: reqId,
          channelSlug: cleanSlug,
          displayName: cleanDisplay,
          characterName: cleanChar,
          ...(notes.trim() ? { notes: notes.trim().slice(0, 300) } : {}),
          requesterUid: user.uid,
          requesterName: (userDisplayName || user.displayName || cleanSlug).slice(0, 80),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void emitNotificationEvent({
          type: 'admin_request',
          refId: reqId,
          channelSlug: cleanSlug,
          title: `طلب إضافة قناة: ${cleanDisplay}`.slice(0, 120),
          body: `${(userDisplayName || user.displayName || 'عضو').slice(0, 40)} طلب إضافة @${cleanSlug} (${cleanChar})`,
        });
        onSuccess(
          isAr ? 'تم إرسال طلبك للإدارة' : 'Request Submitted',
          isAr ? 'سيظهر في القائمة فور موافقة المسؤولين.' : 'Admins will review and publish it soon.'
        );
      }
      setSlugInput('');
      setDisplayName('');
      setCharacterName('');
      setAvatarUrl('');
      setNotes('');
      setVerifiedInfo('');
      onClose();
    } catch (err) {
      logFirestoreError(
        err,
        OperationType.CREATE,
        isAdmin ? `respect_streamers/${cleanSlug}` : 'channel_requests'
      );
      setError(isAr ? 'تعذر حفظ الطلب حالياً — تحقق من الصلاحيات أو تفعيل البريد.' : 'Failed to submit — verify your email or permissions.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAdmin ? 'Add Streamer' : 'Request Channel'}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0D0F]/82 rf-glass p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[18px] border border-[#C9A8FF]/25 bg-white dark:bg-[#1A191E] text-purple-950 dark:text-white p-6 shadow-2xl shadow-black/75 rf-enter space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PlusIcon className="w-6 h-6 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <div>
              <h3 className="font-display-rf text-lg font-extrabold">
                {isAdmin
                  ? isAr
                    ? 'إضافة ستريمر لقائمة ريسبكت'
                    : 'Add Streamer to Respect Roster'
                  : isAr
                    ? 'طلب إضافة قناة'
                    : 'Request Channel Addition'}
              </h3>
              <p className="text-[11px] opacity-75">
                {isAdmin
                  ? isAr
                    ? 'صلاحية الإدارة: يُنشر مباشرة في الدليل العام'
                    : 'Admin privilege: publishes straight to public directory'
                  : isAr
                    ? 'قدّم طلبك للإدارة لمراجعته وإضافته للقائمة'
                    : 'Submit a request for Respect Admins to review'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-purple-500/15 flex items-center justify-center"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <label className="font-bold block">
              {isAr ? 'يوزر القناة في Kick.com' : 'Kick.com Username'}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                dir="ltr"
                required
                placeholder="e.g. drb7h"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#120628] border border-purple-200/80 dark:border-purple-300/20 focus:outline-none focus:border-purple-400"
              />
              <button
                type="button"
                disabled={checking}
                onClick={handleVerifyKick}
                className="px-3.5 py-2.5 rounded-xl rf-surface-soft font-bold flex items-center gap-1 hover:border-purple-400/60"
              >
                <SearchIcon className="w-3.5 h-3.5" />
                <span>{checking ? '...' : isAr ? 'فحص' : 'Verify'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'اسم الستريمر' : 'Display Name'}</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                placeholder={isAr ? 'مثال: Drb7h' : 'Display Name'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#120628] border border-purple-200/80 dark:border-purple-300/20 focus:outline-none"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'اسم الشخصية في ريسبكت' : 'RP Character'}</span>
              <input
                type="text"
                value={characterName}
                onChange={(e) => setCharacterName(e.target.value)}
                maxLength={120}
                required
                placeholder={isAr ? 'مثال: كافح المكافح' : 'Character Name'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#120628] border border-purple-200/80 dark:border-purple-300/20 focus:outline-none"
              />
            </label>
          </div>

          {!isAdmin && (
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'ملاحظة للإدارة (اختياري)' : 'Notes for Admins (optional)'}</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={300}
                placeholder={isAr ? 'رابط القناة أو سبب الإضافة...' : 'Channel details...'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#120628] border border-purple-200/80 dark:border-purple-300/20 focus:outline-none"
              />
            </label>
          )}

          {verifiedInfo && (
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-semibold">
              <CheckIcon className="w-4 h-4 shrink-0" />
              <span>{verifiedInfo}</span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-surface-soft font-bold"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary font-bold disabled:opacity-60"
            >
              {submitting
                ? isAr
                  ? 'جاري الحفظ...'
                  : 'Submitting...'
                : !user
                  ? t.signIn
                  : isAdmin
                    ? isAr
                      ? 'إضافة لقائمة ريسبكت'
                      : 'Publish to Roster'
                    : isAr
                      ? 'إرسال الطلب للإدارة'
                      : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
