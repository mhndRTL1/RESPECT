export type Language = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light' | 'auto';
export type FontSizeMode = 'sm' | 'md' | 'lg';
export type AvatarPreset = 'royal' | 'crown' | 'phoenix' | 'aurora' | 'shield' | 'pulse';

export type AppView =
  | 'home'
  | 'player'
  | 'favorites'
  | 'stats'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'about';

export interface KickStreamItem {
  slug: string;
  username: string;
  displayName: string;
  characterName?: string;
  title: string;
  category: string;
  categoryAr: string;
  language: string;
  isLive: boolean;
  viewersCount: number;
  viewerDelta1h: number;
  followersCount?: number;
  thumbnailUrl: string;
  avatarUrl?: string;
  playbackUrl: string | null;
  chatroomId: number | null;
  startedAt: string;
  lastBroadcastAt?: string | null;
  lastSeenHint?: string;
  isRespectMember?: boolean;
  qualities: string[];
  accentTheme: string;
}

export interface RespectStreamerEntry {
  slug: string;
  displayName: string;
  characterName: string;
  category?: string;
  avatarUrl?: string;
  lastSeenHint?: string;
  addedByAdmin?: boolean;
  priority?: number;
}

export interface ChannelRequest {
  id: string;
  channelSlug: string;
  displayName: string;
  characterName: string;
  notes?: string;
  requesterUid: string;
  requesterName: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  usernameWindowStart: Date | null;
  usernameChangesInWindow: number;
  watchMinutes: number;
  avatarPreset?: AvatarPreset;
  photoURL?: string;
  email?: string;
  role: 'user' | 'moderator' | 'admin';
  isBanned: boolean;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface FavoriteStreamer {
  id: string;
  ownerId: string;
  username: string;
  displayName: string;
  category: string;
  thumbnailUrl?: string;
  sortOrder: number;
  notifyOnLive: boolean;
  addedAt?: unknown;
  updatedAt?: unknown;
}

export interface WatchHistoryEntry {
  id: string;
  ownerId: string;
  channelSlug: string;
  channelName: string;
  category: string;
  watchedAt: string;
}

export interface UserSettings {
  ownerId?: string;
  language: Language;
  theme: ThemeMode;
  fontSize: FontSizeMode;
  soundEnabled: boolean;
  soundVolume: number;
  defaultQuality: string;
  smartContinuity: boolean;
  pushNotifications: boolean;
}

export interface UserNotification {
  id: string;
  ownerId?: string;
  title: string;
  body: string;
  type: 'live' | 'system' | 'broadcast';
  channelSlug?: string;
  isRead: boolean;
  createdAt: string;
}

export interface SiteConfig {
  // الهوية والعلامة التجارية
  siteName: string;
  taglineAr?: string;
  taglineEn?: string;
  heroBadgeAr?: string;
  heroBadgeEn?: string;
  heroTitleAr?: string;
  heroTitleEn?: string;
  heroChannelSlug?: string;
  footerTextAr?: string;
  footerTextEn?: string;

  // المظهر والألوان
  accentColor: string;
  secondaryColor?: string;
  defaultTheme?: ThemeMode;
  defaultLanguage?: Language;
  cardDensity?: 'comfortable' | 'compact';
  streamsPerRow?: number;
  defaultHomeSort?: 'viewers' | 'recent';
  enableGlass?: boolean;
  enableAnimations?: boolean;

  // الإعلانات العامة
  announcementAr: string;
  announcementEn: string;
  announcementType?: 'royal' | 'warning' | 'gold';
  announcementLink?: string;

  // التحكم الكامل بجميع أقسام وميزات الموقع
  enableChat: boolean;
  enableKickWsChat?: boolean;
  enableMultiView: boolean;
  maxMultiViewSlots?: number;
  enableStats: boolean;
  enableReplays?: boolean;
  enablePolls?: boolean;
  enableAiMood?: boolean;
  enableSearch?: boolean;
  enableManualAdd?: boolean;
  enableNotifications?: boolean;
  enableFavorites?: boolean;
  enableAboutPage?: boolean;
  showHeroSpotlight?: boolean;
  showTrendingRow?: boolean;
  showCategoriesBar?: boolean;
  showFeaturedRow?: boolean;
  showContinueWatching?: boolean;
  showViewerCounts?: boolean;
  allowRegistration?: boolean;
  guestCanWatch?: boolean;

  // سياسات محرك التشغيل على مستوى الموقع
  playerDefaultQuality?: string;
  playerDefaultAspect?: 'contain' | 'cover';
  enableDvrSeek?: boolean;
  enablePlaybackSpeed?: boolean;
  enableAudioBoost?: boolean;
  enableFrameSnapshot?: boolean;
  enableSleepTimer?: boolean;
  enableMiniPlayer?: boolean;
  showStreamTelemetry?: boolean;
  autoReconnectLimit?: number;

  // درع الدردشة والحظر العالمي
  chatSlowModeSec?: number;
  chatMaxLength?: number;
  linksAllowedInChat?: boolean;
  blockedWords?: string[];
  hiddenCategories?: string[];
  blockedChannels?: string[];

  // وضع الصيانة
  maintenanceMode?: boolean;
  maintenanceMessageAr?: string;
  maintenanceMessageEn?: string;
}

export interface FeaturedStreamer {
  slug: string;
  username: string;
  displayName: string;
  category: string;
  language: string;
  priority: number;
  isPinned: boolean;
}

export interface StatsSnapshot {
  id: string;
  hourKey: string;
  totalViewers: number;
  activeChannels: number;
  topChannelSlug: string;
  topChannelViewers: number;
  recordedByUid?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  channelSlug: string;
  authorUid: string;
  authorName: string;
  text: string;
  isAdminBadge: boolean;
  createdAt: string;
  source?: 'community' | 'kick-ws';
}

export interface KickReplayItem {
  id: string;
  kind: 'vod' | 'clip';
  channelSlug: string;
  title: string;
  category: string;
  durationSec: number;
  views: number;
  thumbnailUrl: string;
  playbackUrl: string | null;
  externalUrl: string;
  createdAt: string;
  creatorName?: string;
}

export interface LivePoll {
  id: string;
  question: string;
  channelSlug: string;
  options: string[];
  count0: number;
  count1: number;
  count2: number;
  count3: number;
  isActive: boolean;
  createdByUid: string;
  createdAt: string;
}

export interface ChannelPin {
  channelSlug: string;
  text: string;
  pinnedByName: string;
  pinnedByUid: string;
  updatedAt: string;
}

export interface AdminAuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface StreamBookmark {
  id: string;
  channelSlug: string;
  channelName: string;
  title: string;
  label?: string;
  timestampSec: number;
  playbackUrl: string | null;
  createdAt: string;
}
