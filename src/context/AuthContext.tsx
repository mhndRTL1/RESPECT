import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  logFirestoreError,
} from '../lib/firebase';
import {
  formatCooldownDuration,
  getHandleCooldownState,
  isFounderEmail,
} from '../lib/identityPolicy';
import {
  AdminRecord,
  FULL_ADMIN_PERMISSIONS,
  MemberSocialLinks,
  ModeratorPermissions,
  PointGift,
  ReferralRecord,
  SCHEMA_LIMITS,
  UserPrivate,
  UserPublic,
  computeLevelFromXp,
  generateSafeId,
  sanitizeSafeHttpUrl,
} from '../types/community';
import { AppLanguage, AppTheme } from '../lib/communityI18n';
import { DAILY_QUESTS, RESPECT_SHOP_ITEMS } from '../lib/communityGamification';

const ZERO_PERMISSIONS: ModeratorPermissions = {
  manageMembers: false,
  muteOrBan: false,
  deleteOrHideContent: false,
  pinMessages: false,
  publishAnnouncements: false,
  manageNewsAndStreams: false,
  sendGlobalNotifications: false,
  reviewReports: false,
  manageSettings: false,
  viewAuditLogs: false,
};

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  isVerified: boolean;
  needsVerification: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  permissions: ModeratorPermissions;
  hasPermission: (perm: keyof ModeratorPermissions) => boolean;
  isBanned: boolean;
  isMuted: boolean;
  userPublic: UserPublic | null;
  userPrivate: UserPrivate | null;
  justJoinedWelcome: boolean;
  dismissWelcome: () => void;
  language: AppLanguage;
  themeMode: AppTheme;
  dataSaver: boolean;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  setThemeMode: (theme: AppTheme) => Promise<void>;
  setDataSaver: (enabled: boolean) => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string,
    handle: string,
    allowRegistration?: boolean
  ) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  reloadVerification: () => Promise<boolean>;
  signOut: () => Promise<void>;
  updateMyProfile: (
    displayName: string,
    handle: string,
    bio: string,
    avatarUrl?: string,
    showPublicActivity?: boolean
  ) => Promise<void>;
  updateProfileExtras: (extras: {
    bannerUrl?: string;
    favoriteStreamerSlug?: string;
    socialLinks?: MemberSocialLinks;
    allowDMs?: boolean;
    equippedFrame?: string;
    equippedColor?: string;
  }) => Promise<void>;
  claimDailyCheckIn: () => Promise<{ streakDays: number; earnedXp: number; earnedPoints: number }>;
  awardActivityXp: (xpDelta: number, pointsDelta: number, unlockBadgeId?: string, questId?: string) => Promise<void>;
  purchaseShopItem: (itemId: string) => Promise<void>;
  sendPointGift: (targetHandleOrUid: string, amount: number, note?: string) => Promise<{ toName: string; amount: number }>;
  claimIncomingRewards: () => Promise<{ claimedPoints: number; claimedReferrals: number }>;
  toggleFollowMember: (targetUid: string) => Promise<boolean>;
  isFollowingMember: (targetUid: string) => Promise<boolean>;
  completeOnboarding: () => Promise<void>;
  updateNotificationPrefs: (
    prefs: Partial<
      Pick<
        UserPrivate,
        | 'notifyNews'
        | 'notifyStreams'
        | 'notifyAnnouncements'
        | 'notifyUpdates'
        | 'deviceAlertsEnabled'
        | 'subscribedKickChannels'
        | 'fcmToken'
        | 'mutedUntil'
        | 'quietHoursEnabled'
        | 'quietStartHour'
        | 'quietEndHour'
        | 'notifySoundEnabled'
        | 'language'
        | 'themeMode'
        | 'onboardingDone'
      >
    >
  ) => Promise<void>;
  markNotificationsRead: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeHandle(raw: string, fallbackUid: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, SCHEMA_LIMITS.HANDLE_MAX);
  if (cleaned.length >= SCHEMA_LIMITS.HANDLE_MIN) {
    return cleaned;
  }
  return `respect_${fallbackUid.slice(0, 6)}`;
}

const USER_PRIVATE_KEYS = [
  'uid',
  'email',
  'notifyNews',
  'notifyStreams',
  'notifyAnnouncements',
  'notifyUpdates',
  'deviceAlertsEnabled',
  'subscribedKickChannels',
  'fcmToken',
  'mutedUntil',
  'lastNotificationsReadAt',
  'updatedAt',
] as const;

function isFirestoreTimestamp(value: unknown): value is Timestamp {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as Timestamp).toMillis === 'function'
  );
}

const USER_PUBLIC_KEYS = [
  'uid',
  'displayName',
  'handle',
  'bio',
  'avatarUrl',
  'role',
  'isBanned',
  'muteUntil',
  'showPublicActivity',
  'joinedAt',
  'updatedAt',
] as const;

function needsUserPublicMigration(
  raw: Record<string, unknown> | null | undefined,
  user: User,
  isUserAdmin: boolean
): boolean {
  if (!raw) return true;
  for (const k of USER_PUBLIC_KEYS) {
    if (!(k in raw)) return true;
  }
  if (raw.uid !== user.uid) return true;
  if (typeof raw.displayName !== 'string' || raw.displayName.length < 2) return true;
  if (
    typeof raw.handle !== 'string' ||
    raw.handle.length < SCHEMA_LIMITS.HANDLE_MIN ||
    !SCHEMA_LIMITS.HANDLE_REGEX.test(raw.handle)
  ) {
    return true;
  }
  if (typeof raw.bio !== 'string' || typeof raw.avatarUrl !== 'string') return true;
  if (raw.role !== 'member' && raw.role !== 'moderator' && raw.role !== 'admin') return true;
  if (isUserAdmin && raw.role !== 'admin') return true;
  if (typeof raw.isBanned !== 'boolean' || typeof raw.showPublicActivity !== 'boolean') {
    return true;
  }
  if (!isFirestoreTimestamp(raw.muteUntil) || !isFirestoreTimestamp(raw.joinedAt)) return true;
  return false;
}

