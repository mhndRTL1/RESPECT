import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError, logFirestoreError } from '../lib/firebase';
import { PRESET_KICK_STREAMERS, sortKickChannels } from '../lib/communityKickCompat';
import { emitNotificationEvent } from '../lib/pushNotifications';
import type { KickStreamItem } from '../types';
import {
  CommunityClip,
  CommunityGiveaway,
  CommunityMemeSubmission,
  CommunityNotification,
  CommunityPoll,
  CommunityPost,
  CommunityQuestion,
  CommunityThread,
  DEFAULT_SITE_SETTINGS,
  DailyRiddle,
  DirectMessage,
  DirectMessageThread,
  FeatureRequest,
  FeatureRequestStatus,
  GroupMessage,
  KickChannel,
  NotificationType,
  PollVote,
  PostCategory,
  PostComment,
  QuestionCategory,
  QuestionReply,
  RiddleEntry,
  SCHEMA_LIMITS,
  SiteSettings,
  StreamChatMessage,
  StreamPlatform,
  StreamPrediction,
  StreamScheduleItem,
  TOP_FANS_REFRESH_MS,
  ThreadReply,
  TopFanEntry,
  TopFansLeaderboard,
  UserPublic,
  UserRole,
  computeLevelFromXp,
  containsBlockedWord,
  generateSafeId,
  isDomainAllowed,
  sanitizeSafeHttpUrl,
  sanitizeSafeMediaUrl,
} from '../types/community';
import { playNotificationChime } from '../lib/communitySoundboard';
import { useAuth } from './AuthContext';

export interface ToastAlert {
  id: string;
  title: string;
  body: string;
  type: NotificationType;
  targetPostId?: string;
  actionUrl?: string;
}

export interface KickTelemetryStat {
  slug: string;
  displayName: string;
  peakViewers: number;
  liveChecks: number;
  lastTitle: string;
  lastSeenAt: string;
}

interface CreatePostInput {
  title: string;
  content: string;
  category: PostCategory;
  streamUrl?: string;
  platform?: StreamPlatform;
  isPinned?: boolean;
  tags?: string[];
  sendNotification?: boolean;
  notificationSummary?: string;
}

interface SendGroupMessageInput {
  text: string;
  mediaUrl?: string;
  mediaType?: 'none' | 'image' | 'video' | 'audio';
  audioDurationSec?: number;
  linkUrl?: string;
  linkTitle?: string;
  replyTo?: { id: string; authorName: string; preview: string } | null;
}

export interface KickCheckResult {
  ok: boolean;
  slug: string;
  displayName?: string;
  avatarUrl?: string;
  channelUrl?: string;
  isLive?: boolean;
  streamId?: string;
  streamTitle?: string;
  viewerCount?: number;
  followersCount?: number;
  checkedAt?: string;
  latencyMs?: number;
  httpStatus?: number;
  error?: string;
  notified?: boolean;
}

interface CommunityContextValue {
  settings: SiteSettings;
  settingsLoaded: boolean;
  posts: CommunityPost[];
  postsLoading: boolean;
  groupMessages: GroupMessage[];
  groupLoading: boolean;
  hasMoreMessages: boolean;
  loadOlderMessages: () => void;
  groupLikedIds: Set<string>;
  myReactionKeys: Set<string>;
  polls: CommunityPoll[];
  pollsLoading: boolean;
  votedPollOptions: Record<string, number[]>;
  questions: CommunityQuestion[];
  questionsLoading: boolean;
  topFansBoard: TopFansLeaderboard | null;
  topFansLoading: boolean;
  kickChannels: KickChannel[];
  kickStats: Record<string, KickTelemetryStat>;
  kickBatchChecking: boolean;
  kickLastBatchAt: Date | null;
  notifications: CommunityNotification[];
  unreadCount: number;
  bookmarkedIds: Set<string>;
  bookmarkFolders: Record<string, string>;
  likedIds: Set<string>;
  liveToast: ToastAlert | null;
  dismissToast: () => void;
  devicePermission: NotificationPermission | 'unsupported';
  requestDeviceNotifications: () => Promise<NotificationPermission | 'unsupported'>;
  sendTestDeviceNotification: () => Promise<boolean>;
  sendGroupMessage: (input: SendGroupMessageInput) => Promise<void>;
  editGroupMessage: (messageId: string, newText: string) => Promise<void>;
  toggleGroupLike: (messageId: string) => Promise<void>;
  toggleGroupReaction: (messageId: string, emoji: string) => Promise<void>;
  togglePinGroupMessage: (messageId: string, currentlyPinned: boolean) => Promise<void>;
  hideGroupMessage: (messageId: string, hidden: boolean) => Promise<void>;
  deleteGroupMessage: (messageId: string) => Promise<void>;
  createPoll: (input: {
    question: string;
    options: string[];
    isPinned?: boolean;
    coverUrl?: string;
    allowMultiple?: boolean;
    hideResultsUntilVoted?: boolean;
    durationHours?: number;
  }) => Promise<string>;
  votePoll: (pollId: string, optionSelection: number | number[]) => Promise<void>;
  togglePinPoll: (pollId: string, currentlyPinned: boolean) => Promise<void>;
  togglePollStatus: (pollId: string, currentStatus: 'open' | 'closed') => Promise<void>;
  deletePoll: (pollId: string) => Promise<void>;
  createQuestion: (input: { title: string; body?: string; category?: QuestionCategory; isPinned?: boolean }) => Promise<string>;
  fetchQuestionReplies: (questionId: string) => Promise<QuestionReply[]>;
  addQuestionReply: (questionId: string, body: string, mediaUrl?: string) => Promise<QuestionReply>;
  markQuestionAcceptedReply: (questionId: string, replyId: string) => Promise<void>;
  deleteQuestionReply: (questionId: string, replyId: string) => Promise<void>;
  togglePinQuestion: (questionId: string, currentlyPinned: boolean) => Promise<void>;
  toggleQuestionClosed: (questionId: string, currentlyClosed: boolean) => Promise<void>;
  deleteQuestion: (questionId: string) => Promise<void>;
  setOfficialReply: (targetCollection: 'posts' | 'questions', targetId: string, text: string) => Promise<void>;
  refreshTopFans: (force?: boolean) => Promise<void>;
  moderateMemberMute: (uid: string, displayName: string, hours: number) => Promise<void>;
  moderateMemberBan: (uid: string, displayName: string, nextBanned: boolean) => Promise<void>;
  moderateMemberWarn: (uid: string, displayName: string) => Promise<number>;
  checkKickChannel: (slug: string, syncToFirestore?: boolean) => Promise<KickCheckResult>;
  syncAllKickChannels: (fresh?: boolean) => Promise<{ checked: number; liveCount: number; notifiedCount: number }>;
  importPresetKickChannels: () => Promise<{ added: number; synced: number; liveCount: number }>;
  addKickChannel: (slug: string, displayName: string) => Promise<void>;
  removeKickChannel: (slug: string) => Promise<void>;
  logAuditAction: (
    actionType: string,
    targetType: string,
    targetId: string,
    details: string,
    result?: 'success' | 'failed'
  ) => Promise<void>;
  createPost: (input: CreatePostInput) => Promise<string>;
  updatePost: (
    postId: string,
    updates: Partial<Pick<CommunityPost, 'title' | 'content' | 'category' | 'streamUrl' | 'platform' | 'isPinned' | 'status' | 'tags'>>
  ) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  toggleLike: (postId: string) => Promise<void>;
  toggleBookmark: (postId: string, folder?: string) => Promise<void>;
  moveBookmarkFolder: (postId: string, folder: string) => Promise<void>;
  fetchComments: (postId: string) => Promise<PostComment[]>;
  addComment: (postId: string, content: string, mediaUrl?: string) => Promise<PostComment>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  sendBroadcastNotification: (input: {
    title: string;
    body: string;
    type: NotificationType;
    targetPostId?: string;
    actionUrl?: string;
  }) => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  submitReport: (targetType: 'post' | 'comment' | 'member' | 'message', targetId: string, reason: string) => Promise<void>;
  saveSiteSettings: (nextSettings: Omit<SiteSettings, 'updatedAt' | 'updatedBy'>) => Promise<void>;
  // Dedicated Hub Features (DMs, Suggestions, Giveaways, Predictions, Schedules, Clips, Threads, Memes)
  fetchDmThreads: () => Promise<DirectMessageThread[]>;
  startOrOpenDmThread: (targetUser: Pick<UserPublic, 'uid' | 'displayName' | 'avatarUrl' | 'allowDMs'>) => Promise<DirectMessageThread>;
  fetchDmMessages: (threadId: string) => Promise<DirectMessage[]>;
  sendDmMessage: (threadId: string, text: string) => Promise<DirectMessage>;
  fetchFeatureRequests: () => Promise<FeatureRequest[]>;
  createFeatureRequest: (title: string, description: string) => Promise<FeatureRequest>;
  upvoteFeatureRequest: (reqId: string) => Promise<void>;
  updateFeatureRequestStatus: (reqId: string, status: FeatureRequestStatus, adminNote: string) => Promise<void>;
  fetchGiveaways: () => Promise<CommunityGiveaway[]>;
  createGiveaway: (title: string, prize: string, description: string, days: number) => Promise<CommunityGiveaway>;
  enterGiveaway: (giveawayId: string) => Promise<void>;
  drawGiveawayWinner: (giveawayId: string) => Promise<{ winnerUid: string; winnerName: string }>;
  fetchPredictions: () => Promise<StreamPrediction[]>;
  createPrediction: (title: string, streamerSlug: string, optionA: string, optionB: string) => Promise<StreamPrediction>;
  placePredictionBet: (predictionId: string, option: 'A' | 'B', amount: number) => Promise<void>;
  resolvePrediction: (predictionId: string, winningOption: 'A' | 'B') => Promise<void>;
  fetchStreamSchedules: () => Promise<StreamScheduleItem[]>;
  createStreamSchedule: (streamerSlug: string, streamerName: string, title: string, platform: Exclude<StreamPlatform, 'none'>, scheduledIso: string) => Promise<StreamScheduleItem>;
  deleteStreamSchedule: (scheduleId: string) => Promise<void>;
  fetchCommunityClips: () => Promise<CommunityClip[]>;
  createCommunityClip: (title: string, streamerSlug: string, clipUrl: string) => Promise<CommunityClip>;
  likeCommunityClip: (clipId: string) => Promise<void>;
  deleteCommunityClip: (clipId: string) => Promise<void>;
  fetchCommunityThreads: () => Promise<CommunityThread[]>;
  createCommunityThread: (title: string, body: string, category: CommunityThread['category']) => Promise<CommunityThread>;
  fetchThreadReplies: (threadId: string) => Promise<ThreadReply[]>;
  addThreadReply: (threadId: string, body: string) => Promise<ThreadReply>;
  deleteCommunityThread: (threadId: string) => Promise<void>;
  fetchCommunityMemes: (includePending?: boolean) => Promise<CommunityMemeSubmission[]>;
  submitCommunityMeme: (label: string, imageUrl: string) => Promise<CommunityMemeSubmission>;
  reviewCommunityMeme: (memeId: string, decision: 'approved' | 'rejected') => Promise<void>;
  subscribeStreamChat: (slug: string, onMessages: (msgs: StreamChatMessage[]) => void) => () => void;
  sendStreamChatMessage: (slug: string, text: string) => Promise<void>;
  deleteStreamChatMessage: (slug: string, messageId: string) => Promise<void>;
  fetchDailyRiddles: () => Promise<DailyRiddle[]>;
  createDailyRiddle: (question: string, hint: string, officialAnswer: string, rewardPoints: number) => Promise<DailyRiddle>;
  submitRiddleAnswer: (riddleId: string, answer: string) => Promise<void>;
  fetchRiddleEntries: (riddleId: string) => Promise<RiddleEntry[]>;
  resolveDailyRiddle: (riddleId: string, winnerUid: string, winnerName: string, officialAnswer: string) => Promise<void>;
}

const CommunityContext = createContext<CommunityContextValue | null>(null);

