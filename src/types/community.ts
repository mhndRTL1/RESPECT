import { Timestamp } from 'firebase/firestore';

export type PostCategory = 'news' | 'announcement' | 'stream' | 'update' | 'discussion';
export type StreamPlatform = 'none' | 'twitch' | 'youtube' | 'kick' | 'discord' | 'other';
export type UserRole = 'member' | 'moderator' | 'admin';
export type NotificationType = 'news' | 'stream' | 'announcement' | 'update' | 'system';

export interface ModeratorPermissions {
  manageMembers: boolean;
  muteOrBan: boolean;
  deleteOrHideContent: boolean;
  pinMessages: boolean;
  publishAnnouncements: boolean;
  manageNewsAndStreams: boolean;
  sendGlobalNotifications: boolean;
  reviewReports: boolean;
  manageSettings: boolean;
  viewAuditLogs: boolean;
}

export const FULL_ADMIN_PERMISSIONS: ModeratorPermissions = {
  manageMembers: true,
  muteOrBan: true,
  deleteOrHideContent: true,
  pinMessages: true,
  publishAnnouncements: true,
  manageNewsAndStreams: true,
  sendGlobalNotifications: true,
  reviewReports: true,
  manageSettings: true,
  viewAuditLogs: true,
};

export const DEFAULT_MOD_PERMISSIONS: ModeratorPermissions = {
  manageMembers: false,
  muteOrBan: true,
  deleteOrHideContent: true,
  pinMessages: true,
  publishAnnouncements: true,
  manageNewsAndStreams: false,
  sendGlobalNotifications: false,
  reviewReports: true,
  manageSettings: false,
  viewAuditLogs: false,
};

export const PERMISSION_LABELS: Record<keyof ModeratorPermissions, string> = {
  manageMembers: 'إدارة الأعضاء',
  muteOrBan: 'كتم أو حظر مؤقت/دائم',
  deleteOrHideContent: 'حذف أو إخفاء الرسائل والمحتوى',
  pinMessages: 'تثبيت وإلغاء تثبيت الرسائل',
  publishAnnouncements: 'نشر إعلان',
  manageNewsAndStreams: 'إدارة الأخبار وروابط البث',
  sendGlobalNotifications: 'إرسال إشعار عام',
  reviewReports: 'مراجعة البلاغات',
  manageSettings: 'إدارة إعدادات المجتمع',
  viewAuditLogs: 'عرض سجلات الإدارة',
};

export const SCHEMA_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  HANDLE_REGEX: /^[a-zA-Z0-9_.]+$/,
  COMMUNITY_NAME_MIN: 2,
  COMMUNITY_NAME_MAX: 80,
  TAGLINE_MAX: 160,
  HERO_TITLE_MIN: 2,
  HERO_TITLE_MAX: 140,
  HERO_SUBTITLE_MAX: 320,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 60,
  HANDLE_MIN: 2,
  HANDLE_MAX: 32,
  BIO_MAX: 280,
  GROUP_MSG_MAX: 2000,
  POST_TITLE_MIN: 3,
  POST_TITLE_MAX: 160,
  POST_CONTENT_MIN: 3,
  POST_CONTENT_MAX: 5000,
  POST_TAGS_MAX: 5,
  POST_TAG_LEN_MAX: 32,
  COMMENT_MIN: 1,
  COMMENT_MAX: 1200,
  NOTIF_TITLE_MIN: 2,
  NOTIF_TITLE_MAX: 140,
  NOTIF_BODY_MIN: 2,
  NOTIF_BODY_MAX: 500,
  URL_MAX: 500,
  REPORT_REASON_MIN: 3,
  REPORT_REASON_MAX: 500,
  BLOCKED_WORDS_MAX: 30,
  BLOCKED_WORD_LEN_MAX: 40,
} as const;