function buildNormalizedUserPublic(
  user: User,
  isUserAdmin: boolean,
  existing?: Partial<UserPublic> | Record<string, unknown> | null,
  overrides?: Partial<UserPublic>
) {
  const epochZero = Timestamp.fromMillis(0);
  const base = (existing || {}) as Partial<UserPublic>;

  const rawName = (
    overrides?.displayName ??
    base.displayName ??
    user.displayName ??
    user.email?.split('@')[0] ??
    'عضو ريسبكت'
  )
    .trim()
    .slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
  const displayName = rawName.length >= SCHEMA_LIMITS.DISPLAY_NAME_MIN ? rawName : 'عضو ريسبكت';

  const pendingHandle = localStorage.getItem(`respect_pending_handle_${user.uid}`) || '';
  const rawHandle =
    overrides?.handle ??
    (typeof base.handle === 'string' && SCHEMA_LIMITS.HANDLE_REGEX.test(base.handle)
      ? base.handle
      : pendingHandle || user.email?.split('@')[0] || user.uid);
  const handle = sanitizeHandle(rawHandle, user.uid);

  const role = isUserAdmin
    ? 'admin'
    : base.role === 'admin' || base.role === 'moderator' || base.role === 'member'
    ? base.role
    : 'member';

  return {
    uid: user.uid,
    displayName,
    handle,
    bio: (
      typeof overrides?.bio === 'string'
        ? overrides.bio
        : typeof base.bio === 'string'
        ? base.bio
        : ''
    ).slice(0, SCHEMA_LIMITS.BIO_MAX),
    avatarUrl: (
      typeof overrides?.avatarUrl === 'string'
        ? overrides.avatarUrl
        : typeof base.avatarUrl === 'string'
        ? base.avatarUrl
        : user.photoURL || ''
    ).slice(0, 500),
    role,
    isBanned: typeof base.isBanned === 'boolean' ? base.isBanned : false,
    muteUntil: isFirestoreTimestamp(base.muteUntil) ? base.muteUntil : epochZero,
    showPublicActivity:
      typeof overrides?.showPublicActivity === 'boolean'
        ? overrides.showPublicActivity
        : typeof base.showPublicActivity === 'boolean'
        ? base.showPublicActivity
        : true,
    ...(typeof base.xp === 'number' ? { xp: base.xp } : {}),
    ...(typeof base.level === 'number' ? { level: base.level } : {}),
    ...(typeof base.respectPoints === 'number' ? { respectPoints: base.respectPoints } : {}),
    ...(typeof base.streakDays === 'number' ? { streakDays: base.streakDays } : {}),
    ...(typeof base.lastCheckInDay === 'string' ? { lastCheckInDay: base.lastCheckInDay } : {}),
    ...(typeof base.favoriteStreamerSlug === 'string' ? { favoriteStreamerSlug: base.favoriteStreamerSlug } : {}),
    ...(typeof base.bannerUrl === 'string' ? { bannerUrl: base.bannerUrl } : {}),
    ...(typeof base.equippedFrame === 'string' ? { equippedFrame: base.equippedFrame } : {}),
    ...(typeof base.equippedColor === 'string' ? { equippedColor: base.equippedColor } : {}),
    ...(Array.isArray(base.unlockedShopIds) ? { unlockedShopIds: base.unlockedShopIds } : {}),
    ...(Array.isArray(base.badges) ? { badges: base.badges } : {}),
    ...(base.socialLinks && typeof base.socialLinks === 'object' ? { socialLinks: base.socialLinks } : {}),
    ...(typeof base.allowDMs === 'boolean' ? { allowDMs: base.allowDMs } : {}),
    ...(typeof base.warningsCount === 'number' ? { warningsCount: base.warningsCount } : {}),
    ...(typeof base.followersCount === 'number' ? { followersCount: base.followersCount } : {}),
    ...(typeof base.referralCount === 'number' ? { referralCount: base.referralCount } : {}),
    ...(Array.isArray(base.claimedDailyQuests) ? { claimedDailyQuests: base.claimedDailyQuests } : {}),
    ...(isFirestoreTimestamp(base.handleChangedAt) ? { handleChangedAt: base.handleChangedAt } : {}),
    profileSetupDone:
      typeof base.profileSetupDone === 'boolean' ? base.profileSetupDone : false,
    joinedAt: isFirestoreTimestamp(base.joinedAt) ? base.joinedAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function needsUserPrivateMigration(
  raw: Record<string, unknown> | null | undefined,
  user: User
): boolean {
  if (!raw) return true;
  for (const k of USER_PRIVATE_KEYS) {
    if (!(k in raw)) return true;
  }
  if (raw.uid !== user.uid) return true;
  if (typeof raw.email !== 'string') return true;
  if (user.email && raw.email !== user.email) return true;
  if (
    typeof raw.notifyNews !== 'boolean' ||
    typeof raw.notifyStreams !== 'boolean' ||
    typeof raw.notifyAnnouncements !== 'boolean' ||
    typeof raw.notifyUpdates !== 'boolean' ||
    typeof raw.deviceAlertsEnabled !== 'boolean'
  ) {
    return true;
  }
  if (!Array.isArray(raw.subscribedKickChannels) || raw.subscribedKickChannels.length > 150) {
    return true;
  }
  if (typeof raw.fcmToken !== 'string') return true;
  if (!isFirestoreTimestamp(raw.mutedUntil) || !isFirestoreTimestamp(raw.lastNotificationsReadAt)) {
    return true;
  }
  return false;
}

function buildNormalizedUserPrivate(
  user: User,
  existing?: Partial<UserPrivate> | Record<string, unknown> | null,
  overrides?: Partial<UserPrivate> & { markReadNow?: boolean }
) {
  const epochZero = Timestamp.fromMillis(0);
  const base = (existing || {}) as Partial<UserPrivate>;
  const rawChannels = overrides?.subscribedKickChannels ?? base.subscribedKickChannels;
  const subscribedKickChannels = Array.isArray(rawChannels)
    ? rawChannels
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 64))
        .slice(0, 150)
    : ['drb7h'];

  const mutedUntil = isFirestoreTimestamp(overrides?.mutedUntil)
    ? overrides.mutedUntil
    : isFirestoreTimestamp(base.mutedUntil)
    ? base.mutedUntil
    : epochZero;

  const lastNotificationsReadAt = overrides?.markReadNow
    ? serverTimestamp()
    : isFirestoreTimestamp(base.lastNotificationsReadAt)
    ? base.lastNotificationsReadAt
    : serverTimestamp();

  return {
    uid: user.uid,
    email: (user.email || (typeof base.email === 'string' ? base.email : '') || '').slice(0, 200),
    notifyNews:
      typeof overrides?.notifyNews === 'boolean'
        ? overrides.notifyNews
        : typeof base.notifyNews === 'boolean'
        ? base.notifyNews
        : true,
    notifyStreams:
      typeof overrides?.notifyStreams === 'boolean'
        ? overrides.notifyStreams
        : typeof base.notifyStreams === 'boolean'
        ? base.notifyStreams
        : true,
    notifyAnnouncements:
      typeof overrides?.notifyAnnouncements === 'boolean'
        ? overrides.notifyAnnouncements
        : typeof base.notifyAnnouncements === 'boolean'
        ? base.notifyAnnouncements
        : true,
    notifyUpdates:
      typeof overrides?.notifyUpdates === 'boolean'
        ? overrides.notifyUpdates
        : typeof base.notifyUpdates === 'boolean'
        ? base.notifyUpdates
        : true,
    deviceAlertsEnabled:
      typeof overrides?.deviceAlertsEnabled === 'boolean'
        ? overrides.deviceAlertsEnabled
        : typeof base.deviceAlertsEnabled === 'boolean'
        ? base.deviceAlertsEnabled
        : false,
    subscribedKickChannels,
    fcmToken: (
      typeof overrides?.fcmToken === 'string'
        ? overrides.fcmToken
        : typeof base.fcmToken === 'string'
        ? base.fcmToken
        : ''
    ).slice(0, 400),
    ...(typeof (overrides?.quietHoursEnabled ?? base.quietHoursEnabled) === 'boolean'
      ? { quietHoursEnabled: overrides?.quietHoursEnabled ?? base.quietHoursEnabled }
      : {}),
    ...(typeof (overrides?.quietStartHour ?? base.quietStartHour) === 'number'
      ? { quietStartHour: overrides?.quietStartHour ?? base.quietStartHour }
      : {}),
    ...(typeof (overrides?.quietEndHour ?? base.quietEndHour) === 'number'
      ? { quietEndHour: overrides?.quietEndHour ?? base.quietEndHour }
      : {}),
    ...(typeof (overrides?.notifySoundEnabled ?? base.notifySoundEnabled) === 'boolean'
      ? { notifySoundEnabled: overrides?.notifySoundEnabled ?? base.notifySoundEnabled }
      : {}),
    ...((overrides?.language ?? base.language) === 'ar' || (overrides?.language ?? base.language) === 'en'
      ? { language: overrides?.language ?? base.language }
      : {}),
    ...((overrides?.themeMode ?? base.themeMode) ? { themeMode: overrides?.themeMode ?? base.themeMode } : {}),
    ...(typeof (overrides?.onboardingDone ?? base.onboardingDone) === 'boolean'
      ? { onboardingDone: overrides?.onboardingDone ?? base.onboardingDone }
      : {}),
    mutedUntil,
    lastNotificationsReadAt,
    updatedAt: serverTimestamp(),
  };
}