export const CommunityProvider: React.FC<{
  children: React.ReactNode;
  externalStreams?: KickStreamItem[];
}> = ({ children, externalStreams }) => {
  const useExternalStreams = Array.isArray(externalStreams);
  const {
    firebaseUser,
    authReady,
    isVerified,
    isAdmin,
    isModerator,
    hasPermission,
    isBanned,
    isMuted,
    userPublic,
    userPrivate,
    updateNotificationPrefs,
    awardActivityXp,
  } = useAuth();

  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);

  const [groupLimit, setGroupLimit] = useState(40);
  const [serverGroupMessages, setServerGroupMessages] = useState<GroupMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<GroupMessage[]>([]);
  const [groupLoading, setGroupLoading] = useState(true);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [groupLikedIds, setGroupLikedIds] = useState<Set<string>>(new Set());
  const [myReactionKeys, setMyReactionKeys] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('respect_my_reactions');
      return saved ? new Set(JSON.parse(saved) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });

  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [pollsLoading, setPollsLoading] = useState(true);
  const [votedPollOptions, setVotedPollOptions] = useState<Record<string, number[]>>({});

  const [questions, setQuestions] = useState<CommunityQuestion[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(true);

  const [topFansBoard, setTopFansBoard] = useState<TopFansLeaderboard | null>(null);
  const [topFansLoading, setTopFansLoading] = useState(true);

  const [rawKickChannels, setRawKickChannels] = useState<KickChannel[]>([]);
  const [kickChannelsLoaded, setKickChannelsLoaded] = useState(false);
  const [liveKickTelemetry, setLiveKickTelemetry] = useState<Record<string, KickCheckResult>>({});
  const [kickStats, setKickStats] = useState<Record<string, KickTelemetryStat>>(() => {
    try {
      const raw = localStorage.getItem('respect_kick_stats_v1');
      return raw ? (JSON.parse(raw) as Record<string, KickTelemetryStat>) : {};
    } catch {
      return {};
    }
  });
  const [kickBatchChecking, setKickBatchChecking] = useState(false);
  const [kickLastBatchAt, setKickLastBatchAt] = useState<Date | null>(null);
  const [notifications, setNotifications] = useState<CommunityNotification[]>([]);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [bookmarkFolders, setBookmarkFolders] = useState<Record<string, string>>({});
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [liveToast, setLiveToast] = useState<ToastAlert | null>(null);
  const [devicePermission, setDevicePermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const initialNotifLoadRef = useRef(true);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const lastGroupSendRef = useRef<number>(0);
  const recentSendTimesRef = useRef<number[]>([]);
  const milestoneAlertedRef = useRef<Set<string>>(new Set());
  const lastLiveTitleRef = useRef<Record<string, string>>({});
  const kickStatsRef = useRef<Record<string, KickTelemetryStat>>(kickStats);
  kickStatsRef.current = kickStats;
  const probedPostLikesRef = useRef<Set<string>>(new Set());
  const probedMsgLikesRef = useRef<Set<string>>(new Set());
  const probedPollVotesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    probedPostLikesRef.current.clear();
    probedMsgLikesRef.current.clear();
    probedPollVotesRef.current.clear();
  }, [firebaseUser?.uid, isVerified]);

  const groupMessages = useMemo(() => {
    if (optimisticMessages.length === 0) return serverGroupMessages;
    const existingIds = new Set(serverGroupMessages.map((m) => m.id));
    const pending = optimisticMessages.filter((m) => !existingIds.has(m.id));
    return [...serverGroupMessages, ...pending];
  }, [serverGroupMessages, optimisticMessages]);

  const showDeviceNotification = useCallback(
    async (title: string, body: string, tag: string, url?: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return false;
      if (Notification.permission !== 'granted') return false;

      // Avoid double OS alert when this device already receives real server Web Push
      try {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const existingReg = await navigator.serviceWorker.getRegistration('/');
          const existingSub = await existingReg?.pushManager?.getSubscription();
          if (existingSub && tag.startsWith('rf-')) {
            return true;
          }
        }
      } catch {
        // continue with local fallback
      }

      const safeUrl = url && url.startsWith('/') && !url.startsWith('//') ? url : '/?view=community';
      const options: NotificationOptions = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/notification-badge.png',
        tag,
        renotify: false,
        dir: 'rtl',
        lang: 'ar',
        data: { url: safeUrl },
      } as NotificationOptions;

      try {
        if ('serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.getRegistration('/');
          if (registration) {
            await registration.showNotification(title, options);
            return true;
          }
        }
        new Notification(title, options);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const dispatchCommunityBackgroundPush = useCallback(
    async (payload: {
      notificationId: string;
      title: string;
      body: string;
      type: 'broadcast' | 'live' | 'system';
      url?: string;
      channelSlug?: string;
      sessionKey?: string;
    }) => {
      if (!firebaseUser) return;
      try {
        const token = await firebaseUser.getIdToken();
        if (!token) return;
        await fetch('/api/community/push-notification', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
      } catch {
        // Non-blocking background push fan-out
      }
    },
    [firebaseUser]
  );

  const logAuditAction = useCallback(
    async (
      actionType: string,
      targetType: string,
      targetId: string,
      details: string,
      result: 'success' | 'failed' = 'success'
    ) => {
      if (!firebaseUser || (!isAdmin && !isModerator)) return;
      const logId = generateSafeId('audit');
      const actorRole = isAdmin ? 'admin' : 'moderator';
      const actorName = (userPublic?.displayName || firebaseUser.displayName || 'إدارة ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      try {
        await setDoc(doc(db, 'auditLogs', logId), {
          id: logId,
          actorUid: firebaseUser.uid,
          actorName,
          actorRole,
          actionType: actionType.slice(0, 64),
          targetType: targetType.slice(0, 40),
          targetId: targetId.slice(0, 128),
          details: details.slice(0, 400),
          result,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Never block main flow if secondary audit write hits transient error
      }
    },
    [firebaseUser, isAdmin, isModerator, userPublic]
  );

  // Listen to global siteSettings/main
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'siteSettings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setSettings({ ...DEFAULT_SITE_SETTINGS, ...(snap.data() as SiteSettings) });
        } else {
          setSettings(DEFAULT_SITE_SETTINGS);
        }
        setSettingsLoaded(true);
      },
      (error) => {
        setSettingsLoaded(true);
        logFirestoreError(error, OperationType.GET, 'siteSettings/main');
      }
    );
    return unsub;
  }, []);

  // Listen to unified Group Chat messages (chronological, progressive limit)
  useEffect(() => {
    const q = query(collection(db, 'groupMessages'), where('isHidden', '==', false), limit(groupLimit));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as GroupMessage);
        items.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
        setServerGroupMessages(items);
        setHasMoreMessages(snapshot.docs.length >= groupLimit);
        setGroupLoading(false);
      },
      (error) => {
        setGroupLoading(false);
        logFirestoreError(error, OperationType.LIST, 'groupMessages');
      }
    );
    return unsub;
  }, [groupLimit]);

  // Listen to approved KICK channels only when externalStreams is not supplied by RESPECT ZONE
  useEffect(() => {
    if (useExternalStreams) {
      setKickChannelsLoaded(true);
      return;
    }
    const q = query(collection(db, 'kickChannels'), where('enabled', '==', true), limit(200));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setRawKickChannels(snapshot.docs.map((d) => d.data() as KickChannel));
        setKickChannelsLoaded(true);
      },
      (error) => {
        setKickChannelsLoaded(true);
        logFirestoreError(error, OperationType.LIST, 'kickChannels');
      }
    );
    return unsub;
  }, [useExternalStreams]);

  // Merge externalStreams (preferred, zero duplicate polling) or Firestore channels
  const kickChannels = useMemo(() => {
    if (useExternalStreams && externalStreams) {
      return sortKickChannels(
        externalStreams.map((s) => ({
          slug: s.slug,
          displayName: s.displayName || s.username || s.slug,
          channelUrl: `https://kick.com/${s.slug}`,
          avatarUrl: s.avatarUrl || '',
          isLive: Boolean(s.isLive),
          streamId: s.isLive ? `${s.slug}_${s.startedAt || 'live'}` : '',
          streamTitle: s.title || '',
          viewerCount: s.viewersCount || 0,
          followersCount: s.followersCount || 0,
          lastNotifiedStreamId: '',
          lastStatus: s.isLive ? 'بث مباشر الآن' : 'غير متصل (Offline)',
          enabled: true,
          updatedBy: 'respect-live',
        }))
      );
    }

    const map = new Map<string, KickChannel>();

    rawKickChannels.forEach((ch) => {
      const live = liveKickTelemetry[ch.slug];
      if (live && live.ok) {
        map.set(ch.slug, {
          ...ch,
          displayName: live.displayName || ch.displayName,
          avatarUrl: live.avatarUrl || ch.avatarUrl,
          channelUrl: live.channelUrl || ch.channelUrl,
          isLive: Boolean(live.isLive),
          streamId: live.streamId || '',
          streamTitle: live.streamTitle || '',
          viewerCount: live.viewerCount ?? ch.viewerCount ?? 0,
          followersCount: (live.followersCount && live.followersCount > 0) ? live.followersCount : (ch.followersCount ?? 0),
          lastStatus: live.isLive ? 'بث مباشر الآن' : 'غير متصل (Offline)',
        });
      } else {
        map.set(ch.slug, {
          ...ch,
          followersCount: ch.followersCount ?? 0,
        });
      }
    });

    // Fallback before admin logs in once to seed full preset list into Firestore
    if (kickChannelsLoaded && rawKickChannels.length < 5) {
      PRESET_KICK_STREAMERS.forEach((slug) => {
        if (!map.has(slug)) {
          const live = liveKickTelemetry[slug];
          map.set(slug, {
            slug,
            displayName: live?.displayName || slug,
            channelUrl: live?.channelUrl || `https://kick.com/${slug}`,
            avatarUrl: live?.avatarUrl || '',
            isLive: Boolean(live?.isLive),
            streamId: live?.streamId || '',
            streamTitle: live?.streamTitle || '',
            viewerCount: live?.viewerCount || 0,
            followersCount: live?.followersCount || 0,
            lastNotifiedStreamId: '',
            lastStatus: live?.ok
              ? live.isLive
                ? 'بث مباشر الآن'
                : 'غير متصل (Offline)'
              : 'جاري المزامنة...',
            enabled: true,
            updatedBy: 'system',
          });
        }
      });
    }

    return sortKickChannels(Array.from(map.values()));
  }, [useExternalStreams, externalStreams, rawKickChannels, liveKickTelemetry, kickChannelsLoaded]);

  // Listen to published community posts
  useEffect(() => {
    const q = query(collection(db, 'posts'), where('status', '==', 'published'), limit(50));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as CommunityPost);
        items.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
        });
        setPosts(items);
        setPostsLoading(false);
      },
      (error) => {
        setPostsLoading(false);
        logFirestoreError(error, OperationType.LIST, 'posts');
      }
    );
    return unsub;
  }, []);

  // Listen to real-time community notifications
  useEffect(() => {
    const q = query(collection(db, 'notifications'), where('audience', '==', 'all'), limit(35));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as CommunityNotification);
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

        const isSnoozed = Boolean(
          userPrivate?.mutedUntil?.toMillis && userPrivate.mutedUntil.toMillis() > Date.now()
        );
        const nowHour = new Date().getHours();
        const qStart = userPrivate?.quietStartHour ?? 23;
        const qEnd = userPrivate?.quietEndHour ?? 8;
        const inQuietHours = Boolean(
          userPrivate?.quietHoursEnabled &&
            (qStart <= qEnd ? nowHour >= qStart && nowHour < qEnd : nowHour >= qStart || nowHour < qEnd)
        );

        if (initialNotifLoadRef.current) {
          items.forEach((n) => seenNotifIdsRef.current.add(n.id));
          initialNotifLoadRef.current = false;
        } else if (!isSnoozed && !inQuietHours) {
          for (const notif of items) {
            if (!seenNotifIdsRef.current.has(notif.id)) {
              seenNotifIdsRef.current.add(notif.id);

              const wantsType =
                !userPrivate ||
                (notif.type === 'news' && userPrivate.notifyNews) ||
                (notif.type === 'stream' && userPrivate.notifyStreams) ||
                (notif.type === 'announcement' && userPrivate.notifyAnnouncements) ||
                (notif.type === 'update' && userPrivate.notifyUpdates) ||
                notif.type === 'system';

              if (wantsType) {
                setLiveToast({
                  id: notif.id,
                  title: notif.title,
                  body: notif.body,
                  type: notif.type,
                  targetPostId: notif.targetPostId,
                  actionUrl: notif.actionUrl,
                });

                if (userPrivate?.notifySoundEnabled !== false) {
                  playNotificationChime();
                }
                if (userPrivate?.deviceAlertsEnabled) {
                  showDeviceNotification(
                    notif.title,
                    notif.body,
                    notif.type === 'stream' ? `rf-live-${notif.id}` : `rf-bc-${notif.id}`,
                    notif.actionUrl
                  );
                }
              }
            }
          }
        }
        setNotifications(items);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, 'notifications');
      }
    );
    return unsub;
  }, [userPrivate, showDeviceNotification]);

  // Private bookmarks & optional folders (#50)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified) {
      setBookmarkedIds(new Set());
      setBookmarkFolders({});
      return;
    }
    const q = query(collection(db, 'userPrivate', firebaseUser.uid, 'bookmarks'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBookmarkedIds(new Set(snap.docs.map((d) => d.id)));
        const nextFolders: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { folder?: string };
          if (data.folder) nextFolders[d.id] = data.folder;
        });
        setBookmarkFolders(nextFolders);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, `userPrivate/${firebaseUser.uid}/bookmarks`);
      }
    );
    return unsub;
  }, [authReady, firebaseUser, isVerified]);

  // Check liked posts & group messages for verified user (probe only uncached IDs)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified) {
      setLikedIds(new Set());
      setGroupLikedIds(new Set());
      return;
    }
    const postsToProbe = posts.slice(0, 20).filter((p) => !probedPostLikesRef.current.has(p.id));
    const msgsToProbe = groupMessages.slice(-25).filter((m) => !probedMsgLikesRef.current.has(m.id));
    if (postsToProbe.length === 0 && msgsToProbe.length === 0) return;

    postsToProbe.forEach((p) => probedPostLikesRef.current.add(p.id));
    msgsToProbe.forEach((m) => probedMsgLikesRef.current.add(m.id));

    let cancelled = false;
    const syncLikes = async () => {
      const addedPostLikes: string[] = [];
      await Promise.all(
        postsToProbe.map(async (p) => {
          try {
            const snap = await getDoc(doc(db, 'posts', p.id, 'likes', firebaseUser.uid));
            if (snap.exists()) addedPostLikes.push(p.id);
          } catch {
            // Skip
          }
        })
      );
      const addedMsgLikes: string[] = [];
      await Promise.all(
        msgsToProbe.map(async (m) => {
          try {
            const snap = await getDoc(doc(db, 'groupMessages', m.id, 'likes', firebaseUser.uid));
            if (snap.exists()) addedMsgLikes.push(m.id);
          } catch {
            // Skip
          }
        })
      );
      if (!cancelled) {
        if (addedPostLikes.length > 0) {
          setLikedIds((prev) => {
            const next = new Set(prev);
            addedPostLikes.forEach((id) => next.add(id));
            return next;
          });
        }
        if (addedMsgLikes.length > 0) {
          setGroupLikedIds((prev) => {
            const next = new Set(prev);
            addedMsgLikes.forEach((id) => next.add(id));
            return next;
          });
        }
      }
    };
    void syncLikes();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isVerified, posts, groupMessages]);

  // Listen to Community Polls
  useEffect(() => {
    const q = query(collection(db, 'communityPolls'), limit(30));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as CommunityPoll);
        items.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
        });
        setPolls(items);
        setPollsLoading(false);
      },
      (error) => {
        setPollsLoading(false);
        logFirestoreError(error, OperationType.LIST, 'polls');
      }
    );
    return unsub;
  }, []);

  // Check which polls the signed-in verified user voted in (probe only uncached IDs)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified || polls.length === 0) {
      setVotedPollOptions({});
      return;
    }
    const pollsToProbe = polls.slice(0, 25).filter((poll) => !probedPollVotesRef.current.has(poll.id));
    if (pollsToProbe.length === 0) return;

    pollsToProbe.forEach((poll) => probedPollVotesRef.current.add(poll.id));

    let cancelled = false;
    const syncVotes = async () => {
      const addedVotes: Record<string, number[]> = {};
      await Promise.all(
        pollsToProbe.map(async (poll) => {
          try {
            const snap = await getDoc(doc(db, 'communityPolls', poll.id, 'votes', firebaseUser.uid));
            if (snap.exists()) {
              const data = snap.data() as PollVote;
              if (Array.isArray(data.optionIndices) && data.optionIndices.length > 0) {
                addedVotes[poll.id] = data.optionIndices.filter((x) => typeof x === 'number');
              } else if (typeof data.optionIndex === 'number') {
                addedVotes[poll.id] = [data.optionIndex];
              }
            }
          } catch {
            // Skip unreadable vote probe
          }
        })
      );
      if (!cancelled && Object.keys(addedVotes).length > 0) {
        setVotedPollOptions((prev) => ({ ...prev, ...addedVotes }));
      }
    };
    void syncVotes();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isVerified, polls]);

  // Listen to Community Questions (Q&A)
  useEffect(() => {
    const q = query(collection(db, 'questions'), limit(40));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as CommunityQuestion);
        items.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
        });
        setQuestions(items);
        setQuestionsLoading(false);
      },
      (error) => {
        setQuestionsLoading(false);
        logFirestoreError(error, OperationType.LIST, 'questions');
      }
    );
    return unsub;
  }, []);

  // Listen to 2-hour Top Fans Leaderboard snapshot
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'leaderboards', 'topFans'),
      (snap) => {
        if (snap.exists()) {
          setTopFansBoard(snap.data() as TopFansLeaderboard);
        } else {
          setTopFansBoard(null);
        }
        setTopFansLoading(false);
      },
      (error) => {
        setTopFansLoading(false);
        logFirestoreError(error, OperationType.GET, 'leaderboards/topFans');
      }
    );
    return unsub;
  }, []);

  // RESPECT ZONE manages foreground/background Web Push natively at the app root.
  const filteredNotifications = useMemo(() => {
    if (!userPrivate) return notifications;
    return notifications.filter((n) => {
      if (n.type === 'news') return userPrivate.notifyNews;
      if (n.type === 'stream') return userPrivate.notifyStreams;
      if (n.type === 'announcement') return userPrivate.notifyAnnouncements;
      if (n.type === 'update') return userPrivate.notifyUpdates;
      return true;
    });
  }, [notifications, userPrivate]);

  const unreadCount = useMemo(() => {
    const lastReadMs = userPrivate?.lastNotificationsReadAt?.toMillis?.() ?? 0;
    if (!userPrivate) return filteredNotifications.length;
    return filteredNotifications.filter((n) => (n.createdAt?.toMillis?.() ?? 0) > lastReadMs).length;
  }, [filteredNotifications, userPrivate]);

  const loadOlderMessages = useCallback(() => {
    setGroupLimit((prev) => prev + 30);
  }, []);

  const requestDeviceNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setDevicePermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const perm = await Notification.requestPermission();
      setDevicePermission(perm);
      if (perm === 'granted' && firebaseUser && isVerified) {
        await updateNotificationPrefs({
          deviceAlertsEnabled: true,
        });
      }
      return perm;
    } catch {
      return 'unsupported' as const;
    }
  }, [firebaseUser, isVerified, updateNotificationPrefs]);

  const sendTestDeviceNotification = useCallback(async () => {
    return showDeviceNotification(
      'RESPECT ZONE | إشعار تجريبي',
      'تم تفعيل إشعارات الجهاز بنجاح. ستصلك تنبيهات البثوث والأخبار الفورية.',
      'respect_test_alert'
    );
  }, [showDeviceNotification]);

  const sendGroupMessage = useCallback(
    async (input: SendGroupMessageInput) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد الإلكتروني لإرسال الرسائل.');
      }
      if (isBanned) {
        throw new Error('حسابك محظور من المشاركة في القروب.');
      }
      if (isMuted) {
        throw new Error('حسابك مكتوم مؤقتاً حالياً ولا يمكنك الإرسال حتى انتهاء مدة الكتم.');
      }
      if (settings.chatLockdown && !isAdmin && !isModerator) {
        throw new Error('تم تجميد الدردشة مؤقتاً من قبل الإدارة.');
      }

      const cleanText = input.text.trim().slice(0, SCHEMA_LIMITS.GROUP_MSG_MAX);
      const safeMediaUrl = input.mediaUrl ? sanitizeSafeMediaUrl(input.mediaUrl) : '';
      const safeLinkUrl = input.linkUrl ? sanitizeSafeHttpUrl(input.linkUrl) : '';

      if (!cleanText && !safeMediaUrl && !safeLinkUrl) {
        throw new Error('اكتب رسالة أو أرفق وسائط أو رابطاً قبل الإرسال.');
      }

      const blocked = containsBlockedWord(cleanText, settings.blockedWords);
      if (blocked) {
        throw new Error(`تحتوي الرسالة على كلمة غير مسموح بها في المجتمع ("${blocked}").`);
      }

      // Slow mode check (#15)
      const slowSec = Math.max(0, settings.slowModeSeconds ?? 0);
      if (slowSec > 0 && !isAdmin && !isModerator) {
        const elapsedSec = (Date.now() - lastGroupSendRef.current) / 1000;
        if (elapsedSec < slowSec) {
          throw new Error(`الوضع البطيء مفعّل: انتظر ${Math.ceil(slowSec - elapsedSec)} ثانية.`);
        }
      }

      // Anti-flood protection (#61)
      if (settings.antiFloodEnabled !== false && !isAdmin && !isModerator) {
        const windowMs = (settings.antiFloodWindowSec ?? 12) * 1000;
        const maxMsgs = settings.antiFloodMaxMsgs ?? 5;
        const now = Date.now();
        recentSendTimesRef.current = recentSendTimesRef.current.filter((t) => now - t < windowMs);
        if (recentSendTimesRef.current.length >= maxMsgs) {
          throw new Error('ترسل رسائل بسرعة كبيرة! يرجى التمهل بضع ثوانٍ.');
        }
        recentSendTimesRef.current.push(now);
      }

      // Link governance for new members (#62) & allowed domains (#64)
      const urlsInMessage = [
        ...(cleanText.match(/https?:\/\/[^\s]+/gi) || []),
        ...(safeLinkUrl ? [safeLinkUrl] : []),
      ];
      if (urlsInMessage.length > 0 && !isAdmin && !isModerator) {
        const joinedMs = userPublic?.joinedAt?.toMillis?.() ?? 0;
        if (settings.blockNewMemberLinks && Date.now() - joinedMs < 24 * 60 * 60 * 1000) {
          throw new Error('لا يُسمح للأعضاء الجدد (أقل من 24 ساعة) بإرسال روابط خارجية.');
        }
        const allowlist = settings.allowedDomains || [];
        if (allowlist.length > 0 && urlsInMessage.some((u) => !isDomainAllowed(u, allowlist))) {
          throw new Error('الرابط خارج قائمة النطاقات المسموح بها من الإدارة.');
        }
      }

      const mentions = Array.from(
        new Set((cleanText.match(/@([a-zA-Z0-9_.]{2,32})/g) || []).map((m) => m.slice(1).toLowerCase()))
      ).slice(0, 10);

      const messageId = generateSafeId('msg');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );

      // Optimistic UI message (#94)
      const optimisticItem: GroupMessage = {
        id: messageId,
        authorId: firebaseUser.uid,
        authorName,
        authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
        authorRole,
        text: cleanText,
        mediaUrl: safeMediaUrl.slice(0, 600),
        mediaType: safeMediaUrl ? input.mediaType || 'image' : 'none',
        ...(input.audioDurationSec ? { audioDurationSec: Math.min(60, Math.max(1, Math.round(input.audioDurationSec))) } : {}),
        linkUrl: safeLinkUrl.slice(0, 500),
        linkTitle: (input.linkTitle || '').slice(0, 140),
        replyToId: input.replyTo?.id?.slice(0, 128) || '',
        replyToAuthor: input.replyTo?.authorName?.slice(0, 60) || '',
        replyToPreview: input.replyTo?.preview?.slice(0, 160) || '',
        isPinned: false,
        isHidden: false,
        likesCount: 0,
        mentions,
        authorFrame: userPublic?.equippedFrame || '',
        authorFavoriteSlug: userPublic?.favoriteStreamerSlug || '',
        authorColor: userPublic?.equippedColor || '',
        optimisticPending: true,
        createdAt: Timestamp.now(),
      };
      setOptimisticMessages((prev) => [...prev, optimisticItem]);
      lastGroupSendRef.current = Date.now();

      try {
        await setDoc(doc(db, 'groupMessages', messageId), {
          id: messageId,
          authorId: firebaseUser.uid,
          authorName,
          authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
          authorRole,
          text: cleanText,
          mediaUrl: safeMediaUrl.slice(0, 600),
          mediaType: safeMediaUrl ? input.mediaType || 'image' : 'none',
          ...(input.audioDurationSec ? { audioDurationSec: Math.min(60, Math.max(1, Math.round(input.audioDurationSec))) } : {}),
          linkUrl: safeLinkUrl.slice(0, 500),
          linkTitle: (input.linkTitle || '').slice(0, 140),
          replyToId: input.replyTo?.id?.slice(0, 128) || '',
          replyToAuthor: input.replyTo?.authorName?.slice(0, 60) || '',
          replyToPreview: input.replyTo?.preview?.slice(0, 160) || '',
          isPinned: false,
          isHidden: false,
          likesCount: 0,
          mentions,
          ...(userPublic?.equippedFrame ? { authorFrame: userPublic.equippedFrame } : {}),
          ...(userPublic?.favoriteStreamerSlug ? { authorFavoriteSlug: userPublic.favoriteStreamerSlug } : {}),
          ...(userPublic?.equippedColor ? { authorColor: userPublic.equippedColor } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setOptimisticMessages((prev) => prev.filter((m) => m.id !== messageId));
        void awardActivityXp(10, 5, 'first_msg', 'daily_chat');
      } catch (error) {
        setOptimisticMessages((prev) => prev.filter((m) => m.id !== messageId));
        handleFirestoreError(error, OperationType.CREATE, `groupMessages/${messageId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings, isAdmin, isModerator, userPublic, awardActivityXp]
  );

  // Edit group message anytime (#20)
  const editGroupMessage = useCallback(
    async (messageId: string, newText: string) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) {
        throw new Error('غير مصرح بتعديل الرسالة حالياً.');
      }
      const clean = newText.trim().slice(0, SCHEMA_LIMITS.GROUP_MSG_MAX);
      if (!clean) throw new Error('لا يمكن ترك نص الرسالة فارغاً.');
      const blocked = containsBlockedWord(clean, settings.blockedWords);
      if (blocked) throw new Error(`التعديل يحتوي على كلمة محظورة ("${blocked}").`);
      try {
        await updateDoc(doc(db, 'groupMessages', messageId), {
          text: clean,
          isEdited: true,
          editedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `groupMessages/${messageId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords]
  );

  // Global Emoji Reaction toggle (#13)
  const toggleGroupReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يرجى تسجيل الدخول لإضافة رياكشن.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد عن التفاعل حالياً.');
      }
      const targetMsg = serverGroupMessages.find((m) => m.id === messageId);
      if (!targetMsg) return;
      const codeHex = Array.from(emoji)
        .map((c) => (c.codePointAt(0) || 0).toString(16))
        .join('_')
        .slice(0, 60);
      const reactionId = `${firebaseUser.uid}_${codeHex}`;
      const reactionRef = doc(db, 'groupMessages', messageId, 'reactions', reactionId);
      const msgRef = doc(db, 'groupMessages', messageId);

      const snap = await getDoc(reactionRef);
      const hasReacted = snap.exists();
      const nextCounts = { ...(targetMsg.reactionCounts || {}) };
      const currentCount = Math.max(0, nextCounts[emoji] || 0);
      if (hasReacted) {
        if (currentCount <= 1) delete nextCounts[emoji];
        else nextCounts[emoji] = currentCount - 1;
      } else {
        if (Object.keys(nextCounts).length >= 30 && !(emoji in nextCounts)) {
          throw new Error('تم الوصول للحد الأقصى من أنواع الرياكشنات على هذه الرسالة.');
        }
        nextCounts[emoji] = currentCount + 1;
      }

      const batch = writeBatch(db);
      if (hasReacted) {
        batch.delete(reactionRef);
      } else {
        batch.set(reactionRef, {
          uid: firebaseUser.uid,
          emoji: emoji.slice(0, 24),
          createdAt: serverTimestamp(),
        });
      }
      batch.update(msgRef, { reactionCounts: nextCounts, updatedAt: serverTimestamp() });
      await batch.commit();

      const key = `${messageId}::${emoji}`;
      setMyReactionKeys((prev) => {
        const next = new Set(prev);
        if (hasReacted) next.delete(key);
        else next.add(key);
        localStorage.setItem('respect_my_reactions', JSON.stringify(Array.from(next).slice(-120)));
        return next;
      });
    },
    [firebaseUser, isVerified, isBanned, isMuted, serverGroupMessages]
  );

  const toggleGroupLike = useCallback(
    async (messageId: string) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يرجى تسجيل الدخول للتفاعل مع الرسائل.');
      }
      const currentlyLiked = groupLikedIds.has(messageId);
      const batch = writeBatch(db);
      const likeRef = doc(db, 'groupMessages', messageId, 'likes', firebaseUser.uid);
      const msgRef = doc(db, 'groupMessages', messageId);

      if (currentlyLiked) {
        batch.delete(likeRef);
        batch.update(msgRef, { likesCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        batch.set(likeRef, { userId: firebaseUser.uid, createdAt: serverTimestamp() });
        batch.update(msgRef, { likesCount: increment(1), updatedAt: serverTimestamp() });
      }

      try {
        await batch.commit();
        probedMsgLikesRef.current.add(messageId);
        setGroupLikedIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.delete(messageId);
          else next.add(messageId);
          return next;
        });
        if (!currentlyLiked) void awardActivityXp(5, 3, undefined, 'daily_vote_or_like');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `groupMessages/${messageId}/likes/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, isVerified, groupLikedIds, awardActivityXp]
  );

  const togglePinGroupMessage = useCallback(
    async (messageId: string, currentlyPinned: boolean) => {
      if (!hasPermission('pinMessages')) throw new Error('ليست لديك صلاحية تثبيت الرسائل.');
      try {
        await updateDoc(doc(db, 'groupMessages', messageId), {
          isPinned: !currentlyPinned,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          currentlyPinned ? 'unpin_message' : 'pin_message',
          'groupMessage',
          messageId,
          currentlyPinned ? 'إلغاء تثبيت رسالة في القروب' : 'تثبيت رسالة في القروب'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `groupMessages/${messageId}`);
      }
    },
    [hasPermission, logAuditAction]
  );

  const hideGroupMessage = useCallback(
    async (messageId: string, hidden: boolean) => {
      if (!hasPermission('deleteOrHideContent')) throw new Error('ليست لديك صلاحية إخفاء الرسائل.');
      try {
        await updateDoc(doc(db, 'groupMessages', messageId), {
          isHidden: hidden,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          hidden ? 'hide_message' : 'unhide_message',
          'groupMessage',
          messageId,
          hidden ? 'إخفاء رسالة من القروب' : 'إعادة إظهار رسالة في القروب'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `groupMessages/${messageId}`);
      }
    },
    [hasPermission, logAuditAction]
  );

  const deleteGroupMessage = useCallback(
    async (messageId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'groupMessages', messageId));
        if (hasPermission('deleteOrHideContent')) {
          await logAuditAction('delete_message', 'groupMessage', messageId, 'حذف رسالة من القروب');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `groupMessages/${messageId}`);
      }
    },
    [firebaseUser, isVerified, hasPermission, logAuditAction]
  );

  const checkKickChannel = useCallback(
    async (slug: string, syncToFirestore = false): Promise<KickCheckResult> => {
      const cleanSlug = slug.trim().toLowerCase();
      if (useExternalStreams && externalStreams) {
        const match = externalStreams.find((s) => s.slug.toLowerCase() === cleanSlug);
        if (match) {
          return {
            ok: true,
            slug: match.slug,
            displayName: match.displayName || match.username || match.slug,
            channelUrl: `https://kick.com/${match.slug}`,
            avatarUrl: match.avatarUrl || '',
            isLive: Boolean(match.isLive),
            streamId: match.isLive ? `${match.slug}_${match.startedAt || 'live'}` : '',
            streamTitle: match.title || '',
            viewerCount: match.viewersCount || 0,
            followersCount: match.followersCount || 0,
          };
        }
      }
      const res = await fetch(`/api/kick/check?slug=${encodeURIComponent(cleanSlug)}&fresh=1`);
      const data = (await res.json()) as KickCheckResult;

      if (!res.ok || !data.ok) {
        return data;
      }

      setLiveKickTelemetry((prev) => ({ ...prev, [cleanSlug]: data }));

      if (syncToFirestore && firebaseUser && hasPermission('manageNewsAndStreams')) {
        const channelRef = doc(db, 'kickChannels', cleanSlug);
        const existingSnap = await getDoc(channelRef);
        const existingData = existingSnap.exists() ? (existingSnap.data() as KickChannel) : null;

        let notified = false;
        let nextLastNotified = existingData?.lastNotifiedStreamId || '';

        if (data.isLive && data.streamId && data.streamId !== nextLastNotified) {
          nextLastNotified = data.streamId;
          const cleanStreamKey = String(data.streamId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
          const notifId = `live_${cleanSlug}_${cleanStreamKey || Date.now()}`.slice(0, 100);
          const liveTitle = `بث مباشر الآن على KICK: ${data.displayName || cleanSlug}`;
          const liveBody = data.streamTitle || `بدأت قناة ${cleanSlug} بثاً مباشراً الآن!`;
          await setDoc(doc(db, 'notifications', notifId), {
            id: notifId,
            title: liveTitle,
            body: liveBody,
            type: 'stream',
            audience: 'all',
            targetPostId: '',
            actionUrl: data.channelUrl || `https://kick.com/${cleanSlug}`,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
          void dispatchCommunityBackgroundPush({
            notificationId: notifId,
            title: liveTitle,
            body: liveBody,
            type: 'live',
            channelSlug: cleanSlug,
            sessionKey: cleanStreamKey || undefined,
            url: `/${encodeURIComponent(cleanSlug)}`,
          });
          notified = true;
          await logAuditAction(
            'kick_live_notified',
            'kickChannel',
            cleanSlug,
            `اكتشاف بث جديد (${data.streamId}) وإرسال تنبيه للأعضاء`
          );
        }

        await setDoc(channelRef, {
          slug: cleanSlug,
          displayName: (data.displayName || existingData?.displayName || cleanSlug).slice(0, 80),
          channelUrl: data.channelUrl || `https://kick.com/${cleanSlug}`,
          avatarUrl: (data.avatarUrl || existingData?.avatarUrl || '').slice(0, 500),
          isLive: Boolean(data.isLive),
          streamId: data.streamId || '',
          streamTitle: (data.streamTitle || '').slice(0, 200),
          viewerCount: Math.max(0, Math.round(data.viewerCount || 0)),
          followersCount: Math.max(0, Math.round(data.followersCount ?? existingData?.followersCount ?? 0)),
          lastNotifiedStreamId: nextLastNotified,
          lastStatus: data.isLive ? 'بث مباشر الآن' : 'غير متصل (Offline)',
          lastCheckedAt: serverTimestamp(),
          enabled: existingData ? existingData.enabled : true,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });

        return { ...data, notified };
      }

      return data;
    },
    [firebaseUser, hasPermission, logAuditAction, useExternalStreams, externalStreams]
  );

  const batchInFlightRef = useRef(false);

  const syncAllKickChannels = useCallback(
    async (fresh = false): Promise<{ checked: number; liveCount: number; notifiedCount: number }> => {
      if (useExternalStreams) {
        const liveCount = (externalStreams || []).filter((s) => s.isLive).length;
        return { checked: (externalStreams || []).length, liveCount, notifiedCount: 0 };
      }
      if (batchInFlightRef.current) {
        return { checked: 0, liveCount: 0, notifiedCount: 0 };
      }

      const slugsToPoll = Array.from(
        new Set(
          rawKickChannels.length >= 5
            ? rawKickChannels.map((c) => c.slug)
            : [...rawKickChannels.map((c) => c.slug), ...PRESET_KICK_STREAMERS]
        )
      ).slice(0, 150);

      if (slugsToPoll.length === 0) {
        return { checked: 0, liveCount: 0, notifiedCount: 0 };
      }

      batchInFlightRef.current = true;
      setKickBatchChecking(true);
      try {
        const res = await fetch('/api/kick/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slugs: slugsToPoll, fresh }),
        });
        if (!res.ok) {
          throw new Error('تعذر فحص قنوات KICK حالياً.');
        }
        const payload = (await res.json()) as {
          ok: boolean;
          checkedAt?: string;
          channels?: KickCheckResult[];
        };
        const results = Array.isArray(payload.channels) ? payload.channels : [];

        setLiveKickTelemetry((prev) => {
          const next = { ...prev };
          results.forEach((item) => {
            if (item.slug && item.ok) {
              next[item.slug] = item;
            }
          });
          return next;
        });
        setKickLastBatchAt(new Date());

        // Track live stats (#8) + Viewer Milestone (#1) + Title change alerts (#5) cleanly outside state updaters
        const nextStats = { ...kickStatsRef.current };
        let mutatedStats = false;
        let pendingToast: ToastAlert | null = null;
        const threshold = settings.viewerMilestoneThreshold ?? 500;

        results.forEach((item) => {
          if (!item.ok || !item.slug) return;
          if (item.isLive) {
            mutatedStats = true;
            const prevStat = nextStats[item.slug];
            nextStats[item.slug] = {
              slug: item.slug,
              displayName: item.displayName || item.slug,
              peakViewers: Math.max(prevStat?.peakViewers || 0, item.viewerCount || 0),
              liveChecks: (prevStat?.liveChecks || 0) + 1,
              lastTitle: item.streamTitle || prevStat?.lastTitle || '',
              lastSeenAt: new Date().toISOString(),
            };

            const prevTitle = lastLiveTitleRef.current[item.slug];
            if (prevTitle && item.streamTitle && prevTitle !== item.streamTitle) {
              pendingToast = {
                id: generateSafeId('title'),
                title: `تغيير عنوان البث · ${item.displayName || item.slug}`,
                body: item.streamTitle,
                type: 'stream',
                actionUrl: item.channelUrl,
              };
            }
            if (item.streamTitle) lastLiveTitleRef.current[item.slug] = item.streamTitle;

            if (threshold > 0 && (item.viewerCount || 0) >= threshold && item.streamId) {
              const mKey = `${item.slug}_${item.streamId}`;
              if (!milestoneAlertedRef.current.has(mKey)) {
                milestoneAlertedRef.current.add(mKey);
                pendingToast = {
                  id: generateSafeId('mile'),
                  title: `🔥 رقم مشاهدات قياسي: ${item.displayName || item.slug}`,
                  body: `تجاوز البث ${(item.viewerCount || 0).toLocaleString('en-US')} مشاهد الآن!`,
                  type: 'stream',
                  actionUrl: item.channelUrl,
                };
              }
            }
          }
        });
        if (mutatedStats) {
          setKickStats(nextStats);
          try {
            localStorage.setItem('respect_kick_stats_v1', JSON.stringify(nextStats));
          } catch {
            // Ignore quota error
          }
        }
        if (pendingToast) {
          setLiveToast(pendingToast);
        }

        const liveCount = results.filter((r) => r.ok && r.isLive).length;
        let notifiedCount = 0;

        // Quota-safe Firestore persistence for authorized staff:
        // Only write when status/streamId/title changes, followersCount was missing/shifted significantly, or >=15m stale
        if (firebaseUser && hasPermission('manageNewsAndStreams') && rawKickChannels.length > 0) {
          const existingMap = new Map(rawKickChannels.map((c) => [c.slug, c]));
          const pendingWrites: Array<() => void> = [];
          const batch = writeBatch(db);
          const nowMs = Date.now();

          for (const item of results) {
            if (!item.ok) continue;
            const existingDoc = existingMap.get(item.slug);
            if (!existingDoc) continue;

            const isLiveNow = Boolean(item.isLive);
            const nextStreamId = item.streamId || '';
            const nextTitle = (item.streamTitle || '').slice(0, 200);
            const nextViewers = Math.max(0, Math.round(item.viewerCount || 0));
            const nextFollowers = Math.max(
              0,
              Math.round(
                item.followersCount && item.followersCount > 0
                  ? item.followersCount
                  : existingDoc.followersCount ?? 0
              )
            );

            let nextLastNotified = existingDoc.lastNotifiedStreamId || '';
            let shouldNotify = false;

            if (isLiveNow && nextStreamId && nextStreamId !== nextLastNotified) {
              nextLastNotified = nextStreamId;
              shouldNotify = true;
            }

            const lastCheckMs = existingDoc.lastCheckedAt?.toMillis?.() ?? 0;
            const followersMissing = typeof existingDoc.followersCount !== 'number';
            const followersDelta = Math.abs(nextFollowers - (existingDoc.followersCount || 0));
            const significantFollowersShift =
              followersMissing ||
              (existingDoc.followersCount > 0 ? followersDelta / existingDoc.followersCount >= 0.01 : followersDelta >= 50);
            const statusFlipped = Boolean(existingDoc.isLive) !== isLiveNow;
            const streamChanged = nextStreamId !== (existingDoc.streamId || '');
            const titleChangedWhileLive = isLiveNow && nextTitle !== (existingDoc.streamTitle || '');
            const staleCheckpoint = nowMs - lastCheckMs >= 15 * 60 * 1000;

            if (shouldNotify || statusFlipped || streamChanged || titleChangedWhileLive || significantFollowersShift || staleCheckpoint || fresh) {
              if (pendingWrites.length < 380) {
                pendingWrites.push(() => {
                  batch.set(doc(db, 'kickChannels', item.slug), {
                    slug: item.slug,
                    displayName: (item.displayName || existingDoc.displayName || item.slug).slice(0, 80),
                    channelUrl: item.channelUrl || `https://kick.com/${item.slug}`,
                    avatarUrl: (item.avatarUrl || existingDoc.avatarUrl || '').slice(0, 500),
                    isLive: isLiveNow,
                    streamId: nextStreamId,
                    streamTitle: nextTitle,
                    viewerCount: nextViewers,
                    followersCount: nextFollowers,
                    lastNotifiedStreamId: nextLastNotified,
                    lastStatus: isLiveNow ? 'بث مباشر الآن' : 'غير متصل (Offline)',
                    lastCheckedAt: serverTimestamp(),
                    enabled: existingDoc.enabled,
                    updatedBy: firebaseUser.uid,
                    updatedAt: serverTimestamp(),
                  });
                });
              }

              if (shouldNotify && pendingWrites.length < 395) {
                notifiedCount += 1;
                const cleanSlug = item.slug.toLowerCase();
                const cleanStreamKey = String(nextLastNotified || Date.now())
                  .replace(/[^a-zA-Z0-9_-]/g, '')
                  .slice(0, 48);
                const notifId = `live_${cleanSlug}_${cleanStreamKey}`.slice(0, 100);
                const liveTitle = `بث مباشر الآن على KICK: ${item.displayName || item.slug}`;
                const liveBody = nextTitle || `بدأت قناة ${item.displayName || item.slug} بثاً مباشراً الآن!`;
                pendingWrites.push(() => {
                  batch.set(doc(db, 'notifications', notifId), {
                    id: notifId,
                    title: liveTitle,
                    body: liveBody,
                    type: 'stream',
                    audience: 'all',
                    targetPostId: '',
                    actionUrl: item.channelUrl || `https://kick.com/${item.slug}`,
                    createdBy: firebaseUser.uid,
                    createdAt: serverTimestamp(),
                  });
                });
                void dispatchCommunityBackgroundPush({
                  notificationId: notifId,
                  title: liveTitle,
                  body: liveBody,
                  type: 'live',
                  channelSlug: cleanSlug,
                  sessionKey: cleanStreamKey,
                  url: `/${encodeURIComponent(cleanSlug)}`,
                });
              }
            }
          }

          if (pendingWrites.length > 0) {
            pendingWrites.forEach((fn) => fn());
            await batch.commit();
          }
        }

        return { checked: results.length, liveCount, notifiedCount };
      } finally {
        batchInFlightRef.current = false;
        setKickBatchChecking(false);
      }
    },
    [rawKickChannels, firebaseUser, hasPermission, settings.viewerMilestoneThreshold, useExternalStreams, externalStreams]
  );

  const importPresetKickChannels = useCallback(async (): Promise<{
    added: number;
    synced: number;
    liveCount: number;
  }> => {
    if (!firebaseUser || !hasPermission('manageNewsAndStreams')) {
      throw new Error('يتطلب هذا الإجراء صلاحية إدارة الأخبار والبثوث.');
    }

    setKickBatchChecking(true);
    try {
      const res = await fetch('/api/kick/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: [...PRESET_KICK_STREAMERS], fresh: true }),
      });
      if (!res.ok) {
        throw new Error('تعذر جلب بيانات قنوات KICK من الخادم.');
      }
      const payload = (await res.json()) as { channels?: KickCheckResult[] };
      const results = Array.isArray(payload.channels) ? payload.channels : [];
      const resultMap = new Map(results.map((r) => [r.slug, r]));

      setLiveKickTelemetry((prev) => {
        const next = { ...prev };
        results.forEach((r) => {
          if (r.slug && r.ok) next[r.slug] = r;
        });
        return next;
      });
      setKickLastBatchAt(new Date());

      const existingSnap = await getDocs(query(collection(db, 'kickChannels'), limit(250)));
      const existingMap = new Map<string, KickChannel>();
      existingSnap.docs.forEach((d) => {
        const data = d.data() as KickChannel;
        existingMap.set(data.slug, data);
      });

      const batch = writeBatch(db);
      let added = 0;
      let synced = 0;

      PRESET_KICK_STREAMERS.forEach((slug) => {
        const existingDoc = existingMap.get(slug);
        const probe = resultMap.get(slug);
        if (!existingDoc) added += 1;
        synced += 1;

        const isLive = Boolean(probe?.ok && probe.isLive);
        const displayName = (probe?.displayName || existingDoc?.displayName || slug).slice(0, 80);
        const avatarUrl = (probe?.avatarUrl || existingDoc?.avatarUrl || '').slice(0, 500);
        const followersCount = Math.max(
          0,
          Math.round(probe?.ok ? probe.followersCount ?? 0 : existingDoc?.followersCount ?? 0)
        );
        const viewerCount = Math.max(0, Math.round(probe?.ok ? probe.viewerCount ?? 0 : 0));

        batch.set(doc(db, 'kickChannels', slug), {
          slug,
          displayName,
          channelUrl: `https://kick.com/${slug}`,
          avatarUrl,
          isLive,
          streamId: probe?.ok ? probe.streamId || '' : existingDoc?.streamId || '',
          streamTitle: probe?.ok ? (probe.streamTitle || '').slice(0, 200) : existingDoc?.streamTitle || '',
          viewerCount,
          followersCount,
          lastNotifiedStreamId: existingDoc?.lastNotifiedStreamId || '',
          lastStatus: probe?.ok
            ? isLive
              ? 'بث مباشر الآن'
              : 'غير متصل (Offline)'
            : existingDoc?.lastStatus || 'بانتظار الفحص القادم',
          lastCheckedAt: serverTimestamp(),
          enabled: existingDoc ? existingDoc.enabled : true,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      await logAuditAction(
        'import_kick_roster',
        'kickChannel',
        'roster_119',
        `مزامنة وإضافة قائمة الستريمرز (${PRESET_KICK_STREAMERS.length} قناة، مضاف حديثاً: ${added})`
      );

      const liveCount = results.filter((r) => r.ok && r.isLive).length;
      return { added, synced, liveCount };
    } finally {
      setKickBatchChecking(false);
    }
  }, [firebaseUser, hasPermission, logAuditAction]);

  const addKickChannel = useCallback(
    async (slug: string, displayName: string) => {
      if (!firebaseUser || !hasPermission('manageNewsAndStreams')) {
        throw new Error('يتطلب هذا الإجراء صلاحية إدارة الأخبار والبثوث.');
      }
      const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!cleanSlug) throw new Error('معرّف قناة KICK غير صالح.');

      const check = await checkKickChannel(cleanSlug, false);
      await setDoc(doc(db, 'kickChannels', cleanSlug), {
        slug: cleanSlug,
        displayName: (displayName.trim() || check.displayName || cleanSlug).slice(0, 80),
        channelUrl: `https://kick.com/${cleanSlug}`,
        avatarUrl: (check.avatarUrl || '').slice(0, 500),
        isLive: Boolean(check.isLive),
        streamId: check.streamId || '',
        streamTitle: (check.streamTitle || '').slice(0, 200),
        viewerCount: Math.max(0, Math.round(check.viewerCount || 0)),
        followersCount: Math.max(0, Math.round(check.followersCount || 0)),
        lastNotifiedStreamId: '',
        lastStatus: check.ok ? (check.isLive ? 'بث مباشر الآن' : 'تم الربط بنجاح') : check.error || 'تعذر الفحص',
        lastCheckedAt: serverTimestamp(),
        enabled: true,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction('add_kick_channel', 'kickChannel', cleanSlug, `إضافة قناة KICK: ${cleanSlug}`);
    },
    [firebaseUser, hasPermission, checkKickChannel, logAuditAction]
  );

  const removeKickChannel = useCallback(
    async (slug: string) => {
      if (!isAdmin) throw new Error('حذف القنوات مقتصر على المسؤول العام.');
      await deleteDoc(doc(db, 'kickChannels', slug));
      await logAuditAction('remove_kick_channel', 'kickChannel', slug, `حذف قناة KICK: ${slug}`);
    },
    [isAdmin, logAuditAction]
  );

  const createPost = useCallback(
    async (input: CreatePostInput) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد الإلكتروني للنشر.');
      }
      const cleanTitle = input.title.trim().slice(0, SCHEMA_LIMITS.POST_TITLE_MAX);
      const cleanContent = input.content.trim().slice(0, SCHEMA_LIMITS.POST_CONTENT_MAX);
      if (cleanTitle.length < SCHEMA_LIMITS.POST_TITLE_MIN || cleanContent.length < SCHEMA_LIMITS.POST_CONTENT_MIN) {
        throw new Error('يرجى إدخال عنوان ومحتوى مناسبين للمنشور.');
      }

      const safeStreamUrl = input.streamUrl
        ? sanitizeSafeHttpUrl(input.streamUrl).slice(0, SCHEMA_LIMITS.URL_MAX)
        : '';
      const cleanTags = (input.tags || [])
        .map((t) => t.trim().replace(/^#/, '').slice(0, SCHEMA_LIMITS.POST_TAG_LEN_MAX))
        .filter(Boolean)
        .slice(0, SCHEMA_LIMITS.POST_TAGS_MAX);

      const postId = generateSafeId('post');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const rawAuthorName = (userPublic?.displayName || firebaseUser.displayName || '').trim();
      const authorName = (rawAuthorName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );

      const canPin = hasPermission('pinMessages');
      const canNotify =
        hasPermission('sendGlobalNotifications') ||
        hasPermission('publishAnnouncements') ||
        hasPermission('manageNewsAndStreams');

      try {
        await setDoc(doc(db, 'posts', postId), {
          id: postId,
          title: cleanTitle,
          content: cleanContent,
          category: input.category,
          streamUrl: safeStreamUrl,
          platform: input.platform || 'none',
          isPinned: Boolean(canPin && input.isPinned),
          status: 'published',
          authorId: firebaseUser.uid,
          authorName,
          authorRole,
          tags: cleanTags,
          likesCount: 0,
          commentsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (canNotify && input.sendNotification) {
          const notifId = `post_${postId}`.slice(0, 100);
          const notifType: NotificationType = input.category === 'discussion' ? 'announcement' : input.category;
          const notifTitle = cleanTitle.slice(0, SCHEMA_LIMITS.NOTIF_TITLE_MAX);
          const notifBody = (input.notificationSummary || cleanContent).slice(0, SCHEMA_LIMITS.NOTIF_BODY_MAX);
          await setDoc(doc(db, 'notifications', notifId), {
            id: notifId,
            title: notifTitle,
            body: notifBody,
            type: notifType,
            audience: 'all',
            targetPostId: postId,
            actionUrl: safeStreamUrl,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
          void dispatchCommunityBackgroundPush({
            notificationId: notifId,
            title: notifTitle,
            body: notifBody,
            type: notifType === 'stream' ? 'live' : 'broadcast',
            url: '/?view=community',
          });
        } else {
          // Regular member posts & non-broadcast posts still notify subscribers & staff
          void emitNotificationEvent({
            type: 'community_post',
            refId: postId,
            title: `منشور جديد من ${authorName}`.slice(0, 120),
            body: `${cleanTitle} — ${cleanContent.slice(0, 180)}`,
          });
        }

        if (isAdmin || isModerator) {
          await logAuditAction('create_post', 'post', postId, `نشر [${input.category}]: ${cleanTitle}`);
        }
        return postId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${postId}`);
      }
    },
    [firebaseUser, isVerified, isAdmin, isModerator, userPublic, hasPermission, logAuditAction]
  );

  const updatePost = useCallback(
    async (
      postId: string,
      updates: Partial<Pick<CommunityPost, 'title' | 'content' | 'category' | 'streamUrl' | 'platform' | 'isPinned' | 'status' | 'tags'>>
    ) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.title !== undefined) payload.title = updates.title.trim().slice(0, SCHEMA_LIMITS.POST_TITLE_MAX);
      if (updates.content !== undefined) payload.content = updates.content.trim().slice(0, SCHEMA_LIMITS.POST_CONTENT_MAX);
      if (updates.category !== undefined) payload.category = updates.category;
      if (updates.streamUrl !== undefined) payload.streamUrl = sanitizeSafeHttpUrl(updates.streamUrl);
      if (updates.platform !== undefined) payload.platform = updates.platform;
      if (updates.isPinned !== undefined) payload.isPinned = updates.isPinned;
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.tags !== undefined) {
        payload.tags = updates.tags
          .map((t) => t.trim().slice(0, SCHEMA_LIMITS.POST_TAG_LEN_MAX))
          .filter(Boolean)
          .slice(0, SCHEMA_LIMITS.POST_TAGS_MAX);
      }

      try {
        await updateDoc(doc(db, 'posts', postId), payload);
        if (isAdmin || isModerator) {
          await logAuditAction('update_post', 'post', postId, `تحديث خصائص المنشور`);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
      }
    },
    [firebaseUser, isVerified, isAdmin, isModerator, logAuditAction]
  );

  const deletePost = useCallback(
    async (postId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'posts', postId));
        if (isAdmin || isModerator) {
          await logAuditAction('delete_post', 'post', postId, 'حذف منشور نهائياً');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
      }
    },
    [firebaseUser, isVerified, isAdmin, isModerator, logAuditAction]
  );

  const toggleLike = useCallback(
    async (postId: string) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يرجى تسجيل الدخول وتأكيد البريد للتفاعل مع المنشورات.');
      }
      const currentlyLiked = likedIds.has(postId);
      const batch = writeBatch(db);
      const likeRef = doc(db, 'posts', postId, 'likes', firebaseUser.uid);
      const postRef = doc(db, 'posts', postId);

      if (currentlyLiked) {
        batch.delete(likeRef);
        batch.update(postRef, { likesCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        batch.set(likeRef, { userId: firebaseUser.uid, createdAt: serverTimestamp() });
        batch.update(postRef, { likesCount: increment(1), updatedAt: serverTimestamp() });
      }

      try {
        await batch.commit();
        probedPostLikesRef.current.add(postId);
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.delete(postId);
          else next.add(postId);
          return next;
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/likes/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, isVerified, likedIds]
  );

  const toggleBookmark = useCallback(
    async (postId: string, folder = 'عام') => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يرجى تسجيل الدخول لحفظ المنشورات.');
      }
      const isSaved = bookmarkedIds.has(postId);
      const ref = doc(db, 'userPrivate', firebaseUser.uid, 'bookmarks', postId);
      try {
        if (isSaved) await deleteDoc(ref);
        else await setDoc(ref, { postId, folder: folder.slice(0, 40) || 'عام', savedAt: serverTimestamp() });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userPrivate/${firebaseUser.uid}/bookmarks/${postId}`);
      }
    },
    [firebaseUser, isVerified, bookmarkedIds]
  );

  const moveBookmarkFolder = useCallback(
    async (postId: string, folder: string) => {
      if (!firebaseUser || !isVerified) return;
      try {
        await updateDoc(doc(db, 'userPrivate', firebaseUser.uid, 'bookmarks', postId), {
          folder: folder.trim().slice(0, 40) || 'عام',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${firebaseUser.uid}/bookmarks/${postId}`);
      }
    },
    [firebaseUser, isVerified]
  );

  const fetchComments = useCallback(async (postId: string): Promise<PostComment[]> => {
    try {
      const q = query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(100));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as PostComment);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `posts/${postId}/comments`);
    }
  }, []);

  const addComment = useCallback(
    async (postId: string, content: string, mediaUrl = ''): Promise<PostComment> => {
      if (!firebaseUser || !isVerified) throw new Error('يرجى تسجيل الدخول وتأكيد البريد لإضافة تعليق.');
      if (isBanned || isMuted) throw new Error('حسابك مقيد أو مكتوم عن التعليق حالياً.');

      const cleanContent = content.trim().slice(0, SCHEMA_LIMITS.COMMENT_MAX);
      const safeMedia = mediaUrl ? sanitizeSafeMediaUrl(mediaUrl).slice(0, 500) : '';
      if (!cleanContent && !safeMedia) throw new Error('لا يمكن إرسال تعليق فارغ.');

      const blocked = containsBlockedWord(cleanContent, settings.blockedWords);
      if (blocked) throw new Error(`التعليق يحتوي على كلمة محظورة ("${blocked}").`);

      const commentId = generateSafeId('cmt');
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';

      const commentData = {
        id: commentId,
        postId,
        authorId: firebaseUser.uid,
        authorName,
        authorRole,
        content: cleanContent || '📷 صورة مرفقة',
        ...(safeMedia ? { mediaUrl: safeMedia } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'posts', postId, 'comments', commentId), commentData);
      batch.update(doc(db, 'posts', postId), { commentsCount: increment(1), updatedAt: serverTimestamp() });

      try {
        await batch.commit();
        void awardActivityXp(10, 5, undefined, 'daily_vote_or_like');
        // Notify post author of the reply (if not self)
        const targetPost = posts.find((p) => p.id === postId);
        if (targetPost && targetPost.authorId && targetPost.authorId !== firebaseUser.uid) {
          void emitNotificationEvent({
            type: 'reply',
            refId: commentId,
            targetUid: targetPost.authorId,
            title: `رد جديد من ${authorName}`.slice(0, 120),
            body: (cleanContent || '📷 صورة مرفقة').slice(0, 220),
          });
        }
        // Detect @mentions and resolve UIDs via usersPublic lookup
        const mentionMatches = cleanContent.match(/@([a-zA-Z0-9_\u0600-\u06FF.-]{2,32})/g);
        if (mentionMatches && mentionMatches.length > 0) {
          const uniqueHandles = Array.from(
            new Set(mentionMatches.map((m) => m.slice(1).toLowerCase()))
          ).slice(0, 5);
          void (async () => {
            try {
              const targetUids: string[] = [];
              const snap = await getDocs(query(collection(db, 'usersPublic'), limit(80)));
              snap.docs.forEach((d) => {
                const u = d.data() as { uid?: string; displayName?: string };
                const nameLower = String(u.displayName || '').trim().toLowerCase();
                if (
                  d.id !== firebaseUser.uid &&
                  uniqueHandles.some((h) => nameLower === h || nameLower.startsWith(h))
                ) {
                  targetUids.push(d.id);
                }
              });
              if (targetUids.length > 0) {
                void emitNotificationEvent({
                  type: 'mention',
                  refId: commentId,
                  targetUids: Array.from(new Set(targetUids)).slice(0, 5),
                  title: `${authorName} ذكرك في تعليق`.slice(0, 120),
                  body: cleanContent.slice(0, 220),
                });
              }
            } catch {
              // non-fatal mention lookup
            }
          })();
        }
        return { ...commentData, createdAt: undefined, updatedAt: undefined };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords, userPublic, isAdmin, isModerator, awardActivityXp, posts]
  );

  const deleteComment = useCallback(
    async (postId: string, commentId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
        if (hasPermission('deleteOrHideContent')) {
          await logAuditAction('delete_comment', 'comment', commentId, `حذف تعليق على المنشور ${postId}`);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
      }
    },
    [firebaseUser, isVerified, hasPermission, logAuditAction]
  );

  const sendBroadcastNotification = useCallback(
    async (input: {
      title: string;
      body: string;
      type: NotificationType;
      targetPostId?: string;
      actionUrl?: string;
    }) => {
      if (!firebaseUser || !hasPermission('sendGlobalNotifications')) {
        throw new Error('يتطلب هذا الإجراء صلاحية إرسال الإشعارات العامة.');
      }
      const notifId = generateSafeId('notif');
      const cleanTitle = input.title.trim().slice(0, SCHEMA_LIMITS.NOTIF_TITLE_MAX);
      const cleanBody = input.body.trim().slice(0, SCHEMA_LIMITS.NOTIF_BODY_MAX);
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          title: cleanTitle,
          body: cleanBody,
          type: input.type,
          audience: 'all',
          targetPostId: (input.targetPostId || '').slice(0, 128),
          actionUrl: input.actionUrl ? sanitizeSafeHttpUrl(input.actionUrl) : '',
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        void dispatchCommunityBackgroundPush({
          notificationId: notifId,
          title: cleanTitle,
          body: cleanBody,
          type: input.type === 'stream' ? 'live' : 'broadcast',
          url: '/?view=community',
        });
        await logAuditAction('send_notification', 'notification', notifId, `بث إشعار عام: ${input.title}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `notifications/${notifId}`);
      }
    },
    [firebaseUser, hasPermission, logAuditAction, dispatchCommunityBackgroundPush]
  );

  const deleteNotification = useCallback(
    async (notificationId: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'notifications', notificationId));
        await logAuditAction('delete_notification', 'notification', notificationId, 'حذف إشعار من السجل');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `notifications/${notificationId}`);
      }
    },
    [firebaseUser, isAdmin, logAuditAction]
  );

  const submitReport = useCallback(
    async (targetType: 'post' | 'comment' | 'member' | 'message', targetId: string, reason: string) => {
      if (!firebaseUser || !isVerified) throw new Error('يجب تسجيل الدخول لإرسال بلاغ.');
      const cleanReason = reason.trim().slice(0, SCHEMA_LIMITS.REPORT_REASON_MAX);
      if (cleanReason.length < SCHEMA_LIMITS.REPORT_REASON_MIN) {
        throw new Error('يرجى توضيح سبب البلاغ (3 أحرف على الأقل).');
      }
      const reportId = generateSafeId('rep');
      try {
        await setDoc(doc(db, 'smartReports', reportId), {
          id: reportId,
          targetType,
          targetId,
          reason: cleanReason,
          reporterId: firebaseUser.uid,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `smartReports/${reportId}`);
      }
    },
    [firebaseUser, isVerified]
  );

  const saveSiteSettings = useCallback(
    async (nextSettings: Omit<SiteSettings, 'updatedAt' | 'updatedBy'>) => {
      if (!firebaseUser || !hasPermission('manageSettings')) {
        throw new Error('تعديل إعدادات المنصة يتطلب صلاحية إدارة الإعدادات.');
      }
      const cleanWords = (nextSettings.blockedWords || [])
        .map((w) => w.trim().slice(0, SCHEMA_LIMITS.BLOCKED_WORD_LEN_MAX))
        .filter(Boolean)
        .slice(0, SCHEMA_LIMITS.BLOCKED_WORDS_MAX);

      const cleanDomains = (nextSettings.allowedDomains || [])
        .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
        .filter(Boolean)
        .slice(0, 30);

      const payload: Record<string, unknown> = {
        communityName: nextSettings.communityName.trim().slice(0, SCHEMA_LIMITS.COMMUNITY_NAME_MAX),
        communityTagline: nextSettings.communityTagline.trim().slice(0, SCHEMA_LIMITS.TAGLINE_MAX),
        heroTitle: nextSettings.heroTitle.trim().slice(0, SCHEMA_LIMITS.HERO_TITLE_MAX),
        heroSubtitle: nextSettings.heroSubtitle.trim().slice(0, SCHEMA_LIMITS.HERO_SUBTITLE_MAX),
        liveStreamActive: Boolean(nextSettings.liveStreamActive),
        liveStreamTitle: nextSettings.liveStreamTitle.trim().slice(0, 140),
        liveStreamUrl: sanitizeSafeHttpUrl(nextSettings.liveStreamUrl),
        liveStreamPlatform: nextSettings.liveStreamPlatform,
        discordUrl: sanitizeSafeHttpUrl(nextSettings.discordUrl),
        youtubeUrl: sanitizeSafeHttpUrl(nextSettings.youtubeUrl),
        twitchUrl: sanitizeSafeHttpUrl(nextSettings.twitchUrl),
        kickUrl: sanitizeSafeHttpUrl(nextSettings.kickUrl),
        xUrl: sanitizeSafeHttpUrl(nextSettings.xUrl),
        instagramUrl: sanitizeSafeHttpUrl(nextSettings.instagramUrl),
        tiktokUrl: sanitizeSafeHttpUrl(nextSettings.tiktokUrl),
        allowMemberDiscussions: Boolean(nextSettings.allowMemberDiscussions),
        allowRegistration: Boolean(nextSettings.allowRegistration),
        maintenanceMode: Boolean(nextSettings.maintenanceMode),
        blockedWords: cleanWords,
        kickPollingSeconds: Math.min(600, Math.max(20, Number(nextSettings.kickPollingSeconds) || 20)),
        viewerMilestoneThreshold: Math.min(1000000, Math.max(0, Math.round(Number(nextSettings.viewerMilestoneThreshold) || 0))),
        slowModeSeconds: Math.min(300, Math.max(0, Math.round(Number(nextSettings.slowModeSeconds) || 0))),
        chatLockdown: Boolean(nextSettings.chatLockdown),
        antiFloodEnabled: nextSettings.antiFloodEnabled !== false,
        antiFloodMaxMsgs: Math.min(25, Math.max(2, Math.round(Number(nextSettings.antiFloodMaxMsgs) || 5))),
        antiFloodWindowSec: Math.min(120, Math.max(3, Math.round(Number(nextSettings.antiFloodWindowSec) || 12))),
        blockNewMemberLinks: Boolean(nextSettings.blockNewMemberLinks),
        allowedDomains: cleanDomains,
        updatedAt: serverTimestamp(),
        updatedBy: firebaseUser.uid,
      };
      try {
        await setDoc(doc(db, 'siteSettings', 'main'), payload);
        await logAuditAction('update_settings', 'siteSettings', 'main', 'تحديث إعدادات المجتمع والهوية والحماية');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'siteSettings/main');
      }
    },
    [firebaseUser, hasPermission, logAuditAction]
  );

  const createPoll = useCallback(
    async (input: {
      question: string;
      options: string[];
      isPinned?: boolean;
      coverUrl?: string;
      allowMultiple?: boolean;
      hideResultsUntilVoted?: boolean;
      durationHours?: number;
    }): Promise<string> => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد لإنشاء تصويت.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد أو مكتوم عن إنشاء تصويت حالياً.');
      }
      const cleanQuestion = input.question.trim().slice(0, 200);
      if (cleanQuestion.length < 3) {
        throw new Error('اكتب سؤال التصويت (3 أحرف على الأقل).');
      }
      const blockedQ = containsBlockedWord(cleanQuestion, settings.blockedWords);
      if (blockedQ) {
        throw new Error(`يحتوي سؤال التصويت على كلمة غير مسموح بها ("${blockedQ}").`);
      }

      const cleanOptions = input.options
        .map((opt) => opt.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6);

      if (cleanOptions.length < 2) {
        throw new Error('أضف خيارين على الأقل للتصويت.');
      }
      for (const opt of cleanOptions) {
        const blockedOpt = containsBlockedWord(opt, settings.blockedWords);
        if (blockedOpt) {
          throw new Error(`أحد الخيارات يحتوي على كلمة محظورة ("${blockedOpt}").`);
        }
      }

      const pollId = generateSafeId('poll');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const canPin = hasPermission('pinMessages');
      const safeCover = input.coverUrl ? sanitizeSafeMediaUrl(input.coverUrl).slice(0, 500) : '';
      const hours = Math.min(720, Math.max(1, Number(input.durationHours) || 168));

      try {
        await setDoc(doc(db, 'communityPolls', pollId), {
          id: pollId,
          question: cleanQuestion,
          optionLabels: cleanOptions,
          c0: 0,
          c1: 0,
          c2: 0,
          c3: 0,
          c4: 0,
          c5: 0,
          totalVotes: 0,
          authorId: firebaseUser.uid,
          authorName,
          authorRole,
          isPinned: Boolean(canPin && input.isPinned),
          status: 'open',
          ...(safeCover ? { coverUrl: safeCover } : {}),
          allowMultiple: Boolean(input.allowMultiple),
          hideResultsUntilVoted: Boolean(input.hideResultsUntilVoted),
          closesAt: Timestamp.fromMillis(Date.now() + hours * 60 * 60 * 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (isAdmin || isModerator) {
          await logAuditAction('create_poll', 'poll', pollId, `إنشاء تصويت: ${cleanQuestion}`);
        }
        return pollId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `polls/${pollId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords, isAdmin, isModerator, userPublic, hasPermission, logAuditAction]
  );

  const votePoll = useCallback(
    async (pollId: string, optionSelection: number | number[]) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد للتصويت.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد أو مكتوم عن التصويت حالياً.');
      }
      if (votedPollOptions[pollId] !== undefined) {
        throw new Error('لقد شاركت بالفعل في هذا التصويت.');
      }
      const targetPoll = polls.find((p) => p.id === pollId);
      if (!targetPoll) throw new Error('التصويت غير موجود.');
      if (targetPoll.status !== 'open') throw new Error('تم إغلاق هذا التصويت.');

      const indices = Array.from(
        new Set(Array.isArray(optionSelection) ? optionSelection : [optionSelection])
      ).filter((idx) => idx >= 0 && idx < targetPoll.optionLabels.length && idx <= 5);
      if (indices.length === 0) throw new Error('خيار تصويت غير صالح.');
      const chosenIndices = targetPoll.allowMultiple ? indices : [indices[0]];

      const batch = writeBatch(db);
      const voteRef = doc(db, 'communityPolls', pollId, 'votes', firebaseUser.uid);
      const pollRef = doc(db, 'communityPolls', pollId);

      batch.set(voteRef, {
        uid: firebaseUser.uid,
        optionIndex: chosenIndices[0],
        ...(targetPoll.allowMultiple ? { optionIndices: chosenIndices } : {}),
        createdAt: serverTimestamp(),
      });
      const incPayload: Record<string, unknown> = {
        totalVotes: increment(chosenIndices.length),
        updatedAt: serverTimestamp(),
      };
      chosenIndices.forEach((idx) => {
        incPayload[`c${idx}`] = increment(1);
      });
      batch.update(pollRef, incPayload);

      try {
        await batch.commit();
        probedPollVotesRef.current.add(pollId);
        setVotedPollOptions((prev) => ({ ...prev, [pollId]: chosenIndices }));
        void awardActivityXp(10, 5, 'poll_voter', 'daily_vote_or_like');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `polls/${pollId}/votes/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, votedPollOptions, polls, awardActivityXp]
  );

  const togglePinPoll = useCallback(
    async (pollId: string, currentlyPinned: boolean) => {
      if (!hasPermission('pinMessages')) throw new Error('ليست لديك صلاحية تثبيت التصويتات.');
      try {
        await updateDoc(doc(db, 'communityPolls', pollId), {
          isPinned: !currentlyPinned,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          currentlyPinned ? 'unpin_poll' : 'pin_poll',
          'poll',
          pollId,
          currentlyPinned ? 'إلغاء تثبيت تصويت' : 'تثبيت تصويت'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `polls/${pollId}`);
      }
    },
    [hasPermission, logAuditAction]
  );

  const togglePollStatus = useCallback(
    async (pollId: string, currentStatus: 'open' | 'closed') => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      const nextStatus = currentStatus === 'open' ? 'closed' : 'open';
      try {
        await updateDoc(doc(db, 'communityPolls', pollId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        if (isAdmin || isModerator) {
          await logAuditAction('toggle_poll_status', 'poll', pollId, nextStatus === 'closed' ? 'إغلاق تصويت' : 'إعادة فتح تصويت');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `polls/${pollId}`);
      }
    },
    [firebaseUser, isVerified, isAdmin, isModerator, logAuditAction]
  );

  const deletePoll = useCallback(
    async (pollId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'communityPolls', pollId));
        if (hasPermission('deleteOrHideContent')) {
          await logAuditAction('delete_poll', 'poll', pollId, 'حذف تصويت');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `polls/${pollId}`);
      }
    },
    [firebaseUser, isVerified, hasPermission, logAuditAction]
  );

  const createQuestion = useCallback(
    async (input: { title: string; body?: string; category?: QuestionCategory; isPinned?: boolean }): Promise<string> => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد لطرح سؤال.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد أو مكتوم عن النشر حالياً.');
      }
      const cleanTitle = input.title.trim().slice(0, 200);
      const cleanBody = (input.body || '').trim().slice(0, 2000);
      if (cleanTitle.length < 3) {
        throw new Error('اكتب السؤال (3 أحرف على الأقل).');
      }
      const blocked = containsBlockedWord(`${cleanTitle} ${cleanBody}`, settings.blockedWords);
      if (blocked) {
        throw new Error(`يحتوي السؤال على كلمة غير مسموح بها ("${blocked}").`);
      }

      const questionId = generateSafeId('qna');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const canPin = hasPermission('pinMessages');

      try {
        await setDoc(doc(db, 'questions', questionId), {
          id: questionId,
          title: cleanTitle,
          body: cleanBody,
          category: input.category || 'عام',
          authorId: firebaseUser.uid,
          authorName,
          authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
          authorRole,
          isPinned: Boolean(canPin && input.isPinned),
          isClosed: false,
          repliesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (isAdmin || isModerator) {
          await logAuditAction('create_question', 'question', questionId, `طرح سؤال: ${cleanTitle}`);
        }
        return questionId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `questions/${questionId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords, isAdmin, isModerator, userPublic, hasPermission, logAuditAction]
  );

  const fetchQuestionReplies = useCallback(async (questionId: string): Promise<QuestionReply[]> => {
    try {
      const q = query(collection(db, 'questions', questionId, 'replies'), orderBy('createdAt', 'asc'), limit(100));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as QuestionReply);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `questions/${questionId}/replies`);
    }
  }, []);

  const addQuestionReply = useCallback(
    async (questionId: string, body: string, mediaUrl = ''): Promise<QuestionReply> => {
      if (!firebaseUser || !isVerified) {
        throw new Error('يجب تسجيل الدخول وتأكيد البريد لإضافة رد.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد أو مكتوم عن الرد حالياً.');
      }
      const cleanBody = body.trim().slice(0, 1200);
      const safeMedia = mediaUrl ? sanitizeSafeMediaUrl(mediaUrl).slice(0, 500) : '';
      if (!cleanBody && !safeMedia) {
        throw new Error('لا يمكن إرسال رد فارغ.');
      }
      const blocked = containsBlockedWord(cleanBody, settings.blockedWords);
      if (blocked) {
        throw new Error(`الرد يحتوي على كلمة غير مسموح بها ("${blocked}").`);
      }

      const replyId = generateSafeId('repq');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const authorAvatar = (userPublic?.avatarUrl || '').slice(0, 500);

      const replyData = {
        id: replyId,
        questionId,
        authorId: firebaseUser.uid,
        authorName,
        authorAvatar,
        authorRole,
        body: cleanBody || '📷 صورة مرفقة',
        ...(safeMedia ? { mediaUrl: safeMedia } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'questions', questionId, 'replies', replyId), replyData);
      batch.update(doc(db, 'questions', questionId), {
        repliesCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        void awardActivityXp(12, 8, 'qa_helper', 'daily_vote_or_like');
        return { ...replyData, createdAt: undefined, updatedAt: undefined };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `questions/${questionId}/replies/${replyId}`);
      }
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords, isAdmin, isModerator, userPublic, awardActivityXp]
  );

  const markQuestionAcceptedReply = useCallback(
    async (questionId: string, replyId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      await updateDoc(doc(db, 'questions', questionId), {
        acceptedReplyId: replyId.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    },
    [firebaseUser, isVerified]
  );

  const setOfficialReply = useCallback(
    async (targetCollection: 'posts' | 'questions', targetId: string, text: string) => {
      if (!firebaseUser || !hasPermission('pinMessages')) {
        throw new Error('الرد الرسمي المثبت يتطلب صلاحية التثبيت من الإدارة.');
      }
      const clean = text.trim().slice(0, 1000);
      if (!clean) throw new Error('اكتب نص الرد الرسمي.');
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'إدارة ريسبكت').slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      await updateDoc(doc(db, targetCollection, targetId), {
        officialReply: {
          authorId: firebaseUser.uid,
          authorName,
          authorRole: isAdmin ? 'admin' : 'moderator',
          text: clean,
        },
        updatedAt: serverTimestamp(),
      });
    },
    [firebaseUser, isAdmin, hasPermission, userPublic]
  );

  const deleteQuestionReply = useCallback(
    async (questionId: string, replyId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'questions', questionId, 'replies', replyId));
        if (hasPermission('deleteOrHideContent')) {
          await logAuditAction('delete_question_reply', 'questionReply', replyId, `حذف رد على السؤال ${questionId}`);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `questions/${questionId}/replies/${replyId}`);
      }
    },
    [firebaseUser, isVerified, hasPermission, logAuditAction]
  );

  const togglePinQuestion = useCallback(
    async (questionId: string, currentlyPinned: boolean) => {
      if (!hasPermission('pinMessages')) throw new Error('ليست لديك صلاحية تثبيت الأسئلة.');
      try {
        await updateDoc(doc(db, 'questions', questionId), {
          isPinned: !currentlyPinned,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          currentlyPinned ? 'unpin_question' : 'pin_question',
          'question',
          questionId,
          currentlyPinned ? 'إلغاء تثبيت سؤال' : 'تثبيت سؤال'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `questions/${questionId}`);
      }
    },
    [hasPermission, logAuditAction]
  );

  const toggleQuestionClosed = useCallback(
    async (questionId: string, currentlyClosed: boolean) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await updateDoc(doc(db, 'questions', questionId), {
          isClosed: !currentlyClosed,
          updatedAt: serverTimestamp(),
        });
        if (isAdmin || isModerator) {
          await logAuditAction(
            currentlyClosed ? 'reopen_question' : 'close_question',
            'question',
            questionId,
            currentlyClosed ? 'إعادة فتح الردود على السؤال' : 'إغلاق الردود على السؤال'
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `questions/${questionId}`);
      }
    },
    [firebaseUser, isVerified, isAdmin, isModerator, logAuditAction]
  );

  const deleteQuestion = useCallback(
    async (questionId: string) => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      try {
        await deleteDoc(doc(db, 'questions', questionId));
        if (hasPermission('deleteOrHideContent')) {
          await logAuditAction('delete_question', 'question', questionId, 'حذف سؤال نهائياً');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `questions/${questionId}`);
      }
    },
    [firebaseUser, isVerified, hasPermission, logAuditAction]
  );

  const refreshTopFansInFlightRef = useRef(false);

  const refreshTopFans = useCallback(
    async (force = false) => {
      if (!firebaseUser || !isVerified) {
        if (force) throw new Error('يجب تسجيل الدخول لتحديث لوحة المتصدرين.');
        return;
      }
      if (force && !isAdmin) {
        throw new Error('التحديث الفوري قبل انتهاء الساعتين مقتصر على المسؤول العام.');
      }
      if (refreshTopFansInFlightRef.current) return;

      const nextRefreshMs = topFansBoard?.nextRefreshAt?.toMillis?.() ?? 0;
      if (!force && topFansBoard && nextRefreshMs > Date.now()) {
        return;
      }

      refreshTopFansInFlightRef.current = true;
      try {
        const [msgSnap, postSnap, qSnap] = await Promise.all([
          getDocs(query(collection(db, 'groupMessages'), where('isHidden', '==', false), limit(300))),
          getDocs(query(collection(db, 'posts'), where('status', '==', 'published'), limit(120))),
          getDocs(query(collection(db, 'questions'), limit(120))),
        ]);

        const tally = new Map<
          string,
          {
            uid: string;
            displayName: string;
            avatarUrl: string;
            role: UserRole;
            messagesCount: number;
            postsCount: number;
            questionsCount: number;
            repliesCount: number;
            likesReceived: number;
            score: number;
          }
        >();

        const ensureEntry = (uid: string, name: string, avatar: string, role: UserRole) => {
          const existing = tally.get(uid);
          if (existing) {
            if (!existing.displayName && name) existing.displayName = name;
            if (!existing.avatarUrl && avatar) existing.avatarUrl = avatar;
            return existing;
          }
          const created = {
            uid,
            displayName: name || 'عضو ريسبكت',
            avatarUrl: avatar || '',
            role: role || 'member',
            messagesCount: 0,
            postsCount: 0,
            questionsCount: 0,
            repliesCount: 0,
            likesReceived: 0,
            score: 0,
          };
          tally.set(uid, created);
          return created;
        };

        msgSnap.docs.forEach((d) => {
          const m = d.data() as GroupMessage;
          if (!m.authorId) return;
          const row = ensureEntry(m.authorId, m.authorName, m.authorAvatar, m.authorRole);
          const likes = Math.max(0, m.likesCount || 0);
          row.messagesCount += 1;
          row.likesReceived += likes;
          row.score += 3 + likes * 2;
        });

        postSnap.docs.forEach((d) => {
          const p = d.data() as CommunityPost;
          if (!p.authorId) return;
          const row = ensureEntry(p.authorId, p.authorName, '', p.authorRole);
          const likes = Math.max(0, p.likesCount || 0);
          row.postsCount += 1;
          row.likesReceived += likes;
          row.score += 6 + likes * 2;
        });

        qSnap.docs.forEach((d) => {
          const item = d.data() as CommunityQuestion;
          if (!item.authorId) return;
          const row = ensureEntry(item.authorId, item.authorName, item.authorAvatar, item.authorRole);
          const reps = Math.max(0, item.repliesCount || 0);
          row.questionsCount += 1;
          row.repliesCount += reps;
          row.score += 4 + reps * 2;
        });

        const topCandidates = Array.from(tally.values())
          .sort((a, b) => b.score - a.score)
          .slice(0, 20);

        const resolvedEntries: TopFanEntry[] = [];
        await Promise.all(
          topCandidates.map(async (candidate) => {
            try {
              const pubSnap = await getDoc(doc(db, 'usersPublic', candidate.uid));
              if (pubSnap.exists()) {
                const pub = pubSnap.data() as UserPublic;
                if (pub.isBanned || pub.showPublicActivity === false) return;
                resolvedEntries.push({
                  uid: candidate.uid,
                  displayName: pub.displayName || candidate.displayName,
                  handle: pub.handle || 'member',
                  avatarUrl: pub.avatarUrl || candidate.avatarUrl,
                  role: pub.role || candidate.role,
                  score: candidate.score,
                  messagesCount: candidate.messagesCount,
                  postsCount: candidate.postsCount,
                  questionsCount: candidate.questionsCount,
                  repliesCount: candidate.repliesCount,
                  likesReceived: candidate.likesReceived,
                });
                return;
              }
            } catch {
              // Fallback to activity metadata
            }
            resolvedEntries.push({
              uid: candidate.uid,
              displayName: candidate.displayName,
              handle: 'member',
              avatarUrl: candidate.avatarUrl,
              role: candidate.role,
              score: candidate.score,
              messagesCount: candidate.messagesCount,
              postsCount: candidate.postsCount,
              questionsCount: candidate.questionsCount,
              repliesCount: candidate.repliesCount,
              likesReceived: candidate.likesReceived,
            });
          })
        );

        const finalEntries = resolvedEntries
          .sort((a, b) => b.score - a.score)
          .slice(0, 15);

        const weeklyCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const monthlyCutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const weeklyTally = new Map<string, number>();
        const monthlyTally = new Map<string, number>();
        msgSnap.docs.forEach((d) => {
          const m = d.data() as GroupMessage;
          const ms = m.createdAt?.toMillis?.() ?? 0;
          const pts = 3 + Math.max(0, m.likesCount || 0) * 2;
          if (ms >= weeklyCutoff) weeklyTally.set(m.authorId, (weeklyTally.get(m.authorId) || 0) + pts);
          if (ms >= monthlyCutoff) monthlyTally.set(m.authorId, (monthlyTally.get(m.authorId) || 0) + pts);
        });

        const weeklyEntries = finalEntries
          .map((e) => ({ ...e, score: weeklyTally.get(e.uid) || e.score }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);
        const monthlyEntries = finalEntries
          .map((e) => ({ ...e, score: monthlyTally.get(e.uid) || e.score }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);
        const mvp = weeklyEntries[0] || finalEntries[0];

        await setDoc(doc(db, 'leaderboards', 'topFans'), {
          id: 'topFans',
          entries: finalEntries,
          weeklyEntries,
          monthlyEntries,
          ...(mvp
            ? {
                memberOfWeekUid: mvp.uid,
                memberOfWeekName: mvp.displayName,
                memberOfWeekAvatar: mvp.avatarUrl,
                memberOfWeekScore: mvp.score,
              }
            : {}),
          updatedAt: serverTimestamp(),
          nextRefreshAt: Timestamp.fromMillis(Date.now() + TOP_FANS_REFRESH_MS),
        });

        if (force && isAdmin) {
          await logAuditAction('refresh_top_fans', 'leaderboard', 'topFans', `تحديث فوري للوحة المتصدرين (${finalEntries.length} عضو)`);
        }
      } catch (error) {
        if (force) {
          handleFirestoreError(error, OperationType.WRITE, 'leaderboards/topFans');
        }
      } finally {
        refreshTopFansInFlightRef.current = false;
      }
    },
    [firebaseUser, isVerified, isAdmin, topFansBoard, logAuditAction]
  );

  // Auto-refresh Top Fans every 2 hours when due
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerified || topFansLoading) return;
    const nextMs = topFansBoard?.nextRefreshAt?.toMillis?.() ?? 0;
    if (!topFansBoard || Date.now() >= nextMs) {
      void refreshTopFans(false);
    }
  }, [authReady, firebaseUser, isVerified, topFansLoading, topFansBoard, refreshTopFans]);

  const moderateMemberMute = useCallback(
    async (uid: string, displayName: string, hours: number) => {
      if (!firebaseUser || !hasPermission('muteOrBan')) {
        throw new Error('يتطلب هذا الإجراء صلاحية كتم أو حظر الأعضاء.');
      }
      if (uid === firebaseUser.uid) {
        throw new Error('لا يمكنك كتم حسابك الشخصي.');
      }
      const nextMuteUntil =
        hours > 0
          ? Timestamp.fromMillis(Date.now() + hours * 60 * 60 * 1000)
          : Timestamp.fromMillis(Date.now() - 1000);
      try {
        await updateDoc(doc(db, 'usersPublic', uid), {
          muteUntil: nextMuteUntil,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          hours > 0 ? 'mute_member' : 'unmute_member',
          'user',
          uid,
          hours > 0 ? `كتم ${displayName} لمدة ${hours} ساعة من داخل المجتمع` : `رفع الكتم عن ${displayName}`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `usersPublic/${uid}`);
      }
    },
    [firebaseUser, hasPermission, logAuditAction]
  );

  const moderateMemberBan = useCallback(
    async (uid: string, displayName: string, nextBanned: boolean) => {
      if (!firebaseUser || !hasPermission('muteOrBan')) {
        throw new Error('يتطلب هذا الإجراء صلاحية كتم أو حظر الأعضاء.');
      }
      if (uid === firebaseUser.uid) {
        throw new Error('لا يمكنك حظر حسابك الشخصي.');
      }
      try {
        await updateDoc(doc(db, 'usersPublic', uid), {
          isBanned: nextBanned,
          updatedAt: serverTimestamp(),
        });
        await logAuditAction(
          nextBanned ? 'ban_member' : 'unban_member',
          'user',
          uid,
          nextBanned ? `حظر ${displayName} من داخل المجتمع` : `رفع الحظر عن ${displayName}`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `usersPublic/${uid}`);
      }
    },
    [firebaseUser, hasPermission, logAuditAction]
  );

  // 3-Strikes Warning System (#66)
  const moderateMemberWarn = useCallback(
    async (uid: string, displayName: string): Promise<number> => {
      if (!firebaseUser || !hasPermission('muteOrBan')) {
        throw new Error('يتطلب هذا الإجراء صلاحية كتم أو حظر الأعضاء.');
      }
      if (uid === firebaseUser.uid) throw new Error('لا يمكنك تحذير نفسك.');
      const targetRef = doc(db, 'usersPublic', uid);
      const snap = await getDoc(targetRef);
      const curWarnings = snap.exists() ? Number((snap.data() as UserPublic).warningsCount || 0) : 0;
      const nextWarnings = curWarnings + 1;

      const updatePayload: Record<string, unknown> = {
        warningsCount: nextWarnings,
        updatedAt: serverTimestamp(),
      };
      if (nextWarnings === 3) {
        updatePayload.muteUntil = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
      } else if (nextWarnings >= 5) {
        updatePayload.isBanned = true;
      }

      await updateDoc(targetRef, updatePayload);
      await logAuditAction(
        'warn_member',
        'user',
        uid,
        `تحذير رقم ${nextWarnings} للعضو ${displayName}${nextWarnings === 3 ? ' (كتم تلقائي 24 ساعة)' : nextWarnings >= 5 ? ' (حظر تلقائي)' : ''}`
      );
      return nextWarnings;
    },
    [firebaseUser, hasPermission, logAuditAction]
  );

  // --- DEDICATED FEATURE LOADERS & ACTIONS (On-Demand to keep home fast & quota-clean) ---
  const fetchDmThreads = useCallback(async (): Promise<DirectMessageThread[]> => {
    if (!firebaseUser || !isVerified) return [];
    const q = query(
      collection(db, 'dmThreads'),
      where('participants', 'array-contains', firebaseUser.uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DirectMessageThread)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  }, [firebaseUser, isVerified]);

  const startOrOpenDmThread = useCallback(
    async (targetUser: Pick<UserPublic, 'uid' | 'displayName' | 'avatarUrl' | 'allowDMs'>): Promise<DirectMessageThread> => {
      if (!firebaseUser || !isVerified) throw new Error('يرجى تسجيل الدخول لإرسال رسالة خاصة.');
      if (targetUser.uid === firebaseUser.uid) throw new Error('لا يمكنك مراسلة نفسك.');
      if (targetUser.allowDMs === false) throw new Error('هذا العضو أغلق استقبال الرسائل الخاصة.');

      const participants = [firebaseUser.uid, targetUser.uid].sort();
      const threadId = `${participants[0]}__${participants[1]}`;
      const threadRef = doc(db, 'dmThreads', threadId);
      const snap = await getDoc(threadRef);
      if (snap.exists()) {
        return snap.data() as DirectMessageThread;
      }
      const myName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60);
      const newThread: Omit<DirectMessageThread, 'createdAt' | 'updatedAt'> = {
        id: threadId,
        participants,
        participantNames: {
          [firebaseUser.uid]: myName,
          [targetUser.uid]: targetUser.displayName.slice(0, 60),
        },
        participantAvatars: {
          [firebaseUser.uid]: (userPublic?.avatarUrl || '').slice(0, 500),
          [targetUser.uid]: (targetUser.avatarUrl || '').slice(0, 500),
        },
        lastMessageText: '',
        lastSenderId: firebaseUser.uid,
      };
      await setDoc(threadRef, {
        ...newThread,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newThread;
    },
    [firebaseUser, isVerified, userPublic]
  );

  const fetchDmMessages = useCallback(async (threadId: string): Promise<DirectMessage[]> => {
    const q = query(collection(db, 'dmThreads', threadId, 'messages'), orderBy('createdAt', 'asc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DirectMessage);
  }, []);

  const sendDmMessage = useCallback(
    async (threadId: string, text: string): Promise<DirectMessage> => {
      if (!firebaseUser || !isVerified) throw new Error('غير مصرح.');
      if (isBanned || isMuted) throw new Error('حسابك مقيد عن الإرسال.');
      const clean = text.trim().slice(0, 1500);
      if (!clean) throw new Error('لا يمكن إرسال رسالة فارغة.');
      const msgId = generateSafeId('dm');
      const senderName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60);
      const msgPayload = {
        id: msgId,
        threadId,
        senderId: firebaseUser.uid,
        senderName,
        text: clean,
        createdAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, 'dmThreads', threadId, 'messages', msgId), msgPayload);
      batch.update(doc(db, 'dmThreads', threadId), {
        lastMessageText: clean.slice(0, 120),
        lastSenderId: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void (async () => {
        try {
          const threadSnap = await getDoc(doc(db, 'dmThreads', threadId));
          const data = threadSnap.data() as { participants?: string[] } | undefined;
          const otherUid = Array.isArray(data?.participants)
            ? data.participants.find((id) => id && id !== firebaseUser.uid)
            : undefined;
          if (otherUid) {
            void emitNotificationEvent({
              type: 'dm',
              refId: msgId,
              targetUid: otherUid,
              title: `رسالة خاصة من ${senderName}`.slice(0, 120),
              body: clean.slice(0, 220),
            });
          }
        } catch {
          // non-fatal DM push notification
        }
      })();
      return { ...msgPayload, createdAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic]
  );

  const fetchFeatureRequests = useCallback(async (): Promise<FeatureRequest[]> => {
    const q = query(collection(db, 'featureRequests'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as FeatureRequest)
      .sort((a, b) => b.upvotesCount - a.upvotesCount);
  }, []);

  const createFeatureRequest = useCallback(
    async (title: string, description: string): Promise<FeatureRequest> => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('غير مصرح.');
      const cleanTitle = title.trim().slice(0, 140);
      const cleanDesc = description.trim().slice(0, 1500);
      if (cleanTitle.length < 3 || cleanDesc.length < 3) throw new Error('أكمل العنوان والوصف (3 أحرف على الأقل).');
      const id = generateSafeId('feat');
      const authorName = (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60);
      const docData = {
        id,
        title: cleanTitle,
        description: cleanDesc,
        authorId: firebaseUser.uid,
        authorName,
        status: 'قيد المراجعة' as FeatureRequestStatus,
        adminNote: '',
        upvotesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'featureRequests', id), docData);
      void emitNotificationEvent({
        type: 'admin_feedback',
        refId: id,
        title: `اقتراح/بلاغ جديد: ${cleanTitle}`.slice(0, 120),
        body: `${authorName}: ${cleanDesc.slice(0, 220)}`,
      });
      return { ...docData, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic]
  );

  const upvoteFeatureRequest = useCallback(
    async (reqId: string) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('يرجى تسجيل الدخول للتصويت.');
      const upRef = doc(db, 'featureRequests', reqId, 'upvotes', firebaseUser.uid);
      const snap = await getDoc(upRef);
      if (snap.exists()) throw new Error('لقد صوّت لهذا الاقتراح مسبقاً.');
      const batch = writeBatch(db);
      batch.set(upRef, { uid: firebaseUser.uid, createdAt: serverTimestamp() });
      batch.update(doc(db, 'featureRequests', reqId), {
        upvotesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [firebaseUser, isVerified, isBanned, isMuted]
  );

  const updateFeatureRequestStatus = useCallback(
    async (reqId: string, status: FeatureRequestStatus, adminNote: string) => {
      if (!hasPermission('manageSettings') && !hasPermission('reviewReports')) {
        throw new Error('صلاحية غير كافية.');
      }
      await updateDoc(doc(db, 'featureRequests', reqId), {
        status,
        adminNote: adminNote.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    },
    [hasPermission]
  );

  const fetchGiveaways = useCallback(async (): Promise<CommunityGiveaway[]> => {
    const snap = await getDocs(query(collection(db, 'giveaways'), limit(30)));
    return snap.docs
      .map((d) => d.data() as CommunityGiveaway)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, []);

  const createGiveaway = useCallback(
    async (title: string, prize: string, description: string, days: number): Promise<CommunityGiveaway> => {
      if (!firebaseUser || (!isAdmin && !hasPermission('publishAnnouncements'))) {
        throw new Error('إنشاء السحوبات متاح للإدارة والمشرفين المخولين.');
      }
      const id = generateSafeId('giv');
      const endsAt = Timestamp.fromMillis(Date.now() + Math.max(1, Math.min(30, days)) * 86_400_000);
      const data = {
        id,
        title: title.trim().slice(0, 140),
        prize: prize.trim().slice(0, 140),
        description: description.trim().slice(0, 1000),
        status: 'open' as const,
        endsAt,
        entriesCount: 0,
        winnerUid: '',
        winnerName: '',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'giveaways', id), data);
      await logAuditAction('create_giveaway', 'giveaway', id, `إنشاء سحب: ${title}`);
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isAdmin, hasPermission, logAuditAction]
  );

  const enterGiveaway = useCallback(
    async (giveawayId: string) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول للمشاركة في السحب.');
      const entryRef = doc(db, 'giveaways', giveawayId, 'entries', firebaseUser.uid);
      const snap = await getDoc(entryRef);
      if (snap.exists()) throw new Error('أنت مسجل بالفعل في هذا السحب!');
      const batch = writeBatch(db);
      batch.set(entryRef, {
        uid: firebaseUser.uid,
        displayName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'giveaways', giveawayId), {
        entriesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic]
  );

  const drawGiveawayWinner = useCallback(
    async (giveawayId: string) => {
      if (!firebaseUser || (!isAdmin && !hasPermission('publishAnnouncements'))) {
        throw new Error('سحب الفائز متاح للإدارة فقط.');
      }
      const snap = await getDocs(query(collection(db, 'giveaways', giveawayId, 'entries'), limit(300)));
      if (snap.empty) throw new Error('لا يوجد مشاركون في هذا السحب بعد.');
      const entries = snap.docs.map((d) => d.data() as { uid: string; displayName: string });
      const chosen = entries[Math.floor(Math.random() * entries.length)];
      await updateDoc(doc(db, 'giveaways', giveawayId), {
        status: 'drawn',
        winnerUid: chosen.uid,
        winnerName: chosen.displayName,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction('draw_giveaway', 'giveaway', giveawayId, `فاز بالسحب: ${chosen.displayName}`);
      return { winnerUid: chosen.uid, winnerName: chosen.displayName };
    },
    [firebaseUser, isAdmin, hasPermission, logAuditAction]
  );

  const fetchPredictions = useCallback(async (): Promise<StreamPrediction[]> => {
    const snap = await getDocs(query(collection(db, 'predictions'), limit(30)));
    return snap.docs
      .map((d) => d.data() as StreamPrediction)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, []);

  const createPrediction = useCallback(
    async (title: string, streamerSlug: string, optionA: string, optionB: string): Promise<StreamPrediction> => {
      if (!firebaseUser || (!isAdmin && !isModerator)) throw new Error('إنشاء التوقعات للمشرفين والإدارة فقط.');
      const id = generateSafeId('pred');
      const data = {
        id,
        title: title.trim().slice(0, 160),
        streamerSlug: streamerSlug.trim().toLowerCase().slice(0, 64),
        optionA: optionA.trim().slice(0, 80),
        optionB: optionB.trim().slice(0, 80),
        poolA: 0,
        poolB: 0,
        countA: 0,
        countB: 0,
        status: 'open' as const,
        winningOption: 'none' as const,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'predictions', id), data);
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isAdmin, isModerator]
  );

  const placePredictionBet = useCallback(
    async (predictionId: string, option: 'A' | 'B', amount: number) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول للمشاركة.');
      const cleanAmt = Math.min(500, Math.max(10, Math.round(amount)));
      const curPoints = userPublic?.respectPoints ?? 0;
      if (curPoints < cleanAmt) {
        throw new Error(`تحتاج ${cleanAmt} نقطة Respect مجانية (رصيدك: ${curPoints}). اجمع نقاطاً من الحضور اليومي والألعاب!`);
      }
      const betRef = doc(db, 'predictions', predictionId, 'bets', firebaseUser.uid);
      const existingBet = await getDoc(betRef);
      if (existingBet.exists()) throw new Error('شاركت بالفعل في هذا التوقع.');

      const batch = writeBatch(db);
      batch.set(betRef, {
        uid: firebaseUser.uid,
        option,
        amount: cleanAmt,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'predictions', predictionId), {
        [option === 'A' ? 'poolA' : 'poolB']: increment(cleanAmt),
        [option === 'A' ? 'countA' : 'countB']: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'usersPublic', firebaseUser.uid), {
        respectPoints: curPoints - cleanAmt,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic?.respectPoints]
  );

  const resolvePrediction = useCallback(
    async (predictionId: string, winningOption: 'A' | 'B') => {
      if (!isAdmin && !isModerator) throw new Error('حسم التوقعات للمشرفين والإدارة فقط.');
      await updateDoc(doc(db, 'predictions', predictionId), {
        status: 'resolved',
        winningOption,
        updatedAt: serverTimestamp(),
      });
    },
    [isAdmin, isModerator]
  );

  const fetchStreamSchedules = useCallback(async (): Promise<StreamScheduleItem[]> => {
    const snap = await getDocs(query(collection(db, 'streamSchedules'), limit(40)));
    return snap.docs
      .map((d) => d.data() as StreamScheduleItem)
      .sort((a, b) => (a.scheduledAt?.toMillis?.() ?? 0) - (b.scheduledAt?.toMillis?.() ?? 0));
  }, []);

  const createStreamSchedule = useCallback(
    async (
      streamerSlug: string,
      streamerName: string,
      title: string,
      platform: Exclude<StreamPlatform, 'none'>,
      scheduledIso: string
    ): Promise<StreamScheduleItem> => {
      if (!firebaseUser || !hasPermission('manageNewsAndStreams')) throw new Error('صلاحية غير كافية.');
      const id = generateSafeId('sch');
      const ts = Timestamp.fromDate(new Date(scheduledIso));
      const data = {
        id,
        streamerSlug: streamerSlug.trim().toLowerCase().slice(0, 64),
        streamerName: streamerName.trim().slice(0, 80),
        title: title.trim().slice(0, 140),
        platform,
        scheduledAt: ts,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'streamSchedules', id), data);
      return { ...data, createdAt: Timestamp.now() };
    },
    [firebaseUser, hasPermission]
  );

  const deleteStreamSchedule = useCallback(
    async (scheduleId: string) => {
      if (!hasPermission('manageNewsAndStreams')) throw new Error('صلاحية غير كافية.');
      await deleteDoc(doc(db, 'streamSchedules', scheduleId));
    },
    [hasPermission]
  );

  const fetchCommunityClips = useCallback(async (): Promise<CommunityClip[]> => {
    const snap = await getDocs(query(collection(db, 'communityClips'), limit(40)));
    return snap.docs
      .map((d) => d.data() as CommunityClip)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, []);

  const createCommunityClip = useCallback(
    async (title: string, streamerSlug: string, clipUrl: string): Promise<CommunityClip> => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول لمشاركة لقطة.');
      const safeUrl = sanitizeSafeMediaUrl(clipUrl);
      if (!safeUrl) throw new Error('رابط اللقطة غير صالح.');
      const id = generateSafeId('clip');
      const data = {
        id,
        title: title.trim().slice(0, 140),
        streamerSlug: streamerSlug.trim().toLowerCase().slice(0, 64),
        clipUrl: safeUrl.slice(0, 500),
        authorId: firebaseUser.uid,
        authorName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
        likesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'communityClips', id), data);
      void awardActivityXp(15, 10, 'clip_sharer');
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic, awardActivityXp]
  );

  const likeCommunityClip = useCallback(
    async (clipId: string) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول للإعجاب.');
      const likeRef = doc(db, 'communityClips', clipId, 'likes', firebaseUser.uid);
      const snap = await getDoc(likeRef);
      if (snap.exists()) return;
      const batch = writeBatch(db);
      batch.set(likeRef, { userId: firebaseUser.uid, createdAt: serverTimestamp() });
      batch.update(doc(db, 'communityClips', clipId), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    },
    [firebaseUser, isVerified, isBanned, isMuted]
  );

  const deleteCommunityClip = useCallback(async (clipId: string) => {
    await deleteDoc(doc(db, 'communityClips', clipId));
  }, []);

  const fetchCommunityThreads = useCallback(async (): Promise<CommunityThread[]> => {
    const snap = await getDocs(query(collection(db, 'communityThreads'), limit(40)));
    return snap.docs
      .map((d) => d.data() as CommunityThread)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      });
  }, []);

  const createCommunityThread = useCallback(
    async (title: string, body: string, category: CommunityThread['category']): Promise<CommunityThread> => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول لبدء ثريد.');
      const id = generateSafeId('thr');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const data = {
        id,
        title: title.trim().slice(0, 160),
        body: body.trim().slice(0, 4000),
        category,
        authorId: firebaseUser.uid,
        authorName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
        authorRole,
        isPinned: false,
        repliesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'communityThreads', id), data);
      void awardActivityXp(20, 10);
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, isAdmin, isModerator, userPublic, awardActivityXp]
  );

  const fetchThreadReplies = useCallback(async (threadId: string): Promise<ThreadReply[]> => {
    const snap = await getDocs(
      query(collection(db, 'communityThreads', threadId, 'replies'), orderBy('createdAt', 'asc'), limit(80))
    );
    return snap.docs.map((d) => d.data() as ThreadReply);
  }, []);

  const addThreadReply = useCallback(
    async (threadId: string, body: string): Promise<ThreadReply> => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول للرد.');
      const id = generateSafeId('trep');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      const data = {
        id,
        threadId,
        authorId: firebaseUser.uid,
        authorName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
        authorRole,
        body: body.trim().slice(0, 1500),
        createdAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, 'communityThreads', threadId, 'replies', id), data);
      batch.update(doc(db, 'communityThreads', threadId), {
        repliesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { ...data, createdAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, isAdmin, isModerator, userPublic]
  );

  const deleteCommunityThread = useCallback(async (threadId: string) => {
    await deleteDoc(doc(db, 'communityThreads', threadId));
  }, []);

  const fetchCommunityMemes = useCallback(async (includePending = false): Promise<CommunityMemeSubmission[]> => {
    const q = includePending
      ? query(collection(db, 'communityMemes'), limit(60))
      : query(collection(db, 'communityMemes'), where('status', '==', 'approved'), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CommunityMemeSubmission)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, []);

  const submitCommunityMeme = useCallback(
    async (label: string, imageUrl: string): Promise<CommunityMemeSubmission> => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) throw new Error('سجل الدخول لاقتراح ميم.');
      const safeUrl = sanitizeSafeMediaUrl(imageUrl);
      if (!safeUrl) throw new Error('رابط صورة الميم غير صالح.');
      const id = generateSafeId('meme');
      const data = {
        id,
        label: label.trim().slice(0, 60),
        imageUrl: safeUrl.slice(0, 500),
        authorId: firebaseUser.uid,
        authorName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        status: 'pending' as const,
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'communityMemes', id), data);
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic]
  );

  const reviewCommunityMeme = useCallback(
    async (memeId: string, decision: 'approved' | 'rejected') => {
      if (!firebaseUser || !hasPermission('deleteOrHideContent')) throw new Error('صلاحية غير كافية.');
      await updateDoc(doc(db, 'communityMemes', memeId), {
        status: decision,
        reviewedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
    },
    [firebaseUser, hasPermission]
  );

  // Per-Streamer Dedicated RESPECT Community Live Chat
  const subscribeStreamChat = useCallback(
    (slug: string, onMessages: (msgs: StreamChatMessage[]) => void): (() => void) => {
      const cleanSlug = slug.trim().toLowerCase();
      if (!cleanSlug || !SCHEMA_LIMITS.ID_REGEX.test(cleanSlug)) {
        onMessages([]);
        return () => {};
      }
      const q = query(
        collection(db, 'streamChats', cleanSlug, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(80)
      );
      return onSnapshot(
        q,
        (snap) => {
          onMessages(snap.docs.map((d) => d.data() as StreamChatMessage));
        },
        () => {
          onMessages([]);
        }
      );
    },
    []
  );

  const sendStreamChatMessage = useCallback(
    async (slug: string, text: string) => {
      if (!firebaseUser || !isVerified) {
        throw new Error('سجّل الدخول وأكّد حسابك للمشاركة في شات البث.');
      }
      if (isBanned || isMuted) {
        throw new Error('حسابك مقيد عن الإرسال مؤقتاً.');
      }
      const cleanSlug = slug.trim().toLowerCase();
      const cleanText = text.trim().slice(0, 600);
      if (!cleanSlug || !cleanText) {
        throw new Error('اكتب رسالة قبل الإرسال.');
      }
      const blocked = containsBlockedWord(cleanText, settings.blockedWords);
      if (blocked) {
        throw new Error(`الرسالة تحتوي على كلمة غير مسموح بها ("${blocked}").`);
      }

      const id = generateSafeId('schat');
      const authorRole: UserRole = isAdmin ? 'admin' : isModerator ? 'moderator' : 'member';
      await setDoc(doc(db, 'streamChats', cleanSlug, 'messages', id), {
        id,
        streamSlug: cleanSlug,
        authorId: firebaseUser.uid,
        authorName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        authorAvatar: (userPublic?.avatarUrl || '').slice(0, 500),
        authorRole,
        ...(userPublic?.equippedFrame ? { authorFrame: userPublic.equippedFrame } : {}),
        ...(userPublic?.equippedColor ? { authorColor: userPublic.equippedColor } : {}),
        text: cleanText,
        createdAt: serverTimestamp(),
      });
      void awardActivityXp(4, 2);
    },
    [firebaseUser, isVerified, isBanned, isMuted, settings.blockedWords, isAdmin, isModerator, userPublic, awardActivityXp]
  );

  const deleteStreamChatMessage = useCallback(
    async (slug: string, messageId: string) => {
      const cleanSlug = slug.trim().toLowerCase();
      await deleteDoc(doc(db, 'streamChats', cleanSlug, 'messages', messageId));
    },
    []
  );

  // Daily Riddles & Community Trivia
  const fetchDailyRiddles = useCallback(async (): Promise<DailyRiddle[]> => {
    const snap = await getDocs(query(collection(db, 'dailyRiddles'), limit(30)));
    return snap.docs
      .map((d) => d.data() as DailyRiddle)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  }, []);

  const createDailyRiddle = useCallback(
    async (
      question: string,
      hint: string,
      officialAnswer: string,
      rewardPoints: number
    ): Promise<DailyRiddle> => {
      if (!firebaseUser || (!isAdmin && !isModerator)) {
        throw new Error('طرح الألغاز اليومية متاح للإدارة والمشرفين.');
      }
      const id = generateSafeId('rid');
      const cleanPts = Math.min(500, Math.max(10, Math.round(rewardPoints || 50)));
      const data = {
        id,
        question: question.trim().slice(0, 240),
        hint: hint.trim().slice(0, 160),
        rewardPoints: cleanPts,
        rewardXp: cleanPts,
        status: 'open' as const,
        winnerUid: '',
        winnerName: '',
        officialAnswer: officialAnswer.trim().slice(0, 160),
        entriesCount: 0,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'dailyRiddles', id), data);
      await logAuditAction('create_riddle', 'riddle', id, `طرح لغز يومي: ${data.question}`);
      return { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    },
    [firebaseUser, isAdmin, isModerator, logAuditAction]
  );

  const submitRiddleAnswer = useCallback(
    async (riddleId: string, answer: string) => {
      if (!firebaseUser || !isVerified || isBanned || isMuted) {
        throw new Error('سجّل الدخول للمشاركة في اللغز.');
      }
      const cleanAns = answer.trim().slice(0, 200);
      if (!cleanAns) throw new Error('اكتب إجابتك أولاً.');
      const entryRef = doc(db, 'dailyRiddles', riddleId, 'entries', firebaseUser.uid);
      const existing = await getDoc(entryRef);
      if (existing.exists()) {
        throw new Error('أرسلت إجابتك بالفعل على هذا اللغز.');
      }
      const batch = writeBatch(db);
      batch.set(entryRef, {
        uid: firebaseUser.uid,
        displayName: (userPublic?.displayName || firebaseUser.displayName || 'عضو ريسبكت').slice(0, 60),
        avatarUrl: (userPublic?.avatarUrl || '').slice(0, 500),
        answer: cleanAns,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'dailyRiddles', riddleId), {
        entriesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void awardActivityXp(10, 5);
    },
    [firebaseUser, isVerified, isBanned, isMuted, userPublic, awardActivityXp]
  );

  const fetchRiddleEntries = useCallback(async (riddleId: string): Promise<RiddleEntry[]> => {
    const snap = await getDocs(query(collection(db, 'dailyRiddles', riddleId, 'entries'), limit(120)));
    return snap.docs
      .map((d) => d.data() as RiddleEntry)
      .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
  }, []);

  const resolveDailyRiddle = useCallback(
    async (riddleId: string, winnerUid: string, winnerName: string, officialAnswer: string) => {
      if (!firebaseUser || (!isAdmin && !isModerator)) {
        throw new Error('إعلان الفائز متاح للإدارة والمشرفين فقط.');
      }
      const riddleRef = doc(db, 'dailyRiddles', riddleId);
      const snap = await getDoc(riddleRef);
      if (!snap.exists()) throw new Error('اللغز غير موجود.');
      const riddle = snap.data() as DailyRiddle;

      await updateDoc(riddleRef, {
        status: 'solved',
        winnerUid: winnerUid.trim(),
        winnerName: winnerName.trim().slice(0, 60),
        officialAnswer: officialAnswer.trim().slice(0, 160),
        updatedAt: serverTimestamp(),
      });

      if (isAdmin && winnerUid) {
        try {
          const uRef = doc(db, 'usersPublic', winnerUid);
          const uSnap = await getDoc(uRef);
          if (uSnap.exists()) {
            const u = uSnap.data() as UserPublic;
            const nextXp = (u.xp ?? 0) + (riddle.rewardXp || 50);
            const nextLevel = computeLevelFromXp(nextXp).level;
            const nextPts = (u.respectPoints ?? 0) + (riddle.rewardPoints || 50);
            const nextBadges = Array.from(new Set([...(u.badges || []), 'riddle_master'])).slice(0, 24);
            await updateDoc(uRef, {
              xp: nextXp,
              level: nextLevel,
              respectPoints: nextPts,
              badges: nextBadges,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-blocking bonus sync
        }
      }

      await logAuditAction(
        'resolve_riddle',
        'riddle',
        riddleId,
        winnerName ? `فاز باللغز: ${winnerName}` : 'تم إغلاق اللغز وكشف الحل'
      );
    },
    [firebaseUser, isAdmin, isModerator, logAuditAction]
  );

  // One-time migration: ensure siteSettings/main uses 20s interval & full 119 streamer roster is seeded when staff opens app
  const rosterSeedStartedRef = useRef(false);
  useEffect(() => {
    if (useExternalStreams || !authReady || !firebaseUser || !settingsLoaded || !kickChannelsLoaded) return;

    if (
      hasPermission('manageSettings') &&
      settings.kickPollingSeconds > 20 &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('respect_kick_20s_migrated_v1') !== '1'
    ) {
      localStorage.setItem('respect_kick_20s_migrated_v1', '1');
      void saveSiteSettings({ ...settings, kickPollingSeconds: 20 }).catch(() => {});
    }

    if (
      hasPermission('manageNewsAndStreams') &&
      !rosterSeedStartedRef.current &&
      rawKickChannels.length < PRESET_KICK_STREAMERS.length &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('respect_kick_roster_seeded_v2') !== '1'
    ) {
      rosterSeedStartedRef.current = true;
      localStorage.setItem('respect_kick_roster_seeded_v2', '1');
      void importPresetKickChannels().catch(() => {
        localStorage.removeItem('respect_kick_roster_seeded_v2');
      });
    }
  }, [
    useExternalStreams,
    authReady,
    firebaseUser,
    settingsLoaded,
    kickChannelsLoaded,
    hasPermission,
    settings,
    rawKickChannels.length,
    importPresetKickChannels,
    saveSiteSettings,
  ]);

  // Real-time 20-second KICK batch probe skipped when externalStreams are provided by RESPECT ZONE
  useEffect(() => {
    if (useExternalStreams || !kickChannelsLoaded) return;
    const configuredSeconds = settings.kickPollingSeconds || 20;
    const intervalMs = Math.max(20_000, Math.min(600_000, configuredSeconds * 1000));

    void syncAllKickChannels(false).catch(() => {});

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void syncAllKickChannels(false).catch(() => {});
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [useExternalStreams, kickChannelsLoaded, settings.kickPollingSeconds, syncAllKickChannels]);

  const dismissToast = useCallback(() => setLiveToast(null), []);

  const value = useMemo<CommunityContextValue>(
    () => ({
      settings,
      settingsLoaded,
      posts,
      postsLoading,
      groupMessages,
      groupLoading,
      hasMoreMessages,
      loadOlderMessages,
      groupLikedIds,
      myReactionKeys,
      polls,
      pollsLoading,
      votedPollOptions,
      questions,
      questionsLoading,
      topFansBoard,
      topFansLoading,
      kickChannels,
      kickStats,
      kickBatchChecking,
      kickLastBatchAt,
      notifications: filteredNotifications,
      unreadCount,
      bookmarkedIds,
      bookmarkFolders,
      likedIds,
      liveToast,
      dismissToast,
      devicePermission,
      requestDeviceNotifications,
      sendTestDeviceNotification,
      sendGroupMessage,
      editGroupMessage,
      toggleGroupLike,
      toggleGroupReaction,
      togglePinGroupMessage,
      hideGroupMessage,
      deleteGroupMessage,
      createPoll,
      votePoll,
      togglePinPoll,
      togglePollStatus,
      deletePoll,
      createQuestion,
      fetchQuestionReplies,
      addQuestionReply,
      markQuestionAcceptedReply,
      deleteQuestionReply,
      togglePinQuestion,
      toggleQuestionClosed,
      deleteQuestion,
      setOfficialReply,
      refreshTopFans,
      moderateMemberMute,
      moderateMemberBan,
      moderateMemberWarn,
      checkKickChannel,
      syncAllKickChannels,
      importPresetKickChannels,
      addKickChannel,
      removeKickChannel,
      logAuditAction,
      createPost,
      updatePost,
      deletePost,
      toggleLike,
      toggleBookmark,
      moveBookmarkFolder,
      fetchComments,
      addComment,
      deleteComment,
      sendBroadcastNotification,
      deleteNotification,
      submitReport,
      saveSiteSettings,
      fetchDmThreads,
      startOrOpenDmThread,
      fetchDmMessages,
      sendDmMessage,
      fetchFeatureRequests,
      createFeatureRequest,
      upvoteFeatureRequest,
      updateFeatureRequestStatus,
      fetchGiveaways,
      createGiveaway,
      enterGiveaway,
      drawGiveawayWinner,
      fetchPredictions,
      createPrediction,
      placePredictionBet,
      resolvePrediction,
      fetchStreamSchedules,
      createStreamSchedule,
      deleteStreamSchedule,
      fetchCommunityClips,
      createCommunityClip,
      likeCommunityClip,
      deleteCommunityClip,
      fetchCommunityThreads,
      createCommunityThread,
      fetchThreadReplies,
      addThreadReply,
      deleteCommunityThread,
      fetchCommunityMemes,
      submitCommunityMeme,
      reviewCommunityMeme,
      subscribeStreamChat,
      sendStreamChatMessage,
      deleteStreamChatMessage,
      fetchDailyRiddles,
      createDailyRiddle,
      submitRiddleAnswer,
      fetchRiddleEntries,
      resolveDailyRiddle,
    }),
    [
      settings,
      settingsLoaded,
      posts,
      postsLoading,
      groupMessages,
      groupLoading,
      hasMoreMessages,
      loadOlderMessages,
      groupLikedIds,
      myReactionKeys,
      polls,
      pollsLoading,
      votedPollOptions,
      questions,
      questionsLoading,
      topFansBoard,
      topFansLoading,
      kickChannels,
      kickStats,
      kickBatchChecking,
      kickLastBatchAt,
      filteredNotifications,
      unreadCount,
      bookmarkedIds,
      bookmarkFolders,
      likedIds,
      liveToast,
      dismissToast,
      devicePermission,
      requestDeviceNotifications,
      sendTestDeviceNotification,
      sendGroupMessage,
      editGroupMessage,
      toggleGroupLike,
      toggleGroupReaction,
      togglePinGroupMessage,
      hideGroupMessage,
      deleteGroupMessage,
      createPoll,
      votePoll,
      togglePinPoll,
      togglePollStatus,
      deletePoll,
      createQuestion,
      fetchQuestionReplies,
      addQuestionReply,
      markQuestionAcceptedReply,
      deleteQuestionReply,
      togglePinQuestion,
      toggleQuestionClosed,
      deleteQuestion,
      setOfficialReply,
      refreshTopFans,
      moderateMemberMute,
      moderateMemberBan,
      moderateMemberWarn,
      checkKickChannel,
      syncAllKickChannels,
      importPresetKickChannels,
      addKickChannel,
      removeKickChannel,
      logAuditAction,
      createPost,
      updatePost,
      deletePost,
      toggleLike,
      toggleBookmark,
      moveBookmarkFolder,
      fetchComments,
      addComment,
      deleteComment,
      sendBroadcastNotification,
      deleteNotification,
      submitReport,
      saveSiteSettings,
      fetchDmThreads,
      startOrOpenDmThread,
      fetchDmMessages,
      sendDmMessage,
      fetchFeatureRequests,
      createFeatureRequest,
      upvoteFeatureRequest,
      updateFeatureRequestStatus,
      fetchGiveaways,
      createGiveaway,
      enterGiveaway,
      drawGiveawayWinner,
      fetchPredictions,
      createPrediction,
      placePredictionBet,
      resolvePrediction,
      fetchStreamSchedules,
      createStreamSchedule,
      deleteStreamSchedule,
      fetchCommunityClips,
      createCommunityClip,
      likeCommunityClip,
      deleteCommunityClip,
      fetchCommunityThreads,
      createCommunityThread,
      fetchThreadReplies,
      addThreadReply,
      deleteCommunityThread,
      fetchCommunityMemes,
      submitCommunityMeme,
      reviewCommunityMeme,
      subscribeStreamChat,
      sendStreamChatMessage,
      deleteStreamChatMessage,
      fetchDailyRiddles,
      createDailyRiddle,
      submitRiddleAnswer,
      fetchRiddleEntries,
      resolveDailyRiddle,
    ]
  );

  return <CommunityContext.Provider value={value}>{children}</CommunityContext.Provider>;
};

export function useCommunity() {
  const ctx = useContext(CommunityContext);
  if (!ctx) {
    throw new Error('useCommunity must be used inside CommunityProvider');
  }
  return ctx;
}