export interface SiteSettings {
  communityName: string;
  communityTagline: string;
  heroTitle: string;
  heroSubtitle: string;
  liveStreamActive: boolean;
  liveStreamTitle: string;
  liveStreamUrl: string;
  liveStreamPlatform: Exclude<StreamPlatform, 'none'>;
  discordUrl: string;
  youtubeUrl: string;
  twitchUrl: string;
  kickUrl: string;
  xUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  allowMemberDiscussions: boolean;
  allowRegistration: boolean;
  maintenanceMode: boolean;
  blockedWords: string[];
  kickPollingSeconds: number;
  // Extended governance & stream controls
  viewerMilestoneThreshold?: number;
  slowModeSeconds?: number;
  chatLockdown?: boolean;
  antiFloodEnabled?: boolean;
  antiFloodMaxMsgs?: number;
  antiFloodWindowSec?: number;
  blockNewMemberLinks?: boolean;
  allowedDomains?: string[];
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface MemberSocialLinks {
  kick?: string;
  discord?: string;
  x?: string;
}

export interface UserPublic {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  role: UserRole;
  isBanned: boolean;
  muteUntil?: Timestamp;
  showPublicActivity: boolean;
  // Gamification, customization & social
  xp?: number;
  level?: number;
  respectPoints?: number;
  streakDays?: number;
  lastCheckInDay?: string;
  favoriteStreamerSlug?: string;
  bannerUrl?: string;
  equippedFrame?: string;
  equippedColor?: string;
  unlockedShopIds?: string[];
  badges?: string[];
  socialLinks?: MemberSocialLinks;
  allowDMs?: boolean;
  warningsCount?: number;
  followersCount?: number;
  referralCount?: number;
  claimedDailyQuests?: string[];
  handleChangedAt?: Timestamp;
  profileSetupDone?: boolean;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  notifyNews: boolean;
  notifyStreams: boolean;
  notifyAnnouncements: boolean;
  notifyUpdates: boolean;
  deviceAlertsEnabled: boolean;
  subscribedKickChannels: string[];
  fcmToken: string;
  // Notification & preference controls
  quietHoursEnabled?: boolean;
  quietStartHour?: number;
  quietEndHour?: number;
  notifySoundEnabled?: boolean;
  language?: 'ar' | 'en';
  themeMode?: 'purple-dark' | 'oled' | 'high-contrast' | 'respect-gold' | 'cyber-blue';
  onboardingDone?: boolean;
  mutedUntil?: Timestamp;
  lastNotificationsReadAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GroupMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  text: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video' | 'audio';
  audioDurationSec?: number;
  linkUrl: string;
  linkTitle: string;
  replyToId: string;
  replyToAuthor: string;
  replyToPreview: string;
  isPinned: boolean;
  isHidden: boolean;
  likesCount: number;
  isEdited?: boolean;
  editedAt?: Timestamp;
  reactionCounts?: Record<string, number>;
  mentions?: string[];
  authorFrame?: string;
  authorFavoriteSlug?: string;
  authorColor?: string;
  optimisticPending?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityPoll {
  id: string;
  question: string;
  optionLabels: string[];
  c0: number;
  c1: number;
  c2: number;
  c3: number;
  c4: number;
  c5: number;
  totalVotes: number;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  isPinned: boolean;
  status: 'open' | 'closed';
  coverUrl?: string;
  allowMultiple?: boolean;
  hideResultsUntilVoted?: boolean;
  closesAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PollVote {
  uid: string;
  optionIndex: number;
  optionIndices?: number[];
  createdAt?: Timestamp;
}

export type QuestionCategory = 'عام' | 'Respect' | 'تقنية' | 'اقتراحات';

export interface OfficialReplyBlock {
  authorId: string;
  authorName: string;
  authorRole: 'admin' | 'moderator';
  text: string;
}

export interface CommunityQuestion {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  isPinned: boolean;
  isClosed: boolean;
  repliesCount: number;
  category?: QuestionCategory;
  acceptedReplyId?: string;
  officialReply?: OfficialReplyBlock;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface QuestionReply {
  id: string;
  questionId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  body: string;
  mediaUrl?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TopFanEntry {
  uid: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  role: UserRole;
  score: number;
  messagesCount: number;
  postsCount: number;
  questionsCount: number;
  repliesCount: number;
  likesReceived: number;
}

export interface TopFansLeaderboard {
  id: 'topFans';
  entries: TopFanEntry[];
  weeklyEntries?: TopFanEntry[];
  monthlyEntries?: TopFanEntry[];
  memberOfWeekUid?: string;
  memberOfWeekName?: string;
  memberOfWeekAvatar?: string;
  memberOfWeekScore?: number;
  updatedAt?: Timestamp;
  nextRefreshAt?: Timestamp;
}

export interface KickChannel {
  slug: string;
  displayName: string;
  channelUrl: string;
  avatarUrl: string;
  isLive: boolean;
  streamId: string;
  streamTitle: string;
  viewerCount: number;
  followersCount: number;
  lastNotifiedStreamId: string;
  lastStatus: string;
  lastCheckedAt?: Timestamp;
  enabled: boolean;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: 'moderator' | 'admin';
  actionType: string;
  targetType: string;
  targetId: string;
  details: string;
  result: 'success' | 'failed';
  createdAt?: Timestamp;
}

export interface CommunityPost {
  id: string;
  title: string;
  content: string;
  category: PostCategory;
  streamUrl: string;
  platform: StreamPlatform;
  isPinned: boolean;
  status: 'published' | 'archived';
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  tags: string[];
  likesCount: number;
  commentsCount: number;
  officialReply?: OfficialReplyBlock;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  mediaUrl?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityNotification {
  id: string;
  title: string;
  body: string;
  type: NotificationType;
  audience: 'all';
  targetPostId: string;
  actionUrl: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface SmartReport {
  id: string;
  targetType: 'post' | 'comment' | 'member' | 'message';
  targetId: string;
  reason: string;
  reporterId: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminRecord {
  uid: string;
  role: 'admin' | 'moderator';
  permissions: ModeratorPermissions;
  grantedBy: string;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp;
}

// --- NEW COLLECTIONS ---

export interface DirectMessageThread {
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantAvatars: Record<string, string>;
  lastMessageText: string;
  lastSenderId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DirectMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  text: string;
  mediaUrl?: string;
  createdAt?: Timestamp;
}

export type FeatureRequestStatus =
  | 'قيد المراجعة'
  | 'مقبول'
  | 'قيد التنفيذ'
  | 'مكتمل'
  | 'غير مقبول / غير ممكن';

export interface FeatureRequest {
  id: string;
  title: string;
  description: string;
  authorId: string;
  authorName: string;
  status: FeatureRequestStatus;
  adminNote: string;
  upvotesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityGiveaway {
  id: string;
  title: string;
  prize: string;
  description: string;
  status: 'open' | 'drawn' | 'closed';
  endsAt?: Timestamp;
  entriesCount: number;
  winnerUid: string;
  winnerName: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StreamPrediction {
  id: string;
  title: string;
  streamerSlug: string;
  optionA: string;
  optionB: string;
  poolA: number;
  poolB: number;
  countA: number;
  countB: number;
  status: 'open' | 'locked' | 'resolved';
  winningOption: 'none' | 'A' | 'B';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StreamScheduleItem {
  id: string;
  streamerSlug: string;
  streamerName: string;
  title: string;
  platform: Exclude<StreamPlatform, 'none'>;
  scheduledAt?: Timestamp;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface CommunityClip {
  id: string;
  title: string;
  streamerSlug: string;
  clipUrl: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  likesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityThread {
  id: string;
  title: string;
  body: string;
  category: 'Respect' | 'تحليل بث' | 'نقاش عميق';
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  isPinned: boolean;
  repliesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ThreadReply {
  id: string;
  threadId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  body: string;
  createdAt?: Timestamp;
}

export interface CommunityMemeSubmission {
  id: string;
  label: string;
  imageUrl: string;
  authorId: string;
  authorName: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StreamChatMessage {
  id: string;
  streamSlug: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: UserRole;
  authorFrame?: string;
  authorColor?: string;
  text: string;
  createdAt?: Timestamp;
}

export interface DailyRiddle {
  id: string;
  question: string;
  hint: string;
  rewardPoints: number;
  rewardXp: number;
  status: 'open' | 'solved';
  winnerUid: string;
  winnerName: string;
  officialAnswer: string;
  entriesCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RiddleEntry {
  uid: string;
  displayName: string;
  avatarUrl: string;
  answer: string;
  createdAt?: Timestamp;
}

export interface PointGift {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  amount: number;
  note: string;
  claimed: boolean;
  createdAt?: Timestamp;
  claimedAt?: Timestamp;
}

export interface ReferralRecord {
  referredUid: string;
  referrerUid: string;
  referredName: string;
  rewardPoints: number;
  referrerClaimed: boolean;
  createdAt?: Timestamp;
}

export interface KickVodItem {
  id: string;
  title: string;
  createdAt: string;
  durationMs: number;
  views: number;
  thumbnailUrl: string;
  category: string;
  isSubscriberOnly: boolean;
  sourceUrl: string;
  kickVodUrl: string;
}

export interface KickClipItem {
  id: string;
  title: string;
  clipUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  views: number;
  createdAt: string;
  category: string;
  creatorName: string;
}

export interface KickStreamerProfile {
  ok: boolean;
  id: string;
  chatroomId: string;
  slug: string;
  displayName: string;
  avatarUrl: string;
  bannerUrl: string;
  bio: string;
  verified: boolean;
  followersCount: number;
  isLive: boolean;
  playbackUrl: string;
  streamId: string;
  streamTitle: string;
  viewerCount: number;
  startedAt: string;
  language: string;
  category: string;
  thumbnailUrl: string;
  chatSettings: {
    slowMode: boolean;
    slowIntervalSec: number;
    subscribersMode: boolean;
    followersMode: boolean;
  };
  vods: KickVodItem[];
  clips: KickClipItem[];
}

export interface KickLiveChatMessage {
  id: string;
  content: string;
  createdAt: string;
  username: string;
  color: string;
  badges: string[];
  replyToUsername: string;
  replyToContent: string;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  communityName: 'RESPECT ZONE',
  communityTagline: 'مجتمع ريسبكتاوي يجمع القروب الرئيسي والبثوث والأخبار والتحديثات',
  heroTitle: 'مجتمع ريسبكت — RESPECT ZONE',
  heroSubtitle:
    'قروب مجتمع ريسبكتاوي موحد يجمع المحادثات، بثوث KICK، أخبار Respect، الإعلانات، والتفاعلات في مكان واحد.',
  liveStreamActive: false,
  liveStreamTitle: 'بث مباشر على KICK',
  liveStreamUrl: 'https://kick.com/drb7h',
  liveStreamPlatform: 'kick',
  discordUrl: '',
  youtubeUrl: '',
  twitchUrl: '',
  kickUrl: 'https://kick.com/drb7h',
  xUrl: '',
  instagramUrl: '',
  tiktokUrl: '',
  allowMemberDiscussions: true,
  allowRegistration: true,
  maintenanceMode: false,
  blockedWords: [],
  kickPollingSeconds: 20,
  viewerMilestoneThreshold: 500,
  slowModeSeconds: 0,
  chatLockdown: false,
  antiFloodEnabled: true,
  antiFloodMaxMsgs: 5,
  antiFloodWindowSec: 12,
  blockNewMemberLinks: false,
  allowedDomains: [],
  updatedBy: 'system',
};

export const CATEGORY_LABELS: Record<PostCategory, string> = {
  news: 'أخبار Respect',
  announcement: 'إعلان',
  stream: 'بث مباشر',
  update: 'تحديث',
  discussion: 'نقاش',
};

export const PLATFORM_LABELS: Record<StreamPlatform, string> = {
  none: 'بدون منصة',
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'KICK',
  discord: 'Discord',
  other: 'منصة خارجية',
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  news: 'خبر جديد',
  stream: 'بدء بث KICK',
  announcement: 'إعلان هام',
  update: 'تحديث',
  system: 'تنبيه إداري',
};

export const TOP_FANS_REFRESH_MS = 2 * 60 * 60 * 1000;

export function sanitizeSafeHttpUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeSafeMediaUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^\/api\/media\/[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/memes\/[a-zA-Z0-9_-]{1,64}\.(svg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeSafeHttpUrl(trimmed);
}

export function isDomainAllowed(url: string, allowedDomains: string[] = []): boolean {
  if (!allowedDomains.length) return true;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return allowedDomains.some((d) => {
      const clean = d.trim().toLowerCase().replace(/^www\./, '');
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
  } catch {
    return false;
  }
}

export function generateSafeId(prefix = 'id'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

export function containsBlockedWord(text: string, blockedWords: string[]): string | null {
  if (!text || !blockedWords.length) return null;
  const lower = text.toLowerCase();
  for (const word of blockedWords) {
    const w = word.trim().toLowerCase();
    if (w && lower.includes(w)) return word;
  }
  return null;
}

export function computeLevelFromXp(xp = 0): { level: number; currentLevelXp: number; nextLevelXp: number; progressPct: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 50)) + 1;
  const currentThreshold = 50 * Math.pow(level - 1, 2);
  const nextThreshold = 50 * Math.pow(level, 2);
  const span = Math.max(1, nextThreshold - currentThreshold);
  const progressPct = Math.min(100, Math.max(0, Math.round(((safeXp - currentThreshold) / span) * 100)));
  return {
    level,
    currentLevelXp: safeXp - currentThreshold,
    nextLevelXp: nextThreshold - currentThreshold,
    progressPct,
  };
}
