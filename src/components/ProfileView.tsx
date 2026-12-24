import React, { useEffect, useMemo, useState } from 'react';
import { updateProfile, User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, logFirestoreError, OperationType } from '../lib/firebase';
import {
  AvatarPreset,
  FavoriteStreamer,
  Language,
  UserProfile,
  WatchHistoryEntry,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  AVATAR_PRESET_IDS,
  CheckIcon,
  ClockIcon,
  HeartIcon,
  PlayIcon,
  ShieldIcon,
  UserAvatar,
  UserEditIcon,
} from './icons/CustomIcons';
import { ImageDropUpload } from './ImageDropUpload';
import {
  formatCooldownDuration,
  getHandleCooldownState,
  isAllowedProfileImageUrl,
  isFounderEmail,
  USERNAME_COOLDOWN_MS,
  USERNAME_MAX_CHANGES,
} from '../lib/identityPolicy';

interface ProfileViewProps {
  user: User | null;
  profile: UserProfile | null;
  favorites: FavoriteStreamer[];
  history: WatchHistoryEntry[];
  lang: Language;
  onOpenAuth: () => void;
  onNotify: (title: string, body: string) => void;
  onWatchSlug?: (slug: string) => void;
  onOpenCommunity?: () => void;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  profile,
  favorites,
  history,
  lang,
  onOpenAuth,
  onNotify,
  onWatchSlug,
  onOpenCommunity,
}) => {
  const t = TRANSLATIONS[lang];

  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPreset>(profile?.avatarPreset || 'royal');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [savingUsername, setSavingUsername] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
      setAvatarPreset(profile.avatarPreset || 'royal');
      setPhotoURL(profile.photoURL || '');
    }
  }, [profile]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const isFounder = isFounderEmail(user?.email);

  const rateLimitState = useMemo(() => {
    const startMs = profile?.usernameWindowStart
      ? profile.usernameWindowStart.getTime()
      : null;
    const used = Math.max(0, profile?.usernameChangesInWindow || 0);
    if (isFounder) {
      return {
        isExempt: true,
        used: 0,
        remaining: USERNAME_MAX_CHANGES,
        msLeft: 0,
        expired: true,
      };
    }
    if (!startMs || used === 0) {
      return {
        isExempt: false,
        used: 0,
        remaining: USERNAME_MAX_CHANGES,
        msLeft: 0,
        expired: true,
      };
    }
    const base = getHandleCooldownState(startMs, user?.email, nowMs);
    return {
      isExempt: base.isExempt,
      used: base.expired ? 0 : Math.min(USERNAME_MAX_CHANGES, used),
      remaining: base.remaining,
      msLeft: base.msLeft,
      expired: base.expired,
    };
  }, [profile?.usernameWindowStart, profile?.usernameChangesInWindow, user?.email, isFounder, nowMs]);
  void USERNAME_COOLDOWN_MS;

  const watchHours = useMemo(() => {
    const mins = profile?.watchMinutes || 0;
    return (mins / 60).toFixed(1);
  }, [profile?.watchMinutes]);

  const uniqueChannelsWatched = useMemo(() => {
    return new Set(history.map((h) => h.channelSlug)).size;
  }, [history]);

  const topWatchedChannels = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; category: string; count: number }>();
    history.forEach((h) => {
      const prev = map.get(h.channelSlug);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(h.channelSlug, {
          slug: h.channelSlug,
          name: h.channelName || h.channelSlug,
          category: h.category || 'Live',
          count: 1,
        });
      }
    });
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [history]);

  const favoriteCategories = useMemo(() => {
    const map = new Map<string, number>();
    favorites.forEach((f) => {
      const cat = f.category || 'Just Chatting';
      map.set(cat, (map.get(cat) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [favorites]);

  const handleCopyUsername = async () => {
    const handle = `@${profile?.username || 'user'}`;
    try {
      await navigator.clipboard.writeText(handle);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!user) {
    return (
      <section className="rf-surface rf-glass rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto rf-enter">
        <div className="w-16 h-16 rounded-2xl bg-purple-600/20 text-purple-700 dark:text-purple-300 mx-auto flex items-center justify-center">
          <UserEditIcon className="w-8 h-8" />
        </div>
        <h1 className="font-display-rf text-2xl font-bold">{t.profileTitle}</h1>
        <p className="text-sm text-purple-800/80 dark:text-purple-200/80">
          {lang === 'ar'
            ? 'سجّل الدخول لتخصيص ملفك الشخصي، صورتك، واسم المستخدم الخاص بك ومتابعة إحصائيات مشاهدتك.'
            : 'Sign in to customize your avatar, display name, @username, and view your watch statistics.'}
        </p>
        <button
          onClick={onOpenAuth}
          className="min-h-[44px] px-6 py-2.5 rounded-2xl rf-btn-primary text-sm font-bold"
        >
          {t.signIn}
        </button>
      </section>
    );
  }

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = displayName.trim();
    if (cleanName.length < 1 || cleanName.length > 80) {
      setErrorMsg(
        lang === 'ar'
          ? 'يجب أن يكون الاسم المستعار بين 1 و 80 حرفاً.'
          : 'Display name must be between 1 and 80 characters.'
      );
      return;
    }

    const cleanPhoto = photoURL.trim();
    if (cleanPhoto && !isAllowedProfileImageUrl(cleanPhoto)) {
      setErrorMsg(
        lang === 'ar'
          ? 'رابط الصورة يجب أن يبدأ بـ https:// أو يكون صورة مرفوعة من جهازك.'
          : 'Avatar URL must start with https:// or be an uploaded image.'
      );
      return;
    }

    setSavingIdentity(true);
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: cleanName,
        avatarPreset,
        photoURL: cleanPhoto ? cleanPhoto : deleteField(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'usersPublic', user.uid), {
        displayName: cleanName.slice(0, 60),
        avatarUrl: cleanPhoto,
        updatedAt: serverTimestamp(),
      }).catch((syncErr) => {
        logFirestoreError(syncErr, OperationType.UPDATE, `usersPublic/${user.uid}`);
      });
      await updateProfile(user, {
        displayName: cleanName,
        ...(cleanPhoto.startsWith('https://') ? { photoURL: cleanPhoto } : {}),
      }).catch(() => {});
      onNotify(t.profileTitle, t.profileSaved);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setErrorMsg(
        lang === 'ar'
          ? 'تعذر حفظ بيانات الهوية — تحقق من الاتصال أو الصلاحيات.'
          : 'Could not save identity details — check your connection or permissions.'
      );
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!profile) return;
    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase();

    if (cleanUsername === (profile.username || '').toLowerCase()) {
      return;
    }

    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(
        lang === 'ar'
          ? 'اسم المستخدم يجب أن يكون 3 إلى 24 حرفاً بالإنجليزية أو أرقام أو _ فقط.'
          : 'Username must be 3-24 characters using letters, numbers, or underscore only.'
      );
      return;
    }

    if (!rateLimitState.isExempt && rateLimitState.remaining <= 0) {
      setErrorMsg(t.usernameLimitReached);
      return;
    }

    setSavingUsername(true);
    const path = `users/${user.uid}`;
    try {
      // Check uniqueness across community public profiles
      const dupSnap = await getDocs(
        query(collection(db, 'usersPublic'), where('handle', '==', cleanUsername))
      ).catch(() => null);
      if (dupSnap && dupSnap.docs.some((d) => d.id !== user.uid)) {
        setErrorMsg(
          lang === 'ar'
            ? `اليوزر @${cleanUsername} مستخدم بالفعل من عضو آخر.`
            : `@${cleanUsername} is already taken by another member.`
        );
        setSavingUsername(false);
        return;
      }

      const payload: Record<string, unknown> = {
        username: cleanUsername,
        usernameWindowStart: serverTimestamp(),
        usernameChangesInWindow: rateLimitState.isExempt ? 0 : 1,
        updatedAt: serverTimestamp(),
      };

      await updateDoc(doc(db, 'users', user.uid), payload);
      await updateDoc(doc(db, 'usersPublic', user.uid), {
        handle: cleanUsername,
        ...(rateLimitState.isExempt ? {} : { handleChangedAt: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      }).catch((syncErr) => {
        logFirestoreError(syncErr, OperationType.UPDATE, `usersPublic/${user.uid}`);
      });
      onNotify(`@${cleanUsername}`, t.usernameSaved);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setErrorMsg(
        lang === 'ar'
          ? 'تعذر تحديث اليوزر — يُسمح بالتغيير مرة واحدة كل يومين (48 ساعة) لجميع الأعضاء.'
          : 'Could not update username — limited to 1 change every 48 hours.'
      );
    } finally {
      setSavingUsername(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto rf-enter">
      {/* رأس البروفايل */}
      <section className="rf-surface rf-glass rounded-3xl p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <UserAvatar
            photoURL={photoURL.trim() || undefined}
            preset={avatarPreset}
            alt={displayName || user.displayName || 'Avatar'}
            className="w-20 h-20 rounded-2xl shadow-lg shadow-purple-700/35"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display-rf text-2xl font-extrabold truncate">
                {profile?.displayName || user.displayName || 'Member'}
              </h1>
              {profile?.role === 'admin' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-xs font-bold">
                  <ShieldIcon className="w-3.5 h-3.5" />
                  <span>Admin</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-tabular text-purple-700 dark:text-purple-300 font-semibold">
                @{profile?.username || 'user'}
              </span>
              <button
                type="button"
                onClick={handleCopyUsername}
                className="px-2 py-0.5 rounded-lg rf-surface-soft hover:bg-purple-600/25 text-[11px] font-semibold text-purple-700 dark:text-purple-200 transition-colors"
              >
                {copiedHandle
                  ? lang === 'ar'
                    ? 'تم النسخ'
                    : 'Copied'
                  : lang === 'ar'
                    ? 'نسخ'
                    : 'Copy'}
              </button>
            </div>
            <div className="text-xs text-purple-700/75 dark:text-purple-200/75 truncate">
              {user.email}
            </div>
          </div>
        </div>

        <div className="text-xs text-purple-700/75 dark:text-purple-200/75">
          <span>{t.statMemberSince}: </span>
          <span className="font-tabular font-semibold">
            {profile?.createdAt
              ? profile.createdAt.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US')
              : '—'}
          </span>
        </div>
      </section>

      {/* بطاقات إحصائيات المستخدم الحقيقية */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rf-surface rf-glass rounded-3xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-purple-600/20 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
            <HeartIcon className="w-6 h-6" filled />
          </div>
          <div>
            <div className="text-xs text-purple-700/75 dark:text-purple-200/75 font-semibold">
              {t.statStreamersAdded}
            </div>
            <div className="font-tabular text-2xl font-extrabold">{favorites.length}</div>
          </div>
        </div>

        <div className="rf-surface rf-glass rounded-3xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
            <ClockIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-purple-700/75 dark:text-purple-200/75 font-semibold">
              {t.statWatchHours}
            </div>
            <div className="font-tabular text-2xl font-extrabold">
              {watchHours} <span className="text-xs font-normal opacity-75">h</span>
            </div>
          </div>
        </div>

        <div className="rf-surface rf-glass rounded-3xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <PlayIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-purple-700/75 dark:text-purple-200/75 font-semibold">
              {t.statChannelsWatched}
            </div>
            <div className="font-tabular text-2xl font-extrabold">{uniqueChannelsWatched}</div>
          </div>
        </div>
      </section>

      {onOpenCommunity && (
        <section className="rf-surface rf-glass rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border border-purple-400/25">
          <div className="min-w-0">
            <div className="text-sm font-bold text-purple-950 dark:text-white">
              {lang === 'ar' ? 'ملفك في مجتمع ريسبكت' : 'Your RESPECT ZONE Hub'}
            </div>
            <p className="text-xs text-purple-700/80 dark:text-purple-200/75 mt-0.5 leading-relaxed">
              {lang === 'ar'
                ? 'النقاط، الأوسمة، القروب الرئيسي، التصويتات، سؤال وجواب، والرسائل الخاصة مربوطة تلقائياً بهذا الحساب.'
                : 'Points, badges, group chat, polls, Q&A, and direct messages are automatically linked to this account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCommunity}
            className="min-h-[40px] px-4 py-2 rounded-2xl rf-btn-primary text-xs font-bold shrink-0 cursor-pointer"
          >
            {lang === 'ar' ? 'افتح مجتمع ريسبكت' : 'Open Community'}
          </button>
        </section>
      )}

      {/* شارات الإنجاز الحقيقية */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-3">
        <div className="text-xs font-bold text-purple-800/80 dark:text-purple-200/80">
          {lang === 'ar' ? 'أوسمة العضوية المكتسبة' : 'Earned Fan Milestones'}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {profile?.role === 'admin' && (
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 font-bold text-amber-700 dark:text-amber-300">
              👑 {t.founderBadge}
            </span>
          )}
          <span className="px-3 py-1.5 rounded-xl rf-surface-soft font-semibold">
            ⚡ {lang === 'ar' ? 'عضو نشط' : 'Verified Fan'}
          </span>
          {(profile?.watchMinutes || 0) >= 60 && (
            <span className="px-3 py-1.5 rounded-xl bg-purple-600/20 border border-purple-400/35 font-semibold">
              🎬 {lang === 'ar' ? 'ساعة مشاهدة+' : '1h+ Viewer'}
            </span>
          )}
          {(profile?.watchMinutes || 0) >= 600 && (
            <span className="px-3 py-1.5 rounded-xl bg-fuchsia-600/20 border border-fuchsia-400/35 font-semibold">
              💎 {lang === 'ar' ? 'مشاهد VIP' : 'VIP Viewer 10h+'}
            </span>
          )}
          {favorites.length >= 5 && (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 font-semibold">
              ❤️ {lang === 'ar' ? 'جامع قنوات (5+)' : 'Curator (5+ Favs)'}
            </span>
          )}
          {uniqueChannelsWatched >= 5 && (
            <span className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/35 font-semibold">
              🧭 {lang === 'ar' ? 'مستكشف البثوث' : 'Stream Explorer'}
            </span>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-xs sm:text-sm text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* تعديل الصورة والاسم المستعار */}
        <form
          onSubmit={handleSaveIdentity}
          className="lg:col-span-7 rf-surface rf-glass rounded-3xl p-6 space-y-5"
        >
          <h2 className="font-display-rf text-lg font-bold flex items-center gap-2">
            <UserEditIcon className="w-5 h-5 text-purple-700 dark:text-purple-300" />
            <span>{t.avatarSection}</span>
          </h2>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {AVATAR_PRESET_IDS.map((presetId) => {
              const selected = avatarPreset === presetId && !photoURL.trim();
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => {
                    setAvatarPreset(presetId);
                    setPhotoURL('');
                  }}
                  className={`relative p-1.5 rounded-2xl border transition-all flex flex-col items-center gap-1 ${
                    selected
                      ? 'border-purple-500 bg-purple-600/20 ring-2 ring-purple-400/50'
                      : 'border-purple-200/80 dark:border-purple-300/15 hover:border-purple-400/50'
                  }`}
                >
                  <UserAvatar preset={presetId} className="w-12 h-12 rounded-xl" />
                  <span className="text-[10px] font-semibold capitalize">{presetId}</span>
                  {selected && (
                    <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-purple-600 text-white flex items-center justify-center">
                      <CheckIcon className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <ImageDropUpload
            uid={user.uid}
            folder="avatars"
            isAr={lang === 'ar'}
            label={lang === 'ar' ? 'رفع صورة حساب من الجوال أو سحب وإفلات' : 'Upload Avatar or Drag & Drop'}
            hint={lang === 'ar' ? 'يدعم JPG / PNG / WebP (يُضغط تلقائياً)' : 'Supports JPG / PNG / WebP (auto-compressed)'}
            value={photoURL.trim()}
            onUploaded={(url) => setPhotoURL(url)}
            onClear={() => setPhotoURL('')}
            previewShape="circle"
          />

          <div className="space-y-2">
            <label className="block text-xs font-bold text-purple-800/80 dark:text-purple-200/80">
              {t.avatarUrlPlaceholder}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://example.com/avatar.png"
                className="flex-1 min-w-0 px-4 py-2.5 rounded-2xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
              />
              {photoURL && (
                <button
                  type="button"
                  onClick={() => setPhotoURL('')}
                  className="px-3 py-2 rounded-2xl rf-surface-soft text-xs font-semibold hover:bg-purple-500/15"
                >
                  {lang === 'ar' ? 'مسح' : 'Clear'}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-purple-800/80 dark:text-purple-200/80">
              {t.displayNameSection}
            </label>
            <input
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
              required
            />
          </div>

          <button
            type="submit"
            disabled={savingIdentity}
            className="min-h-[44px] px-6 py-2.5 rounded-2xl rf-btn-primary text-xs font-bold disabled:opacity-60"
          >
            {savingIdentity ? '...' : t.save}
          </button>
        </form>

        {/* تعديل اسم المستخدم بقيد مرة واحدة كل يومين (48 ساعة) مع استثناء المؤسس فقط */}
        <form
          onSubmit={handleUpdateUsername}
          className="lg:col-span-5 rf-surface rf-glass rounded-3xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display-rf text-lg font-bold">{t.usernameSection}</h2>
            <span
              className={`px-2.5 py-1 rounded-xl text-xs font-tabular font-bold ${
                rateLimitState.isExempt
                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                  : rateLimitState.remaining > 0
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {rateLimitState.isExempt
                ? lang === 'ar'
                  ? 'المؤسس'
                  : 'Founder'
                : `${rateLimitState.remaining}/${USERNAME_MAX_CHANGES}`}
            </span>
          </div>

          <div className="rounded-2xl rf-surface-soft p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-purple-800/75 dark:text-purple-200/75">{t.usernameQuotaRemaining}</span>
              <span className="font-tabular font-bold">
                {rateLimitState.isExempt
                  ? lang === 'ar'
                    ? 'مفتوح للمؤسس'
                    : 'Exempt'
                  : `${rateLimitState.remaining} / ${USERNAME_MAX_CHANGES}`}
              </span>
            </div>
            {!rateLimitState.isExempt && !rateLimitState.expired && rateLimitState.msLeft > 0 && (
              <div className="flex items-center justify-between text-amber-700 dark:text-amber-300">
                <span>{t.usernameQuotaResetIn}</span>
                <span className="font-tabular font-bold">
                  {formatCooldownDuration(rateLimitState.msLeft, lang)}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center rounded-2xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 px-3.5 focus-within:border-purple-400">
              <span className="text-sm font-bold text-purple-700 dark:text-purple-300">@</span>
              <input
                type="text"
                dir="ltr"
                minLength={3}
                maxLength={24}
                disabled={!rateLimitState.isExempt && rateLimitState.remaining === 0}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="respect_fan"
                className="w-full py-3 px-2 bg-transparent text-sm font-tabular focus:outline-none disabled:opacity-50"
              />
            </div>
            <p className="text-[11px] text-purple-700/70 dark:text-purple-200/70 leading-relaxed">
              {rateLimitState.isExempt
                ? lang === 'ar'
                  ? 'حساب المؤسس مستثنى من فترة الانتظار ويمكنك التغيير في أي وقت.'
                  : 'Founder account is exempt from the 48-hour cooldown.'
                : rateLimitState.remaining === 0
                  ? t.usernameLimitReached
                  : lang === 'ar'
                    ? 'يُسمح بتعديل اليوزر مرة واحدة فقط كل يومين (48 ساعة).'
                    : 'Username can be changed once every 48 hours.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={
              savingUsername ||
              (!rateLimitState.isExempt && rateLimitState.remaining === 0) ||
              username.trim().replace(/^@/, '') === (profile?.username || '')
            }
            className="w-full min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs font-bold disabled:opacity-50"
          >
            {savingUsername ? '...' : t.save}
          </button>
        </form>
      </div>

      {/* ملخص الاهتمامات وأكثر القنوات مشاهدة */}
      {(topWatchedChannels.length > 0 || favoriteCategories.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rf-surface rf-glass rounded-3xl p-6 space-y-4">
            <h2 className="font-display-rf text-base font-bold">
              {lang === 'ar' ? 'أكثر القنوات التي شاهدتها' : 'Most Watched Channels'}
            </h2>
            {topWatchedChannels.length === 0 ? (
              <p className="text-xs text-purple-700/70 dark:text-purple-200/70">
                {lang === 'ar' ? 'ابدأ مشاهدة أي بث ليظهر هنا.' : 'Watch any live stream to build your history.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {topWatchedChannels.map((item, idx) => (
                  <div
                    key={item.slug}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl rf-surface-soft"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-xl bg-purple-600/20 text-purple-700 dark:text-purple-300 text-xs font-tabular font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{item.name}</div>
                        <div className="text-[11px] text-purple-700/75 dark:text-purple-200/75 truncate">
                          {item.category} · <span className="font-tabular">{item.count}</span>{' '}
                          {lang === 'ar' ? 'جلسة' : 'sessions'}
                        </div>
                      </div>
                    </div>
                    {onWatchSlug && (
                      <button
                        type="button"
                        onClick={() => onWatchSlug(item.slug)}
                        className="min-h-[34px] px-3 py-1 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 shrink-0"
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                        <span>{t.watchNow}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rf-surface rf-glass rounded-3xl p-6 space-y-4">
            <h2 className="font-display-rf text-base font-bold">
              {lang === 'ar' ? 'تصنيفاتك المفضلة' : 'Favorite Categories'}
            </h2>
            {favoriteCategories.length === 0 ? (
              <p className="text-xs text-purple-700/70 dark:text-purple-200/70">
                {lang === 'ar' ? 'أضف ستريمرز للمفضلة لتحليل اهتماماتك.' : 'Add favorite streamers to view your category mix.'}
              </p>
            ) : (
              <div className="space-y-3">
                {favoriteCategories.map((cat) => {
                  const pct = Math.round((cat.count / Math.max(1, favorites.length)) * 100);
                  return (
                    <div key={cat.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="truncate">{cat.name}</span>
                        <span className="font-tabular text-purple-700/75 dark:text-purple-200/75">
                          {cat.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-purple-200/70 dark:bg-purple-900/50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
