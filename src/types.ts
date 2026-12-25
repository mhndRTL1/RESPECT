export type Language = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light' | 'auto';
export type FontSizeMode = 'sm' | 'md' | 'lg';
export type AvatarPreset = 'royal' | 'crown' | 'phoenix' | 'aurora' | 'shield' | 'pulse';

export type AppView =
  | 'home'
  | 'player'
  | 'community'
  | 'favorites'
  | 'stats'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'about';

export interface KickSocialLinks {
  instagram?: string;
  twitter?: string;
  youtube?: string;
  discord?: string;
  tiktok?: string;
  facebook?: string;
}

export interface KickPreviousBroadcastSummary {
  id: string;
  title: string;
  views: number;
  durationSec: number;
  createdAt: string;
  category?: string;
  thumbnailUrl?: string;
}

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
  bannerUrl?: string;
  bio?: string;
  verified?: boolean;
  subscriberBadgesCount?: number;
  recentCategories?: string[];
  socialLinks?: KickSocialLinks;
  previousBroadcasts?: KickPreviousBroadcastSummary[];
  playbackUrl: string | null;
  kickChannelId?: number | null;
  chatroomId: number | null;
  startedAt: string;
  lastBroadcastAt?: string | null;
  lastSeenHint?: string;
  isRespectMember?: boolean;
  qualities: string[];
  accentTheme: string;
}

export interface StreamTelemetrySnapshot {
  downloadMbps: number | null;
  bitrateKbps: number | null;
  bandwidthHistory: number[];
  bufferHistory: number[];
  resolution: string;
  fps: number | null;
  droppedFrames: number;
  totalFrames: number;
  dropRatePct: number;
  bufferSeconds: number;
  latencySec: number | null;
  dataConsumedBytes: number;
  networkType: string;
  rttMs: number | null;
  stabilityScore: number;
  routeMode: 'direct' | 'proxy' | 'native' | 'mp4';
  reconnectCount: number;
  activeQuality: string;
  codecHint: string;
  audioState: string;
  adaptationState: 'stable' | 'step-down' | 'step-up' | 'locked';
  networkProfile: 'auto' | 'survivor' | 'weak-saver' | 'low-latency';
  linkClass?: 'excellent' | 'good' | 'jittery' | 'weak' | 'critical' | 'offline';
  ttfbMs?: number | null;
  jitterMs?: number;
  drainVelocity?: number;
  microRate?: number;
  hedgedWins?: number;
  failoverSaves?: number;
  lowEndGuard?: boolean;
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

export type NotificationMode = 'all' | 'selected' | 'off';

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
  notifMode?: NotificationMode;
  notifSelectedSlugs?: string[];
  notifAdminBroadcasts?: boolean;
  notifDailyReport?: boolean;
  notifPosts?: boolean;
  notifMentions?: boolean;
  notifReplies?: boolean;
  notifDms?: boolean;
  notifAdminAlerts?: boolean;
  translationEnabled?: boolean;
  captionsEnabled?: boolean;
}

export interface DailyReportTopStreamer {
  slug: string;
  displayName: string;
  peakViewers: number;
  peakAt?: string;
  avgViewers?: number;
  liveMinutes: number;
  liveHours: number;
}

export interface DailyReportData {
  id: string;
  date: string;
  generatedAt: string;
  peakViewers: number;
  peakAt?: string;
  avgViewers: number;
  totalLiveHours: number;
  activeChannelsPeak: number;
  uniqueStreamersLive: number;
  samplesCount: number;
  topStreamers: DailyReportTopStreamer[];
  manualNonce?: string;
}

export type UserNotificationType =
  | 'live'
  | 'community_post'
  | 'system'
  | 'broadcast'
  | 'mention'
  | 'reply'
  | 'dm'
  | 'admin_request'
  | 'admin_feedback'
  | 'daily_report';

export interface UserNotification {
  id: string;
  ownerId?: string;
  title: string;
  body: string;
  type: UserNotificationType;
  channelSlug?: string;
  actionUrl?: string;
  eventId?: string;
  reportDate?: string;
  reportData?: string;
  isRead: boolean;
  createdAt: string;
}

