import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Bookmark,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Folder,
  Gift,
  ImagePlus,
  Loader2,
  LogOut,
  MessageCircle,
  Newspaper,
  Save,
  Scale,
  Send,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  UserPlus,
} from 'lucide-react';
import {
  ACHIEVEMENT_BADGES,
  BANNER_PRESETS,
  COLOR_CLASS_MAP,
  DAILY_QUESTS,
  FRAME_CLASS_MAP,
  RESPECT_SHOP_ITEMS,
} from '../../lib/communityGamification';
import { uploadCommunityMedia } from '../../lib/communityMediaUpload';
import {
  formatCooldownDuration,
  getHandleCooldownState,
} from '../../lib/identityPolicy';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import {
  CATEGORY_LABELS,
  SCHEMA_LIMITS,
  computeLevelFromXp,
  sanitizeSafeMediaUrl,
} from '../../types/community';
export type LegalDocTab = 'privacy' | 'terms' | 'rules';
import { PWAInstallButton } from '../PWAInstallButton';

interface AccountViewProps {
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
  onOpenLegal: (tab: LegalDocTab) => void;
}

type ProfileTab = 'posts' | 'group' | 'bookmarks' | 'gamification' | 'edit';

const BOOKMARK_FOLDERS = ['عام', 'بثوث', 'أخبار', 'مهم'] as const;