export function mapAuthErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل بعد في مشروع Firebase. يرجى تفعيل مزوّد Email/Password من Firebase Console > Authentication > Sign-in method أو استخدام الدخول عبر Google.';
    case 'auth/email-already-in-use':
      return 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.';
    case 'auth/invalid-email':
      return 'صيغة البريد الإلكتروني غير صحيحة.';
    case 'auth/weak-password':
      return 'كلمة المرور ضعيفة جداً. يجب أن تتكون من 6 أحرف على الأقل.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    case 'auth/too-many-requests':
      return 'محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.';
    case 'auth/popup-closed-by-user':
      return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
    case 'auth/popup-blocked':
      return 'تم حظر النافذة المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالشبكة. تحقق من اتصالك بالإنترنت.';
    default:
      return err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء المصادقة.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [verificationTick, setVerificationTick] = useState(0);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [userPublic, setUserPublic] = useState<UserPublic | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [justJoinedWelcome, setJustJoinedWelcome] = useState(false);

  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem('respect_lang');
    return saved === 'en' ? 'en' : 'ar';
  });
  const [themeMode, setThemeModeState] = useState<AppTheme>(() => {
    const saved = localStorage.getItem('respect_theme');
    return saved === 'oled' ||
      saved === 'high-contrast' ||
      saved === 'respect-gold' ||
      saved === 'cyber-blue'
      ? saved
      : 'purple-dark';
  });
  const [dataSaver, setDataSaverState] = useState<boolean>(
    () => localStorage.getItem('respect_data_saver') === '1'
  );

  // Capture ?ref=<uid> referral attribution once on entry
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const refUid = params.get('ref')?.trim();
      if (refUid && SCHEMA_LIMITS.ID_REGEX.test(refUid) && refUid.length <= 128) {
        localStorage.setItem('respect_referrer_uid', refUid);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, []);

  const isVerified = Boolean(firebaseUser?.emailVerified);
  const needsVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);

  const isBootstrappedAdmin =
    Boolean(firebaseUser?.emailVerified) &&
    firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const isStaffExpired = Boolean(
    adminRecord?.expiresAt?.toMillis && adminRecord.expiresAt.toMillis() <= Date.now()
  );
  const isAdmin =
    isBootstrappedAdmin ||
    (!isStaffExpired && Boolean(adminRecord) && (!adminRecord?.role || adminRecord.role === 'admin'));
  const isModerator = isAdmin || (!isStaffExpired && adminRecord?.role === 'moderator');

  const permissions = useMemo<ModeratorPermissions>(() => {
    if (isAdmin) return FULL_ADMIN_PERMISSIONS;
    if (!isStaffExpired && adminRecord?.role === 'moderator' && adminRecord.permissions) {
      return { ...ZERO_PERMISSIONS, ...adminRecord.permissions };
    }
    return ZERO_PERMISSIONS;
  }, [isAdmin, adminRecord, isStaffExpired]);

  const hasPermission = useCallback(
    (perm: keyof ModeratorPermissions) => Boolean(isAdmin || permissions[perm]),
    [isAdmin, permissions]
  );

  const isBanned = Boolean(userPublic?.isBanned);
  const isMuted = Boolean(
    userPublic?.muteUntil?.toMillis && userPublic.muteUntil.toMillis() > Date.now()
  );

  const syncUserDocs = useCallback(async (user: User, isUserAdmin: boolean) => {
    const publicRef = doc(db, 'usersPublic', user.uid);
    const privateRef = doc(db, 'userPrivate', user.uid);

    try {
      const publicSnap = await getDoc(publicRef);
      if (!publicSnap.exists()) {
        const publicPayload = buildNormalizedUserPublic(user, isUserAdmin);
        await setDoc(publicRef, publicPayload);
        localStorage.removeItem(`respect_pending_handle_${user.uid}`);
        setJustJoinedWelcome(true);

        const referrerUid = localStorage.getItem('respect_referrer_uid') || '';
        if (referrerUid && referrerUid !== user.uid && SCHEMA_LIMITS.ID_REGEX.test(referrerUid)) {
          try {
            const refSnap = await getDoc(doc(db, 'usersPublic', referrerUid));
            if (refSnap.exists()) {
              await setDoc(doc(db, 'referrals', user.uid), {
                referredUid: user.uid,
                referrerUid,
                referredName: publicPayload.displayName.slice(0, 60),
                rewardPoints: 50,
                referrerClaimed: false,
                createdAt: serverTimestamp(),
              });
              localStorage.removeItem('respect_referrer_uid');
            }
          } catch {
            // Non-blocking referral attribution
          }
        }
      } else {
        const rawPublic = publicSnap.data() as Record<string, unknown>;
        if (needsUserPublicMigration(rawPublic, user, isUserAdmin)) {
          await setDoc(publicRef, buildNormalizedUserPublic(user, isUserAdmin, rawPublic));
        }
      }
    } catch (error) {
      logFirestoreError(error, OperationType.WRITE, `usersPublic/${user.uid}`);
    }

    try {
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, buildNormalizedUserPrivate(user));
      } else {
        const rawData = privateSnap.data() as Record<string, unknown>;
        if (needsUserPrivateMigration(rawData, user)) {
          await setDoc(privateRef, buildNormalizedUserPrivate(user, rawData));
        }
      }
    } catch (error) {
      logFirestoreError(error, OperationType.WRITE, `userPrivate/${user.uid}`);
    }
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAdminRecord(null);
        setUserPublic(null);
        setUserPrivate(null);
      }
      setAuthReady(true);
    });
    return unsubAuth;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setAdminRecord(null);
      setUserPublic(null);
      setUserPrivate(null);
      return;
    }

    const uid = firebaseUser.uid;
    const bootstrapped =
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    let unsubPublic: (() => void) | undefined;
    let unsubPrivate: (() => void) | undefined;
    let unsubAdmin: (() => void) | undefined;
    let cancelled = false;

    const initMemberState = async () => {
      let hasAdminRole = bootstrapped;
      try {
        const adminSnap = await getDoc(doc(db, 'admins', uid));
        if (adminSnap.exists()) {
          const data = adminSnap.data() as AdminRecord;
          if (!cancelled) setAdminRecord(data);
          if (!data.role || data.role === 'admin') hasAdminRole = true;
        }
      } catch {
        // Ignore if doc does not exist
      }

      if (cancelled) return;
      try {
        await syncUserDocs(firebaseUser, hasAdminRole);
      } catch {
        // Already logged; avoid unhandled rejection in background init
      }
      if (cancelled) return;

      unsubAdmin = onSnapshot(
        doc(db, 'admins', uid),
        (snap) => {
          setAdminRecord(snap.exists() ? (snap.data() as AdminRecord) : null);
        },
        (error) => {
          logFirestoreError(error, OperationType.GET, `admins/${uid}`);
        }
      );

      unsubPublic = onSnapshot(
        doc(db, 'usersPublic', uid),
        (snap) => {
          setUserPublic(snap.exists() ? (snap.data() as UserPublic) : null);
        },
        (error) => {
          logFirestoreError(error, OperationType.GET, `usersPublic/${uid}`);
        }
      );

      unsubPrivate = onSnapshot(
        doc(db, 'userPrivate', uid),
        (snap) => {
          setUserPrivate(snap.exists() ? (snap.data() as UserPrivate) : null);
        },
        (error) => {
          logFirestoreError(error, OperationType.GET, `userPrivate/${uid}`);
        }
      );
    };

    initMemberState();

    return () => {
      cancelled = true;
      unsubAdmin?.();
      unsubPublic?.();
      unsubPrivate?.();
    };
  }, [authReady, firebaseUser, firebaseUser?.emailVerified, verificationTick, syncUserDocs]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(mapAuthErrorMessage(err));
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      handle: string,
      allowRegistration = true
    ) => {
      if (!allowRegistration) {
        throw new Error('التسجيل الجديد مغلق مؤقتاً من قبل إدارة المجتمع.');
      }
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const safeName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
        await updateProfile(cred.user, { displayName: safeName });
        const safeHandle = sanitizeHandle(handle, cred.user.uid);
        localStorage.setItem(`respect_pending_handle_${cred.user.uid}`, safeHandle);
        await sendEmailVerification(cred.user);
      } catch (err) {
        throw new Error(mapAuthErrorMessage(err));
      }
    },
    []
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(mapAuthErrorMessage(err));
    }
  }, []);

  const sendResetPassword = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapAuthErrorMessage(err));
    }
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(mapAuthErrorMessage(err));
    }
  }, []);

  const reloadVerification = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    const updatedUser = auth.currentUser;
    if (updatedUser.emailVerified) {
      setFirebaseUser(updatedUser);
      setVerificationTick((t) => t + 1);
      const bootstrapped =
        updatedUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      await syncUserDocs(updatedUser, bootstrapped);
      return true;
    }
    return false;
  }, [syncUserDocs]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const updateMyProfile = useCallback(
    async (
      displayName: string,
      handle: string,
      bio: string,
      avatarUrl?: string,
      showPublicActivity?: boolean
    ) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('يجب تأكيد الحساب أولاً.');
      }
      const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
      if (cleanName.length < SCHEMA_LIMITS.DISPLAY_NAME_MIN) {
        throw new Error('يجب أن يكون الاسم الظاهر من حرفين على الأقل.');
      }
      const cleanHandle = handle.trim().toLowerCase();
      if (
        cleanHandle.length < SCHEMA_LIMITS.HANDLE_MIN ||
        cleanHandle.length > SCHEMA_LIMITS.HANDLE_MAX ||
        !SCHEMA_LIMITS.HANDLE_REGEX.test(cleanHandle)
      ) {
        throw new Error('المعرّف يجب أن يحتوي فقط على حروف إنجليزية وأرقام و _ أو .');
      }
      const cleanBio = bio.trim().slice(0, SCHEMA_LIMITS.BIO_MAX);

      const updates: Record<string, unknown> = {
        displayName: cleanName,
        handle: cleanHandle,
        bio: cleanBio,
        updatedAt: serverTimestamp(),
      };
      if (avatarUrl !== undefined) {
        updates.avatarUrl = avatarUrl.slice(0, 500);
      }
      if (showPublicActivity !== undefined) {
        updates.showPublicActivity = Boolean(showPublicActivity);
      }

      try {
        await updateProfile(firebaseUser, { displayName: cleanName });
        const publicRef = doc(db, 'usersPublic', firebaseUser.uid);
        const snap = await getDoc(publicRef);
        const existingData = snap.exists()
          ? (snap.data() as Record<string, unknown>)
          : null;

        const prevHandle =
          typeof existingData?.handle === 'string' ? existingData.handle.toLowerCase() : '';
        const isChangingHandle = Boolean(prevHandle && cleanHandle !== prevHandle);
        const isExempt = isFounderEmail(firebaseUser.email);

        if (isChangingHandle) {
          if (!isExempt) {
            const changedAtRaw = existingData?.handleChangedAt;
            const changedAtMs = isFirestoreTimestamp(changedAtRaw)
              ? changedAtRaw.toMillis()
              : null;
            const cooldown = getHandleCooldownState(changedAtMs, firebaseUser.email);
            if (!cooldown.canChange) {
              throw new Error(
                `يمكن تغيير اليوزر مرة واحدة فقط كل يومين (48 ساعة). المتبقي: ${formatCooldownDuration(cooldown.msLeft, 'ar')}`
              );
            }
          }

          const dupSnap = await getDocs(
            query(collection(db, 'usersPublic'), where('handle', '==', cleanHandle))
          );
          if (dupSnap.docs.some((d) => d.id !== firebaseUser.uid)) {
            throw new Error(`اليوزر @${cleanHandle} مستخدم بالفعل من عضو آخر.`);
          }
        }

        if (!existingData || needsUserPublicMigration(existingData, firebaseUser, isAdmin)) {
          await setDoc(
            publicRef,
            buildNormalizedUserPublic(firebaseUser, isAdmin, existingData, {
              displayName: cleanName,
              handle: cleanHandle,
              bio: cleanBio,
              ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl.slice(0, 500) } : {}),
              ...(showPublicActivity !== undefined
                ? { showPublicActivity: Boolean(showPublicActivity) }
                : {}),
            })
          );
        } else {
          if (isChangingHandle && !isExempt) {
            updates.handleChangedAt = serverTimestamp();
          }
          await updateDoc(publicRef, updates);
        }

        // Always keep users/{uid} synchronized with usersPublic/{uid}
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const uSnap = await getDoc(userDocRef).catch(() => null);
        if (uSnap && uSnap.exists()) {
          const uData = uSnap.data();
          const uPatch: Record<string, unknown> = {
            displayName: cleanName,
            updatedAt: serverTimestamp(),
          };
          if (
            uData.username !== cleanHandle &&
            /^[a-zA-Z0-9_]{3,24}$/.test(cleanHandle)
          ) {
            uPatch.username = cleanHandle;
            uPatch.usernameWindowStart = serverTimestamp();
            uPatch.usernameChangesInWindow = isExempt ? 0 : 1;
          }
          if (avatarUrl !== undefined && avatarUrl.length <= 500) {
            uPatch.photoURL = avatarUrl;
          }
          await updateDoc(userDocRef, uPatch).catch((syncErr) => {
            logFirestoreError(syncErr, OperationType.UPDATE, `users/${firebaseUser.uid}`);
          });
        }
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('48 ساعة') || error.message.includes('مستخدم بالفعل'))
        ) {
          throw error;
        }
        logFirestoreError(error, OperationType.UPDATE, `usersPublic/${firebaseUser.uid}`);
        throw new Error('تعذر حفظ بيانات الحساب الآن. تأكد من تأكيد بريدك الإلكتروني وصلاحية حسابك.');
      }
    },
    [firebaseUser, isAdmin]
  );

  const updateNotificationPrefs = useCallback(
    async (
      prefs: Partial<
        Pick<
          UserPrivate,
          | 'notifyNews'
          | 'notifyStreams'
          | 'notifyAnnouncements'
          | 'notifyUpdates'
          | 'deviceAlertsEnabled'
          | 'subscribedKickChannels'
          | 'fcmToken'
          | 'mutedUntil'
          | 'quietHoursEnabled'
          | 'quietStartHour'
          | 'quietEndHour'
          | 'notifySoundEnabled'
          | 'language'
          | 'themeMode'
          | 'onboardingDone'
        >
      >
    ) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد لحفظ التفضيلات.');
      }

      const cleanPrefs: Partial<UserPrivate> = {};
      if (typeof prefs.notifyNews === 'boolean') cleanPrefs.notifyNews = prefs.notifyNews;
      if (typeof prefs.notifyStreams === 'boolean') cleanPrefs.notifyStreams = prefs.notifyStreams;
      if (typeof prefs.notifyAnnouncements === 'boolean') {
        cleanPrefs.notifyAnnouncements = prefs.notifyAnnouncements;
      }
      if (typeof prefs.notifyUpdates === 'boolean') cleanPrefs.notifyUpdates = prefs.notifyUpdates;
      if (typeof prefs.deviceAlertsEnabled === 'boolean') {
        cleanPrefs.deviceAlertsEnabled = prefs.deviceAlertsEnabled;
      }
      if (Array.isArray(prefs.subscribedKickChannels)) {
        cleanPrefs.subscribedKickChannels = prefs.subscribedKickChannels
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 64))
          .slice(0, 150);
      }
      if (typeof prefs.fcmToken === 'string') {
        cleanPrefs.fcmToken = prefs.fcmToken.trim().slice(0, 400);
      }
      if (typeof prefs.quietHoursEnabled === 'boolean') {
        cleanPrefs.quietHoursEnabled = prefs.quietHoursEnabled;
      }
      if (typeof prefs.quietStartHour === 'number') {
        cleanPrefs.quietStartHour = Math.min(23, Math.max(0, Math.round(prefs.quietStartHour)));
      }
      if (typeof prefs.quietEndHour === 'number') {
        cleanPrefs.quietEndHour = Math.min(23, Math.max(0, Math.round(prefs.quietEndHour)));
      }
      if (typeof prefs.notifySoundEnabled === 'boolean') {
        cleanPrefs.notifySoundEnabled = prefs.notifySoundEnabled;
      }
      if (prefs.language === 'ar' || prefs.language === 'en') {
        cleanPrefs.language = prefs.language;
      }
      if (
        prefs.themeMode === 'purple-dark' ||
        prefs.themeMode === 'oled' ||
        prefs.themeMode === 'high-contrast' ||
        prefs.themeMode === 'respect-gold' ||
        prefs.themeMode === 'cyber-blue'
      ) {
        cleanPrefs.themeMode = prefs.themeMode;
      }
      if (typeof prefs.onboardingDone === 'boolean') {
        cleanPrefs.onboardingDone = prefs.onboardingDone;
      }

      const privateRef = doc(db, 'userPrivate', firebaseUser.uid);

      try {
        const snap = await getDoc(privateRef);
        const existingData = snap.exists()
          ? (snap.data() as Record<string, unknown>)
          : null;

        if (!existingData || needsUserPrivateMigration(existingData, firebaseUser)) {
          await setDoc(
            privateRef,
            buildNormalizedUserPrivate(firebaseUser, existingData, cleanPrefs)
          );
          return;
        }

        await updateDoc(privateRef, {
          ...cleanPrefs,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${firebaseUser.uid}`);
      }
    },
    [firebaseUser]
  );

  const setLanguage = useCallback(
    async (lang: AppLanguage) => {
      setLanguageState(lang);
      localStorage.setItem('respect_lang', lang);
      if (firebaseUser?.emailVerified) {
        await updateNotificationPrefs({ language: lang }).catch(() => {});
      }
    },
    [firebaseUser, updateNotificationPrefs]
  );

  const setThemeMode = useCallback(
    async (theme: AppTheme) => {
      setThemeModeState(theme);
      localStorage.setItem('respect_theme', theme);
      if (firebaseUser?.emailVerified) {
        await updateNotificationPrefs({ themeMode: theme }).catch(() => {});
      }
    },
    [firebaseUser, updateNotificationPrefs]
  );

  const setDataSaver = useCallback((enabled: boolean) => {
    setDataSaverState(enabled);
    localStorage.setItem('respect_data_saver', enabled ? '1' : '0');
  }, []);

  const dismissWelcome = useCallback(() => {
    setJustJoinedWelcome(false);
  }, []);

  const updateProfileExtras = useCallback(
    async (extras: {
      bannerUrl?: string;
      favoriteStreamerSlug?: string;
      socialLinks?: MemberSocialLinks;
      allowDMs?: boolean;
      equippedFrame?: string;
      equippedColor?: string;
    }) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('يجب تأكيد الحساب أولاً.');
      }
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (extras.bannerUrl !== undefined) {
        payload.bannerUrl = extras.bannerUrl.slice(0, 500);
      }
      if (extras.favoriteStreamerSlug !== undefined) {
        payload.favoriteStreamerSlug = extras.favoriteStreamerSlug.trim().toLowerCase().slice(0, 64);
      }
      if (extras.socialLinks !== undefined) {
        payload.socialLinks = {
          kick: (extras.socialLinks.kick || '').trim().slice(0, 80),
          discord: (extras.socialLinks.discord || '').trim().slice(0, 80),
          x: sanitizeSafeHttpUrl(extras.socialLinks.x || '') || (extras.socialLinks.x || '').trim().slice(0, 80),
        };
      }
      if (extras.allowDMs !== undefined) {
        payload.allowDMs = Boolean(extras.allowDMs);
      }
      if (extras.equippedFrame !== undefined) {
        payload.equippedFrame = extras.equippedFrame.slice(0, 40);
      }
      if (extras.equippedColor !== undefined) {
        payload.equippedColor = extras.equippedColor.slice(0, 40);
      }

      try {
        await updateDoc(doc(db, 'usersPublic', firebaseUser.uid), payload);
      } catch (error) {
        logFirestoreError(error, OperationType.UPDATE, `usersPublic/${firebaseUser.uid}`);
        throw new Error('تعذر حفظ التخصيصات الإضافية. تأكد من تأكيد بريدك الإلكتروني وأعد المحاولة.');
      }
    },
    [firebaseUser]
  );

  const awardActivityXp = useCallback(
    async (xpDelta: number, pointsDelta: number, unlockBadgeId?: string, questId?: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified || isBanned || !userPublic) return;
      const currentXp = Math.max(0, userPublic?.xp ?? 0);
      const nextXp = currentXp + Math.max(0, Math.round(xpDelta));
      const nextPoints = Math.max(0, userPublic?.respectPoints ?? 0) + Math.max(0, Math.round(pointsDelta));
      const badges = Array.from(
        new Set([...(userPublic?.badges || []), ...(unlockBadgeId ? [unlockBadgeId] : [])])
      ).slice(0, 24);

      const todayKey = new Date().toISOString().slice(0, 10);
      let claimedDailyQuests = (userPublic?.claimedDailyQuests || []).filter((q) =>
        q.startsWith(`${todayKey}:`)
      );
      let bonusXp = 0;
      let bonusPts = 0;
      if (questId) {
        const questToken = `${todayKey}:${questId}`;
        if (!claimedDailyQuests.includes(questToken)) {
          const def = DAILY_QUESTS.find((q) => q.id === questId);
          if (def) {
            bonusXp = def.rewardXp;
            bonusPts = def.rewardPoints;
            claimedDailyQuests = [...claimedDailyQuests, questToken].slice(0, 10);
          }
        }
      }

      const finalXp = nextXp + bonusXp;
      const finalLevel = computeLevelFromXp(finalXp).level;
      try {
        await updateDoc(doc(db, 'usersPublic', firebaseUser.uid), {
          xp: finalXp,
          level: finalLevel,
          respectPoints: nextPoints + bonusPts,
          badges,
          claimedDailyQuests,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking gamification sync
      }
    },
    [firebaseUser, isBanned, userPublic]
  );

  const claimDailyCheckIn = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      throw new Error('سجل الدخول أولاً لتسجيل الحضور اليومي.');
    }
    if (!userPublic) {
      throw new Error('جاري تحميل بيانات الحساب، يرجى المحاولة بعد لحظة.');
    }
    const today = new Date().toISOString().slice(0, 10);
    if (userPublic?.lastCheckInDay === today) {
      throw new Error('لقد استلمت مكافأة الحضور اليومية بالفعل اليوم!');
    }
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const prevStreak = userPublic?.streakDays ?? 0;
    const nextStreak = userPublic?.lastCheckInDay === yesterday ? prevStreak + 1 : 1;
    const earnedXp = 25 + Math.min(35, nextStreak * 3);
    const earnedPoints = 25 + Math.min(30, nextStreak * 2);

    const nextXp = Math.max(0, Math.round((userPublic?.xp ?? 0) + earnedXp));
    const { level } = computeLevelFromXp(nextXp);
    const nextPoints = Math.max(0, Math.round((userPublic?.respectPoints ?? 0) + earnedPoints));
    const badges = Array.from(
      new Set([
        ...(userPublic?.badges || []),
        ...(nextStreak >= 7 ? ['streak_7'] : []),
      ])
    ).slice(0, 24);

    const questToken = `${today}:daily_checkin`;
    const claimedDailyQuests = Array.from(
      new Set([
        ...(userPublic?.claimedDailyQuests || []).filter((q) => q.startsWith(`${today}:`)),
        questToken,
      ])
    ).slice(0, 10);

    try {
      await updateDoc(doc(db, 'usersPublic', firebaseUser.uid), {
        xp: nextXp,
        level: Math.max(1, Math.round(level)),
        respectPoints: nextPoints,
        streakDays: Math.max(1, Math.round(nextStreak)),
        lastCheckInDay: today,
        badges,
        claimedDailyQuests,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      logFirestoreError(error, OperationType.UPDATE, `usersPublic/${firebaseUser.uid}`);
      throw new Error('تعذر تسجيل الحضور اليومي حالياً. تأكد من تأكيد بريدك الإلكتروني وعدم تقييد الحساب.');
    }

    return { streakDays: nextStreak, earnedXp, earnedPoints };
  }, [firebaseUser, userPublic]);

  const purchaseShopItem = useCallback(
    async (itemId: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('يجب تسجيل الدخول أولاً.');
      }
      if (!userPublic) {
        throw new Error('جاري تحميل بيانات الحساب، يرجى المحاولة بعد لحظة.');
      }
      const item = RESPECT_SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) throw new Error('العنصر غير موجود.');
      const unlocked = userPublic?.unlockedShopIds || [];
      if (unlocked.includes(itemId)) {
        await updateProfileExtras(
          item.kind === 'frame' ? { equippedFrame: itemId } : { equippedColor: itemId }
        );
        return;
      }
      const balance = userPublic?.respectPoints ?? 0;
      if (balance < item.cost) {
        throw new Error(`تحتاج إلى ${item.cost} نقطة Respect (رصيدك الحالي ${balance}).`);
      }
      try {
        await updateDoc(doc(db, 'usersPublic', firebaseUser.uid), {
          respectPoints: Math.max(0, Math.round(balance - item.cost)),
          unlockedShopIds: [...unlocked, itemId].slice(0, 40),
          ...(item.kind === 'frame' ? { equippedFrame: itemId } : { equippedColor: itemId }),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        logFirestoreError(error, OperationType.UPDATE, `usersPublic/${firebaseUser.uid}`);
        throw new Error('تعذر إتمام الشراء من المتجر الآن. تحقق من صلاحيات الحساب وأعد المحاولة.');
      }
    },
    [firebaseUser, userPublic, updateProfileExtras]
  );

  const sendPointGift = useCallback(
    async (targetHandleOrUid: string, amount: number, note = '') => {
      if (!firebaseUser || !firebaseUser.emailVerified || !userPublic) {
        throw new Error('سجّل الدخول وأكّد حسابك لإهداء نقاط Respect.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد مؤقتاً عن إرسال الهدايا.');
      }
      const cleanAmt = Math.min(1000, Math.max(10, Math.round(amount)));
      const myPoints = userPublic.respectPoints ?? 0;
      if (myPoints < cleanAmt) {
        throw new Error(`رصيدك غير كافٍ (${myPoints} نقطة). تحتاج ${cleanAmt} نقطة على الأقل.`);
      }
      const rawTarget = targetHandleOrUid.trim().replace(/^@/, '');
      if (!rawTarget) throw new Error('أدخل معرّف العضو المستلم.');

      let targetUser: UserPublic | null = null;
      const byUidSnap = SCHEMA_LIMITS.ID_REGEX.test(rawTarget)
        ? await getDoc(doc(db, 'usersPublic', rawTarget))
        : null;
      if (byUidSnap?.exists()) {
        targetUser = byUidSnap.data() as UserPublic;
      } else {
        const q = query(
          collection(db, 'usersPublic'),
          where('handle', '==', rawTarget.toLowerCase()),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          targetUser = snap.docs[0].data() as UserPublic;
        }
      }

      if (!targetUser) {
        throw new Error('لم يتم العثور على عضو بهذا المعرّف.');
      }
      if (targetUser.uid === firebaseUser.uid) {
        throw new Error('لا يمكنك إهداء النقاط لنفسك.');
      }

      const giftId = generateSafeId('gift');
      const batch = writeBatch(db);
      batch.update(doc(db, 'usersPublic', firebaseUser.uid), {
        respectPoints: myPoints - cleanAmt,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'pointGifts', giftId), {
        id: giftId,
        fromUid: firebaseUser.uid,
        fromName: userPublic.displayName.slice(0, 60),
        toUid: targetUser.uid,
        toName: targetUser.displayName.slice(0, 60),
        amount: cleanAmt,
        note: note.trim().slice(0, 140),
        claimed: false,
        createdAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (error) {
        logFirestoreError(error, OperationType.WRITE, `pointGifts/${giftId}`);
        throw new Error('تعذر إرسال هدية النقاط حالياً. تأكد من صلاحية حسابك وأعد المحاولة.');
      }
      return { toName: targetUser.displayName, amount: cleanAmt };
    },
    [firebaseUser, userPublic, isBanned, isMuted]
  );

  const claimIncomingRewards = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || !userPublic) {
      return { claimedPoints: 0, claimedReferrals: 0 };
    }
    let claimedPoints = 0;
    let claimedReferrals = 0;
    let runningBalance = userPublic.respectPoints ?? 0;
    let runningRefCount = userPublic.referralCount ?? 0;
    let badges = [...(userPublic.badges || [])];

    try {
      const giftsSnap = await getDocs(
        query(
          collection(db, 'pointGifts'),
          where('toUid', '==', firebaseUser.uid),
          where('claimed', '==', false),
          limit(10)
        )
      );
      for (const gDoc of giftsSnap.docs) {
        const g = gDoc.data() as PointGift;
        if (!g || g.claimed || !g.amount) continue;
        const batch = writeBatch(db);
        const nextBal = runningBalance + g.amount;
        batch.update(doc(db, 'usersPublic', firebaseUser.uid), {
          respectPoints: nextBal,
          updatedAt: serverTimestamp(),
        });
        batch.update(gDoc.ref, {
          claimed: true,
          claimedAt: serverTimestamp(),
        });
        await batch.commit();
        runningBalance = nextBal;
        claimedPoints += g.amount;
      }

      const refsSnap = await getDocs(
        query(
          collection(db, 'referrals'),
          where('referrerUid', '==', firebaseUser.uid),
          where('referrerClaimed', '==', false),
          limit(10)
        )
      );
      for (const rDoc of refsSnap.docs) {
        const r = rDoc.data() as ReferralRecord;
        if (!r || r.referrerClaimed || !r.rewardPoints) continue;
        const batch = writeBatch(db);
        const nextBal = runningBalance + r.rewardPoints;
        runningRefCount += 1;
        badges = Array.from(new Set([...badges, 'respect_ambassador'])).slice(0, 24);
        batch.update(doc(db, 'usersPublic', firebaseUser.uid), {
          respectPoints: nextBal,
          referralCount: runningRefCount,
          badges,
          updatedAt: serverTimestamp(),
        });
        batch.update(rDoc.ref, {
          referrerClaimed: true,
        });
        await batch.commit();
        runningBalance = nextBal;
        claimedPoints += r.rewardPoints;
        claimedReferrals += 1;
      }
    } catch {
      // Non-blocking background reward claim
    }

    return { claimedPoints, claimedReferrals };
  }, [firebaseUser, userPublic]);

  useEffect(() => {
    if (!firebaseUser?.emailVerified || !userPublic?.uid) return;
    const timer = window.setTimeout(() => {
      void claimIncomingRewards();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [firebaseUser?.emailVerified, userPublic?.uid, claimIncomingRewards]);

  const isFollowingMember = useCallback(
    async (targetUid: string): Promise<boolean> => {
      if (!firebaseUser || !targetUid || firebaseUser.uid === targetUid) return false;
      try {
        const snap = await getDoc(doc(db, 'usersPublic', targetUid, 'followers', firebaseUser.uid));
        return snap.exists();
      } catch {
        return false;
      }
    },
    [firebaseUser]
  );

  const toggleFollowMember = useCallback(
    async (targetUid: string): Promise<boolean> => {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('يرجى تسجيل الدخول لمتابعة الأعضاء.');
      }
      if (firebaseUser.uid === targetUid) {
        throw new Error('لا يمكنك متابعة حسابك.');
      }
      const followRef = doc(db, 'usersPublic', targetUid, 'followers', firebaseUser.uid);
      const userRef = doc(db, 'usersPublic', targetUid);
      const snap = await getDoc(followRef);
      const batch = writeBatch(db);
      const currentlyFollowing = snap.exists();
      if (currentlyFollowing) {
        batch.delete(followRef);
        batch.update(userRef, { followersCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        batch.set(followRef, { uid: firebaseUser.uid, createdAt: serverTimestamp() });
        batch.update(userRef, { followersCount: increment(1), updatedAt: serverTimestamp() });
      }
      await batch.commit();
      return !currentlyFollowing;
    },
    [firebaseUser]
  );

  const completeOnboarding = useCallback(async () => {
    setJustJoinedWelcome(false);
    localStorage.setItem('respect_onboarding_done', '1');
    if (firebaseUser?.emailVerified) {
      await updateNotificationPrefs({ onboardingDone: true }).catch(() => {});
    }
  }, [firebaseUser, updateNotificationPrefs]);

  const markNotificationsRead = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const privateRef = doc(db, 'userPrivate', firebaseUser.uid);
    try {
      const snap = await getDoc(privateRef);
      const existingData = snap.exists()
        ? (snap.data() as Record<string, unknown>)
        : null;

      if (!existingData || needsUserPrivateMigration(existingData, firebaseUser)) {
        await setDoc(
          privateRef,
          buildNormalizedUserPrivate(firebaseUser, existingData, { markReadNow: true })
        );
        return;
      }

      await updateDoc(privateRef, {
        lastNotificationsReadAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${firebaseUser.uid}`);
    }
  }, [firebaseUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      authReady,
      isVerified,
      needsVerification,
      isAdmin,
      isModerator,
      permissions,
      hasPermission,
      isBanned,
      isMuted,
      userPublic,
      userPrivate,
      justJoinedWelcome,
      dismissWelcome,
      language,
      themeMode,
      dataSaver,
      setLanguage,
      setThemeMode,
      setDataSaver,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendResetPassword,
      resendVerification,
      reloadVerification,
      signOut,
      updateMyProfile,
      updateProfileExtras,
      claimDailyCheckIn,
      awardActivityXp,
      purchaseShopItem,
      sendPointGift,
      claimIncomingRewards,
      toggleFollowMember,
      isFollowingMember,
      completeOnboarding,
      updateNotificationPrefs,
      markNotificationsRead,
    }),
    [
      firebaseUser,
      authReady,
      isVerified,
      needsVerification,
      isAdmin,
      isModerator,
      permissions,
      hasPermission,
      isBanned,
      isMuted,
      userPublic,
      userPrivate,
      justJoinedWelcome,
      dismissWelcome,
      language,
      themeMode,
      dataSaver,
      setLanguage,
      setThemeMode,
      setDataSaver,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendResetPassword,
      resendVerification,
      reloadVerification,
      signOut,
      updateMyProfile,
      updateProfileExtras,
      claimDailyCheckIn,
      awardActivityXp,
      purchaseShopItem,
      sendPointGift,
      claimIncomingRewards,
      toggleFollowMember,
      isFollowingMember,
      completeOnboarding,
      updateNotificationPrefs,
      markNotificationsRead,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