export type CustomImagePlacement =
  | 'hidden'
  | 'above_hero'
  | 'below_hero'
  | 'above_grid'
  | 'below_grid'
  | 'sidebar_bottom'
  | 'above_player'
  | 'below_player'
  | 'floating_corner';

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
  enableTranslation?: boolean;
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
  enableCaptions?: boolean;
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

  // استوديو الصور والوسائط والتحكم بالمواضع والأبعاد (site_config/media)
  logoImageUrl?: string;
  logoFit?: 'contain' | 'cover';
  logoScale?: number;
  logoRadius?: number;

  heroBgUrl?: string;
  heroBgMode?: 'fallback' | 'override';
  heroBgFit?: 'cover' | 'contain';
  heroBgPosX?: number;
  heroBgPosY?: number;
  heroBgScale?: number;
  heroBgOpacity?: number;
  heroBgBlur?: number;
  heroBgBrightness?: number;
  heroKenBurns?: boolean;

  pageBgUrl?: string;
  pageBgPosX?: number;
  pageBgPosY?: number;
  pageBgOpacity?: number;
  pageBgBlur?: number;
  pageBgFixed?: boolean;

  playerStageBgUrl?: string;
  playerStagePosX?: number;
  playerStagePosY?: number;
  playerStageOpacity?: number;

  cardThumbAspect?: '16/9' | '4/3' | '21/9';
  cardThumbFit?: 'cover' | 'contain';
  cardThumbPosX?: number;
  cardThumbPosY?: number;
  cardThumbBrightness?: number;
  cardWatermarkUrl?: string;
  cardWatermarkCorner?: 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end';
  cardWatermarkSize?: number;

  customImg1Url?: string;
  customImg1Placement?: CustomImagePlacement;
  customImg1Link?: string;
  customImg1Width?: number;
  customImg1Height?: number;
  customImg1Align?: 'start' | 'center' | 'end';
  customImg1PosX?: number;
  customImg1PosY?: number;
  customImg1OffsetX?: number;
  customImg1OffsetY?: number;
  customImg1Radius?: number;
  customImg1Opacity?: number;
  customImg1Fit?: 'cover' | 'contain';

  customImg2Url?: string;
  customImg2Placement?: CustomImagePlacement;
  customImg2Link?: string;
  customImg2Width?: number;
  customImg2Height?: number;
  customImg2Align?: 'start' | 'center' | 'end';
  customImg2PosX?: number;
  customImg2PosY?: number;
  customImg2OffsetX?: number;
  customImg2OffsetY?: number;
  customImg2Radius?: number;
  customImg2Opacity?: number;
  customImg2Fit?: 'cover' | 'contain';

  // محرك السكربتات والتخصيص الآمن (site_config/scripts)
  scriptStreamPoller?: boolean;
  pollIntervalSec?: number;
  scriptHlsLowLatency?: boolean;
  hlsMaxBufferSec?: number;
  scriptHotkeys?: boolean;
  scriptSoundFx?: boolean;
  scriptLiveDocTitle?: boolean;
  scriptRightClickGuard?: boolean;
  scriptAutoSnapshot?: boolean;
  scriptKickStatusSync?: boolean;
  scriptSmoothScroll?: boolean;
  scriptReducedMotionForce?: boolean;
  gaMeasurementId?: string;
  gtmContainerId?: string;
  customCss?: string;
  fontBody?: 'Tajawal' | 'Cairo' | 'IBM Plex Sans Arabic' | 'system';
  fontScalePct?: number;
  globalRadiusPx?: number;
  glassBlurPx?: number;
  pageMaxWidthPx?: number;

  // الشريط الإخباري، الروابط المخصصة، SEO وسلوك البدء (site_config/advanced)
  tickerEnabled?: boolean;
  tickerTextAr?: string;
  tickerTextEn?: string;
  tickerSpeedSec?: number;
  defaultView?: 'home' | 'player' | 'stats' | 'favorites';
  hideOfflineChannels?: boolean;
  offlineCardOpacity?: number;
  offlineGrayscale?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  themeMetaColor?: string;
  customLink1Label?: string;
  customLink1Url?: string;
  customLink2Label?: string;
  customLink2Url?: string;
  customLink3Label?: string;
  customLink3Url?: string;
  siteWatermarkText?: string;
  heroCtaLabelAr?: string;
  heroCtaLabelEn?: string;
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
  authorColor?: string;
  badgeLabel?: string;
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
  subOnly?: boolean;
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

export interface DailyStatsSummary {
  dayKey: string;
  avgViewers: number;
  peakViewers: number;
  activeChannelsMax: number;
  samplesCount: number;
  totalLiveMinutes: number;
  top1Slug: string;
  top1Name: string;
  top1Peak: number;
  top2Slug?: string;
  top2Name?: string;
  top2Peak?: number;
  top3Slug?: string;
  top3Name?: string;
  top3Peak?: number;
  recordedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StatsHistorySeriesPoint {
  key: string;
  label: string;
  dateLabel: string;
  avgViewers: number;
  peakViewers: number;
  peakAt?: string;
  activeChannels: number;
  liveHours: number;
  samplesCount?: number;
  topChannelSlug: string;
  topChannelName: string;
}

export interface StatsHistoryResponse {
  ok: boolean;
  range: 'today' | '7d' | 'month' | 'year' | 'custom';
  from: string;
  to: string;
  resolution: 'hourly' | 'daily';
  availableRange: {
    earliestDate: string;
    latestDate: string;
    totalDaysTracked: number;
  };
  summary: {
    peakViewers: number;
    peakAt: string;
    peakHourKey?: string;
    avgViewers: number;
    totalLiveHours: number;
    activeChannelsPeak: number;
    activeDaysCount: number;
    samplesCount: number;
  };
  series: StatsHistorySeriesPoint[];
  topStreamers: DailyReportTopStreamer[];
}

export interface StreamerHistorySeriesPoint {
  key: string;
  label: string;
  dateLabel: string;
  avgViewers: number;
  peakViewers: number;
  peakAt: string;
  liveHours: number;
  samples: number;
  sessionsCount?: number;
  title?: string;
  category?: string;
}

export interface StreamerStatsHistoryResponse {
  ok: boolean;
  slug: string;
  displayName: string;
  range: 'today' | '7d' | 'month' | 'year' | 'custom';
  from: string;
  to: string;
  resolution: 'hourly' | 'daily';
  availableRange: {
    earliestDate: string;
    latestDate: string;
    totalDaysTracked: number;
  };
  summary: {
    peakViewers: number;
    peakAt: string;
    peakTitle: string;
    avgViewers: number;
    totalLiveMinutes: number;
    totalLiveHours: number;
    sessionsCount: number;
    activeBucketsCount: number;
    samplesCount: number;
    bestRank: number | null;
    avgSharePct: number;
    lastCategory: string;
  };
  series: StreamerHistorySeriesPoint[];
}

export interface LiveTransitionEvent {
  id: string;
  slug: string;
  displayName: string;
  title: string;
  category: string;
  viewersCount: number;
  thumbnailUrl: string;
  detectedAt: string;
}
