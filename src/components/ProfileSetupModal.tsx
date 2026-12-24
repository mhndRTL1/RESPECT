import React, { useEffect, useState } from 'react';
import { User, updateProfile } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Loader2, Sparkles, User as UserIcon } from 'lucide-react';
import { db, logFirestoreError, OperationType } from '../lib/firebase';
import { isFounderEmail } from '../lib/identityPolicy';
import { ImageDropUpload } from './ImageDropUpload';
import { SCHEMA_LIMITS, UserPublic } from '../types/community';

interface ProfileSetupModalProps {
  open: boolean;
  user: User;
  userPublic: UserPublic | null;
  onComplete: () => Promise<void> | void;
  lang?: 'ar' | 'en';
}

const HANDLE_CLEAN_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export const ProfileSetupModal: React.FC<ProfileSetupModalProps> = ({
  open,
  user,
  userPublic,
  onComplete,
  lang = 'ar',
}) => {
  const isAr = lang === 'ar';
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const initialName = (userPublic?.displayName || user.displayName || '').trim();
    const cleanedInitialName =
      initialName === 'عضو ريسبكت' || initialName === 'Member' ? '' : initialName;
    setDisplayName(cleanedInitialName);
    const existingHandle = (userPublic?.handle || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    setHandle(existingHandle.startsWith('user_') ? '' : existingHandle.slice(0, 24));
    setBio(userPublic?.bio || '');
    setAvatarUrl(userPublic?.avatarUrl || user.photoURL || '');
    setBannerUrl(
      userPublic?.bannerUrl &&
        (userPublic.bannerUrl.startsWith('https://') || userPublic.bannerUrl.startsWith('/api/media/'))
        ? userPublic.bannerUrl
        : ''
    );
    setError('');
  }, [open, user, userPublic]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    const cleanHandle = handle.trim().replace(/^@/, '').toLowerCase();
    const cleanBio = bio.trim().slice(0, SCHEMA_LIMITS.BIO_MAX);

    if (cleanName.length < SCHEMA_LIMITS.DISPLAY_NAME_MIN) {
      setError(
        isAr
          ? 'الاسم الظاهر إلزامي (حرفان على الأقل).'
          : 'Display name is required (at least 2 characters).'
      );
      return;
    }

    if (!HANDLE_CLEAN_REGEX.test(cleanHandle)) {
      setError(
        isAr
          ? 'اليوزر إلزامي ويجب أن يكون من 3 إلى 24 حرفاً إنجليزياً أو أرقاماً أو _ فقط.'
          : 'Username is required (3-24 letters, numbers, or underscore).'
      );
      return;
    }

    setSaving(true);
    try {
      // Check uniqueness across usersPublic
      const q = query(collection(db, 'usersPublic'), where('handle', '==', cleanHandle));
      const snap = await getDocs(q);
      const takenByOther = snap.docs.some((d) => d.id !== user.uid);
      if (takenByOther) {
        setError(
          isAr
            ? `اليوزر @${cleanHandle} مستخدم بالفعل من عضو آخر. اختر يوزراً غيره.`
            : `@${cleanHandle} is already taken. Please choose another username.`
        );
        setSaving(false);
        return;
      }

      const publicRef = doc(db, 'usersPublic', user.uid);
      const publicSnap = await getDoc(publicRef);

      if (!publicSnap.exists()) {
        await setDoc(publicRef, {
          uid: user.uid,
          displayName: cleanName,
          handle: cleanHandle,
          bio: cleanBio,
          avatarUrl: avatarUrl.trim().slice(0, 500),
          ...(bannerUrl.trim() ? { bannerUrl: bannerUrl.trim().slice(0, 500) } : {}),
          role: 'member',
          isBanned: false,
          muteUntil: Timestamp.fromMillis(0),
          showPublicActivity: true,
          profileSetupDone: true,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const publicPatch: Record<string, unknown> = {
          displayName: cleanName,
          handle: cleanHandle,
          bio: cleanBio,
          avatarUrl: avatarUrl.trim().slice(0, 500),
          profileSetupDone: true,
          updatedAt: serverTimestamp(),
        };
        if (bannerUrl.trim()) {
          publicPatch.bannerUrl = bannerUrl.trim().slice(0, 500);
        }
        await updateDoc(publicRef, publicPatch);
      }

      // Sync to users/{uid} with valid rate-limit metadata so both profiles stay identical
      const userDocRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userDocRef).catch(() => null);
      if (userSnap && userSnap.exists()) {
        const uData = userSnap.data();
        const isFounder = isFounderEmail(user.email);
        const userPatch: Record<string, unknown> = {
          displayName: cleanName,
          updatedAt: serverTimestamp(),
        };
        if (uData.username !== cleanHandle) {
          userPatch.username = cleanHandle;
          userPatch.usernameWindowStart = serverTimestamp();
          userPatch.usernameChangesInWindow = isFounder ? 0 : 1;
        }
        if (avatarUrl.trim() && avatarUrl.trim().length <= 500) {
          userPatch.photoURL = avatarUrl.trim();
        }
        await updateDoc(userDocRef, userPatch).catch((syncErr) => {
          logFirestoreError(syncErr, OperationType.UPDATE, `users/${user.uid}`);
        });
      }

      await updateProfile(user, {
        displayName: cleanName,
        ...(avatarUrl.trim() && avatarUrl.trim().startsWith('https://')
          ? { photoURL: avatarUrl.trim() }
          : {}),
      }).catch(() => {});

      await onComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر حفظ إعدادات حسابك. تحقق من الاتصال وحاول مجدداً.'
            : 'Failed to save your account setup. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="w-full max-w-xl rounded-3xl bg-[#140E21] border border-purple-400/35 shadow-2xl shadow-purple-950/60 overflow-hidden my-auto">
        {/* Header with optional live banner preview */}
        <div
          className="relative px-5 pt-6 pb-5 border-b border-white/10"
          style={
            bannerUrl
              ? {
                  backgroundImage: `linear-gradient(to bottom, rgba(20,14,33,0.45), rgba(20,14,33,0.96)), url("${bannerUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : {
                  background:
                    'linear-gradient(135deg, rgba(122,0,255,0.35), rgba(20,14,33,0.95) 70%)',
                }
          }
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#9730FF]/25 border border-purple-300/40 flex items-center justify-center overflow-hidden shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <UserIcon className="w-6 h-6 text-[#D8B4FE]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#C9A8FF]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAr ? 'خطوة واحدة فقط للانضمام' : 'One quick step to join'}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white leading-tight">
                {isAr ? 'أكمل إعداد حسابك في RESPECT ZONE' : 'Complete Your RESPECT ZONE Profile'}
              </h2>
            </div>
          </div>
          <p className="text-xs text-purple-100/80 mt-2.5 leading-relaxed">
            {isAr
              ? 'الاسم واليوزر إلزاميان لبدء التفاعل. صورة الحساب والبانر والنبذة اختيارية ويمكنك تعديلها لاحقاً في أي وقت.'
              : 'Display name and username are required. Avatar, banner, and bio are optional.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-xs font-bold text-rose-200">
              {error}
            </div>
          )}

          {/* Mandatory fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1.5 block">
              <span className="text-xs font-bold text-white flex items-center gap-1">
                <span>{isAr ? 'الاسم الظاهر' : 'Display Name'}</span>
                <span className="text-rose-400">*</span>
              </span>
              <input
                type="text"
                required
                minLength={SCHEMA_LIMITS.DISPLAY_NAME_MIN}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={isAr ? 'مثال: مهند العتيبي' : 'e.g. Respect Fan'}
                className="w-full min-h-[44px] rounded-xl bg-[#090612] border border-purple-400/30 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white placeholder:text-zinc-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-bold text-white flex items-center gap-1">
                <span>{isAr ? 'اليوزر (@handle)' : 'Username (@handle)'}</span>
                <span className="text-rose-400">*</span>
              </span>
              <div className="flex items-center rounded-xl bg-[#090612] border border-purple-400/30 focus-within:border-[#9730FF] px-3">
                <span className="text-sm font-bold text-[#C084FC]">@</span>
                <input
                  type="text"
                  required
                  dir="ltr"
                  minLength={3}
                  maxLength={24}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                  placeholder="respect_fan"
                  className="w-full min-h-[44px] bg-transparent px-2 text-sm text-white font-tabular focus:outline-none placeholder:text-zinc-500"
                />
              </div>
              <span className="block text-[10px] text-purple-200/65">
                {isAr
                  ? 'حروف إنجليزية وأرقام و _ فقط. بعد التثبيت يُسمح بتغييره مرة كل يومين.'
                  : 'Letters, numbers, and _ only. Afterwards changeable once every 48h.'}
              </span>
            </label>
          </div>

          {/* Optional Avatar & Banner with mobile upload + PC drag-and-drop */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <ImageDropUpload
              uid={user.uid}
              folder="avatars"
              isAr={isAr}
              label={isAr ? 'صورة الحساب (اختياري)' : 'Avatar (Optional)'}
              hint={isAr ? 'من الجوال أو اسحب وأفلت' : 'Tap or drag & drop'}
              value={avatarUrl}
              onUploaded={(url) => setAvatarUrl(url)}
              onClear={() => setAvatarUrl('')}
              previewShape="circle"
            />
            <ImageDropUpload
              uid={user.uid}
              folder="banners"
              isAr={isAr}
              label={isAr ? 'صورة البانر (اختياري)' : 'Banner (Optional)'}
              hint={isAr ? 'من الجوال أو اسحب وأفلت' : 'Tap or drag & drop'}
              value={bannerUrl}
              onUploaded={(url) => setBannerUrl(url)}
              onClear={() => setBannerUrl('')}
              previewShape="banner"
            />
          </div>

          {/* Optional Bio */}
          <label className="space-y-1.5 block">
            <span className="text-xs font-bold text-zinc-200">
              {isAr ? 'النبذة التعريفية (اختياري)' : 'Bio (Optional)'}
            </span>
            <textarea
              rows={2}
              maxLength={SCHEMA_LIMITS.BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={isAr ? 'عرّف المجتمع بنفسك أو بالستريمر المفضل لديك...' : 'Tell the community about yourself...'}
              className="w-full rounded-xl bg-[#090612] border border-white/15 focus:border-[#9730FF] focus:outline-none p-3 text-xs sm:text-sm text-white placeholder:text-zinc-500"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-2xl bg-[#7A00FF] hover:bg-[#8E24FF] disabled:opacity-60 text-sm font-extrabold text-white flex items-center justify-center gap-2 shadow-lg shadow-purple-700/35 transition-colors cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isAr ? 'جاري تجهيز حسابك...' : 'Saving your profile...'}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{isAr ? 'حفظ والدخول إلى RESPECT ZONE' : 'Save & Enter RESPECT ZONE'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
