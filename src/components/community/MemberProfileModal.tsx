import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  Calendar,
  CheckCircle2,
  EyeOff,
  HelpCircle,
  Mail,
  MessageCircle,
  Newspaper,
  Share2,
  Shield,
  ShieldAlert,
  Star,
  User,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ACHIEVEMENT_BADGES,
  BANNER_PRESETS,
  COLOR_CLASS_MAP,
  FRAME_CLASS_MAP,
} from '../../lib/communityGamification';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { CATEGORY_LABELS, UserPublic, computeLevelFromXp, sanitizeSafeHttpUrl, sanitizeSafeMediaUrl } from '../../types/community';

interface MemberProfileModalProps {
  uid: string | null;
  onClose: () => void;
  onOpenDm?: (targetUid: string) => void;
}

type ActivityTab = 'posts' | 'group' | 'qa';

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({ uid, onClose, onOpenDm }) => {
  const { firebaseUser, isVerified, hasPermission, isFollowingMember, toggleFollowMember } = useAuth();
  const { posts, groupMessages, questions, moderateMemberMute, moderateMemberBan, moderateMemberWarn } =
    useCommunity();

  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [modBusy, setModBusy] = useState(false);
  const [modFeedback, setModFeedback] = useState('');
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>('posts');
  const [modReason, setModReason] = useState('مخالفة القواعد');

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setModFeedback('');
      setFollowing(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setModFeedback('');

    Promise.all([
      getDoc(doc(db, 'usersPublic', uid)),
      firebaseUser && firebaseUser.uid !== uid ? isFollowingMember(uid) : Promise.resolve(false),
    ])
      .then(([snap, isFol]) => {
        if (cancelled) return;
        if (snap.exists()) {
          setProfile(snap.data() as UserPublic);
          setFollowing(isFol);
        } else {
          setErrorMsg('لم يتم العثور على الملف العام لهذا العضو.');
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('تعذر تحميل بيانات العضو حالياً.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, firebaseUser, isFollowingMember]);

  const recentPosts = useMemo(() => {
    if (!uid || !profile?.showPublicActivity) return [];
    return posts.filter((p) => p.authorId === uid).slice(0, 6);
  }, [uid, profile, posts]);

  const recentMessages = useMemo(() => {
    if (!uid || !profile?.showPublicActivity) return [];
    return groupMessages.filter((m) => m.authorId === uid).slice(-8).reverse();
  }, [uid, profile, groupMessages]);

  const recentQuestions = useMemo(() => {
    if (!uid || !profile?.showPublicActivity) return [];
    return questions.filter((q) => q.authorId === uid).slice(0, 6);
  }, [uid, profile, questions]);

  if (!uid) return null;

  const isSelf = profile?.uid === firebaseUser?.uid;
  const canMuteOrBan =
    hasPermission('muteOrBan') &&
    Boolean(profile) &&
    !isSelf &&
    profile?.role !== 'admin';

  const isTargetMuted = Boolean(
    profile?.muteUntil?.toMillis && profile.muteUntil.toMillis() > Date.now()
  );

  const handleToggleFollow = async () => {
    if (!profile || !isVerified || isSelf) return;
    setFollowBusy(true);
    try {
      const next = await toggleFollowMember(profile.uid);
      setFollowing(next);
      setProfile((prev) =>
        prev
          ? { ...prev, followersCount: Math.max(0, (prev.followersCount ?? 0) + (next ? 1 : -1)) }
          : prev
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث المتابعة.');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleShareProfile = async () => {
    if (!profile) return;
    const url = `${window.location.origin}/?member=${encodeURIComponent(profile.uid)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // Fallback ignored cleanly
    }
  };

  const handleQuickWarn = async () => {
    if (!profile) return;
    setModBusy(true);
    setErrorMsg('');
    setModFeedback('');
    try {
      const count = await moderateMemberWarn(profile.uid, profile.displayName);
      const refreshed = await getDoc(doc(db, 'usersPublic', profile.uid));
      if (refreshed.exists()) setProfile(refreshed.data() as UserPublic);
      setModFeedback(
        count >= 3
          ? `تحذير رقم ${count}/3 — تم كتم العضو تلقائياً لمدة 24 ساعة!`
          : `تم تسجيل تحذير رقم ${count}/3 للعضو.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال التحذير.');
    } finally {
      setModBusy(false);
    }
  };

  const handleQuickMute = async (hours: number) => {
    if (!profile) return;
    setModBusy(true);
    setErrorMsg('');
    setModFeedback('');
    try {
      await moderateMemberMute(profile.uid, profile.displayName, hours);
      const refreshed = await getDoc(doc(db, 'usersPublic', profile.uid));
      if (refreshed.exists()) setProfile(refreshed.data() as UserPublic);
      const durationLabel = hours === 0.25 ? '15 دقيقة' : `${hours} ساعة`;
      setModFeedback(
        hours > 0
          ? `تم كتم العضو لمدة ${durationLabel} (${modReason}).`
          : 'تم رفع الكتم عن العضو.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ إجراء الكتم.');
    } finally {
      setModBusy(false);
    }
  };

  const handleQuickBan = async (nextBanned: boolean) => {
    if (!profile) return;
    setModBusy(true);
    setErrorMsg('');
    setModFeedback('');
    try {
      await moderateMemberBan(profile.uid, profile.displayName, nextBanned);
      const refreshed = await getDoc(doc(db, 'usersPublic', profile.uid));
      if (refreshed.exists()) setProfile(refreshed.data() as UserPublic);
      setModFeedback(nextBanned ? 'تم حظر العضو من المجتمع.' : 'تم رفع الحظر عن العضو.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ إجراء الحظر.');
    } finally {
      setModBusy(false);
    }
  };

  const joinedLabel = profile?.joinedAt?.toDate
    ? new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(profile.joinedAt.toDate())
    : 'غير متاح';

  const roleLabel =
    profile?.role === 'admin'
      ? 'إدارة المجتمع'
      : profile?.role === 'moderator'
      ? 'مشرف المجتمع'
      : 'عضو ريسبكت';

  const levelInfo = computeLevelFromXp(profile?.xp || 0);
  const frameClass = profile?.equippedFrame ? FRAME_CLASS_MAP[profile.equippedFrame] || '' : '';
  const colorClass = profile?.equippedColor ? COLOR_CLASS_MAP[profile.equippedColor] || 'text-[#F5F4F9]' : 'text-[#F5F4F9]';
  const unlockedBadges = ACHIEVEMENT_BADGES.filter((b) => (profile?.badges || []).includes(b.id));

  const presetBanner = BANNER_PRESETS.find((b) => b.id === profile?.bannerUrl);
  const customBannerUrl = !presetBanner && profile?.bannerUrl ? sanitizeSafeMediaUrl(profile.bannerUrl) : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#19181F] border border-white/10 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-400">الملف العام للعضو</span>
          <div className="flex items-center gap-1.5">
            {profile && (
              <button
                type="button"
                onClick={handleShareProfile}
                title="نسخ رابط الملف الشخصي"
                className="min-h-[34px] px-2.5 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[#9730FF]" />
                <span>{copiedShare ? 'تم النسخ' : 'مشاركة'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {loading ? (
            <div className="py-12 text-center text-xs text-zinc-400">جاري تحميل الملف...</div>
          ) : !profile ? (
            <div className="py-12 text-center text-xs text-red-400">{errorMsg || 'لا توجد بيانات.'}</div>
          ) : (
            <div className="space-y-5 pb-6">
              {/* Custom Banner (#71) */}
              <div
                className="h-24 w-full relative overflow-hidden"
                style={{
                  background: presetBanner
                    ? presetBanner.css
                    : customBannerUrl
                    ? `url(${customBannerUrl}) center / cover no-repeat`
                    : BANNER_PRESETS[0].css,
                }}
              >
                <div className="absolute inset-0 bg-gradient-to-t from-[#19181F] via-transparent to-transparent" />
              </div>

              <div className="px-4 sm:px-6 -mt-14 space-y-5 relative z-10">
                {/* Clean Centered Profile Header */}
                <div className="flex flex-col items-center text-center space-y-2.5">
                  <div
                    className={`w-20 h-20 rounded-full bg-[#08080B] border-2 border-[#9730FF] respect-logo-glow overflow-hidden flex items-center justify-center ${frameClass}`}
                  >
                    {profile.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-8 h-8 text-[#9730FF]" />
                    )}
                  </div>

                  <div>
                    <div className="inline-flex items-center gap-1.5 justify-center">
                      <h3 className={`text-lg font-bold ${colorClass}`}>{profile.displayName}</h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#9730FF]/20 border border-[#9730FF]/40 text-[10px] font-bold text-[#C084FC]">
                        Lv.{levelInfo.level}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-400 font-mono-num mt-0.5" dir="ltr">
                      @{profile.handle}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1 text-[#9730FF] font-semibold">
                      <Shield className="w-3.5 h-3.5" />
                      {roleLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-zinc-300">
                      {profile.followersCount ?? 0} متابع
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      انضم {joinedLabel}
                    </span>
                  </div>

                  {profile.favoriteStreamerSlug && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                      <Star className="w-3 h-3 fill-current" />
                      <span>ستريمره المفضل: {profile.favoriteStreamerSlug}</span>
                    </div>
                  )}

                  {profile.bio && (
                    <p className="text-sm text-zinc-300 leading-relaxed max-w-sm whitespace-pre-wrap">
                      {profile.bio}
                    </p>
                  )}

                  {/* Linked Socials (#72) */}
                  {profile.socialLinks &&
                    (profile.socialLinks.kick || profile.socialLinks.discord || profile.socialLinks.x) && (
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        {profile.socialLinks.kick && sanitizeSafeHttpUrl(profile.socialLinks.kick) && (
                          <a
                            href={sanitizeSafeHttpUrl(profile.socialLinks.kick)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-[#08080B] border border-emerald-500/30 text-[11px] text-emerald-300 hover:bg-emerald-500/10"
                          >
                            KICK
                          </a>
                        )}
                        {profile.socialLinks.discord && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#08080B] border border-indigo-500/30 text-[11px] text-indigo-300">
                            Discord: {profile.socialLinks.discord}
                          </span>
                        )}
                        {profile.socialLinks.x && sanitizeSafeHttpUrl(profile.socialLinks.x) && (
                          <a
                            href={sanitizeSafeHttpUrl(profile.socialLinks.x)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-[#08080B] border border-white/15 text-[11px] text-zinc-200 hover:bg-white/5"
                          >
                            X
                          </a>
                        )}
                      </div>
                    )}

                  {/* Follow & DM Action Row (#19, #76) */}
                  {!isSelf && isVerified && (
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={followBusy}
                        onClick={handleToggleFollow}
                        className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          following
                            ? 'bg-[#08080B] border border-[#9730FF]/50 text-[#C084FC]'
                            : 'bg-[#9730FF] hover:bg-[#8220E8] text-white'
                        }`}
                      >
                        {following ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        <span>{following ? 'متابَع' : 'متابعة'}</span>
                      </button>

                      {profile.allowDMs !== false && onOpenDm && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenDm(profile.uid);
                          }}
                          className="min-h-[38px] px-4 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#50A6FF]" />
                          <span>رسالة خاصة</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Unlocked Achievement Badges (#32) */}
                {unlockedBadges.length > 0 && (
                  <div className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-2">
                    <div className="text-[11px] font-bold text-zinc-400 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-[#9730FF]" />
                      <span>أوسمة الإنجاز</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {unlockedBadges.map((b) => (
                        <span
                          key={b.id}
                          title={b.description}
                          className="px-2.5 py-1 rounded-lg bg-[#19181F] border border-[#9730FF]/35 text-[11px] text-zinc-200 inline-flex items-center gap-1"
                        >
                          <span>{b.emoji}</span>
                          <span>{b.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* In-Community Staff Quick Moderation Panel (#66) */}
                {canMuteOrBan && (
                  <div className="rounded-2xl bg-[#08080B] border border-[#9730FF]/35 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#9730FF]">
                      <span className="inline-flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        <span>إجراءات الإشراف السريع</span>
                      </span>
                      <span className="font-mono-num text-[11px] text-amber-300">
                        الإنذارات: {profile.warningsCount ?? 0}/3
                      </span>
                    </div>

                    {errorMsg && (
                      <div className="text-xs text-red-400 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>{errorMsg}</span>
                      </div>
                    )}
                    {modFeedback && (
                      <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{modFeedback}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-zinc-500">السبب:</span>
                      {['سبام', 'إساءة', 'روابط مخالفة', 'مخالفة القواعد'].map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setModReason(reason)}
                          className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                            modReason === reason
                              ? 'bg-[#9730FF]/20 border-[#9730FF]/50 text-white'
                              : 'bg-[#121118] border-white/10 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={handleQuickWarn}
                        className="min-h-[36px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-semibold text-amber-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>تحذير</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickMute(0.25)}
                        className="min-h-[36px] rounded-xl bg-[#19181F] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                        <span>15د</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickMute(1)}
                        className="min-h-[36px] rounded-xl bg-[#19181F] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                        <span>1س</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickMute(24)}
                        className="min-h-[36px] rounded-xl bg-[#19181F] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                        <span>24س</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickMute(24 * 7)}
                        className="min-h-[36px] rounded-xl bg-[#19181F] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                        <span>7أ</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickMute(0)}
                        className="min-h-[36px] rounded-xl bg-[#19181F] hover:bg-white/5 border border-white/10 text-[11px] font-semibold text-emerald-400 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>فك</span>
                      </button>
                      <button
                        type="button"
                        disabled={modBusy}
                        onClick={() => handleQuickBan(!profile.isBanned)}
                        className={`min-h-[36px] rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                          profile.isBanned
                            ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-red-600/20 border-red-500/40 text-red-300'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{profile.isBanned ? 'فك الحظر' : 'حظر'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Public Activity Tabs (#74) */}
                <div className="border-t border-white/10 pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-zinc-400">النشاط العام في المجتمع</h4>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'posts', label: `المنشورات (${recentPosts.length})` },
                          { id: 'group', label: `القروب (${recentMessages.length})` },
                          { id: 'qa', label: `الأسئلة (${recentQuestions.length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActivityTab(tab.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            activityTab === tab.id
                              ? 'bg-[#9730FF] text-white'
                              : 'bg-[#08080B] text-zinc-400 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!profile.showPublicActivity ? (
                    <div className="rounded-xl bg-[#08080B] border border-white/10 p-4 flex items-center gap-3 text-xs text-zinc-400">
                      <EyeOff className="w-4 h-4 text-zinc-500 shrink-0" />
                      <span>فضّل هذا العضو إخفاء نشاطه العام من ملفه الشخصي.</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activityTab === 'posts' &&
                        (recentPosts.length === 0 ? (
                          <p className="text-xs text-zinc-500 text-center py-4">لا توجد منشورات حديثة.</p>
                        ) : (
                          recentPosts.map((p) => (
                            <div
                              key={p.id}
                              className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-1"
                            >
                              <div className="flex items-center gap-1.5 text-[11px] text-[#9730FF] font-medium">
                                <Newspaper className="w-3.5 h-3.5" />
                                <span>{CATEGORY_LABELS[p.category]}</span>
                              </div>
                              <div className="text-xs sm:text-sm font-semibold text-[#F5F4F9]">{p.title}</div>
                            </div>
                          ))
                        ))}

                      {activityTab === 'group' &&
                        (recentMessages.length === 0 ? (
                          <p className="text-xs text-zinc-500 text-center py-4">لا توجد رسائل حديثة.</p>
                        ) : (
                          recentMessages.map((m) => (
                            <div
                              key={m.id}
                              className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-1"
                            >
                              <div className="flex items-center gap-1.5 text-[11px] text-[#50A6FF] font-medium">
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>مشاركة في القروب</span>
                              </div>
                              <p className="text-xs text-zinc-300 line-clamp-2">
                                {m.text || m.linkTitle || 'مرفق وسائط'}
                              </p>
                            </div>
                          ))
                        ))}

                      {activityTab === 'qa' &&
                        (recentQuestions.length === 0 ? (
                          <p className="text-xs text-zinc-500 text-center py-4">لا توجد أسئلة مطروحة.</p>
                        ) : (
                          recentQuestions.map((q) => (
                            <div
                              key={q.id}
                              className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-1"
                            >
                              <div className="flex items-center gap-1.5 text-[11px] text-[#C084FC] font-medium">
                                <HelpCircle className="w-3.5 h-3.5" />
                                <span>سؤال في المجتمع · {q.repliesCount} ردود</span>
                              </div>
                              <div className="text-xs sm:text-sm font-semibold text-[#F5F4F9]">{q.title}</div>
                            </div>
                          ))
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