export const AccountView: React.FC<AccountViewProps> = ({
  onOpenAuth,
  onOpenAdmin,
  onOpenLegal,
}) => {
  const {
    firebaseUser,
    isVerified,
    needsVerification,
    isAdmin,
    isModerator,
    isBanned,
    isMuted,
    userPublic,
    userPrivate,
    updateMyProfile,
    updateProfileExtras,
    claimDailyCheckIn,
    purchaseShopItem,
    sendPointGift,
    justJoinedWelcome,
    dismissWelcome,
    signOut,
  } = useAuth();
  const {
    posts,
    groupMessages,
    kickChannels,
    bookmarkedIds,
    bookmarkFolders,
    toggleBookmark,
    moveBookmarkFolder,
  } = useCommunity();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [showPrivacySheet, setShowPrivacySheet] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showPublicActivity, setShowPublicActivity] = useState(true);

  // Extras (#4, #19, #71, #72)
  const [bannerUrl, setBannerUrl] = useState('none');
  const [favoriteStreamerSlug, setFavoriteStreamerSlug] = useState('');
  const [socialKick, setSocialKick] = useState('');
  const [socialDiscord, setSocialDiscord] = useState('');
  const [socialX, setSocialX] = useState('');
  const [allowDMs, setAllowDMs] = useState(true);

  const [bookmarkFolderFilter, setBookmarkFolderFilter] = useState<string>('الكل');
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);

  // Gift Respect Points (#7)
  const [giftHandle, setGiftHandle] = useState('');
  const [giftAmount, setGiftAmount] = useState(25);
  const [giftNote, setGiftNote] = useState('');
  const [sendingGift, setSendingGift] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [shopBusyId, setShopBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCooldown = useMemo(() => {
    const changedMs =
      userPublic?.handleChangedAt &&
      typeof userPublic.handleChangedAt.toMillis === 'function'
        ? userPublic.handleChangedAt.toMillis()
        : null;
    return getHandleCooldownState(changedMs, firebaseUser?.email, nowMs);
  }, [userPublic?.handleChangedAt, firebaseUser?.email, nowMs]);

  useEffect(() => {
    if (userPublic) {
      setDisplayName(userPublic.displayName);
      setHandle(userPublic.handle);
      setBio(userPublic.bio);
      setAvatarUrl(userPublic.avatarUrl || '');
      setShowPublicActivity(userPublic.showPublicActivity ?? true);
      setBannerUrl(userPublic.bannerUrl || 'none');
      setFavoriteStreamerSlug(userPublic.favoriteStreamerSlug || '');
      setSocialKick(userPublic.socialLinks?.kick || '');
      setSocialDiscord(userPublic.socialLinks?.discord || '');
      setSocialX(userPublic.socialLinks?.x || '');
      setAllowDMs(userPublic.allowDMs !== false);
    }
  }, [userPublic]);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [avatarUrl]);

  const savedPosts = useMemo(
    () => posts.filter((p) => bookmarkedIds.has(p.id)),
    [posts, bookmarkedIds]
  );

  const filteredSavedPosts = useMemo(() => {
    if (bookmarkFolderFilter === 'الكل') return savedPosts;
    return savedPosts.filter((p) => (bookmarkFolders[p.id] || 'عام') === bookmarkFolderFilter);
  }, [savedPosts, bookmarkFolderFilter, bookmarkFolders]);

  const myPosts = useMemo(
    () => (firebaseUser ? posts.filter((p) => p.authorId === firebaseUser.uid) : []),
    [posts, firebaseUser]
  );

  const myMessages = useMemo(
    () =>
      firebaseUser
        ? groupMessages.filter((m) => m.authorId === firebaseUser.uid).slice(-15).reverse()
        : [],
    [groupMessages, firebaseUser]
  );

  if (!firebaseUser) {
    return (
      <section className="max-w-xl mx-auto rounded-2xl bg-[#19181F] border border-white/10 p-6 sm:p-8 text-center space-y-5">
        <div className="w-20 h-20 rounded-full bg-[#08080B] border-2 border-[#9730FF] respect-logo-glow text-[#9730FF] flex items-center justify-center mx-auto">
          <User className="w-9 h-9" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[#F5F4F9]">حسابك في مجتمع ريسبكت</h1>
          <p className="text-sm text-zinc-400">
            سجّل الدخول أو أنشئ حسابك الشخصي لإدارة هويتك، صورتك، وحفظ منشوراتك وتخصيص تنبيهاتك.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full sm:w-auto min-h-[44px] px-8 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          تسجيل الدخول / إنشاء حساب
        </button>
        <div className="pt-2 text-right">
          <PWAInstallButton lang="ar" />
        </div>
      </section>
    );
  }

  if (needsVerification) {
    return (
      <section className="max-w-xl mx-auto rounded-2xl bg-[#19181F] border border-white/10 p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-[#F5F4F9]">الحساب بانتظار تأكيد البريد الإلكتروني</h2>
        <p className="text-sm text-zinc-400">
          تم تسجيل دخولك بالبريد <strong className="text-white">{firebaseUser.email}</strong>. أكّد بريدك لتفعيل ملفك الشخصي بالكامل.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="min-h-[44px] px-6 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          فتح نافذة تأكيد البريد
        </button>
      </section>
    );
  }

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setErrorMsg('');
    setMessage('');
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadCommunityMedia(file, firebaseUser.uid, 'avatars');
      setAvatarUrl(uploaded.url);
      await updateMyProfile(displayName, handle, bio, uploaded.url, showPublicActivity);
      setMessage('تم رفع صورة الحساب وتحديث ملفك الشخصي بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setErrorMsg('');
    setMessage('');
    setUploadingBanner(true);
    try {
      const uploaded = await uploadCommunityMedia(file, firebaseUser.uid, 'banners');
      setBannerUrl(uploaded.url);
      await updateProfileExtras({ bannerUrl: uploaded.url });
      setMessage('تم رفع غلاف الملف الشخصي بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رفع الغلاف.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setErrorMsg('');
    try {
      await updateMyProfile(displayName, handle, bio, avatarUrl, showPublicActivity);
      await updateProfileExtras({
        bannerUrl,
        favoriteStreamerSlug,
        socialLinks: {
          kick: socialKick.trim(),
          discord: socialDiscord.trim(),
          x: socialX.trim(),
        },
        allowDMs,
      });
      setMessage('تم حفظ تحديثات ملفك الشخصي وهويتك بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ التعديلات.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublicActivity = async () => {
    const nextVal = !showPublicActivity;
    setShowPublicActivity(nextVal);
    setErrorMsg('');
    setMessage('');
    try {
      await updateMyProfile(displayName, handle, bio, avatarUrl, nextVal);
      setMessage(
        nextVal ? 'أصبحت مساهماتك العامة ظاهرة للآخرين.' : 'تم إخفاء مساهماتك العامة عن الآخرين.'
      );
    } catch (err) {
      setShowPublicActivity(!nextVal);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث إعداد الخصوصية.');
    }
  };

  const handleDailyCheckIn = async () => {
    setClaimingDaily(true);
    setErrorMsg('');
    setMessage('');
    try {
      const res = await claimDailyCheckIn();
      setMessage(
        `تم تسجيل حضورك اليومي (سلسلة ${res.streakDays} يوم)! حصلت على +${res.earnedXp} XP و +${res.earnedPoints} نقطة ريسبكت مجانية.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الحضور اليومي.');
    } finally {
      setClaimingDaily(false);
    }
  };

  const handleShopAction = async (itemId: string) => {
    setShopBusyId(itemId);
    setErrorMsg('');
    setMessage('');
    try {
      await purchaseShopItem(itemId);
      setMessage('تم التجهيز بنجاح في ملفك الشخصي!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام العملية في المتجر.');
    } finally {
      setShopBusyId(null);
    }
  };

  const handleShareMyProfile = async () => {
    const url = `${window.location.origin}/?member=${encodeURIComponent(firebaseUser.uid)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // Clipboard ignored cleanly
    }
  };

  const handleCopyReferralLink = async () => {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(firebaseUser.uid)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedReferral(true);
      setTimeout(() => setCopiedReferral(false), 2000);
    } catch {
      // Clipboard ignored cleanly
    }
  };

  const handleSendGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingGift(true);
    setErrorMsg('');
    setMessage('');
    try {
      const res = await sendPointGift(giftHandle, giftAmount, giftNote);
      setGiftHandle('');
      setGiftNote('');
      setMessage(`تم إرسال ${res.amount} نقطة Respect إلى ${res.toName} بنجاح!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال النقاط.');
    } finally {
      setSendingGift(false);
    }
  };

  const handleRemoveBookmark = async (postId: string) => {
    setErrorMsg('');
    try {
      await toggleBookmark(postId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إزالة المحفوظ.');
    }
  };

  const joinedLabel = userPublic?.joinedAt?.toDate
    ? new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(userPublic.joinedAt.toDate())
    : 'الآن';

  const roleLabel = isAdmin ? 'مسؤول عام' : isModerator ? 'مشرف' : 'عضو مجتمع';
  const accountStatusLabel = isBanned ? 'محظور' : isMuted ? 'مكتوم مؤقتاً' : 'نشط';

  const xp = userPublic?.xp ?? 0;
  const respectPoints = userPublic?.respectPoints ?? 0;
  const levelInfo = computeLevelFromXp(xp);
  const frameClass = userPublic?.equippedFrame ? FRAME_CLASS_MAP[userPublic.equippedFrame] || '' : '';
  const colorClass = userPublic?.equippedColor
    ? COLOR_CLASS_MAP[userPublic.equippedColor] || 'text-[#F5F4F9]'
    : 'text-[#F5F4F9]';

  const todayIso = new Date().toISOString().slice(0, 10);
  const checkedInToday = userPublic?.lastCheckInDay === todayIso;
  const claimedTodaySet = new Set(userPublic?.claimedDailyQuests || []);

  const presetBanner = BANNER_PRESETS.find((b) => b.id === (userPublic?.bannerUrl || bannerUrl));
  const customBanner =
    !presetBanner && (userPublic?.bannerUrl || bannerUrl)
      ? sanitizeSafeMediaUrl(userPublic?.bannerUrl || bannerUrl)
      : '';

  return (
    <section className="w-full max-w-6xl mx-auto space-y-5">
      {/* Centered Profile Header with Custom Banner (#71) */}
      <div className="rounded-2xl bg-[#19181F] border border-white/10 overflow-hidden">
        <div
          className="h-28 sm:h-32 w-full relative p-4 flex items-start justify-between"
          style={{
            background: presetBanner
              ? presetBanner.css
              : customBanner
              ? `url(${customBanner}) center / cover no-repeat`
              : BANNER_PRESETS[0].css,
          }}
        >
          <div className="flex items-center gap-2 z-10">
            <button
              type="button"
              onClick={() => setShowPrivacySheet((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[#08080B]/85 hover:bg-[#08080B] border border-white/15 px-3 text-xs font-medium text-zinc-200 cursor-pointer backdrop-blur-sm"
            >
              <Settings className="w-3.5 h-3.5 text-[#9730FF]" />
              <span>الخصوصية</span>
            </button>
            <button
              type="button"
              onClick={handleShareMyProfile}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[#08080B]/85 hover:bg-[#08080B] border border-white/15 px-3 text-xs font-medium text-zinc-200 cursor-pointer backdrop-blur-sm"
            >
              <Share2 className="w-3.5 h-3.5 text-[#50A6FF]" />
              <span>{copiedShare ? 'تم النسخ' : 'مشاركة'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="z-10 min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[#08080B]/85 hover:bg-[#08080B] border border-white/15 px-3 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer backdrop-blur-sm"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>

          <div className="absolute inset-0 bg-gradient-to-t from-[#19181F] via-transparent to-black/30 pointer-events-none" />
        </div>

        <div className="px-5 sm:px-7 pb-6 -mt-12 flex flex-col items-center text-center space-y-3.5 relative z-10">
          <div
            className="relative"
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
              void handleAvatarUpload(synthetic);
            }}
          >
            <div
              title="انقر أو اسحب صورة وأفلتها هنا لتغيير صورة الحساب"
              className={`w-24 h-24 rounded-full bg-[#08080B] border-2 border-[#9730FF] respect-logo-glow overflow-hidden flex items-center justify-center ${frameClass}`}
            >
              {avatarUrl && !avatarImgFailed ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-10 h-10 text-[#9730FF]" />
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              title="تغيير صورة الحساب من جهازك أو بالسحب والإفلات"
              className="absolute -bottom-1 -left-1 w-9 h-9 rounded-full bg-[#9730FF] hover:bg-[#8220E8] border-2 border-[#19181F] text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 justify-center flex-wrap">
              <h1 className={`text-xl sm:text-2xl font-extrabold ${colorClass}`}>
                {userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت'}
              </h1>
              {isVerified && <CheckCircle2 className="w-4 h-4 text-[#9730FF] shrink-0" />}
              <span className="px-2 py-0.5 rounded-full bg-[#9730FF]/20 border border-[#9730FF]/40 text-[11px] font-bold text-[#C084FC]">
                Lv.{levelInfo.level}
              </span>
            </div>
            <div className="text-xs sm:text-sm text-zinc-400 font-mono-num" dir="ltr">
              @{userPublic?.handle || 'respect'}
            </div>
          </div>

          {/* Unboxed Metadata */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-400">
            <span className="text-[#9730FF] font-semibold">{roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                isBanned
                  ? 'text-red-400 font-semibold'
                  : isMuted
                  ? 'text-amber-400 font-semibold'
                  : 'text-emerald-400'
              }
            >
              {accountStatusLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300 font-semibold inline-flex items-center gap-1">
              <Coins className="w-3.5 h-3.5" />
              {respectPoints} نقطة مجانية
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              انضم {joinedLabel}
            </span>
          </div>

          {userPublic?.favoriteStreamerSlug && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
              <Star className="w-3 h-3 fill-current" />
              <span>ستريمري المفضل: {userPublic.favoriteStreamerSlug}</span>
            </div>
          )}

          {userPublic?.bio && (
            <p className="text-sm text-zinc-300 max-w-md leading-relaxed whitespace-pre-wrap">
              {userPublic.bio}
            </p>
          )}

          {/* Real Activity Counters */}
          <div className="grid grid-cols-4 gap-2 sm:gap-5 pt-3 border-t border-white/10 w-full max-w-md">
            <div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-[#F5F4F9]">
                {myPosts.length}
              </div>
              <div className="text-[11px] text-zinc-400">منشوراتي</div>
            </div>
            <div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-[#F5F4F9]">
                {myMessages.length}
              </div>
              <div className="text-[11px] text-zinc-400">في القروب</div>
            </div>
            <div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-[#F5F4F9]">
                {savedPosts.length}
              </div>
              <div className="text-[11px] text-zinc-400">المحفوظات</div>
            </div>
            <div>
              <div className="font-mono-num text-base sm:text-lg font-bold text-[#C084FC]">
                {userPublic?.followersCount ?? 0}
              </div>
              <div className="text-[11px] text-zinc-400">متابِع</div>
            </div>
          </div>

          {/* Primary CTA Row */}
          <div className="w-full max-w-md flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className="flex-1 min-h-[42px] rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              تعديل الملف والهوية
            </button>

            <button
              type="button"
              disabled={claimingDaily || checkedInToday}
              onClick={handleDailyCheckIn}
              className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                checkedInToday
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-[#08080B] hover:bg-white/5 border-[#9730FF]/50 text-[#C084FC]'
              }`}
            >
              <Flame className="w-4 h-4" />
              <span>{checkedInToday ? `حضور اليوم ✓ (${userPublic?.streakDays ?? 1})` : 'حضور يومي +XP'}</span>
            </button>

            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[42px] px-4 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-xs font-semibold text-[#F5F4F9] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <Shield className="w-4 h-4 text-[#9730FF]" />
                <span>الإدارة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Non-intrusive Welcome Corner for New Members (#12) */}
      {justJoinedWelcome && (
        <div className="rounded-2xl bg-[#121118] border border-[#9730FF]/40 p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#9730FF] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>ركن الترحيب السريع بك في مجتمع ريسبكت</span>
              </div>
              <p className="text-xs text-zinc-300 mt-1">
                خطوات سريعة للانطلاق بهدوء بدون إزعاج الآخرين:
              </p>
            </div>
            <button
              type="button"
              onClick={dismissWelcome}
              className="text-[11px] text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              إخفاء
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-zinc-300">
            <div className="rounded-xl bg-[#08080B] border border-white/10 p-2.5">
              1. اضغط على «حضور يومي +XP» أعلاه لبناء سلسلتك المجانية.
            </div>
            <div className="rounded-xl bg-[#08080B] border border-white/10 p-2.5">
              2. اختر الستريمر المفضل لديك من تبويب «البيانات» ليظهر في هويتك.
            </div>
            <div className="rounded-xl bg-[#08080B] border border-white/10 p-2.5">
              3. شارك رابط دعوتك لتربح أنت وصديقك +50 XP و +50 نقطة.
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Privacy & Policies Card */}
      {showPrivacySheet && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F5F4F9]">الخصوصية والسياسات والتطبيق</h2>
            <button
              type="button"
              onClick={() => setShowPrivacySheet(false)}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              إغلاق
            </button>
          </div>

          <button
            type="button"
            onClick={handleTogglePublicActivity}
            className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl bg-[#08080B] border border-white/10 px-4 py-3 text-right hover:border-white/20 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-sm font-semibold text-[#F5F4F9]">إظهار مساهماتي في ملفي العام</div>
              <div className="text-xs text-zinc-400">
                عند الإيقاف لن تظهر مشاركاتك عند فتح بطاقة ملفك للآخرين.
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                showPublicActivity ? 'text-[#9730FF]' : 'text-zinc-500'
              }`}
            >
              {showPublicActivity ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>{showPublicActivity ? 'ظاهر' : 'مخفي'}</span>
            </span>
          </button>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
              <Scale className="w-3.5 h-3.5 text-[#9730FF]" />
              <span>السياسات والقواعد</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="min-h-[40px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs font-medium text-zinc-200 cursor-pointer"
              >
                الخصوصية
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="min-h-[40px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs font-medium text-zinc-200 cursor-pointer"
              >
                الشروط
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('rules')}
                className="min-h-[40px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs font-medium text-zinc-200 cursor-pointer"
              >
                القواعد
              </button>
            </div>
          </div>

          <PWAInstallButton lang="ar" />
        </div>
      )}

      {/* Feedback */}
      {message && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* TikTok-Style Underline Tab Bar */}
      <div className="flex overflow-x-auto no-scrollbar sm:grid sm:grid-cols-5 border-b border-white/10">
        {(
          [
            { id: 'posts', label: 'المنشورات' },
            { id: 'group', label: 'في القروب' },
            { id: 'bookmarks', label: 'المحفوظات' },
            { id: 'gamification', label: 'نقاطي والمتجر' },
            { id: 'edit', label: 'البيانات' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[44px] min-w-[92px] flex-1 px-3 sm:px-0 whitespace-nowrap shrink-0 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                active ? 'text-[#F5F4F9]' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-0 inset-x-3 sm:inset-x-4 h-0.5 bg-[#9730FF] rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MY POSTS */}
      {activeTab === 'posts' && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
          {myPosts.length === 0 ? (
            <p className="text-xs text-zinc-400 py-8 text-center">
              لم تنشر أي منشورات أو نقاشات بعد.
            </p>
          ) : (
            myPosts.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[#08080B] border border-white/10 p-3.5 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[11px] text-[#9730FF] font-medium">
                  <Newspaper className="w-3.5 h-3.5" />
                  <span>{CATEGORY_LABELS[p.category]}</span>
                </div>
                <div className="text-sm font-semibold text-[#F5F4F9]">{p.title}</div>
                <p className="text-xs text-zinc-400 line-clamp-2">{p.content}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: MY GROUP MESSAGES */}
      {activeTab === 'group' && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
          {myMessages.length === 0 ? (
            <p className="text-xs text-zinc-400 py-8 text-center">
              لم تشارك برسائل في القروب الرئيسي بعد.
            </p>
          ) : (
            myMessages.map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-[#08080B] border border-white/10 p-3.5 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[11px] text-[#50A6FF] font-medium">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>رسالة في القروب الرئيسي</span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-200 line-clamp-2">
                  {m.text || m.linkTitle || 'مرفق وسائط'}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: SAVED BOOKMARKS WITH FOLDERS (#50) */}
      {activeTab === 'bookmarks' && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['الكل', ...BOOKMARK_FOLDERS] as const).map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setBookmarkFolderFilter(folder)}
                className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  bookmarkFolderFilter === folder
                    ? 'bg-[#9730FF] text-white'
                    : 'bg-[#08080B] border border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                <Folder className="w-3 h-3" />
                <span>{folder}</span>
              </button>
            ))}
          </div>

          {filteredSavedPosts.length === 0 ? (
            <p className="text-xs text-zinc-400 py-8 text-center">
              لا توجد منشورات محفوظة في هذا المجلد. استخدم أيقونة الحفظ على أي خبر أو بث للرجوع إليه لاحقاً.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredSavedPosts.map((post) => {
                const currentFolder = bookmarkFolders[post.id] || 'عام';
                return (
                  <div
                    key={post.id}
                    className="rounded-xl bg-[#08080B] border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#9730FF]">
                        <Bookmark className="w-3 h-3" />
                        <span>{CATEGORY_LABELS[post.category]}</span>
                        <span className="text-zinc-500">· مجلد: {currentFolder}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#F5F4F9] truncate">{post.title}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={currentFolder}
                        onChange={(e) => {
                          setErrorMsg('');
                          void moveBookmarkFolder(post.id, e.target.value).catch((err) =>
                            setErrorMsg(err instanceof Error ? err.message : 'تعذر تغيير المجلد.')
                          );
                        }}
                        className="min-h-[32px] rounded-lg bg-[#19181F] border border-white/10 px-2 text-[11px] text-zinc-200"
                      >
                        {BOOKMARK_FOLDERS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveBookmark(post.id)}
                        className="text-xs text-zinc-400 hover:text-red-400 shrink-0 cursor-pointer"
                      >
                        إزالة
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: GAMIFICATION, DAILY QUESTS, BADGES & FREE RESPECT SHOP (#31-#39) */}
      {activeTab === 'gamification' && (
        <div className="space-y-4">
          {/* XP Level & Free Points Card */}
          <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#F5F4F9] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#9730FF]" />
                  <span>المستوى {levelInfo.level} · {xp} XP</span>
                </h2>
                <p className="text-xs text-zinc-400">
                  تكتسب XP ونقاط Respect مجانية تلقائياً من تفاعلك وحضورك اليومي (بدون أي دفع أو عملات مدفوعة).
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#08080B] border border-amber-500/30 text-right">
                <div className="text-[10px] text-zinc-400">رصيدك المجاني</div>
                <div className="font-mono-num text-sm font-bold text-amber-300">{respectPoints} نقطة</div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono-num text-zinc-400">
                <span>التقدم للمستوى {levelInfo.level + 1}</span>
                <span>{levelInfo.progressPct}% ({levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP)</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#08080B] overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-l from-[#C084FC] to-[#9730FF] transition-all"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Weekly Interactive Activity Analytics (#19) */}
          <div className="rounded-2xl bg-[#121118] border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#F5F4F9] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#9730FF]" />
                <span>ملخص نشاطك التفاعلي في المجتمع</span>
              </h3>
              <span className="text-[11px] text-zinc-400 font-mono-num">
                السلسلة: {userPublic?.streakDays ?? 0} يوم
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                {
                  label: 'رسائل القروب',
                  val: myMessages.length,
                  max: Math.max(10, myMessages.length),
                  accent: 'bg-[#9730FF]',
                },
                {
                  label: 'المنشورات',
                  val: myPosts.length,
                  max: Math.max(6, myPosts.length),
                  accent: 'bg-emerald-400',
                },
                {
                  label: 'المحفوظات',
                  val: savedPosts.length,
                  max: Math.max(8, savedPosts.length),
                  accent: 'bg-[#50A6FF]',
                },
                {
                  label: 'الدعوات المقبولة',
                  val: userPublic?.referralCount ?? 0,
                  max: Math.max(5, userPublic?.referralCount ?? 0),
                  accent: 'bg-amber-400',
                },
              ].map((stat) => {
                const pct = Math.min(100, Math.max(8, Math.round((stat.val / stat.max) * 100)));
                return (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">{stat.label}</span>
                      <span className="font-mono-num font-extrabold text-white">{stat.val}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${stat.accent}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gift Respect Points (#7) & Friend Referral Invite (#9) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <form
              onSubmit={handleSendGift}
              className="rounded-2xl bg-[#121118] border border-white/10 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F5F4F9] flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-amber-300" />
                  <span>إهداء نقاط Respect لعضو</span>
                </h3>
                <span className="text-[11px] font-mono-num text-zinc-400">10 – 1000</span>
              </div>
              <input
                type="text"
                required
                dir="ltr"
                value={giftHandle}
                onChange={(e) => setGiftHandle(e.target.value)}
                placeholder="@handle أو معرّف العضو"
                className="w-full min-h-[40px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white text-left"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {[10, 25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setGiftAmount(amt)}
                    className={`px-2.5 py-1 rounded-lg font-mono-num text-[11px] font-bold border cursor-pointer transition-colors ${
                      giftAmount === amt
                        ? 'bg-[#9730FF] border-[#9730FF] text-white'
                        : 'bg-[#08080B] border-white/10 text-zinc-300'
                    }`}
                  >
                    {amt}
                  </button>
                ))}
                <input
                  type="number"
                  min={10}
                  max={1000}
                  value={giftAmount}
                  onChange={(e) => setGiftAmount(Math.max(10, Math.min(1000, Number(e.target.value) || 10)))}
                  className="flex-1 min-w-[70px] min-h-[32px] rounded-lg bg-[#08080B] border border-white/10 px-2 text-xs text-center font-mono-num text-white"
                />
              </div>
              <input
                type="text"
                maxLength={120}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="رسالة قصيرة مع الهدية (اختياري)..."
                className="w-full min-h-[38px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={sendingGift || respectPoints < giftAmount}
                className="w-full min-h-[40px] rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-45 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingGift ? 'جاري الإرسال...' : `إهداء ${giftAmount} نقطة الآن`}</span>
              </button>
            </form>

            <div className="rounded-2xl bg-[#121118] border border-white/10 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#F5F4F9] flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#9730FF]" />
                    <span>دعوة الأصدقاء</span>
                  </h3>
                  <span className="px-2 py-0.5 rounded-lg bg-[#9730FF]/15 border border-[#9730FF]/35 text-[11px] font-mono-num font-bold text-[#C084FC]">
                    مدعوون: {userPublic?.referralCount ?? 0}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  شارك رابط دعوتك الشخصي — عند انضمام صديقك وتفعيل حسابه تحصلان معاً على{' '}
                  <strong className="text-amber-300">+50 XP و +50 نقطة مجانية</strong> تلقائياً.
                </p>
              </div>
              <div className="space-y-2">
                <div
                  dir="ltr"
                  className="rounded-xl bg-[#08080B] border border-white/10 px-3 py-2 text-[11px] font-mono-num text-zinc-300 truncate"
                >
                  {`${window.location.origin}/?ref=${firebaseUser.uid}`}
                </div>
                <button
                  type="button"
                  onClick={handleCopyReferralLink}
                  className="w-full min-h-[40px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-[#9730FF]/45 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedReferral ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#9730FF]" />}
                  <span>{copiedReferral ? 'تم نسخ رابط الدعوة!' : 'نسخ رابط الدعوة الشخصي'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Daily Quests (#31) */}
          <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F5F4F9]">المهام اليومية</h3>
            <div className="space-y-2">
              {DAILY_QUESTS.map((q) => {
                const done =
                  (q.id === 'daily_checkin' && checkedInToday) ||
                  claimedTodaySet.has(`${todayIso}:${q.id}`);
                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                      done
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-[#08080B] border-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#F5F4F9]">{q.title}</div>
                      <div className="text-[11px] text-zinc-400 font-mono-num">
                        +{q.rewardXp} XP · +{q.rewardPoints} نقطة
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold inline-flex items-center gap-1 ${
                        done ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4" /> : null}
                      <span>{done ? 'مكتملة' : 'قيد الإنجاز'}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Achievement Badges (#32) */}
          <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F5F4F9] flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#9730FF]" />
              <span>أوسمة الإنجاز</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ACHIEVEMENT_BADGES.map((b) => {
                const unlocked = (userPublic?.badges || []).includes(b.id);
                return (
                  <div
                    key={b.id}
                    className={`rounded-xl border p-3 space-y-1 transition-colors ${
                      unlocked
                        ? 'bg-[#9730FF]/12 border-[#9730FF]/45'
                        : 'bg-[#08080B] border-white/10 opacity-55'
                    }`}
                  >
                    <div className="text-lg">{b.emoji}</div>
                    <div className="text-xs font-bold text-[#F5F4F9]">{b.label}</div>
                    <p className="text-[11px] text-zinc-400">{b.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Free Respect Shop (#34, #73) */}
          <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F5F4F9]">متجر التخصيص المجاني (بنقاط Respect المكتسبة)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {RESPECT_SHOP_ITEMS.map((item) => {
                const owned = (userPublic?.unlockedShopIds || []).includes(item.id);
                const equipped =
                  (item.kind === 'frame' && userPublic?.equippedFrame === item.id) ||
                  (item.kind === 'color' && userPublic?.equippedColor === item.id);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#08080B] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div
                        className={`text-xs sm:text-sm font-bold truncate ${
                          item.kind === 'color' ? item.previewClass : 'text-[#F5F4F9]'
                        }`}
                      >
                        {item.name}
                      </div>
                      <p className="text-[11px] text-zinc-400">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={shopBusyId === item.id}
                      onClick={() => handleShopAction(item.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                        equipped
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                          : owned
                          ? 'bg-[#9730FF]/20 border border-[#9730FF]/40 text-[#C084FC]'
                          : 'bg-[#9730FF] hover:bg-[#8220E8] text-white'
                      }`}
                    >
                      {shopBusyId === item.id
                        ? '...'
                        : equipped
                        ? 'مُجهّز ✓'
                        : owned
                        ? 'تجهيز'
                        : `فتح (${item.cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EDIT PROFILE & EXTRAS */}
      {activeTab === 'edit' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-5"
        >
          <div className="text-xs text-zinc-400">
            البريد المسجل:{' '}
            <span className="text-zinc-200 font-mono-num" dir="ltr">
              {userPrivate?.email || firebaseUser.email}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">الاسم الظاهر</label>
              <input
                type="text"
                required
                minLength={SCHEMA_LIMITS.DISPLAY_NAME_MIN}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-zinc-300">المعرّف (@handle)</label>
                {handleCooldown.isExempt ? (
                  <span className="text-[10px] font-bold text-amber-300">مستثنى (المؤسس)</span>
                ) : !handleCooldown.canChange ? (
                  <span className="text-[10px] font-bold text-amber-300 font-tabular">
                    يتاح خلال {formatCooldownDuration(handleCooldown.msLeft, 'ar')}
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-400">مرة كل يومين (48 ساعة)</span>
                )}
              </div>
              <input
                type="text"
                required
                dir="ltr"
                minLength={SCHEMA_LIMITS.HANDLE_MIN}
                maxLength={SCHEMA_LIMITS.HANDLE_MAX}
                disabled={!handleCooldown.canChange}
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-sm text-white text-left disabled:opacity-50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">نبذة تعريفية</label>
            <textarea
              rows={3}
              maxLength={SCHEMA_LIMITS.BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="أضف نبذة قصيرة عن اهتماماتك..."
              className="w-full rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3.5 text-sm text-white placeholder:text-zinc-600"
            />
          </div>

          {/* Favorite Streamer (#4) & Banner Picker (#71) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">الستريمر المفضل على KICK</label>
              <select
                value={favoriteStreamerSlug}
                onChange={(e) => setFavoriteStreamerSlug(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-sm text-white"
              >
                <option value="">بدون تحديد</option>
                {kickChannels.map((ch) => (
                  <option key={ch.slug} value={ch.slug}>
                    {ch.displayName} ({ch.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">خلفية الغلاف (Banner)</label>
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
                  void handleBannerUpload(synthetic);
                }}
                className="flex gap-2 rounded-xl border border-dashed border-[#9730FF]/35 p-1"
              >
                <select
                  value={BANNER_PRESETS.some((p) => p.id === bannerUrl) ? bannerUrl : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setBannerUrl(e.target.value);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white"
                >
                  {BANNER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  {!BANNER_PRESETS.some((p) => p.id === bannerUrl) && (
                    <option value="custom">صورة مخصصة مرفوعة</option>
                  )}
                </select>
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleBannerUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingBanner}
                  onClick={() => bannerInputRef.current?.click()}
                  title="رفع بانر من جهازك أو اسحب صورة وأفلتها هنا"
                  className="min-h-[42px] px-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {uploadingBanner ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                  ) : (
                    <ImagePlus className="w-4 h-4 text-[#9730FF]" />
                  )}
                  <span>رفع / إفلات</span>
                </button>
              </div>
            </div>
          </div>

          {/* Linked Socials (#72) */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-zinc-300">روابط حساباتك (اختياري)</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="url"
                dir="ltr"
                value={socialKick}
                onChange={(e) => setSocialKick(e.target.value)}
                placeholder="https://kick.com/..."
                className="min-h-[40px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white text-left"
              />
              <input
                type="text"
                dir="ltr"
                value={socialDiscord}
                onChange={(e) => setSocialDiscord(e.target.value)}
                placeholder="Discord @username"
                className="min-h-[40px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white text-left"
              />
              <input
                type="url"
                dir="ltr"
                value={socialX}
                onChange={(e) => setSocialX(e.target.value)}
                placeholder="https://x.com/..."
                className="min-h-[40px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white text-left"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={allowDMs}
              onChange={(e) => setAllowDMs(e.target.checked)}
              className="accent-[#9730FF] w-4 h-4"
            />
            <span>السماح لأعضاء المجتمع بإرسال رسائل خاصة لي</span>
          </label>

          <button
            type="submit"
            disabled={saving || !isVerified}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
          </button>
        </form>
      )}

      {/* Permanent Account Save Status (#20 — No data export) */}
      <div className="rounded-xl bg-[#121118] border border-white/10 px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          بيانات حسابك، نقاطك، أوسمتك، ومحفوظاتك محفوظة ومؤمّنة بشكل دائم ومباشر في حسابك السحابي.
        </span>
      </div>
    </section>
  );
};
