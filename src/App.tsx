import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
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
import {
  ADMIN_EMAIL,
  auth,
  db,
  logFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  isAllowedProfileImageUrl,
  isFounderEmail,
  USERNAME_COOLDOWN_MS,
} from './lib/identityPolicy';
import { sortRespectStreams } from './data/respectRoster';
import { playUISound } from './lib/audio';
import {
  buildInitialRespectDirectory,
  buildMergedRespectEntries,
  fetchKickChannel,
  fetchKickReplays,
  fetchRespectDirectoryBatches,
} from './lib/kickApi';
import { mediaUnlocker } from './lib/mediaUnlocker';
import {
  subscribeDeviceToWebPush,
  syncDevicePushPreferences,
  sendSelfTestPush,
  unsubscribeDeviceFromWebPush,
} from './lib/pushNotifications';
import { serializeDailyReportData } from './lib/dailyReportCard';
import {
  AppView,
  AvatarPreset,
  DailyReportData,
  DailyStatsSummary,
  FavoriteStreamer,
  FeaturedStreamer,
  KickReplayItem,
  KickStreamItem,
  LiveTransitionEvent,
  RespectStreamerEntry,
  SiteConfig,
  StatsSnapshot,
  ThemeMode,
  UserNotification,
  UserProfile,
  UserSettings,
  WatchHistoryEntry,
} from './types';
import { TRANSLATIONS } from './i18n/translations';
import {
  BellIcon,
  BrandLogoMark,
  CloseIcon,
  CommunityIcon,
  FullscreenIcon,
  HeartIcon,
  HomeIcon,
  InfoIcon,
  MoonIcon,
  MuteIcon,
  PlayIcon,
  RespectAmbientLayer,
  RespectHexBadge,
  RespectStackedWordmark,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  StatsIcon,
  SunIcon,
  UserAvatar,
  UserIcon,
  VolumeIcon,
} from './components/icons/CustomIcons';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { HomeBrowseView } from './components/HomeBrowseView';
import { PlayerWorkspace } from './components/PlayerWorkspace';
import { SmartPlayer } from './components/SmartPlayer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CustomPlacedImageSlot } from './components/CustomPlacedImageSlot';
import { DraggableMiniPlayer } from './components/DraggableMiniPlayer';
import {
  mergeSiteConfigSections,
  normalizeSiteConfigForm,
  sanitizeAnalyticsId,
  sanitizeCustomCss,
  sanitizeExternalUrl,
  sanitizeMediaUrl,
  SITE_CONFIG_SECTIONS,
  SiteConfigSectionId,
} from './components/admin/adminShared';

const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const AddStreamerModal = lazy(() =>
  import('./components/AddStreamerModal').then((m) => ({ default: m.AddStreamerModal }))
);
const FavoritesView = lazy(() =>
  import('./components/FavoritesView').then((m) => ({ default: m.FavoritesView }))
);
const StatsView = lazy(() => import('./components/StatsView').then((m) => ({ default: m.StatsView })));
const NotificationsView = lazy(() =>
  import('./components/NotificationsView').then((m) => ({ default: m.NotificationsView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AdminPanelView = lazy(() =>
  import('./components/AdminPanelView').then((m) => ({ default: m.AdminPanelView }))
);
const AboutView = lazy(() => import('./components/AboutView').then((m) => ({ default: m.AboutView })));
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const StreamerProfileModal = lazy(() =>
  import('./components/StreamerProfileModal').then((m) => ({ default: m.StreamerProfileModal }))
);
const ChannelRequestModal = lazy(() =>
  import('./components/ChannelRequestModal').then((m) => ({ default: m.ChannelRequestModal }))
);
const RespectCommunityHub = lazy(() =>
  import('./components/community/RespectCommunityHub').then((m) => ({
    default: m.RespectCommunityHub,
  }))
);
const ProfileSetupModal = lazy(() =>
  import('./components/ProfileSetupModal').then((m) => ({ default: m.ProfileSetupModal }))
);
const FeedbackModal = lazy(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
const LegalModal = lazy(() =>
  import('./components/LegalModal').then((m) => ({ default: m.LegalModal }))
);

const RESERVED_SHORT_PATHS = new Set([
  'api',
  'assets',
  'src',
  'memes',
  'home',
  'player',
  'community',
  'favorites',
  'stats',
  'notifications',
  'profile',
  'settings',
  'admin',
  'about',
  'node_modules',
  'public',
  'manifest',
  'sw',
  'robots',
  'sitemap',
]);

function readExtremeSaverFlag(): boolean {
  try {
    return localStorage.getItem('rf_extreme_saver_v1') === '1';
  } catch {
    return false;
  }
}

const DEFAULT_SETTINGS: UserSettings = {
  language: 'ar',
  theme: 'dark',
  fontSize: 'md',
  soundEnabled: true,
  soundVolume: 0.4,
  defaultQuality: 'Auto',
  smartContinuity: true,
  pushNotifications: true,
  notifMode: 'all',
  notifSelectedSlugs: [],
  notifAdminBroadcasts: true,
  notifDailyReport: true,
  translationEnabled: false,
  captionsEnabled: false,
};

const DEFAULT_SITE_CONFIG: SiteConfig = normalizeSiteConfigForm({
  siteName: 'RESPECT ZONE',
  taglineAr: 'بثوث ريسبكت · جميع نجوم ريسبكت في مكان واحد',
  taglineEn: 'RESPECT ZONE · All Respect Streamers Arena',
  heroBadgeAr: 'RESPECT ZONE',
  heroBadgeEn: 'RESPECT ZONE',
  heroTitleAr: '',
  heroTitleEn: '',
  heroChannelSlug: '',
  footerTextAr: 'RESPECT ZONE · بثوث ريسبكت · 2026',
  footerTextEn: 'RESPECT ZONE · Broadcast Arena · 2026',
  accentColor: '#7A00FF',
  secondaryColor: '#8C00FF',
  globalRadiusPx: 18,
  defaultTheme: 'dark',
  defaultLanguage: 'ar',
  cardDensity: 'comfortable',
  streamsPerRow: 4,
  defaultHomeSort: 'viewers',
  enableGlass: true,
  enableAnimations: true,
  announcementAr: '',
  announcementEn: '',
  announcementType: 'royal',
  announcementLink: '',
  enableChat: true,
  enableKickWsChat: true,
  enableMultiView: true,
  maxMultiViewSlots: 4,
  enableStats: true,
  enableReplays: true,
  enablePolls: true,
  enableAiMood: true,
  enableSearch: true,
  enableManualAdd: true,
  enableNotifications: true,
  enableFavorites: true,
  enableAboutPage: true,
  enableTranslation: true,
  showHeroSpotlight: true,
  showTrendingRow: true,
  showCategoriesBar: true,
  showFeaturedRow: true,
  showContinueWatching: true,
  showViewerCounts: true,
  allowRegistration: true,
  guestCanWatch: true,
  playerDefaultQuality: 'Auto',
  playerDefaultAspect: 'contain',
  enableDvrSeek: true,
  enablePlaybackSpeed: true,
  enableAudioBoost: true,
  enableFrameSnapshot: true,
  enableSleepTimer: true,
  enableMiniPlayer: true,
  enableCaptions: true,
  showStreamTelemetry: true,
  autoReconnectLimit: 8,
  chatSlowModeSec: 0,
  chatMaxLength: 260,
  linksAllowedInChat: true,
  blockedWords: [],
  hiddenCategories: [],
  blockedChannels: [],
  maintenanceMode: false,
  maintenanceMessageAr: '',
  maintenanceMessageEn: '',
});

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // تجاهل امتلاء أو حظر التخزين المحلي
  }
}

function hasSavedLocalSettings(): boolean {
  try {
    return Boolean(localStorage.getItem('rf_settings'));
  } catch {
    return false;
  }
}

const SITE_CONFIG_CACHE_KEY = 'rf_site_config_v2';

function readCachedSiteConfig(): SiteConfig {
  try {
    const raw = localStorage.getItem(SITE_CONFIG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SiteConfig>;
      if (parsed && typeof parsed === 'object') {
        return normalizeSiteConfigForm({ ...DEFAULT_SITE_CONFIG, ...parsed });
      }
    }
  } catch {
    // القيم الافتراضية
  }
  return DEFAULT_SITE_CONFIG;
}

const GUEST_NOTIFICATIONS_KEY = 'rf_guest_notifications_v1';
const SEEN_NOTIF_IDS_KEY = 'rf_seen_notif_ids_v1';
const LAST_DAILY_REPORT_KEY = 'rf_last_daily_notif_date_v1';

function readLastDailyReportDate(): string {
  try {
    return localStorage.getItem(LAST_DAILY_REPORT_KEY) || '';
  } catch {
    return '';
  }
}

function saveLastDailyReportDate(dateStr: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
  const prev = readLastDailyReportDate();
  if (!prev || dateStr > prev) {
    safeStorageSet(LAST_DAILY_REPORT_KEY, dateStr);
  }
}

function computeClientLiveSessionKey(startedAt?: string, nowMs: number = Date.now()): string {
  if (startedAt) {
    const ms = Date.parse(startedAt);
    if (Number.isFinite(ms) && ms > 0) {
      return `s${Math.floor(ms / 60_000)}`;
    }
  }
  return `b${Math.floor(nowMs / (30 * 60_000))}`;
}

function readGuestNotifications(): UserNotification[] {
  try {
    const raw = localStorage.getItem(GUEST_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 60).filter((item): item is UserNotification =>
      Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
    );
  } catch {
    return [];
  }
}

function writeGuestNotifications(list: UserNotification[]): void {
  safeStorageSet(GUEST_NOTIFICATIONS_KEY, JSON.stringify(list.slice(0, 60)));
}

function readSeenNotifIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_NOTIF_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((s): s is string => typeof s === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function persistSeenNotifIds(set: Set<string>): void {
  const arr = Array.from(set).slice(-500);
  safeStorageSet(SEEN_NOTIF_IDS_KEY, JSON.stringify(arr));
}

function readLocalSettings(): UserSettings {
  try {
    const raw = localStorage.getItem('rf_settings');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        notifMode:
          parsed.notifMode === 'selected' || parsed.notifMode === 'off' ? parsed.notifMode : 'all',
        notifSelectedSlugs: Array.isArray(parsed.notifSelectedSlugs)
          ? parsed.notifSelectedSlugs.filter((s): s is string => typeof s === 'string')
          : [],
        notifAdminBroadcasts: parsed.notifAdminBroadcasts !== false,
        notifDailyReport: parsed.notifDailyReport !== false,
      };
    }
  } catch {
    // القيم الافتراضية
  }
  return DEFAULT_SETTINGS;
}

function isChannelAllowedByNotifPrefs(slug: string, s: UserSettings): boolean {
  if (!s.pushNotifications) return false;
  const mode = s.notifMode || 'all';
  if (mode === 'off') return false;
  if (mode === 'all') return true;
  const selected = s.notifSelectedSlugs || [];
  const lower = slug.toLowerCase();
  return selected.some((item) => item.toLowerCase() === lower);
}

function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'auto') {
    const hour = new Date().getHours();
    return hour >= 19 || hour < 6 ? 'dark' : 'light';
  }
  return mode;
}

function buildDefaultUsername(user: User): string {
  const base = (user.email?.split('@')[0] || 'rf_user').replace(/[^a-zA-Z0-9_]/g, '_');
  const suffix = user.uid.slice(0, 4).replace(/[^a-zA-Z0-9_]/g, '0');
  const candidate = `${base}_${suffix}`.slice(0, 24);
  return candidate.length >= 3 ? candidate : `rf_${suffix}`.padEnd(4, '0');
}

async function showBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string; url?: string }
): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const tag = options?.tag || `rf-${Date.now()}`;
  const targetUrl = options?.url || '/?view=notifications';
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/notification-badge.png',
          dir: 'auto',
          tag,
          renotify: false,
          data: { url: targetUrl },
        } as NotificationOptions);
        return;
      }
    }
  } catch {
    // متابعة للمحاولة المباشرة إذا لم يدعم ServiceWorker
  }
  try {
    const notif = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/notification-badge.png',
      dir: 'auto',
      tag,
    });
    notif.onclick = () => {
      window.focus();
    };
  } catch {
    // المتصفح يمنع استدعاء Notification مباشرة في هذه البيئة (مثل iframe)
  }
}

interface ToastItem {
  id: string;
  title: string;
  body: string;
}

const BrandLogoBox: React.FC<{ siteConfig: SiteConfig; sizeClass?: string }> = ({
  siteConfig,
  sizeClass = 'w-9 h-9',
}) => {
  const logoUrl = sanitizeMediaUrl(siteConfig.logoImageUrl);
  if (!logoUrl) {
    return <BrandLogoMark className={sizeClass} />;
  }
  const fit = siteConfig.logoFit === 'cover' ? 'object-cover' : 'object-contain';
  const scale = Math.min(200, Math.max(50, Number(siteConfig.logoScale ?? 100))) / 100;
  const radius = Math.min(50, Math.max(0, Number(siteConfig.logoRadius ?? 12)));
  return (
    <div
      className={`${sizeClass} overflow-hidden flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105`}
      style={{ borderRadius: `${radius}%` }}
    >
      <img
        src={logoUrl}
        alt={siteConfig.siteName || 'RESPECT ZONE'}
        referrerPolicy="no-referrer"
        className={`w-full h-full ${fit}`}
        style={scale !== 1 ? { transform: `scale(${scale})` } : undefined}
      />
    </div>
  );
};

function RespectFansApp() {
  const [view, setView] = useState<AppView>('home');
  const [settings, setSettings] = useState<UserSettings>(readLocalSettings);
  const [effectiveTheme, setEffectiveTheme] = useState<'dark' | 'light'>(() =>
    resolveTheme(readLocalSettings().theme)
  );
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [needsOnboardingSetup, setNeedsOnboardingSetup] = useState(false);
  const [onboardingPublicDoc, setOnboardingPublicDoc] = useState<import('./types/community').UserPublic | null>(null);
  const healedProfileUidRef = useRef<string | null>(null);

  const [adminRosterEntries, setAdminRosterEntries] = useState<RespectStreamerEntry[]>([]);
  const [streams, setStreams] = useState<KickStreamItem[]>(() =>
    buildInitialRespectDirectory([], [])
  );
  const streamsRef = useRef<KickStreamItem[]>(streams);
  const [streamFeedOk, setStreamFeedOk] = useState(true);
  const [streamFeedMessage, setStreamFeedMessage] = useState<string | undefined>(undefined);
  const [loadingStreams, setLoadingStreams] = useState(true);
  const [hydratingBatches, setHydratingBatches] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [activeChannel, setActiveChannel] = useState<KickStreamItem | null>(null);
  const [multiChannels, setMultiChannels] = useState<KickStreamItem[]>([]);
  const [miniPlayerEligible, setMiniPlayerEligible] = useState(false);
  const [miniPlayerDismissed, setMiniPlayerDismissed] = useState(false);
  const [miniMuted, setMiniMuted] = useState(false);
  const [incomingReplay, setIncomingReplay] = useState<{
    channelSlug: string;
    replay: KickReplayItem;
    nonce: number;
  } | null>(null);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<FavoriteStreamer[]>([]);
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>(() => readGuestNotifications());
  const [featured, setFeatured] = useState<FeaturedStreamer[]>([]);
  const [snapshots, setSnapshots] = useState<StatsSnapshot[]>([]);
  const [dailyStats, setDailyStats] = useState<DailyStatsSummary[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(readCachedSiteConfig);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [channelRequestModalOpen, setChannelRequestModalOpen] = useState(false);
  const [profileModalChannel, setProfileModalChannel] = useState<KickStreamItem | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [scheduledBannerText, setScheduledBannerText] = useState<string>('');
  const [tickerDismissed, setTickerDismissed] = useState(false);
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const knownLiveRef = useRef<Set<string>>(new Set());
  const liveBaselineSetRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(readSeenNotifIds());
  const pushSubActiveRef = useRef(false);
  const serverConfirmedPushRef = useRef(false);
  const liveNotifCooldownRef = useRef<Map<string, number>>(new Map());
  const notificationsRef = useRef<UserNotification[]>(notifications);
  notificationsRef.current = notifications;
  const toastTimersRef = useRef<Set<number>>(new Set());
  const appliedDefaultViewRef = useRef(false);
  const userNavigatedRef = useRef(false);
  const deepLinkReadyRef = useRef(false);
  const deepLinkHandledRef = useRef(false);

  useEffect(() => {
    streamsRef.current = streams;
  }, [streams]);

  // #94 مزامنة شريط الأخبار المجدول من الخادم لجميع الزوار
  useEffect(() => {
    let active = true;
    const syncBanner = async () => {
      try {
        const res = await fetch('/api/site/scheduled-banner');
        if (!res.ok) return;
        const json = (await res.json()) as { banner?: { text?: string; active?: boolean } };
        if (active) {
          setScheduledBannerText(json.banner?.active ? (json.banner.text || '') : '');
          setTickerDismissed(false);
        }
      } catch {
        // ignore
      }
    };
    void syncBanner();
    window.addEventListener('rf-banner-updated', syncBanner);
    return () => {
      active = false;
      window.removeEventListener('rf-banner-updated', syncBanner);
    };
  }, []);

  // #73 تطبيق وضع توفير البيانات الأقصى فورياً على كامل الموقع
  useEffect(() => {
    const applySaver = () => {
      document.documentElement.dataset.dataSaver = readExtremeSaverFlag() ? 'on' : 'off';
    };
    applySaver();
    window.addEventListener('rf-extreme-saver-updated', applySaver);
    return () => window.removeEventListener('rf-extreme-saver-updated', applySaver);
  }, []);

  // #77 حفظ نسخة المفضلة للوصول السريع عند انقطاع الإنترنت
  useEffect(() => {
    try {
      if (favorites.length > 0) {
        localStorage.setItem('rf_offline_favs_v1', JSON.stringify(favorites.slice(0, 50)));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [favorites]);

  // #75 تنبيه تحديث التطبيق دون قطع البث المباشر
  useEffect(() => {
    const onPreloadErr = () => setPwaUpdateReady(true);
    window.addEventListener('vite:preloadError', onPreloadErr);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) setPwaUpdateReady(true);
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              setPwaUpdateReady(true);
            }
          });
        });
      }).catch(() => {});
    }
    return () => window.removeEventListener('vite:preloadError', onPreloadErr);
  }, []);

  // #68 حارس خمول جلسة الإدارة (60 دقيقة مع استثناء وقت مشاهدة البث)
  useEffect(() => {
    if (!isAdmin || !user) return;
    let lastActivity = Date.now();
    const touch = () => {
      lastActivity = Date.now();
    };
    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch, { passive: true });
    const interval = window.setInterval(() => {
      if (view === 'player') {
        lastActivity = Date.now();
        return;
      }
      if (Date.now() - lastActivity > 60 * 60 * 1000) {
        void signOut(auth);
      }
    }, 60 * 1000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      window.clearInterval(interval);
    };
  }, [isAdmin, user, view]);

  useEffect(() => {
    mediaUnlocker.install();
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const lang = settings.language;
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const effectiveTranslationEnabled =
    siteConfig.enableTranslation !== false && settings.translationEnabled === true;
  const effectiveCaptionsEnabled =
    siteConfig.enableCaptions !== false && settings.captionsEnabled === true;
  const soundFxActive = settings.soundEnabled && siteConfig.scriptSoundFx !== false;

  const showToast = useCallback(
    (title: string, body: string, sound = true) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, body }]);
      if (sound) {
        playUISound('notify', soundFxActive, settings.soundVolume);
      }
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(timerId);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
      toastTimersRef.current.add(timerId);
    },
    [soundFxActive, settings.soundVolume]
  );

  // مزامنة اللغة والاتجاه والمظهر وحجم الخط + الألوان والزجاج والأنيميشن من إعدادات الإدارة
  useEffect(() => {
    const syncTheme = () => {
      const resolved = resolveTheme(settings.theme);
      setEffectiveTheme(resolved);
      const root = document.documentElement;
      root.lang = settings.language;
      root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
      if (resolved === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      const basePx = settings.fontSize === 'sm' ? 14 : settings.fontSize === 'lg' ? 18 : 16;
      const pct = Math.min(125, Math.max(55, Number(siteConfig.fontScalePct ?? 100))) / 100;
      root.style.fontSize = `${(basePx * pct).toFixed(2)}px`;
    };

    syncTheme();
    safeStorageSet('rf_settings', JSON.stringify(settings));

    if (settings.theme !== 'auto') return;
    const timer = setInterval(syncTheme, 60_000);
    return () => clearInterval(timer);
  }, [settings, siteConfig.fontScalePct]);

  // مزامنة التحكم في الترجمة التلقائية للمتصفح (notranslate / translate)
  useEffect(() => {
    const root = document.documentElement;
    root.translate = effectiveTranslationEnabled;
    root.classList.toggle('notranslate', !effectiveTranslationEnabled);
    if (effectiveTranslationEnabled) {
      document.getElementById('rf-google-translate-meta')?.remove();
    } else {
      let meta = document.getElementById('rf-google-translate-meta') as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.id = 'rf-google-translate-meta';
        meta.name = 'google';
        document.head.appendChild(meta);
      }
      meta.content = 'notranslate';
    }
  }, [effectiveTranslationEnabled]);

  useEffect(() => {
    const root = document.documentElement;
    const fontFamilyMap: Record<NonNullable<SiteConfig['fontBody']>, string> = {
      Cairo: '"Cairo", "Tajawal", system-ui, sans-serif',
      'IBM Plex Sans Arabic': '"IBM Plex Sans Arabic", "Tajawal", system-ui, sans-serif',
      Tajawal: '"Tajawal", "Cairo", system-ui, sans-serif',
      system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    };
    root.style.setProperty('--rf-primary', siteConfig.accentColor || '#7A00FF');
    root.style.setProperty('--rf-secondary', siteConfig.secondaryColor || '#8C00FF');
    root.style.setProperty('--rf-font-body', fontFamilyMap[siteConfig.fontBody || 'Tajawal']);
    root.style.setProperty('--rf-radius', `${Math.min(32, Math.max(0, Number(siteConfig.globalRadiusPx ?? 18)))}px`);
    root.style.setProperty('--rf-blur', `${Math.min(36, Math.max(0, Number(siteConfig.glassBlurPx ?? 20)))}px`);
    root.style.setProperty('--rf-max-width', `${Math.min(1680, Math.max(1080, Number(siteConfig.pageMaxWidthPx ?? 1280)))}px`);
    root.style.setProperty('--rf-ticker-speed', `${Math.min(60, Math.max(10, Number(siteConfig.tickerSpeedSec ?? 24)))}s`);
    root.dataset.glass = siteConfig.enableGlass === false ? 'off' : 'on';
    root.dataset.animations =
      siteConfig.enableAnimations === false || siteConfig.scriptReducedMotionForce === true ? 'off' : 'on';
    root.dataset.smoothScroll = siteConfig.scriptSmoothScroll === false ? 'off' : 'on';
  }, [siteConfig]);

  // حقن CSS المخصص الآمن في رأس الصفحة (يتم تنظيفه تلقائياً عند التحديث)
  useEffect(() => {
    const css = sanitizeCustomCss(siteConfig.customCss);
    const existing = document.getElementById('rf-admin-custom-css') as HTMLStyleElement | null;
    if (!css.trim()) {
      existing?.remove();
      return;
    }
    const styleEl = existing || document.createElement('style');
    styleEl.id = 'rf-admin-custom-css';
    styleEl.textContent = css;
    if (!existing) {
      document.head.appendChild(styleEl);
    }
  }, [siteConfig.customCss]);

  // تحميل أدوات التحليل المعتمدة فقط (GA4 / GTM بعد التحقق من صيغة المعرّف)
  useEffect(() => {
    const gaId = sanitizeAnalyticsId(siteConfig.gaMeasurementId, 'ga');
    const existingGa = document.getElementById('rf-ga-script');
    if (!gaId) {
      existingGa?.remove();
      return;
    }
    const w = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
    };
    w.dataLayer = w.dataLayer || [];
    if (!w.gtag) {
      w.gtag = (...args: unknown[]) => {
        w.dataLayer?.push(args);
      };
    }
    w.gtag('js', new Date());
    w.gtag('config', gaId);

    const expectedSrc = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    if (!existingGa || existingGa.getAttribute('src') !== expectedSrc) {
      existingGa?.remove();
      const s = document.createElement('script');
      s.id = 'rf-ga-script';
      s.async = true;
      s.src = expectedSrc;
      document.head.appendChild(s);
    }
  }, [siteConfig.gaMeasurementId]);

  useEffect(() => {
    const gtmId = sanitizeAnalyticsId(siteConfig.gtmContainerId, 'gtm');
    const existingGtm = document.getElementById('rf-gtm-script');
    if (!gtmId) {
      existingGtm?.remove();
      return;
    }
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const expectedSrc = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
    if (!existingGtm || existingGtm.getAttribute('src') !== expectedSrc) {
      existingGtm?.remove();
      const s = document.createElement('script');
      s.id = 'rf-gtm-script';
      s.async = true;
      s.src = expectedSrc;
      document.head.appendChild(s);
    }
  }, [siteConfig.gtmContainerId]);

  // اختصار لوحة المفاتيح العام (Ctrl+K أو /) يخضع لإعدادات السكربت
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (siteConfig.enableSearch === false || siteConfig.scriptHotkeys === false) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [siteConfig.enableSearch, siteConfig.scriptHotkeys]);

  const mergedRosterEntries = useMemo(
    () => buildMergedRespectEntries(adminRosterEntries, siteConfig.blockedChannels),
    [adminRosterEntries, siteConfig.blockedChannels]
  );

  // تحديث قائمة ستريمرز ريسبكت مع الحفاظ على البثوث الحية وعدد المشاهدين المحمّل مسبقاً
  useEffect(() => {
    const freshDirectory = buildInitialRespectDirectory(adminRosterEntries, siteConfig.blockedChannels);
    setStreams((prev) => {
      if (prev.length === 0) return freshDirectory;
      const prevMap = new Map(prev.map((item) => [item.slug.toLowerCase(), item]));
      const merged = freshDirectory.map((entry) => {
        const existing = prevMap.get(entry.slug.toLowerCase());
        if (!existing) return entry;
        return {
          ...entry,
          ...existing,
          displayName: entry.displayName || existing.displayName,
          characterName: entry.characterName || existing.characterName,
          lastSeenHint: entry.lastSeenHint || existing.lastSeenHint,
        };
      });
      return sortRespectStreams(merged);
    });
  }, [adminRosterEntries, siteConfig.blockedChannels]);

  // جلب حالة وشعارات جميع ستريمرز ريسبكت على دفعات منظمة من Kick.com
  const loadStreams = useCallback(
    async (signal?: AbortSignal) => {
      setHydratingBatches(true);
      try {
        await fetchRespectDirectoryBatches({
          entries: mergedRosterEntries,
          existingItems: streamsRef.current,
          signal,
          onBatchUpdate: (sortedItems, ok, isComplete) => {
            if (signal?.aborted) return;
            setStreams(sortedItems);
            setStreamFeedOk(ok);
            setStreamFeedMessage(undefined);
            setLoadingStreams(false);
            if (isComplete) {
              setHydratingBatches(false);
              setLastUpdatedAt(new Date());
            }
            const firstLive = sortedItems.find((s) => s.isLive) || sortedItems[0] || null;
            setActiveChannel((prev) => {
              if (!prev) return firstLive;
              const refreshed = sortedItems.find((s) => s.slug === prev.slug);
              if (!refreshed) return prev;
              const unchanged =
                prev.isLive === refreshed.isLive &&
                prev.viewersCount === refreshed.viewersCount &&
                prev.title === refreshed.title &&
                prev.playbackUrl === refreshed.playbackUrl &&
                prev.thumbnailUrl === refreshed.thumbnailUrl &&
                prev.category === refreshed.category;
              return unchanged ? prev : { ...prev, ...refreshed };
            });
            setMultiChannels((prev) =>
              prev.length > 0 ? prev : sortedItems.filter((s) => s.isLive).slice(0, 1)
            );
          },
        });
      } catch {
        setStreamFeedOk(false);
      } finally {
        if (!signal?.aborted) {
          setLoadingStreams(false);
          setHydratingBatches(false);
        }
      }
    },
    [mergedRosterEntries]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadStreams(controller.signal);
    if (siteConfig.scriptStreamPoller === false) {
      return () => {
        controller.abort();
      };
    }
    const intervalMs = Math.min(300, Math.max(20, Number(siteConfig.pollIntervalSec ?? 90))) * 1000;
    const timer = setInterval(() => loadStreams(controller.signal), intervalMs);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [loadStreams, siteConfig.scriptStreamPoller, siteConfig.pollIntervalSec]);

  const ensureUserDoc = useCallback(async (currentUser: User): Promise<boolean> => {
    const verifiedAdminEmail =
      currentUser.email?.toLowerCase() === ADMIN_EMAIL && currentUser.emailVerified;
    const userRef = doc(db, 'users', currentUser.uid);
    const existingSnap = await getDoc(userRef);
    const cleanName = (
      currentUser.displayName ||
      currentUser.email?.split('@')[0] ||
      'مستخدم'
    ).slice(0, 80);
    const defaultUsername = buildDefaultUsername(currentUser);

    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: currentUser.uid,
        displayName: cleanName,
        username: defaultUsername,
        usernameWindowStart: serverTimestamp(),
        usernameChangesInWindow: 0,
        watchMinutes: 0,
        avatarPreset: 'royal',
        ...(currentUser.photoURL && currentUser.photoURL.startsWith('https://')
          ? { photoURL: currentUser.photoURL.slice(0, 500) }
          : {}),
        role: verifiedAdminEmail ? 'admin' : 'user',
        isBanned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return verifiedAdminEmail;
    }

    const existingData = existingSnap.data();
    const needsMigration =
      !existingData.uid ||
      !existingData.username ||
      !existingData.usernameWindowStart ||
      typeof existingData.usernameChangesInWindow !== 'number' ||
      typeof existingData.watchMinutes !== 'number' ||
      typeof existingData.isBanned !== 'boolean' ||
      !existingData.createdAt ||
      !existingData.role;

    if (needsMigration) {
      await updateDoc(userRef, {
        uid: existingData.uid || currentUser.uid,
        displayName: existingData.displayName || cleanName,
        username: existingData.username || defaultUsername,
        usernameWindowStart: existingData.usernameWindowStart || serverTimestamp(),
        usernameChangesInWindow:
          typeof existingData.usernameChangesInWindow === 'number'
            ? existingData.usernameChangesInWindow
            : 0,
        watchMinutes:
          typeof existingData.watchMinutes === 'number' ? existingData.watchMinutes : 0,
        avatarPreset: existingData.avatarPreset || 'royal',
        role: existingData.role || (verifiedAdminEmail ? 'admin' : 'user'),
        isBanned: typeof existingData.isBanned === 'boolean' ? existingData.isBanned : false,
        createdAt: existingData.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (verifiedAdminEmail) {
      return true;
    }
    const adminDocSnap = await getDoc(doc(db, 'admins', currentUser.uid)).catch(() => null);
    return Boolean(currentUser.emailVerified && adminDocSnap?.exists());
  }, []);

  // الاستماع لحالة المصادقة (الحفاظ الكامل على منطق تسجيل الدخول وعزل PII)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setUserProfile(null);
        setFavorites([]);
        setHistory([]);
        setNotifications(readGuestNotifications());
        setAuthReady(true);
        return;
      }

      const verifiedAdminEmail =
        currentUser.email?.toLowerCase() === ADMIN_EMAIL && currentUser.emailVerified;

      try {
        const adminFlag = await ensureUserDoc(currentUser);

        if (currentUser.email) {
          await setDoc(doc(db, 'users', currentUser.uid, 'private', 'info'), {
            uid: currentUser.uid,
            email: currentUser.email.slice(0, 254),
            updatedAt: serverTimestamp(),
          });
        }

        if (verifiedAdminEmail) {
          setIsAdmin(true);
          const adminRef = doc(db, 'admins', currentUser.uid);
          const adminSnap = await getDoc(adminRef).catch(() => null);
          if (!adminSnap?.exists()) {
            await setDoc(adminRef, {
              uid: currentUser.uid,
              grantedBy: currentUser.uid,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        } else {
          setIsAdmin(adminFlag);
        }
      } catch (err) {
        console.error('Auth profile sync failed:', err);
        if (verifiedAdminEmail) setIsAdmin(true);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [ensureUserDoc]);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setNeedsOnboardingSetup(false);
      setOnboardingPublicDoc(null);
      return;
    }
    const pubRef = doc(db, 'usersPublic', user.uid);
    const unsub = onSnapshot(
      pubRef,
      (snap) => {
        if (!snap.exists()) {
          setOnboardingPublicDoc(null);
          setNeedsOnboardingSetup(true);
          return;
        }
        const data = snap.data() as import('./types/community').UserPublic;
        setOnboardingPublicDoc(data);
        setNeedsOnboardingSetup(data.profileSetupDone === false);
      },
      () => {
        // Non-blocking fallback
      }
    );
    return unsub;
  }, [user]);

  const effectiveUserProfile = useMemo<UserProfile | null>(() => {
    if (!userProfile) return null;
    if (!onboardingPublicDoc || onboardingPublicDoc.profileSetupDone === false) {
      return userProfile;
    }
    const pubName = (onboardingPublicDoc.displayName || '').trim();
    const pubHandle = (onboardingPublicDoc.handle || '').trim().toLowerCase();
    const pubAvatar = (onboardingPublicDoc.avatarUrl || '').trim();
    return {
      ...userProfile,
      displayName: pubName || userProfile.displayName,
      username: /^[a-zA-Z0-9_]{3,24}$/.test(pubHandle)
        ? pubHandle
        : userProfile.username,
      photoURL:
        pubAvatar && isAllowedProfileImageUrl(pubAvatar)
          ? pubAvatar
          : userProfile.photoURL,
    };
  }, [userProfile, onboardingPublicDoc]);

  // One-time auto-heal for existing accounts where users/{uid} drifted from completed usersPublic/{uid}
  useEffect(() => {
    if (!user || !user.emailVerified || !userProfile || !onboardingPublicDoc) return;
    if (onboardingPublicDoc.profileSetupDone !== true) return;
    if (healedProfileUidRef.current === user.uid) return;

    const pubName = (onboardingPublicDoc.displayName || '').trim().slice(0, 80);
    const pubHandle = (onboardingPublicDoc.handle || '').trim().toLowerCase();
    const pubAvatar = (onboardingPublicDoc.avatarUrl || '').trim();

    const currentName = (userProfile.displayName || '').trim();
    const currentHandle = (userProfile.username || '').trim().toLowerCase();
    const currentAvatar = (userProfile.photoURL || '').trim();

    const patch: Record<string, unknown> = {};
    if (pubName && pubName !== currentName) {
      patch.displayName = pubName;
    }
    if (pubAvatar && isAllowedProfileImageUrl(pubAvatar) && pubAvatar !== currentAvatar) {
      patch.photoURL = pubAvatar;
    }

    if (/^[a-zA-Z0-9_]{3,24}$/.test(pubHandle) && pubHandle !== currentHandle) {
      const isFounder = isFounderEmail(user.email);
      const ws = userProfile.usernameWindowStart as unknown;
      const wsMs =
        ws instanceof Date
          ? ws.getTime()
          : ws && typeof (ws as { toMillis?: () => number }).toMillis === 'function'
            ? (ws as { toMillis: () => number }).toMillis()
            : 0;
      const cooldownExpired = !wsMs || Date.now() >= wsMs + USERNAME_COOLDOWN_MS;
      if (isFounder || (userProfile.usernameChangesInWindow ?? 0) === 0 || cooldownExpired) {
        patch.username = pubHandle;
        patch.usernameWindowStart = serverTimestamp();
        patch.usernameChangesInWindow = isFounder ? 0 : 1;
      }
    }

    healedProfileUidRef.current = user.uid;
    if (Object.keys(patch).length === 0) return;

    patch.updatedAt = serverTimestamp();
    updateDoc(doc(db, 'users', user.uid), patch).catch((err) => {
      logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    });
  }, [user, userProfile, onboardingPublicDoc]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; url?: string } | null;
      if (!msg || msg.type !== 'RZ_NAVIGATE' || typeof msg.url !== 'string') return;
      if (!msg.url.startsWith('/') || msg.url.startsWith('//')) return;
      window.location.assign(msg.url);
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  // جلب الإعدادات العامة للموقع كاملة لحظياً عبر وثائق الأقسام المدمجة (مُجمّعة لمنع أي وميض عند التحديث)
  useEffect(() => {
    const sectionsCache: Partial<Record<SiteConfigSectionId, Record<string, unknown>>> = {};
    let mergeTimer: number | null = null;

    const applyMergedSiteConfig = () => {
      const merged = mergeSiteConfigSections(sectionsCache, DEFAULT_SITE_CONFIG);
      setSiteConfig(merged);
      safeStorageSet(SITE_CONFIG_CACHE_KEY, JSON.stringify(merged));

      if (!appliedDefaultViewRef.current && !userNavigatedRef.current && sectionsCache.advanced) {
        appliedDefaultViewRef.current = true;
        if (merged.defaultView && merged.defaultView !== 'home') {
          setView(merged.defaultView);
        }
      }

      if (!hasSavedLocalSettings()) {
        setSettings((prev) => ({
          ...prev,
          theme: merged.defaultTheme || prev.theme,
          language: merged.defaultLanguage || prev.language,
          defaultQuality: merged.playerDefaultQuality || prev.defaultQuality,
        }));
      }
    };

    const scheduleMergedApply = () => {
      if (mergeTimer !== null) {
        window.clearTimeout(mergeTimer);
      }
      mergeTimer = window.setTimeout(() => {
        mergeTimer = null;
        applyMergedSiteConfig();
      }, 45);
    };

    const unsubCfgList = SITE_CONFIG_SECTIONS.map((sectionId) =>
      onSnapshot(
        doc(db, 'site_config', sectionId),
        (snap) => {
          sectionsCache[sectionId] = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
          scheduleMergedApply();
        },
        (err) => logFirestoreError(err, OperationType.GET, `site_config/${sectionId}`)
      )
    );

    const unsubCfg = () => {
      if (mergeTimer !== null) {
        window.clearTimeout(mergeTimer);
      }
      unsubCfgList.forEach((unsub) => unsub());
    };

    const unsubFeat = onSnapshot(
      query(
        collection(db, 'featured_streamers'),
        where('priority', '>=', 0),
        orderBy('priority', 'asc'),
        limit(20)
      ),
      (snap) => {
        setFeatured(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              slug: d.id,
              username: String(x.username || d.id),
              displayName: String(x.displayName || d.id),
              category: String(x.category || ''),
              language: String(x.language || 'ar'),
              priority: Number(x.priority || 0),
              isPinned: Boolean(x.isPinned),
            };
          })
        );
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'featured_streamers')
    );

    getDocs(
      query(
        collection(db, 'stats_snapshots'),
        where('totalViewers', '>=', 0),
        orderBy('createdAt', 'asc'),
        limit(500)
      )
    )
      .then((snap) => {
        setSnapshots(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              hourKey: String(x.hourKey || ''),
              totalViewers: Number(x.totalViewers || 0),
              activeChannels: Number(x.activeChannels || 0),
              topChannelSlug: String(x.topChannelSlug || ''),
              topChannelViewers: Number(x.topChannelViewers || 0),
              createdAt:
                x.createdAt && typeof x.createdAt.toDate === 'function'
                  ? x.createdAt.toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
        );
      })
      .catch((err) => logFirestoreError(err, OperationType.LIST, 'stats_snapshots'));

    getDocs(
      query(
        collection(db, 'daily_stats'),
        where('peakViewers', '>=', 0),
        orderBy('dayKey', 'asc'),
        limit(370)
      )
    )
      .then((snap) => {
        setDailyStats(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              dayKey: String(x.dayKey || d.id),
              avgViewers: Number(x.avgViewers || 0),
              peakViewers: Number(x.peakViewers || 0),
              activeChannelsMax: Number(x.activeChannelsMax || 0),
              samplesCount: Number(x.samplesCount || 1),
              totalLiveMinutes: Number(x.totalLiveMinutes || 0),
              top1Slug: String(x.top1Slug || ''),
              top1Name: String(x.top1Name || ''),
              top1Peak: Number(x.top1Peak || 0),
              top2Slug: typeof x.top2Slug === 'string' ? x.top2Slug : undefined,
              top2Name: typeof x.top2Name === 'string' ? x.top2Name : undefined,
              top2Peak: typeof x.top2Peak === 'number' ? x.top2Peak : undefined,
              top3Slug: typeof x.top3Slug === 'string' ? x.top3Slug : undefined,
              top3Name: typeof x.top3Name === 'string' ? x.top3Name : undefined,
              top3Peak: typeof x.top3Peak === 'number' ? x.top3Peak : undefined,
            };
          })
        );
      })
      .catch((err) => logFirestoreError(err, OperationType.LIST, 'daily_stats'));

    const unsubRoster = onSnapshot(
      query(
        collection(db, 'respect_streamers'),
        where('priority', '>=', 0),
        orderBy('priority', 'asc'),
        limit(200)
      ),
      (snap) => {
        setAdminRosterEntries(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              slug: String(x.slug || d.id).toLowerCase(),
              displayName: String(x.displayName || d.id),
              characterName: String(x.characterName || 'Respect RP'),
              category: typeof x.category === 'string' ? x.category : 'Respect RP',
              avatarUrl: typeof x.avatarUrl === 'string' ? x.avatarUrl : undefined,
              lastSeenHint: typeof x.lastSeenHint === 'string' ? x.lastSeenHint : undefined,
              addedByAdmin: Boolean(x.addedByAdmin),
              priority: Number(x.priority || 100),
            };
          })
        );
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'respect_streamers')
    );

    return () => {
      unsubCfg();
      unsubFeat();
      unsubRoster();
    };
  }, []);

  // مزامنة ملف المستخدم، المفضلة، الإعدادات، السجل والإشعارات
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setUserProfile({
          uid,
          displayName: String(d.displayName || user.displayName || 'User'),
          username: String(d.username || buildDefaultUsername(user)),
          usernameWindowStart:
            d.usernameWindowStart && typeof d.usernameWindowStart.toDate === 'function'
              ? d.usernameWindowStart.toDate()
              : null,
          usernameChangesInWindow: Number(d.usernameChangesInWindow || 0),
          watchMinutes: Number(d.watchMinutes || 0),
          avatarPreset: (d.avatarPreset as AvatarPreset) || 'royal',
          photoURL: typeof d.photoURL === 'string' ? d.photoURL : undefined,
          role: (d.role as UserProfile['role']) || 'user',
          isBanned: Boolean(d.isBanned),
          createdAt:
            d.createdAt && typeof d.createdAt.toDate === 'function'
              ? d.createdAt.toDate()
              : null,
          updatedAt:
            d.updatedAt && typeof d.updatedAt.toDate === 'function'
              ? d.updatedAt.toDate()
              : null,
        });
      },
      (err) => logFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    getDoc(doc(db, 'users', uid, 'settings', 'preferences'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSettings((prev) => ({
            ...prev,
            language: d.language === 'en' ? 'en' : 'ar',
            theme: d.theme === 'light' || d.theme === 'auto' ? d.theme : 'dark',
            fontSize: d.fontSize === 'sm' || d.fontSize === 'lg' ? d.fontSize : 'md',
            soundEnabled: Boolean(d.soundEnabled),
            soundVolume: typeof d.soundVolume === 'number' ? d.soundVolume : 0.4,
            defaultQuality: String(d.defaultQuality || 'Auto'),
            smartContinuity: Boolean(d.smartContinuity),
            pushNotifications: Boolean(d.pushNotifications),
            notifMode:
              d.notifMode === 'selected' || d.notifMode === 'off' ? d.notifMode : 'all',
            notifSelectedSlugs: Array.isArray(d.notifSelectedSlugs)
              ? d.notifSelectedSlugs.filter((s: unknown): s is string => typeof s === 'string')
              : prev.notifSelectedSlugs || [],
            notifAdminBroadcasts:
              typeof d.notifAdminBroadcasts === 'boolean' ? d.notifAdminBroadcasts : true,
            notifDailyReport:
              typeof d.notifDailyReport === 'boolean' ? d.notifDailyReport : true,
            translationEnabled: Boolean(d.translationEnabled),
            captionsEnabled: Boolean(d.captionsEnabled),
          }));
        }
      })
      .catch((err) => logFirestoreError(err, OperationType.GET, `users/${uid}/settings/preferences`));

    const favPath = `users/${uid}/favorites`;
    const unsubFav = onSnapshot(
      query(
        collection(db, favPath),
        where('ownerId', '==', uid),
        orderBy('sortOrder', 'asc'),
        limit(50)
      ),
      (snap) => {
        setFavorites(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              ownerId: uid,
              username: String(x.username || d.id),
              displayName: String(x.displayName || d.id),
              category: String(x.category || 'Just Chatting'),
              thumbnailUrl: typeof x.thumbnailUrl === 'string' ? x.thumbnailUrl : undefined,
              sortOrder: Number(x.sortOrder || 0),
              notifyOnLive: Boolean(x.notifyOnLive),
            };
          })
        );
      },
      (err) => logFirestoreError(err, OperationType.LIST, favPath)
    );

    const histPath = `users/${uid}/history`;
    const unsubHist = onSnapshot(
      query(
        collection(db, histPath),
        where('ownerId', '==', uid),
        orderBy('watchedAt', 'desc'),
        limit(20)
      ),
      (snap) => {
        setHistory(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              ownerId: uid,
              channelSlug: String(x.channelSlug || ''),
              channelName: String(x.channelName || ''),
              category: String(x.category || ''),
              watchedAt:
                x.watchedAt && typeof x.watchedAt.toDate === 'function'
                  ? x.watchedAt.toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
        );
      },
      (err) => logFirestoreError(err, OperationType.LIST, histPath)
    );

    const notifPath = `users/${uid}/notifications`;
    const unsubNotif = onSnapshot(
      query(
        collection(db, notifPath),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        const mapped: UserNotification[] = [];
        const seenDailyDates = new Set<string>();
        const seenIds = new Set<string>();
        let seenDirty = false;

        for (const d of snap.docs) {
          const x = d.data();
          const item: UserNotification = {
            id: d.id,
            ownerId: uid,
            title: String(x.title || ''),
            body: String(x.body || ''),
            type: (x.type as UserNotification['type']) || 'system',
            channelSlug: typeof x.channelSlug === 'string' ? x.channelSlug : undefined,
            actionUrl: typeof x.actionUrl === 'string' ? x.actionUrl : undefined,
            eventId: typeof x.eventId === 'string' ? x.eventId : undefined,
            reportDate: typeof x.reportDate === 'string' ? x.reportDate : undefined,
            reportData: typeof x.reportData === 'string' ? x.reportData : undefined,
            isRead: Boolean(x.isRead),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
          if (seenIds.has(item.id)) continue;
          // Guarantee at most ONE non-manual daily report per date in the inbox
          if (
            item.type === 'daily_report' &&
            item.reportDate &&
            item.id === `daily_${item.reportDate}`
          ) {
            if (seenDailyDates.has(item.reportDate)) continue;
            seenDailyDates.add(item.reportDate);
            saveLastDailyReportDate(item.reportDate);
          }
          seenIds.add(item.id);
          mapped.push(item);

          if (!seenNotifIdsRef.current.has(item.id)) {
            seenNotifIdsRef.current.add(item.id);
            seenDirty = true;
          }
        }
        if (seenDirty) {
          persistSeenNotifIds(seenNotifIdsRef.current);
        }
        setNotifications(mapped);
      },
      (err) => logFirestoreError(err, OperationType.LIST, notifPath)
    );

    const unsubBroadcast = onSnapshot(
      query(
        collection(db, 'broadcasts'),
        where('createdAt', '>', new Date(Date.now() - 24 * 60 * 60 * 1000)),
        orderBy('createdAt', 'desc'),
        limit(5)
      ),
      (snap) => {
        snap.docChanges().forEach((chg) => {
          if (chg.type === 'added') {
            const d = chg.doc.data();
            const notifId = `bc_${chg.doc.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
            if (!seenNotifIdsRef.current.has(notifId)) {
              seenNotifIdsRef.current.add(notifId);
              persistSeenNotifIds(seenNotifIdsRef.current);
              const title = String(d.title || 'RESPECT ZONE').slice(0, 120);
              const body = String(d.body || '').slice(0, 400);
              if (settings.notifAdminBroadcasts !== false && body) {
                const ref = doc(db, 'users', uid, 'notifications', notifId);
                getDoc(ref)
                  .then((existingSnap) => {
                    if (existingSnap.exists()) return;
                    showToast(title, body);
                    return setDoc(ref, {
                      id: notifId,
                      ownerId: uid,
                      title,
                      body,
                      type: 'broadcast',
                      isRead: false,
                      createdAt: serverTimestamp(),
                    });
                  })
                  .catch(() => {});
              }
            }
          }
        });
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'broadcasts')
    );

    return () => {
      unsubProfile();
      unsubFav();
      unsubHist();
      unsubNotif();
      unsubBroadcast();
    };
  }, [authReady, user, settings.notifAdminBroadcasts, showToast]);

  const appendAppNotification = useCallback(
    async (
      entry: {
        id: string;
        title: string;
        body: string;
        type: UserNotification['type'];
        channelSlug?: string;
        reportDate?: string;
        reportData?: string;
        createdAt?: string;
      },
      options?: { showInAppToast?: boolean; browserPushUrl?: string; browserPushTag?: string; forceLocalOsAlert?: boolean }
    ) => {
      const cleanId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      if (!cleanId) return;
      if (seenNotifIdsRef.current.has(cleanId)) return;

      // Strict per-date deduplication for automatic daily reports
      const isAutoDaily =
        entry.type === 'daily_report' &&
        Boolean(entry.reportDate) &&
        cleanId === `daily_${entry.reportDate}`;
      if (isAutoDaily && entry.reportDate) {
        if (
          readLastDailyReportDate() >= entry.reportDate ||
          notificationsRef.current.some(
            (n) => n.type === 'daily_report' && n.reportDate === entry.reportDate && n.id === cleanId
          )
        ) {
          seenNotifIdsRef.current.add(cleanId);
          persistSeenNotifIds(seenNotifIdsRef.current);
          return;
        }
      }

      // Per-channel 20-minute cooldown guard against rapid flap duplicates
      if (entry.type === 'live' && entry.channelSlug) {
        const slugKey = entry.channelSlug.toLowerCase();
        const lastAlertAt = liveNotifCooldownRef.current.get(slugKey) || 0;
        if (Date.now() - lastAlertAt < 20 * 60_000) {
          seenNotifIdsRef.current.add(cleanId);
          persistSeenNotifIds(seenNotifIdsRef.current);
          return;
        }
        liveNotifCooldownRef.current.set(slugKey, Date.now());
      }

      seenNotifIdsRef.current.add(cleanId);
      persistSeenNotifIds(seenNotifIdsRef.current);
      if (isAutoDaily && entry.reportDate) {
        saveLastDailyReportDate(entry.reportDate);
      }

      const safeTitle = (entry.title || 'RESPECT ZONE').slice(0, 120);
      const safeBody = (entry.body || safeTitle).slice(0, 400);
      const createdAtIso = entry.createdAt || new Date().toISOString();

      let shouldSurface = true;
      if (user) {
        const ref = doc(db, 'users', user.uid, 'notifications', cleanId);
        try {
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            // Already delivered/stored on another device — NEVER duplicate toast or OS alert
            shouldSurface = false;
          } else {
            await setDoc(ref, {
              id: cleanId,
              ownerId: user.uid,
              title: safeTitle,
              body: safeBody,
              type: entry.type,
              ...(entry.channelSlug ? { channelSlug: entry.channelSlug.slice(0, 64) } : {}),
              ...(entry.reportDate ? { reportDate: entry.reportDate.slice(0, 24) } : {}),
              ...(entry.reportData ? { reportData: entry.reportData.slice(0, 1400) } : {}),
              isRead: false,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // non-fatal firestore write error
        }
      } else {
        const newItem: UserNotification = {
          id: cleanId,
          title: safeTitle,
          body: safeBody,
          type: entry.type,
          channelSlug: entry.channelSlug,
          reportDate: entry.reportDate,
          reportData: entry.reportData,
          isRead: false,
          createdAt: createdAtIso,
        };
        setNotifications((prev) => {
          const filtered = prev.filter((item) => {
            if (item.id === cleanId) return false;
            if (isAutoDaily && entry.reportDate && item.type === 'daily_report' && item.reportDate === entry.reportDate && item.id === cleanId) {
              return false;
            }
            return true;
          });
          const next = [newItem, ...filtered].slice(0, 60);
          writeGuestNotifications(next);
          return next;
        });
      }

      if (!shouldSurface) return;

      if (options?.showInAppToast !== false) {
        showToast(safeTitle, safeBody);
      }
      // Only suppress local OS fallback when the server explicitly confirmed BOTH active registration AND persistent VAPID keys!
      if (
        options?.browserPushTag &&
        (options.forceLocalOsAlert || !serverConfirmedPushRef.current)
      ) {
        void showBrowserNotification(safeTitle, safeBody, {
          tag: options.browserPushTag,
          url: options.browserPushUrl,
        });
      }
    },
    [user, showToast]
  );

  // إشعار شامل لجميع الستريمرز بنفس مفتاح الجلسة الخاص بالخادم لمنع أي تكرار
  useEffect(() => {
    if (!streams.length || loadingStreams) return;
    if (siteConfig.enableNotifications === false) return;

    const nowMs = Date.now();
    let anyLiveDetected = false;

    streams.forEach((s) => {
      const slug = s.slug.toLowerCase();
      if (!s.isLive) {
        knownLiveRef.current.delete(slug);
        return;
      }

      anyLiveDetected = true;
      if (!liveBaselineSetRef.current) {
        knownLiveRef.current.add(slug);
        return;
      }

      if (!knownLiveRef.current.has(slug)) {
        knownLiveRef.current.add(slug);
        if (isChannelAllowedByNotifPrefs(slug, settings)) {
          const sessionKey = computeClientLiveSessionKey(s.startedAt, nowMs);
          const title = isAr ? `${s.displayName} بدأ البث المباشر!` : `${s.displayName} is LIVE now!`;
          const body = (s.title || s.category || 'RESPECT ZONE').slice(0, 300);
          void appendAppNotification(
            {
              id: `live_${slug}_${sessionKey}`,
              title,
              body,
              type: 'live',
              channelSlug: s.slug,
            },
            {
              showInAppToast: true,
              browserPushTag: `rf-live-${slug}-${sessionKey}`,
              browserPushUrl: `/${encodeURIComponent(s.slug.toLowerCase())}`,
            }
          );
        }
      }
    });

    if (!liveBaselineSetRef.current && (!hydratingBatches || anyLiveDetected)) {
      liveBaselineSetRef.current = true;
    }
  }, [streams, loadingStreams, hydratingBatches, settings, siteConfig.enableNotifications, isAr, appendAppNotification]);

  // سحب موجز الخادم للبثوث التي بدأت للتو + الإعلانات الجماعية (للزوار) + التقرير اليومي كل 24 ساعة
  const pullServerNotificationFeed = useCallback(
    async (surfaceRecentLive = false) => {
      if (siteConfig.enableNotifications === false) return;
      try {
        const res = await fetch('/api/notifications/live-feed', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          liveEvents?: Array<LiveTransitionEvent & { sessionKey?: string }>;
          recentBroadcasts?: Array<{ id: string; title: string; body: string; createdAt: string }>;
          latestDailyReport?: DailyReportData | null;
        };
        if (!data.ok) return;

        const nowMs = Date.now();

        // 1. البثوث التي انتقلت مؤخراً إلى مباشر على الخادم (بنفس ID الخادم بالضبط)
        if (Array.isArray(data.liveEvents)) {
          const freshEvents = data.liveEvents
            .filter((ev) => nowMs - new Date(ev.detectedAt).getTime() <= 20 * 60_000)
            .slice(0, surfaceRecentLive ? 3 : 6);
          for (const ev of freshEvents) {
            if (!isChannelAllowedByNotifPrefs(ev.slug, settings)) continue;
            const slugLower = ev.slug.toLowerCase();
            const sessionKey = ev.sessionKey || computeClientLiveSessionKey(ev.detectedAt, nowMs);
            const evId = ev.id && ev.id.startsWith('live_') ? ev.id : `live_${slugLower}_${sessionKey}`;
            const title = isAr ? `${ev.displayName} بدأ البث المباشر!` : `${ev.displayName} is LIVE now!`;
            const body = (ev.title || ev.category || 'RESPECT ZONE').slice(0, 300);
            const veryRecent = nowMs - new Date(ev.detectedAt).getTime() <= 5 * 60_000;
            await appendAppNotification(
              {
                id: evId,
                title,
                body,
                type: 'live',
                channelSlug: ev.slug,
                createdAt: ev.detectedAt,
              },
              {
                showInAppToast: veryRecent || surfaceRecentLive,
                browserPushTag: veryRecent ? `rf-live-${slugLower}-${sessionKey}` : undefined,
                browserPushUrl: `/${encodeURIComponent(slugLower)}`,
              }
            );
          }
        }

        // 2. الإعلانات الجماعية للزوار (المسجلون يتلقونها مباشرة عبر Firestore أيضاً)
        if (!user && settings.notifAdminBroadcasts !== false && Array.isArray(data.recentBroadcasts)) {
          for (const bc of data.recentBroadcasts.slice(0, 5)) {
            await appendAppNotification(
              {
                id: bc.id.startsWith('bc_') ? bc.id : `bc_${bc.id}`,
                title: bc.title,
                body: bc.body,
                type: 'broadcast',
                createdAt: bc.createdAt,
              },
              { showInAppToast: true }
            );
          }
        }

        // 3. التقرير اليومي المصوّر لآخر 24 ساعة — مرة واحدة فقط لكل يوم
        const rep = data.latestDailyReport;
        if (rep && settings.notifDailyReport !== false && rep.samplesCount >= 1) {
          const isManual = Boolean(rep.manualNonce);
          const reportNotifId = `daily_${rep.date}${isManual ? `_${rep.manualNonce}` : ''}`;
          const alreadyHandledDaily =
            !isManual &&
            (readLastDailyReportDate() >= rep.date ||
              seenNotifIdsRef.current.has(reportNotifId) ||
              notificationsRef.current.some(
                (n) => n.type === 'daily_report' && n.reportDate === rep.date
              ));
          if (!alreadyHandledDaily) {
            const topName = rep.topStreamers[0]?.displayName || 'Respect';
            const title = isAr
              ? `التقرير اليومي لـ RESPECT ZONE (${rep.date})`
              : `RESPECT ZONE 24h Report (${rep.date})`;
            const body = isAr
              ? `ذروة المشاهدين: ${rep.peakViewers.toLocaleString()} · ساعات البث: ${rep.totalLiveHours}h · المتصدر: ${topName}`
              : `Peak: ${rep.peakViewers.toLocaleString()} · Live: ${rep.totalLiveHours}h · #1 ${topName}`;
            await appendAppNotification(
              {
                id: reportNotifId,
                title,
                body,
                type: 'daily_report',
                reportDate: rep.date,
                reportData: serializeDailyReportData(rep),
                createdAt: rep.generatedAt,
              },
              {
                showInAppToast: true,
                browserPushTag: isManual ? `rf-daily-${rep.date}-${rep.manualNonce}` : `rf-daily-${rep.date}`,
                browserPushUrl: '/?view=notifications',
              }
            );
          }
        }
      } catch {
        // غير معطل للتطبيق عند ضعف الشبكة
      }
    },
    [siteConfig.enableNotifications, settings, isAr, user, appendAppNotification]
  );

  // Sync existing Web Push subscription status & bind verified account identity on login/pref changes
  useEffect(() => {
    let mounted = true;
    const syncPushState = async () => {
      try {
        const status = await syncDevicePushPreferences({
          mode: settings.pushNotifications ? settings.notifMode || 'all' : 'off',
          selectedSlugs: settings.notifSelectedSlugs || [],
          adminBroadcasts: settings.notifAdminBroadcasts !== false,
          dailyReport24h: settings.notifDailyReport !== false,
          notifPosts: settings.notifPosts !== false,
          notifMentions: settings.notifMentions !== false,
          notifReplies: settings.notifReplies !== false,
          notifDms: settings.notifDms !== false,
          notifAdminAlerts: settings.notifAdminAlerts !== false,
          lang: settings.language,
        });
        if (mounted) {
          pushSubActiveRef.current = status.registered;
          serverConfirmedPushRef.current = status.serverConfirmed && status.persistentVapid;
        }
      } catch {
        if (mounted) {
          pushSubActiveRef.current = false;
          serverConfirmedPushRef.current = false;
        }
      }
    };
    void syncPushState();

    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; id?: string; url?: string } | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'RZ_PUSH_RECEIVED' && msg.id) {
        seenNotifIdsRef.current.add(msg.id);
        persistSeenNotifIds(seenNotifIdsRef.current);
      } else if (msg.type === 'RZ_NAVIGATE' && typeof msg.url === 'string' && msg.url.startsWith('/')) {
        window.location.assign(msg.url);
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      mounted = false;
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [
    user?.uid,
    settings.pushNotifications,
    settings.notifMode,
    settings.notifSelectedSlugs,
    settings.notifAdminBroadcasts,
    settings.notifDailyReport,
    settings.notifPosts,
    settings.notifMentions,
    settings.notifReplies,
    settings.notifDms,
    settings.notifAdminAlerts,
    settings.language,
  ]);

  useEffect(() => {
    void pullServerNotificationFeed(false);
    const timer = window.setInterval(() => {
      void pullServerNotificationFeed(false);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [pullServerNotificationFeed]);

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    const prevPushActive = settings.pushNotifications && settings.notifMode !== 'off';
    const next = { ...settings, ...patch };
    const nextPushActive = next.pushNotifications && next.notifMode !== 'off';
    setSettings(next);
    playUISound('settings', next.soundEnabled && siteConfig.scriptSoundFx !== false, next.soundVolume);

    void syncDevicePushPreferences({
      mode: next.pushNotifications ? next.notifMode || 'all' : 'off',
      selectedSlugs: next.notifSelectedSlugs || [],
      adminBroadcasts: next.notifAdminBroadcasts !== false,
      dailyReport24h: next.notifDailyReport !== false,
      notifPosts: next.notifPosts !== false,
      notifMentions: next.notifMentions !== false,
      notifReplies: next.notifReplies !== false,
      notifDms: next.notifDms !== false,
      notifAdminAlerts: next.notifAdminAlerts !== false,
      lang: next.language,
    });

    if (!prevPushActive && nextPushActive) {
      void pullServerNotificationFeed(true);
    }

    if (user) {
      const path = `users/${user.uid}/settings/preferences`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'settings', 'preferences'), {
          ownerId: user.uid,
          language: next.language,
          theme: next.theme,
          fontSize: next.fontSize,
          soundEnabled: next.soundEnabled,
          soundVolume: next.soundVolume,
          defaultQuality: next.defaultQuality,
          smartContinuity: next.smartContinuity,
          pushNotifications: next.pushNotifications,
          notifMode: next.notifMode || 'all',
          notifSelectedSlugs: (next.notifSelectedSlugs || []).filter(Boolean).slice(0, 200),
          notifAdminBroadcasts: next.notifAdminBroadcasts !== false,
          notifDailyReport: next.notifDailyReport !== false,
          notifPosts: next.notifPosts !== false,
          notifMentions: next.notifMentions !== false,
          notifReplies: next.notifReplies !== false,
          notifDms: next.notifDms !== false,
          notifAdminAlerts: next.notifAdminAlerts !== false,
          translationEnabled: Boolean(next.translationEnabled),
          captionsEnabled: Boolean(next.captionsEnabled),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, path);
      }
    }
  };

  const handleTrackWatchMinute = useCallback(async () => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        watchMinutes: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // تجاهل
    }
  }, [user]);

  const liveStreams = useMemo(() => streams.filter((s) => s.isLive), [streams]);

  const handleCaptureSnapshot = useCallback(async () => {
    if (!user || !user.emailVerified || liveStreams.length === 0) return;
    const now = new Date();
    const hourKey = `${now.toISOString().slice(0, 13)}`;
    const snapId = `snap_${hourKey.replace(/[^a-zA-Z0-9]/g, '_')}`;
    const total = liveStreams.reduce((acc, s) => acc + s.viewersCount, 0);
    const top = [...liveStreams].sort((a, b) => b.viewersCount - a.viewersCount)[0];
    if (!top) return;

    try {
      await setDoc(doc(db, 'stats_snapshots', snapId), {
        id: snapId,
        hourKey,
        totalViewers: total,
        activeChannels: liveStreams.length,
        topChannelSlug: top.slug,
        topChannelViewers: top.viewersCount,
        recordedByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      safeStorageSet('rf_last_snap_hour', hourKey);
      showToast(
        isAr ? 'تم حفظ اللقطة التاريخية' : 'Snapshot Saved',
        `${total.toLocaleString()} ${t.viewers}`
      );
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, `stats_snapshots/${snapId}`);
      showToast(
        isAr ? 'تعذر حفظ اللقطة' : 'Snapshot Failed',
        isAr ? 'تحقق من تفعيل البريد أو الاتصال' : 'Verify your email or connection',
        false
      );
    }
  }, [user, liveStreams, isAr, t.viewers, showToast]);

  useEffect(() => {
    if (siteConfig.scriptAutoSnapshot === false) return;
    if (!user || !user.emailVerified || liveStreams.length === 0) return;
    const hourKey = new Date().toISOString().slice(0, 13);
    if (safeStorageGet('rf_last_snap_hour') !== hourKey) {
      const top = [...liveStreams].sort((a, b) => b.viewersCount - a.viewersCount)[0];
      if (!top) return;
      safeStorageSet('rf_last_snap_hour', hourKey);
      const snapId = `snap_${hourKey.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const total = liveStreams.reduce((acc, s) => acc + s.viewersCount, 0);
      setDoc(doc(db, 'stats_snapshots', snapId), {
        id: snapId,
        hourKey,
        totalViewers: total,
        activeChannels: liveStreams.length,
        topChannelSlug: top.slug,
        topChannelViewers: top.viewersCount,
        recordedByUid: user.uid,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    // مزامنة التراكمي اليومي المضغوط في daily_stats (مرة كل 10 دقائق على الأكثر لتقليل الكتابة)
    const lastDailySync = Number(safeStorageGet('rf_last_daily_stats_sync') || '0');
    if (Date.now() - lastDailySync < 10 * 60_000) return;
    safeStorageSet('rf_last_daily_stats_sync', String(Date.now()));

    fetch('/api/stats/calendar-day', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (res: { ok?: boolean; report?: DailyReportData } | null) => {
        const rep = res?.report;
        if (!rep || !rep.date || !rep.topStreamers[0]?.slug) return;
        const dayRef = doc(db, 'daily_stats', rep.date);
        const existingSnap = await getDoc(dayRef).catch(() => null);
        const ex = existingSnap?.exists() ? existingSnap.data() : null;
        const exSamples = ex ? Number(ex.samplesCount || 0) : 0;
        const repSamples = rep.samplesCount || 1;
        const samplesCount = Math.max(exSamples || 1, repSamples);
        const peakViewers = Math.max(ex ? Number(ex.peakViewers || 0) : 0, rep.peakViewers || 0);
        // Never overwrite a richer historical average with a partial post-restart sample count
        const avgViewers =
          ex && exSamples > repSamples && Number(ex.avgViewers || 0) > 0
            ? Number(ex.avgViewers)
            : rep.avgViewers || (ex ? Number(ex.avgViewers || 0) : 0);
        const activeChannelsMax = Math.max(
          ex ? Number(ex.activeChannelsMax || 0) : 0,
          rep.activeChannelsPeak || 0
        );
        const totalLiveMinutes = Math.max(
          ex ? Number(ex.totalLiveMinutes || 0) : 0,
          Math.round((rep.totalLiveHours || 0) * 60)
        );
        const t1 = rep.topStreamers[0];
        const t2 = rep.topStreamers[1];
        const t3 = rep.topStreamers[2];

        await setDoc(dayRef, {
          dayKey: rep.date,
          avgViewers,
          peakViewers,
          activeChannelsMax,
          samplesCount,
          totalLiveMinutes,
          top1Slug: t1.slug.slice(0, 64),
          top1Name: t1.displayName.slice(0, 80),
          top1Peak: Math.round(t1.peakViewers),
          ...(t2 ? { top2Slug: t2.slug.slice(0, 64), top2Name: t2.displayName.slice(0, 80), top2Peak: Math.round(t2.peakViewers) } : {}),
          ...(t3 ? { top3Slug: t3.slug.slice(0, 64), top3Name: t3.displayName.slice(0, 80), top3Peak: Math.round(t3.peakViewers) } : {}),
          recordedByUid: user.uid,
          createdAt: ex?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      })
      .catch(() => {});
  }, [user, liveStreams, siteConfig.scriptAutoSnapshot]);

  // عنوان التبويب الحي وبيانات SEO من إعدادات الإدارة
  useEffect(() => {
    const baseTitle = siteConfig.seoTitle?.trim() || siteConfig.siteName || 'RESPECT ZONE';
    if (siteConfig.scriptLiveDocTitle !== false) {
      if (view === 'player' && activeChannel) {
        document.title = `${activeChannel.isLive ? '● LIVE · ' : ''}${activeChannel.displayName} — ${baseTitle}`;
      } else if (liveStreams.length > 0) {
        document.title = `(${liveStreams.length} LIVE) ${baseTitle}`;
      } else {
        document.title = baseTitle;
      }
    } else {
      document.title = baseTitle;
    }

    const desc = siteConfig.seoDescription?.trim();
    if (desc) {
      const descMeta = document.querySelector('meta[name="description"]');
      if (descMeta) descMeta.setAttribute('content', desc);
    }
    const metaColor = siteConfig.themeMetaColor?.trim() || siteConfig.accentColor || '#0D0D0F';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', metaColor);
  }, [
    siteConfig.seoTitle,
    siteConfig.siteName,
    siteConfig.seoDescription,
    siteConfig.themeMetaColor,
    siteConfig.accentColor,
    siteConfig.scriptLiveDocTitle,
    view,
    activeChannel,
    liveStreams.length,
  ]);

  const recordWatchHistory = useCallback(
    async (ch: KickStreamItem) => {
      if (!user) return;
      const entryId = `h_${Date.now()}_${ch.slug.slice(0, 16)}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'history', entryId), {
          id: entryId,
          ownerId: user.uid,
          channelSlug: ch.slug,
          channelName: ch.displayName.slice(0, 80),
          category: ch.category.slice(0, 80),
          watchedAt: serverTimestamp(),
        });
      } catch {
        // تجاهل
      }
    },
    [user]
  );

  const maxSlots = Math.min(4, Math.max(2, Number(siteConfig.maxMultiViewSlots || 4)));

  const handleWatchChannel = useCallback(
    (ch: KickStreamItem) => {
      mediaUnlocker.markUnlocked();
      userNavigatedRef.current = true;
      setMiniPlayerEligible(true);
      setMiniPlayerDismissed(false);
      setIncomingReplay(null);
      setActiveReplayId(null);
      setActiveChannel(ch);
      setMultiChannels((prev) => {
        if (prev.some((p) => p.slug === ch.slug)) return prev;
        return [ch, ...prev].slice(0, maxSlots);
      });
      setView('player');
      recordWatchHistory(ch);
    },
    [recordWatchHistory, maxSlots]
  );

  const handleWatchReplay = useCallback(
    (ch: KickStreamItem, replay: KickReplayItem) => {
      mediaUnlocker.markUnlocked();
      userNavigatedRef.current = true;
      setProfileModalChannel(null);
      setMiniPlayerEligible(true);
      setMiniPlayerDismissed(false);
      setActiveChannel(ch);
      setActiveReplayId(replay.id);
      setMultiChannels((prev) => {
        if (prev.some((p) => p.slug === ch.slug)) return prev;
        return [ch, ...prev].slice(0, maxSlots);
      });
      setIncomingReplay({
        channelSlug: ch.slug,
        replay,
        nonce: Date.now(),
      });
      setView('player');
      recordWatchHistory(ch);
    },
    [recordWatchHistory, maxSlots]
  );

  const handlePlayerReplayChange = useCallback((replay: KickReplayItem | null) => {
    setActiveReplayId(replay?.id ?? null);
  }, []);

  // معالجة الروابط المباشرة عند فتح المنصة (?channel=slug&replay=id أو ?view=...)
  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    deepLinkHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const queryChannel = (params.get('channel') || '').trim().replace(/^@/, '').toLowerCase();
    const rawPathSeg = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
    const shortPathChannel =
      !queryChannel &&
      rawPathSeg &&
      !rawPathSeg.includes('/') &&
      !rawPathSeg.includes('.') &&
      /^[a-zA-Z0-9_-]{2,40}$/.test(rawPathSeg) &&
      !RESERVED_SHORT_PATHS.has(rawPathSeg.toLowerCase())
        ? rawPathSeg.toLowerCase()
        : '';
    const paramChannel = queryChannel || shortPathChannel;
    const paramReplay = (params.get('replay') || '').trim();
    const paramView = (params.get('view') || '').trim() as AppView;

    if (paramChannel) {
      userNavigatedRef.current = true;
      const localFound = streamsRef.current.find((s) => s.slug.toLowerCase() === paramChannel);
      if (localFound) {
        setActiveChannel(localFound);
        setView('player');
      }

      (async () => {
        try {
          let resolvedChannel = localFound || null;
          try {
            const { channel: fetched } = await fetchKickChannel(paramChannel);
            resolvedChannel = localFound ? { ...localFound, ...fetched } : fetched;
          } catch {
            // الاحتفاظ بالنسخة المحلية إن وجدت
          }

          if (!resolvedChannel) {
            deepLinkReadyRef.current = true;
            return;
          }

          if (paramReplay) {
            let matched: KickReplayItem | undefined;
            const viewRes = await fetchKickReplays(resolvedChannel.slug, 'view').catch(() => ({
              ok: false,
              vods: [],
              clips: [],
            }));
            matched = [...viewRes.vods, ...viewRes.clips].find((r) => r.id === paramReplay);
            if (!matched) {
              const dateRes = await fetchKickReplays(resolvedChannel.slug, 'date').catch(() => ({
                ok: false,
                vods: [],
                clips: [],
              }));
              matched = [...dateRes.vods, ...dateRes.clips].find((r) => r.id === paramReplay);
            }
            if (matched) {
              handleWatchReplay(resolvedChannel, matched);
              deepLinkReadyRef.current = true;
              return;
            }
          }

          handleWatchChannel(resolvedChannel);
        } finally {
          deepLinkReadyRef.current = true;
        }
      })();
      return;
    }

    const allowedViews: AppView[] = [
      'home',
      'player',
      'favorites',
      'stats',
      'notifications',
      'profile',
      'settings',
      'about',
    ];
    if (paramView && allowedViews.includes(paramView)) {
      userNavigatedRef.current = true;
      setView(paramView);
    }
    deepLinkReadyRef.current = true;
  }, [handleWatchChannel, handleWatchReplay]);

  // مزامنة الرابط القصير في شريط العنوان لتسهيل الحفظ والمشاركة (#98)
  useEffect(() => {
    if (!deepLinkReadyRef.current) return;
    const url = new URL(window.location.href);
    let nextPath = '/';
    if (view === 'player' && activeChannel) {
      url.searchParams.delete('view');
      url.searchParams.delete('channel');
      nextPath = `/${encodeURIComponent(activeChannel.slug.toLowerCase())}`;
      if (activeReplayId) {
        url.searchParams.set('replay', activeReplayId);
      } else {
        url.searchParams.delete('replay');
      }
    } else {
      url.searchParams.delete('channel');
      url.searchParams.delete('replay');
      if (view === 'home' || view === 'admin') {
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('view', view);
      }
    }
    const nextUrl = `${nextPath}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [view, activeChannel, activeReplayId]);

  const handleLaunchMultiChannels = useCallback(
    (channels: KickStreamItem[]) => {
      if (channels.length === 0) return;
      mediaUnlocker.markUnlocked();
      userNavigatedRef.current = true;
      const sliced = channels.slice(0, maxSlots);
      setMiniPlayerEligible(true);
      setMiniPlayerDismissed(false);
      setIncomingReplay(null);
      setActiveReplayId(null);
      setActiveChannel(sliced[0]);
      setMultiChannels(sliced);
      setView('player');
    },
    [maxSlots]
  );

  const handleWatchBySlug = useCallback(
    async (slug: string) => {
      mediaUnlocker.markUnlocked();
      const clean = slug.trim().toLowerCase();
      const found = streams.find((s) => s.slug.toLowerCase() === clean);
      if (found && found.playbackUrl) {
        handleWatchChannel(found);
        return;
      }
      try {
        const { channel } = await fetchKickChannel(clean);
        handleWatchChannel(channel);
      } catch {
        if (found) {
          handleWatchChannel(found);
          return;
        }
        showToast(isAr ? 'تعذر فتح القناة' : 'Unable to open channel', clean);
      }
    },
    [streams, handleWatchChannel, showToast, isAr]
  );

  const handleAddStreamer = useCallback(
    async (ch: KickStreamItem) => {
      if (!user) {
        setAuthModalOpen(true);
        return;
      }
      const safeId =
        ch.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 64) || 'channel';
      const safeUsername = (ch.username || safeId).trim().slice(0, 64) || safeId;
      const safeDisplayName = (ch.displayName || safeUsername).trim().slice(0, 80) || safeUsername;
      const safeCategory = (ch.category || 'Just Chatting').trim().slice(0, 80);
      const safeThumbnail =
        ch.thumbnailUrl && typeof ch.thumbnailUrl === 'string'
          ? ch.thumbnailUrl.trim().slice(0, 500)
          : '';
      const safeSortOrder = Math.min(10000, Math.max(0, favorites.length));
      const path = `users/${user.uid}/favorites/${safeId}`;
      const favRef = doc(db, 'users', user.uid, 'favorites', safeId);

      try {
        if (!userProfile) {
          await ensureUserDoc(user).catch(() => {});
        }
        const existingFav = await getDoc(favRef).catch(() => null);
        if (existingFav && existingFav.exists()) {
          const exData = existingFav.data();
          if (exData.id === safeId && exData.ownerId === user.uid && exData.addedAt) {
            await updateDoc(favRef, {
              displayName: safeDisplayName,
              category: safeCategory,
              ...(safeThumbnail ? { thumbnailUrl: safeThumbnail } : {}),
              sortOrder: typeof exData.sortOrder === 'number' ? exData.sortOrder : safeSortOrder,
              notifyOnLive: typeof exData.notifyOnLive === 'boolean' ? exData.notifyOnLive : true,
              updatedAt: serverTimestamp(),
            });
          } else {
            await deleteDoc(favRef);
            await setDoc(favRef, {
              id: safeId,
              ownerId: user.uid,
              username: safeUsername,
              displayName: safeDisplayName,
              category: safeCategory,
              ...(safeThumbnail ? { thumbnailUrl: safeThumbnail } : {}),
              sortOrder: safeSortOrder,
              notifyOnLive: true,
              addedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          await setDoc(favRef, {
            id: safeId,
            ownerId: user.uid,
            username: safeUsername,
            displayName: safeDisplayName,
            category: safeCategory,
            ...(safeThumbnail ? { thumbnailUrl: safeThumbnail } : {}),
            sortOrder: safeSortOrder,
            notifyOnLive: true,
            addedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        playUISound('add', soundFxActive, settings.soundVolume);
        showToast(
          isAr ? 'تمت إضافة الستريمر' : 'Streamer Added',
          safeDisplayName,
          false
        );
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, path);
        showToast(
          isAr ? 'تعذر حفظ المفضلة' : 'Could Not Save Favorite',
          isAr ? 'يرجى المحاولة مرة أخرى' : 'Please try again',
          false
        );
      }
    },
    [user, userProfile, ensureUserDoc, favorites.length, soundFxActive, settings.soundVolume, isAr, showToast]
  );

  const handleRemoveFavorite = useCallback(
    async (streamerId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/favorites/${streamerId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'favorites', streamerId));
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, path);
        showToast(
          isAr ? 'تعذر الحذف' : 'Could Not Remove',
          isAr ? 'يرجى المحاولة مرة أخرى' : 'Please try again',
          false
        );
      }
    },
    [user, isAr, showToast]
  );

  const handleToggleFavorite = useCallback(
    async (ch: KickStreamItem) => {
      if (!user) {
        setAuthModalOpen(true);
        return;
      }
      const safeId =
        ch.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 64) || 'channel';
      const existing = favorites.find((f) => f.id.toLowerCase() === safeId);
      if (existing) {
        await handleRemoveFavorite(existing.id);
      } else {
        await handleAddStreamer(ch);
      }
    },
    [user, favorites, handleRemoveFavorite, handleAddStreamer]
  );

  const handleToggleNotify = async (fav: FavoriteStreamer) => {
    if (!user) return;
    const path = `users/${user.uid}/favorites/${fav.id}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'favorites', fav.id), {
        notifyOnLive: !fav.notifyOnLive,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      showToast(isAr ? 'تعذر تحديث التنبيه' : 'Update Failed', fav.displayName, false);
    }
  };

  const handleReorderFavorites = async (nextOrder: FavoriteStreamer[]) => {
    setFavorites(nextOrder);
    if (!user) return;
    const batch = writeBatch(db);
    nextOrder.forEach((item, index) => {
      batch.update(doc(db, 'users', user.uid, 'favorites', item.id), {
        sortOrder: index,
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/favorites`);
      showToast(isAr ? 'تعذر حفظ الترتيب' : 'Reorder Failed', '', false);
    }
  };

  const handleMarkNotifRead = async (id: string) => {
    if (!user) {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        writeGuestNotifications(next);
        return next;
      });
      return;
    }
    try {
      await updateDoc(doc(db, 'users', user.uid, 'notifications', id), { isRead: true });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/notifications/${id}`);
    }
  };

  const handleMarkAllNotifsRead = async () => {
    if (!user) {
      setNotifications((prev) => {
        const next = prev.map((n) => ({ ...n, isRead: true }));
        writeGuestNotifications(next);
        return next;
      });
      return;
    }
    const batch = writeBatch(db);
    notifications
      .filter((n) => !n.isRead)
      .forEach((n) => {
        batch.update(doc(db, 'users', user.uid, 'notifications', n.id), { isRead: true });
      });
    try {
      await batch.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/notifications`);
    }
  };

  const handleDeleteNotif = async (id: string) => {
    if (!user) {
      setNotifications((prev) => {
        const next = prev.filter((n) => n.id !== id);
        writeGuestNotifications(next);
        return next;
      });
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'notifications', id));
    } catch (err) {
      logFirestoreError(err, OperationType.DELETE, `users/${user.uid}/notifications/${id}`);
    }
  };

  const handleRequestBrowserPush = async (): Promise<boolean> => {
    const result = await subscribeDeviceToWebPush({
      mode: settings.notifMode === 'off' ? 'all' : settings.notifMode || 'all',
      selectedSlugs: settings.notifSelectedSlugs || [],
      adminBroadcasts: settings.notifAdminBroadcasts !== false,
      dailyReport24h: settings.notifDailyReport !== false,
      notifPosts: settings.notifPosts !== false,
      notifMentions: settings.notifMentions !== false,
      notifReplies: settings.notifReplies !== false,
      notifDms: settings.notifDms !== false,
      notifAdminAlerts: settings.notifAdminAlerts !== false,
      lang: settings.language,
    });

    if (result.ok) {
      pushSubActiveRef.current = result.reason !== 'browser-notification-only';
      serverConfirmedPushRef.current = Boolean(result.serverConfirmed && result.persistentVapid);
      if (!settings.pushNotifications || settings.notifMode === 'off') {
        await handleUpdateSettings({
          pushNotifications: true,
          notifMode: settings.notifMode === 'off' ? 'all' : settings.notifMode || 'all',
        });
      }
      void pullServerNotificationFeed(true);
      showToast(
        isAr ? 'تم تفعيل إشعارات الخلفية' : 'Background Push Enabled',
        result.reason === 'browser-notification-only'
          ? isAr
            ? 'تم تفعيل تنبيهات المتصفح والتنبيهات الفورية داخل التطبيق.'
            : 'Browser & in-app notifications enabled.'
          : result.persistentVapid || !isAdmin
            ? isAr
              ? 'تم ربط هاتفك بنجاح — ستصلك التنبيهات حتى عند إغلاق التطبيق.'
              : 'Your phone is linked — alerts arrive even when closed.'
            : isAr
              ? 'تم تفعيل التنبيهات (راجع لوحة الإدارة قسم الإشعارات لحالة الخادم).'
              : 'Alerts enabled (check Admin Notifications for server readiness).'
      );
      return true;
    }

    const msg =
      result.permission === 'denied'
        ? isAr
          ? 'المتصفح حجب الإشعارات — اتبع خطوات فتح الصلاحية في صفحة الإشعارات.'
          : 'Browser notifications blocked — follow the unblock steps in Notifications.'
        : isAr
          ? 'استخدم التنبيهات الفورية داخل التطبيق أو ثبّت التطبيق على الشاشة الرئيسية للجوال.'
          : 'In-app alerts are active; install to Home Screen on iOS Safari for background push.';
    showToast(isAr ? 'تنبيه الإشعارات' : 'Notification Notice', msg, false);
    return false;
  };

  const handleTestWebPush = async () => {
    const res = await sendSelfTestPush(settings.language);
    if (res.ok) {
      showToast(
        isAr ? 'تم إرسال إشعار تجريبي للخلفية' : 'Test Background Push Sent',
        isAr ? 'تحقق من شريط الإشعارات في جهازك.' : 'Check your device notification tray.'
      );
    } else {
      await showBrowserNotification(
        isAr ? 'تجربة إشعارات RESPECT ZONE' : 'RESPECT ZONE Notification Test',
        isAr ? 'نظام التنبيهات الفورية يعمل بنجاح.' : 'Live notification system is active.',
        { tag: 'rf-test-local', url: '/?view=notifications' }
      );
      showToast(
        isAr ? 'تم إرسال إشعار تجريبي داخل المنصة' : 'In-App Test Notification Sent',
        isAr ? 'نظام التنبيهات شغال بنجاح.' : 'Alert system verified.'
      );
    }
  };

  const handleDisableWebPush = async () => {
    await unsubscribeDeviceFromWebPush();
    pushSubActiveRef.current = false;
    serverConfirmedPushRef.current = false;
    await handleUpdateSettings({ pushNotifications: false });
  };

  const openView = useCallback(
    (next: AppView) => {
      userNavigatedRef.current = true;
      if (next === 'settings') {
        playUISound('settings', soundFxActive, settings.soundVolume);
      }
      if (next === 'player') {
        setMiniPlayerEligible(true);
      }
      setMobileMenuOpen(false);
      setView(next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [soundFxActive, settings.soundVolume]
  );

  const handleOpenManualAdd = useCallback(() => setAddModalOpen(true), []);
  const handleRequireSignIn = useCallback(() => setAuthModalOpen(true), []);
  const handleAddToMulti = useCallback(
    (ch: KickStreamItem) => {
      setMultiChannels((prev) => {
        if (prev.some((p) => p.slug === ch.slug)) return prev;
        if (prev.length >= maxSlots) {
          showToast(
            isAr ? `الحد الأقصى ${maxSlots} قنوات` : `Max ${maxSlots} Channels`,
            isAr
              ? 'أزل إحدى القنوات من المشاهدة المتعددة أولاً.'
              : 'Remove one stream from Multi-View first.',
            false
          );
          return prev;
        }
        showToast(
          isAr ? 'أُضيف للمشاهدة المتعددة' : 'Added to Multi-View',
          ch.displayName,
          false
        );
        return [...prev, ch];
      });
    },
    [isAr, showToast, maxSlots]
  );

  const handleRemoveFromMulti = useCallback((slug: string) => {
    setMultiChannels((prev) => prev.filter((p) => p.slug !== slug));
  }, []);

  const handleAdminAddStreamerToRoster = useCallback(
    async (ch: KickStreamItem) => {
      if (!user || !isAdmin) return;
      const cleanSlug =
        ch.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 64) || 'channel';
      try {
        await setDoc(doc(db, 'respect_streamers', cleanSlug), {
          slug: cleanSlug,
          displayName: (ch.displayName || cleanSlug).slice(0, 80),
          characterName: (ch.characterName || 'Respect RP').slice(0, 120),
          category: (ch.category || 'Respect RP').slice(0, 80),
          ...(ch.avatarUrl || ch.thumbnailUrl
            ? { avatarUrl: (ch.avatarUrl || ch.thumbnailUrl).slice(0, 500) }
            : {}),
          priority: 100 + adminRosterEntries.length,
          addedByAdmin: true,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(
          isAr ? 'تمت الإضافة لقائمة ريسبكت' : 'Added to Respect Roster',
          ch.displayName
        );
      } catch (err) {
        const info = logFirestoreError(err, OperationType.CREATE, `respect_streamers/${cleanSlug}`);
        showToast(
          isAr ? 'تعذر إضافة الستريمر للقائمة' : 'Roster Add Failed',
          info.error
        );
      }
    },
    [user, isAdmin, adminRosterEntries.length, isAr, showToast]
  );

  const handleLaunchMultiRoom = useCallback(() => {
    const candidates = liveStreams.length > 0 ? liveStreams : streams;
    if (candidates.length > 0) {
      handleLaunchMultiChannels(candidates.slice(0, maxSlots));
    } else {
      setMiniPlayerEligible(true);
      setMiniPlayerDismissed(false);
      setView('player');
    }
  }, [liveStreams, streams, maxSlots, handleLaunchMultiChannels]);

  const favoriteSlugs = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const totalLiveViewers = useMemo(
    () => liveStreams.reduce((acc, s) => acc + s.viewersCount, 0),
    [liveStreams]
  );

  const railNavItems: { id: AppView; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: t.navHome, icon: <HomeIcon className="w-4 h-4" /> },
    { id: 'player', label: t.navPlayer, icon: <PlayIcon className="w-4 h-4" /> },
    { id: 'community', label: t.navCommunity, icon: <CommunityIcon className="w-4 h-4" /> },
    ...(siteConfig.enableFavorites !== false
      ? [{ id: 'favorites' as AppView, label: t.navFavorites, icon: <HeartIcon className="w-4 h-4" /> }]
      : []),
    ...(siteConfig.enableStats
      ? [{ id: 'stats' as AppView, label: t.navStats, icon: <StatsIcon className="w-4 h-4" /> }]
      : []),
    ...(siteConfig.enableNotifications !== false
      ? [
          {
            id: 'notifications' as AppView,
            label: t.navNotifications,
            icon: <BellIcon className="w-4 h-4" />,
            badge: unreadCount > 0 ? unreadCount : undefined,
          },
        ]
      : []),
    { id: 'profile', label: t.navProfile, icon: <UserIcon className="w-4 h-4" /> },
    { id: 'settings', label: t.navSettings, icon: <SettingsIcon className="w-4 h-4" /> },
    ...(siteConfig.enableAboutPage !== false
      ? [{ id: 'about' as AppView, label: t.navAbout, icon: <InfoIcon className="w-4 h-4" /> }]
      : []),
  ];

  const mobileTabs: { id: AppView; icon: React.FC<{ className?: string }>; label: string; isCenter?: boolean }[] = [
    { id: 'home', icon: HomeIcon, label: t.navHome },
    { id: 'community', icon: CommunityIcon, label: isAr ? 'المجتمع' : 'Hub' },
    { id: 'player', icon: PlayIcon, label: t.navPlayer, isCenter: true },
    siteConfig.enableStats
      ? { id: 'stats', icon: StatsIcon, label: t.navStats }
      : { id: 'favorites', icon: HeartIcon, label: t.navFavorites },
    { id: 'profile', icon: UserIcon, label: isAr ? 'حسابي' : 'Account' },
  ];

  const cycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'auto'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length];
    handleUpdateSettings({ theme: next });
  };

  const rootStyle = useMemo(
    () =>
      ({
        '--rf-primary': siteConfig.accentColor || '#7A00FF',
        '--rf-secondary': siteConfig.secondaryColor || '#8C00FF',
      }) as React.CSSProperties,
    [siteConfig.accentColor, siteConfig.secondaryColor]
  );

  const showFloatingMiniPlayer =
    Boolean(activeChannel) &&
    miniPlayerEligible &&
    view !== 'player' &&
    siteConfig.enableMiniPlayer !== false &&
    !miniPlayerDismissed &&
    (siteConfig.guestCanWatch !== false || Boolean(user)) &&
    !(siteConfig.maintenanceMode && !isAdmin);

  const pageWallpaperUrl = sanitizeMediaUrl(siteConfig.pageBgUrl);
  const tickerText = (isAr ? siteConfig.tickerTextAr : siteConfig.tickerTextEn) || '';
  const customCommunityLinks = useMemo(
    () =>
      [
        { label: siteConfig.customLink1Label || '', url: sanitizeExternalUrl(siteConfig.customLink1Url) },
        { label: siteConfig.customLink2Label || '', url: sanitizeExternalUrl(siteConfig.customLink2Url) },
        { label: siteConfig.customLink3Label || '', url: sanitizeExternalUrl(siteConfig.customLink3Url) },
      ].filter((item) => item.label.trim() && item.url),
    [
      siteConfig.customLink1Label,
      siteConfig.customLink1Url,
      siteConfig.customLink2Label,
      siteConfig.customLink2Url,
      siteConfig.customLink3Label,
      siteConfig.customLink3Url,
    ]
  );
  const animationsReduced =
    siteConfig.enableAnimations === false || siteConfig.scriptReducedMotionForce === true;

  return (
    <MotionConfig reducedMotion={animationsReduced ? 'always' : 'user'}>
    <div
      style={rootStyle}
      onContextMenu={(e) => {
        if (siteConfig.scriptRightClickGuard && !isAdmin && (e.target as HTMLElement | null)?.closest('img, video')) {
          e.preventDefault();
        }
      }}
      className={`relative min-h-[100dvh] flex transition-colors duration-200 ${
        effectiveTheme === 'dark'
          ? 'rf-royal-bg text-white'
          : 'rf-light-bg text-[#170A2E]'
      }`}
    >
      <div className="hidden lg:block">
        <RespectAmbientLayer disabled={animationsReduced || effectiveTheme === 'light'} />
      </div>

      {/* خلفية الموقع العامة المخصصة من لوحة الإدارة */}
      {pageWallpaperUrl && (
        <div
          aria-hidden="true"
          className={`${siteConfig.pageBgFixed !== false ? 'fixed' : 'absolute'} inset-0 pointer-events-none z-0 overflow-hidden`}
        >
          <img
            src={pageWallpaperUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            style={{
              objectPosition: `${siteConfig.pageBgPosX ?? 50}% ${siteConfig.pageBgPosY ?? 50}%`,
              opacity: (siteConfig.pageBgOpacity ?? 22) / 100,
              filter: siteConfig.pageBgBlur ? `blur(${siteConfig.pageBgBlur}px)` : undefined,
            }}
          />
        </div>
      )}

      {/* الشريط الجانبي الثابت لسطح المكتب (Studio Navigation Rail) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 sticky top-0 h-[100dvh] border-e border-black/[0.06] dark:border-white/[0.06] rf-studio-rail rf-glass z-30">
        <div className="px-4 py-3.5 border-b border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => openView('home')}
            className="flex items-center gap-3 text-start w-full group"
          >
            <BrandLogoBox siteConfig={siteConfig} sizeClass="w-11 h-11" />
            <div className="min-w-0 flex-1">
              {!siteConfig.siteName || siteConfig.siteName.trim().toUpperCase() === 'RESPECT ZONE' ? (
                <RespectStackedWordmark
                  size="sm"
                  subtitle={(isAr ? siteConfig.taglineAr : siteConfig.taglineEn) || (isAr ? 'بثوث ريسبكت' : 'Broadcast')}
                />
              ) : (
                <>
                  <div className="font-display-en text-[15px] font-black tracking-[0.14em] rf-logo-text truncate">
                    {siteConfig.siteName}
                  </div>
                  <div className="text-[11px] font-medium text-[#5A4B78] dark:text-[#A9A3C2] truncate">
                    {(isAr ? siteConfig.taglineAr : siteConfig.taglineEn) || (isAr ? 'بثوث ريسبكت' : 'Broadcast Arena')}
                  </div>
                </>
              )}
            </div>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {railNavItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openView(item.id)}
                className={`relative w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : 'text-[#2E1654] dark:text-[#DDD6F3] hover:bg-purple-500/10'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="rfDesktopRailActive"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl rf-btn-primary shadow-md"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className="relative z-10 px-1.5 py-0.5 rounded-md bg-amber-400 text-purple-950 text-[10px] font-tabular font-extrabold">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => openView('admin')}
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-all whitespace-nowrap mt-2 ${
                view === 'admin'
                  ? 'bg-amber-400 text-purple-950 shadow-md shadow-amber-500/30'
                  : 'bg-amber-500/12 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <ShieldIcon className="w-4 h-4" />
              <span>{t.adminTotalControl}</span>
            </button>
          )}

          {/* انتقال فوري لأبرز البثوث المباشرة */}
          {liveStreams.length > 0 && (
            <div className="pt-4 mt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-1.5">
              <div className="px-2 flex items-center justify-between text-[11px] font-bold text-[#5A4B78] dark:text-[#A9A3C2]">
                <span>{isAr ? 'مباشر الآن' : 'Live Channels'}</span>
                <span className="font-tabular text-[#2EE6A6]">{liveStreams.length}</span>
              </div>
              {liveStreams.slice(0, 4).map((ch) => {
                const isCurrent = view === 'player' && activeChannel?.slug === ch.slug;
                return (
                  <button
                    key={ch.slug}
                    type="button"
                    onClick={() => handleWatchChannel(ch)}
                    className={`w-full px-2.5 py-2 rounded-xl text-start flex items-center justify-between gap-2 transition-colors ${
                      isCurrent
                        ? 'bg-[#7A00FF]/20 border border-[#8C00FF]/40'
                        : 'hover:bg-purple-500/10'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="rs-eq-bars shrink-0" aria-hidden="true">
                        <span className="rs-eq-bar" />
                        <span className="rs-eq-bar" />
                        <span className="rs-eq-bar" />
                      </span>
                      <span className="text-xs font-bold truncate">{ch.displayName}</span>
                    </div>
                    {siteConfig.showViewerCounts !== false && (
                      <span className="text-[11px] font-tabular opacity-75 shrink-0">
                        {ch.viewersCount >= 1000
                          ? `${(ch.viewersCount / 1000).toFixed(1)}K`
                          : ch.viewersCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* صورة حرة أسفل الشريط الجانبي إن وُجدت */}
        <div className="px-3">
          <CustomPlacedImageSlot placement="sidebar_bottom" siteConfig={siteConfig} />
        </div>

        {/* روابط المجتمع المخصصة بالشريط الجانبي */}
        {customCommunityLinks.length > 0 && (
          <div className="px-3 pb-1 flex flex-wrap gap-1.5">
            {customCommunityLinks.map((lnk, idx) => (
              <a
                key={`side_lnk_${idx}`}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-xl rf-surface-soft hover:border-purple-400/50 text-[11px] font-bold truncate transition-colors"
              >
                {lnk.label}
              </a>
            ))}
          </div>
        )}

        {/* ملخص النبض المباشر في أسفل الشريط الجانبي */}
        <div className="p-3.5 m-3 rounded-2xl rf-surface-soft space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold">
              <span className="rs-eq-bars shrink-0" aria-hidden="true">
                <span className="rs-eq-bar" />
                <span className="rs-eq-bar" />
                <span className="rs-eq-bar" />
              </span>
              <span>{isAr ? 'البثوث الحية' : 'Live Now'}</span>
            </span>
            <span className="font-tabular font-extrabold text-[#7A00FF] dark:text-[#2EE6A6]">{liveStreams.length}</span>
          </div>
          {siteConfig.showViewerCounts !== false && (
            <div className="flex items-center justify-between text-[11px] text-[#5A4B78] dark:text-[#A9A3C2]">
              <span>{t.viewers}</span>
              <span className="font-tabular font-bold">{totalLiveViewers.toLocaleString()}</span>
            </div>
          )}
        </div>
      </aside>

      {/* الهيكل الرئيسي (رأس فائق النظافة للهواتف + سطح المكتب) */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {siteConfig.tickerEnabled && tickerText.trim() && (
          <div className="border-b border-white/10 bg-gradient-to-r from-[#140A29] via-[#7A00FF] to-[#140A29] text-white text-xs font-bold py-1.5 overflow-hidden">
            <div className="rf-ticker-track flex items-center gap-12">
              <span className="whitespace-nowrap px-4">{tickerText}</span>
              <span className="whitespace-nowrap px-4" aria-hidden="true">{tickerText}</span>
              <span className="whitespace-nowrap px-4" aria-hidden="true">{tickerText}</span>
              <span className="whitespace-nowrap px-4" aria-hidden="true">{tickerText}</span>
            </div>
          </div>
        )}

        <header className="sticky top-0 z-30 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#F6F3FC]/90 dark:bg-[#0B0B0F]/88 rf-glass">
          <div
            style={{ maxWidth: 'var(--rf-max-width, 1280px)' }}
            className="mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2.5"
          >
            {/* المنطقة 1: الهوية في الموبايل / النبض في سطح المكتب */}
            <div className="flex items-center gap-2.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => openView('home')}
                className="lg:hidden flex items-center gap-2.5 whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <BrandLogoBox siteConfig={siteConfig} sizeClass="w-9 h-9" />
                {!siteConfig.siteName || siteConfig.siteName.trim().toUpperCase() === 'RESPECT ZONE' ? (
                  <RespectStackedWordmark size="xs" />
                ) : (
                  <span className="font-display-en text-sm font-black tracking-[0.14em] rf-logo-text max-w-[165px] truncate">
                    {siteConfig.siteName}
                  </span>
                )}
              </button>

              <div className="hidden lg:flex items-center gap-3">
                <div className="inline-flex items-center p-1 rounded-xl rf-surface-soft border border-black/[0.06] dark:border-white/[0.08] gap-1">
                  <button
                    type="button"
                    onClick={() => openView('home')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      view !== 'community'
                        ? 'rf-btn-primary shadow-sm'
                        : 'text-[#3D226B] dark:text-[#D5C9EB] hover:bg-purple-500/10'
                    }`}
                  >
                    {isAr ? 'البثوث' : 'Streams'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openView('community')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      view === 'community'
                        ? 'rf-btn-primary shadow-sm'
                        : 'text-[#3D226B] dark:text-[#D5C9EB] hover:bg-purple-500/10'
                    }`}
                  >
                    <CommunityIcon className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مجتمع ريسبكت' : 'Community'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs font-bold text-[#2E1654] dark:text-[#DDD0FF]">
                  <span className="rs-eq-bars shrink-0" aria-hidden="true">
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                  </span>
                  <span className="font-tabular">
                    {liveStreams.length} {t.liveBadge}
                  </span>
                  {siteConfig.showViewerCounts !== false && (
                    <span className="hidden xl:inline text-[#4B2E7A] dark:text-[#D5C9EB] font-tabular">
                      · {totalLiveViewers.toLocaleString()} {t.viewers}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* المنطقة 2: البحث الفوري على سطح المكتب (Ctrl+K) */}
            {siteConfig.enableSearch !== false && (
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden lg:flex flex-1 max-w-sm min-h-[38px] px-3.5 rounded-xl rf-surface-soft hover:border-purple-400/50 items-center justify-between gap-2 text-xs text-[#3D226B] dark:text-[#E2D6FA] transition-colors"
              >
                <span className="flex items-center gap-2 truncate">
                  <SearchIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.commandPaletteHint}</span>
                </span>
                <span className="font-tabular text-[11px] opacity-70 shrink-0" dir="ltr">
                  Ctrl+K
                </span>
              </button>
            )}

            {/* المنطقة 3أ: شريط الهاتف الخالي من التشتيت (تثبيت التطبيق + بحث + تنبيهات + قائمة/حساب) */}
            <div className="flex lg:hidden items-center gap-1 shrink-0">
              <PWAInstallButton lang={lang} compact />

              {siteConfig.enableSearch !== false && (
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  aria-label={t.searchPlaceholder}
                  className="min-w-[40px] min-h-[40px] rounded-xl text-purple-900 dark:text-purple-100 hover:bg-purple-500/15 flex items-center justify-center transition-colors"
                >
                  <SearchIcon className="w-5 h-5" />
                </button>
              )}

              {siteConfig.enableNotifications !== false && (
                <button
                  type="button"
                  onClick={() => openView('notifications')}
                  aria-label={t.navNotifications}
                  className={`relative min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors ${
                    view === 'notifications'
                      ? 'rf-btn-primary'
                      : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                  }`}
                >
                  <BellIcon className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 end-1.5 w-4 h-4 rounded-full bg-amber-400 text-[10px] font-tabular font-extrabold text-purple-950 flex items-center justify-center shadow">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={isAr ? 'القائمة السريعة' : 'Quick Menu'}
                className="min-w-[44px] min-h-[44px] px-2 rounded-xl flex items-center justify-center gap-1.5 rf-surface-soft hover:border-purple-400/50 transition-colors"
              >
                {user ? (
                  <UserAvatar
                    photoURL={effectiveUserProfile?.photoURL || user.photoURL || undefined}
                    preset={effectiveUserProfile?.avatarPreset || 'royal'}
                    className="w-7 h-7 rounded-lg"
                  />
                ) : (
                  <SettingsIcon className="w-5 h-5" />
                )}
                {isAdmin && (
                  <ShieldIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
              </button>
            </div>

            {/* المنطقة 3ب: أدوات سطح المكتب الكاملة */}
            <div className="hidden lg:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cycleTheme}
                title={t.themeSetting}
                aria-label={t.themeSetting}
                className="min-w-[38px] min-h-[38px] rounded-xl text-purple-900 dark:text-purple-100 hover:bg-purple-500/15 flex items-center justify-center transition-colors"
              >
                {effectiveTheme === 'light' ? (
                  <SunIcon className="w-4 h-4 text-amber-500" />
                ) : (
                  <MoonIcon className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleUpdateSettings({ language: isAr ? 'en' : 'ar' })}
                title={t.langSetting}
                aria-label={t.langSetting}
                className="min-w-[36px] min-h-[38px] px-2.5 rounded-xl text-purple-900 dark:text-purple-100 hover:bg-purple-500/15 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                {isAr ? 'EN' : 'AR'}
              </button>

              {siteConfig.enableNotifications !== false && (
                <button
                  type="button"
                  onClick={() => openView('notifications')}
                  title={t.navNotifications}
                  aria-label={t.navNotifications}
                  className={`relative min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                    view === 'notifications'
                      ? 'rf-btn-primary'
                      : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                  }`}
                >
                  <BellIcon className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -end-0.5 w-4 h-4 rounded-full bg-amber-400 text-[10px] font-tabular font-extrabold text-purple-950 flex items-center justify-center shadow">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => openView('settings')}
                title={t.navSettings}
                aria-label={t.navSettings}
                className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                  view === 'settings'
                    ? 'rf-btn-primary'
                    : 'text-purple-900 dark:text-purple-100 hover:bg-purple-500/15'
                }`}
              >
                <SettingsIcon className="w-4 h-4" />
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => openView('admin')}
                  title={t.navAdmin}
                  aria-label={t.navAdmin}
                  className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                    view === 'admin'
                      ? 'bg-amber-400 text-purple-950 shadow-md shadow-amber-500/30'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  <ShieldIcon className="w-4 h-4" />
                </button>
              )}

              <PWAInstallButton lang={lang} />

              {user ? (
                <button
                  type="button"
                  onClick={() => openView('profile')}
                  className={`min-h-[38px] ps-1.5 pe-3 py-1 rounded-xl flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                    view === 'profile'
                      ? 'rf-btn-primary'
                      : 'bg-purple-600/12 dark:bg-purple-400/15 hover:bg-purple-600/20 border border-purple-400/30'
                  }`}
                >
                  <UserAvatar
                    photoURL={effectiveUserProfile?.photoURL || user.photoURL || undefined}
                    preset={effectiveUserProfile?.avatarPreset || 'royal'}
                    className="w-6 h-6 rounded-lg"
                  />
                  <span className="text-xs font-bold max-w-[96px] truncate">
                    {effectiveUserProfile?.displayName?.split(' ')[0] ||
                      user.displayName?.split(' ')[0] ||
                      t.navProfile}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl rf-btn-primary rs-pulse-glow text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>{t.signIn}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* #94 شريط أخبار/تنبيهات مجدول قابل للإغلاق */}
        {scheduledBannerText && !tickerDismissed && (
          <div className="bg-gradient-to-l from-[#7A00FF]/25 via-[#9730FF]/20 to-[#2EE6A6]/15 border-b border-[#9730FF]/25 px-4 py-2 text-xs font-bold flex items-center justify-between gap-3">
            <span className="truncate">{scheduledBannerText}</span>
            <button
              type="button"
              onClick={() => setTickerDismissed(true)}
              aria-label={isAr ? 'إغلاق الشريط' : 'Dismiss banner'}
              className="shrink-0 w-6 h-6 rounded-lg hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* #75 إشعار توفر تحديث جديد دون قطع البث المباشر */}
        {pwaUpdateReady && (
          <div className="bg-[#1B0E35] border-b border-[#2EE6A6]/35 px-4 py-2 text-xs text-white flex flex-wrap items-center justify-between gap-2">
            <span>
              {isAr
                ? 'يتوفر تحديث جديد للمنصة. يمكنك التحديث وقت ما تحب دون مقاطعة مشاهدتك الحالية.'
                : 'A new update is ready. Reload whenever you want without interrupting your stream.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3 py-1 rounded-lg bg-[#2EE6A6] text-[#0B0912] font-extrabold cursor-pointer"
              >
                {isAr ? 'تحديث الآن' : 'Reload'}
              </button>
              <button
                type="button"
                onClick={() => setPwaUpdateReady(false)}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                {isAr ? 'لاحقاً' : 'Later'}
              </button>
            </div>
          </div>
        )}

        {/* المحتوى الرئيسي */}
        <main
          style={{
            maxWidth: view === 'community' ? '100%' : 'var(--rf-max-width, 1280px)',
          }}
          className={`flex-1 w-full mx-auto pt-4 sm:pt-5 pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-12 ${
            view === 'community' ? 'px-2.5 sm:px-5 lg:px-7' : 'px-3.5 sm:px-6'
          }`}
        >
          {siteConfig.maintenanceMode && !isAdmin ? (
            <section className="max-w-lg mx-auto my-12 rounded-3xl rf-surface rf-glass p-8 text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <ShieldIcon className="w-6 h-6" />
              </div>
              <h1 className="font-display-rf text-2xl font-bold">
                {isAr ? 'المنصة في وضع الصيانة مؤقتاً' : 'Platform Under Maintenance'}
              </h1>
              <p className="text-sm text-purple-900/75 dark:text-purple-100/85 leading-relaxed">
                {(isAr ? siteConfig.maintenanceMessageAr : siteConfig.maintenanceMessageEn) ||
                  (isAr
                    ? 'نعمل حالياً على تحديث المنصة وتطوير البثوث. سنعود للعمل خلال لحظات.'
                    : 'We are currently upgrading the platform. Please check back shortly.')}
              </p>
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>{isAr ? 'نعود قريباً — يرجى المحاولة بعد دقائق' : 'Back soon — please check back shortly'}</span>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="min-h-[42px] px-5 py-2 rounded-2xl rf-btn-primary text-xs font-bold"
                >
                  {t.signIn}
                </button>
              )}
            </section>
          ) : (
            <Suspense
              fallback={
                <div className="space-y-4 py-4">
                  <div className="h-44 rounded-3xl rf-surface rf-shimmer" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="h-36 rounded-2xl rf-surface rf-shimmer" />
                    <div className="h-36 rounded-2xl rf-surface rf-shimmer hidden sm:block" />
                    <div className="h-36 rounded-2xl rf-surface rf-shimmer hidden lg:block" />
                  </div>
                </div>
              }
            >
            <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {view === 'home' && (
                <HomeBrowseView
                  streams={streams}
                  streamFeedOk={streamFeedOk}
                  streamFeedMessage={streamFeedMessage}
                  featured={featured}
                  favoriteSlugs={favoriteSlugs}
                  history={history}
                  siteConfig={siteConfig}
                  loading={loadingStreams}
                  hydrating={hydratingBatches}
                  lastUpdatedAt={lastUpdatedAt}
                  isAdmin={isAdmin}
                  lang={lang}
                  announcement={isAr ? siteConfig.announcementAr : siteConfig.announcementEn}
                  onRefreshStreams={() => loadStreams()}
                  onWatch={handleWatchChannel}
                  onWatchSlug={handleWatchBySlug}
                  onOpenProfile={(ch) => setProfileModalChannel(ch)}
                  onAddToMulti={handleAddToMulti}
                  onLaunchMultiRoom={handleLaunchMultiRoom}
                  onOpenChannelRequest={() => setChannelRequestModalOpen(true)}
                  onAdminAddStreamerToRoster={handleAdminAddStreamerToRoster}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenManualAdd={handleOpenManualAdd}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                  onNavigateView={(next) => openView(next)}
                />
              )}

              {view === 'player' && (
                siteConfig.guestCanWatch === false && !user ? (
                  <section className="max-w-lg mx-auto my-12 rounded-3xl rf-surface rf-glass p-8 text-center space-y-4">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-600/20 text-purple-400 flex items-center justify-center">
                      <UserIcon className="w-6 h-6" />
                    </div>
                    <h1 className="font-display-rf text-xl font-bold">{t.guestRestrictedTitle}</h1>
                    <p className="text-sm opacity-80 leading-relaxed">{t.guestRestrictedDesc}</p>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="min-h-[42px] px-6 py-2 rounded-2xl rf-btn-primary text-xs font-bold"
                    >
                      {t.signIn}
                    </button>
                  </section>
                ) : (
                  <PlayerWorkspace
                    streams={streams}
                    activeChannel={activeChannel}
                    multiChannels={multiChannels}
                    favoriteSlugs={favoriteSlugs}
                    multiViewEnabled={siteConfig.enableMultiView}
                    replaysEnabled={siteConfig.enableReplays !== false}
                    pollsEnabled={siteConfig.enablePolls !== false}
                    siteConfig={siteConfig}
                    lang={lang}
                    user={user}
                    authReady={authReady}
                    isAdmin={isAdmin}
                    chatEnabled={siteConfig.enableChat}
                    defaultQuality={settings.defaultQuality || siteConfig.playerDefaultQuality || 'Auto'}
                    smartContinuity={settings.smartContinuity}
                    captionsEnabled={effectiveCaptionsEnabled}
                    incomingReplay={incomingReplay}
                    onToggleCaptions={(next) => handleUpdateSettings({ captionsEnabled: next })}
                    onSelectActive={(ch) => {
                      mediaUnlocker.markUnlocked();
                      setMiniPlayerEligible(true);
                      setMiniPlayerDismissed(false);
                      if (ch.slug !== activeChannel?.slug) {
                        setIncomingReplay(null);
                        setActiveReplayId(null);
                      }
                      setActiveChannel(ch);
                    }}
                    onOpenProfile={(ch) => setProfileModalChannel(ch)}
                    onToggleFavorite={handleToggleFavorite}
                    onAddToMulti={handleAddToMulti}
                    onRemoveFromMulti={handleRemoveFromMulti}
                    onRequireSignIn={handleRequireSignIn}
                    onOpenManualAdd={handleOpenManualAdd}
                    onTrackWatchMinute={handleTrackWatchMinute}
                    onReplayChange={handlePlayerReplayChange}
                    onOpenFeedback={() => setFeedbackOpen(true)}
                  />
                )
              )}

              {view === 'favorites' && (
                <FavoritesView
                  favorites={favorites}
                  history={history}
                  liveStreams={streams}
                  lang={lang}
                  onOpenManualAdd={() => (user ? setAddModalOpen(true) : setAuthModalOpen(true))}
                  onWatchSlug={handleWatchBySlug}
                  onAddToMulti={handleAddToMulti}
                  onLaunchMultiChannels={handleLaunchMultiChannels}
                  onRemoveFavorite={handleRemoveFavorite}
                  onToggleNotify={handleToggleNotify}
                  onReorderFavorites={handleReorderFavorites}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                />
              )}

              {view === 'stats' && (
                <StatsView
                  streams={streams}
                  snapshots={snapshots}
                  dailyStats={dailyStats}
                  favorites={favorites}
                  history={history}
                  watchMinutes={userProfile?.watchMinutes || 0}
                  lang={lang}
                  isAdmin={isAdmin}
                  canCaptureSnapshot={isAdmin}
                  onCaptureSnapshot={handleCaptureSnapshot}
                  onWatch={handleWatchChannel}
                  onWatchSlug={handleWatchBySlug}
                  onOpenProfile={(ch) => setProfileModalChannel(ch)}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                />
              )}

              {view === 'notifications' && (
                <NotificationsView
                  notifications={notifications}
                  lang={lang}
                  pushEnabled={settings.pushNotifications && settings.notifMode !== 'off'}
                  settings={settings}
                  isStaff={isAdmin || effectiveUserProfile?.role === 'moderator'}
                  onMarkRead={handleMarkNotifRead}
                  onMarkAllRead={handleMarkAllNotifsRead}
                  onDelete={handleDeleteNotif}
                  onWatchSlug={handleWatchBySlug}
                  onOpenActionUrl={(url) => {
                    if (!url.startsWith('/')) return;
                    if (url.includes('view=admin')) openView('admin');
                    else if (url.includes('view=community')) openView('community');
                    else if (url.includes('view=settings')) openView('settings');
                    else {
                      const slugCandidate = url.replace(/^\//, '').split(/[?#]/)[0];
                      if (slugCandidate && /^[a-zA-Z0-9_-]{2,50}$/.test(slugCandidate)) {
                        handleWatchBySlug(slugCandidate);
                      }
                    }
                  }}
                  onUpdateSettings={handleUpdateSettings}
                  onRequestBrowserPush={handleRequestBrowserPush}
                  onOpenNotificationSettings={() => openView('settings')}
                />
              )}

              {view === 'profile' && (
                <ProfileView
                  user={user}
                  profile={effectiveUserProfile}
                  favorites={favorites}
                  history={history}
                  lang={lang}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onNotify={(title, body) => showToast(title, body)}
                  onWatchSlug={handleWatchBySlug}
                  onOpenCommunity={() => openView('community')}
                />
              )}

              {view === 'settings' && (
                <SettingsView
                  settings={settings}
                  siteConfig={siteConfig}
                  streams={streams}
                  user={user}
                  profile={effectiveUserProfile}
                  lang={lang}
                  onUpdateSettings={handleUpdateSettings}
                  onEnableWebPush={handleRequestBrowserPush}
                  onTestWebPush={handleTestWebPush}
                  onDisableWebPush={handleDisableWebPush}
                  onSignOut={() => signOut(auth)}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onOpenProfile={() => openView('profile')}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                  onOpenLegal={() => setLegalOpen(true)}
                />
              )}

              {view === 'admin' && isAdmin && user && (
                <AdminPanelView
                  user={user}
                  userProfile={userProfile}
                  lang={lang}
                  siteConfig={siteConfig}
                  featured={featured}
                  streams={streams}
                  snapshots={snapshots}
                  onCaptureSnapshot={handleCaptureSnapshot}
                  onWatchChannel={handleWatchChannel}
                  onApplyDefaultsToSession={(patch) => handleUpdateSettings(patch)}
                  onTestDailyReportTriggered={(rep) => {
                    const reportNotifId = `daily_${rep.date}${rep.manualNonce ? `_${rep.manualNonce}` : ''}`;
                    const topName = rep.topStreamers[0]?.displayName || 'Respect';
                    void appendAppNotification(
                      {
                        id: reportNotifId,
                        title: isAr
                          ? `التقرير اليومي لـ RESPECT ZONE (${rep.date})`
                          : `RESPECT ZONE 24h Report (${rep.date})`,
                        body: isAr
                          ? `ذروة المشاهدين: ${rep.peakViewers.toLocaleString()} · ساعات البث: ${rep.totalLiveHours}h · المتصدر: ${topName}`
                          : `Peak: ${rep.peakViewers.toLocaleString()} · Live: ${rep.totalLiveHours}h · #1 ${topName}`,
                        type: 'daily_report',
                        reportDate: rep.date,
                        reportData: serializeDailyReportData(rep),
                        createdAt: rep.generatedAt,
                      },
                      { showInAppToast: true }
                    );
                  }}
                  onToast={showToast}
                />
              )}

              {view === 'community' && (
                <RespectCommunityHub
                  streams={streams}
                  lang={lang}
                  isAdmin={isAdmin}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onWatchStream={handleWatchBySlug}
                  onOpenAdmin={isAdmin ? () => openView('admin') : undefined}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                />
              )}

              {view === 'about' && <AboutView lang={lang} />}
            </motion.div>
            </AnimatePresence>
            </Suspense>
          )}
        </main>

        {/* فوتر مجتمع ريسبكت بروابط عاملة ومساحة سفلية تمنع أي تداخل مع شريط التنقل أو المشغّل المصغر */}
        <footer
          className={`border-t border-purple-200/50 dark:border-[#C9A8FF]/15 pt-5 px-4 sm:px-6 text-xs text-[#3D226B] dark:text-[#D5C9EB] ${
            showFloatingMiniPlayer
              ? 'pb-[calc(230px+env(safe-area-inset-bottom))] lg:pb-28'
              : 'pb-[calc(104px+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          <div
            style={{ maxWidth: 'var(--rf-max-width, 1280px)' }}
            className="mx-auto flex flex-col sm:flex-row items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <BrandLogoBox siteConfig={siteConfig} sizeClass="w-6 h-6" />
              <span className="font-bold text-[#170A2E] dark:text-[#C9A8FF]">
                {(isAr ? siteConfig.footerTextAr : siteConfig.footerTextEn) ||
                  'RESPECT ZONE · بثوث ريسبكت · 2026'}
              </span>
              {siteConfig.siteWatermarkText && (
                <span className="px-2 py-0.5 rounded-lg rf-surface-soft text-[10px] font-bold">
                  {siteConfig.siteWatermarkText}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 font-bold">
              {customCommunityLinks.map((lnk, idx) => (
                <a
                  key={`foot_lnk_${idx}`}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#7A00FF] dark:text-[#C9A8FF] hover:underline transition-colors"
                >
                  {lnk.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => openView('about')}
                className="hover:text-[#7A00FF] dark:hover:text-white transition-colors"
              >
                {isAr ? 'عن ريسبكت' : 'About Respect'}
              </button>
              <button
                type="button"
                onClick={() => setLegalOpen(true)}
                className="hover:text-[#7A00FF] dark:hover:text-white transition-colors"
              >
                {isAr ? 'الخصوصية والشروط' : 'Privacy & Terms'}
              </button>
              <button
                type="button"
                onClick={() => setChannelRequestModalOpen(true)}
                className="text-[#7A00FF] dark:text-[#C9A8FF] hover:underline"
              >
                {isAr ? 'طلب إضافة قناة' : 'Request Channel'}
              </button>
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="text-[#047857] dark:text-[#2EE6A6] hover:underline transition-colors"
              >
                {isAr ? 'اقتراح أو بلاغ' : 'Feedback'}
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* صور/ملصقات حرة عائمة على الشاشة */}
      <CustomPlacedImageSlot placement="floating_corner" siteConfig={siteConfig} />

      {/* #19 المشغّل العائم القابل للتحريك أثناء التصفح */}
      {showFloatingMiniPlayer && activeChannel && (
        <DraggableMiniPlayer
          title={activeChannel.displayName}
          isMuted={miniMuted}
          muteLabel={t.mute}
          unmuteLabel={t.unmute}
          expandLabel={t.expandSlot}
          closeLabel={t.close}
          isAr={isAr}
          onToggleMute={() => {
            mediaUnlocker.markUnlocked();
            setMiniMuted((m) => !m);
          }}
          onExpand={() => openView('player')}
          onClose={() => setMiniPlayerDismissed(true)}
        >
          <SmartPlayer
            channel={activeChannel}
            lang={lang}
            mutedExternal={miniMuted}
            defaultQuality={settings.defaultQuality || siteConfig.playerDefaultQuality || 'Auto'}
            smartContinuityDefault={settings.smartContinuity}
            captionsEnabled={effectiveCaptionsEnabled}
            onToggleCaptions={(next) => handleUpdateSettings({ captionsEnabled: next })}
            siteConfig={siteConfig}
            isAdmin={isAdmin}
            compact
            onChannelRefresh={(updated) => setActiveChannel(updated)}
          />
        </DraggableMiniPlayer>
      )}

      {/* شريط تنقل سفلي مطابق لصفحة 5 بالهوية مع زر الشعار السداسي المتوهج بالمنتصف (<=15% sticky cap) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-[64px] h-[calc(64px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] border-t border-black/[0.08] dark:border-[#C9A8FF]/18 bg-[#F6F3FC]/95 dark:bg-[#0B0912]/96 rf-glass grid grid-cols-5 items-center px-1.5 shadow-[0_-10px_30px_-14px_rgba(122,0,255,0.35)]">
        {mobileTabs.map((tabItem) => {
          const IconComp = tabItem.icon;
          const active = view === tabItem.id;
          if (tabItem.isCenter) {
            return (
              <motion.button
                key={tabItem.id}
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => openView(tabItem.id)}
                aria-label={tabItem.label}
                className="relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-extrabold"
              >
                <span
                  className={`relative -mt-4 flex items-center justify-center transition-transform duration-200 ${
                    active ? 'scale-110' : 'hover:scale-105'
                  }`}
                >
                  <RespectHexBadge
                    className={`w-11 h-11 ${
                      active || activeChannel?.isLive
                        ? 'drop-shadow-[0_0_18px_rgba(140,0,255,0.85)]'
                        : 'opacity-95'
                    }`}
                  />
                  {activeChannel?.isLive && (
                    <span
                      className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[#2EE6A6] ring-2 ring-[#0B0912]"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span
                  className={`truncate max-w-[64px] whitespace-nowrap ${
                    active ? 'text-[#7A00FF] dark:text-[#C9A8FF]' : 'text-[#3D226B] dark:text-[#A9A3C2]'
                  }`}
                >
                  {tabItem.label}
                </span>
              </motion.button>
            );
          }
          return (
            <motion.button
              key={tabItem.id}
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => openView(tabItem.id)}
              className={`relative min-h-[44px] h-12 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
                active
                  ? 'text-[#7A00FF] dark:text-white'
                  : 'text-[#4B2E7A] dark:text-[#A9A3C2]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="rfMobileTabBar"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute top-0 inset-x-4 h-[3px] rounded-b-full bg-gradient-to-r from-[#7A00FF] via-[#A855F7] to-[#7A00FF] shadow-[0_2px_10px_#8C00FF]"
                />
              )}
              <IconComp className={`relative z-10 w-5 h-5 transition-transform duration-150 ${active ? 'scale-105 text-[#7A00FF] dark:text-[#C9A8FF]' : ''}`} />
              <span className="relative z-10 truncate max-w-[64px] whitespace-nowrap">{tabItem.label}</span>
            </motion.button>
          );
        })}
      </nav>

      {/* قائمة الإجراءات السريعة للهاتف (Thumb-Zone Drawer) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/65 rf-glass"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className="relative z-10 rounded-t-3xl rf-surface rf-glass p-4 pb-[calc(28px+env(safe-area-inset-bottom))] space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl"
            >
              <div className="w-10 h-1.5 rounded-full bg-purple-400/35 mx-auto" />

              <div className="flex items-center justify-between gap-3">
                {user ? (
                  <button
                    type="button"
                    onClick={() => openView('profile')}
                    className="flex items-center gap-3 min-w-0 text-start flex-1 p-2 rounded-2xl rf-surface-soft"
                  >
                    <UserAvatar
                      photoURL={effectiveUserProfile?.photoURL || user.photoURL || undefined}
                      preset={effectiveUserProfile?.avatarPreset || 'royal'}
                      className="w-10 h-10 rounded-xl shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-display-rf text-sm font-extrabold truncate">
                        {effectiveUserProfile?.displayName || user.displayName || t.navProfile}
                      </div>
                      <div className="text-[11px] opacity-70 truncate">
                        {user.email || (isAr ? 'عضو ريسبكت' : 'Respect Member')}
                      </div>
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAuthModalOpen(true);
                    }}
                    className="flex-1 min-h-[46px] px-4 rounded-2xl rf-btn-primary text-xs font-extrabold flex items-center justify-center gap-2"
                  >
                    <UserIcon className="w-4 h-4" />
                    <span>{t.signIn}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t.close}
                  className="min-w-[44px] min-h-[44px] rounded-2xl rf-surface-soft flex items-center justify-center shrink-0"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => openView('community')}
                  className={`col-span-2 min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between gap-2 ${
                    view === 'community' ? 'rf-btn-primary' : 'rf-surface-soft'
                  }`}
                >
                  <span className="truncate">{t.navCommunity}</span>
                  <CommunityIcon className="w-4 h-4 shrink-0 text-[#8C00FF] dark:text-[#C9A8FF]" />
                </button>

                {siteConfig.enableStats !== false && (
                  <button
                    type="button"
                    onClick={() => openView('stats')}
                    className={`min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between gap-2 ${
                      view === 'stats' ? 'rf-btn-primary' : 'rf-surface-soft'
                    }`}
                  >
                    <span className="truncate">{t.navStats}</span>
                    <StatsIcon className="w-4 h-4 shrink-0" />
                  </button>
                )}

                {siteConfig.enableFavorites !== false && (
                  <button
                    type="button"
                    onClick={() => openView('favorites')}
                    className={`min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between gap-2 ${
                      view === 'favorites' ? 'rf-btn-primary' : 'rf-surface-soft'
                    }`}
                  >
                    <span className="truncate">{t.navFavorites}</span>
                    <HeartIcon className="w-4 h-4 shrink-0" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setChannelRequestModalOpen(true);
                  }}
                  className="min-h-[44px] px-3.5 rounded-2xl rf-surface-soft flex items-center justify-between gap-2"
                >
                  <span className="truncate">{isAr ? 'طلب قناة' : 'Request'}</span>
                  <PlayIcon className="w-4 h-4 shrink-0 text-purple-600 dark:text-purple-300" />
                </button>

                <button
                  type="button"
                  onClick={() => openView('settings')}
                  className={`min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between gap-2 ${
                    view === 'settings' ? 'rf-btn-primary' : 'rf-surface-soft'
                  }`}
                >
                  <span className="truncate">{t.navSettings}</span>
                  <SettingsIcon className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={cycleTheme}
                  className="min-h-[44px] px-3.5 rounded-2xl rf-surface-soft flex items-center justify-between gap-2"
                >
                  <span>{isAr ? 'المظهر' : 'Theme'}</span>
                  {effectiveTheme === 'light' ? (
                    <SunIcon className="w-4 h-4 text-amber-500" />
                  ) : (
                    <MoonIcon className="w-4 h-4 text-purple-300" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateSettings({ language: isAr ? 'en' : 'ar' })}
                  className="min-h-[44px] px-3.5 rounded-2xl rf-surface-soft flex items-center justify-between gap-2"
                >
                  <span>{isAr ? 'اللغة' : 'Language'}</span>
                  <span className="text-purple-600 dark:text-purple-300">{isAr ? 'العربية' : 'EN'}</span>
                </button>
              </div>

              {siteConfig.enableTranslation !== false && (
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSettings({ translationEnabled: !effectiveTranslationEnabled })
                  }
                  className={`w-full min-h-[44px] px-4 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold ${
                    effectiveTranslationEnabled ? 'rf-btn-primary' : 'rf-surface-soft'
                  }`}
                >
                  <span>{isAr ? 'ترجمة العناوين التلقائية' : 'Auto Title Translation'}</span>
                  <span>{effectiveTranslationEnabled ? 'ON' : 'OFF'}</span>
                </button>
              )}

              <div className="space-y-2 text-xs font-bold">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openView('admin')}
                    className="w-full min-h-[46px] px-4 rounded-2xl bg-amber-400 text-purple-950 flex items-center justify-between gap-2 shadow-md"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldIcon className="w-4 h-4" />
                      <span>{t.adminTotalControl}</span>
                    </span>
                    <span>→</span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  {siteConfig.enableAboutPage !== false && (
                    <button
                      type="button"
                      onClick={() => openView('about')}
                      className="flex-1 min-h-[44px] px-3.5 rounded-2xl rf-surface-soft flex items-center justify-center gap-1.5"
                    >
                      <InfoIcon className="w-4 h-4" />
                      <span>{t.navAbout}</span>
                    </button>
                  )}
                  <PWAInstallButton lang={lang} showLabel />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* إشعارات Toast العصرية داخل التطبيق */}
      <div className="fixed top-16 lg:top-20 end-3 sm:end-5 z-50 space-y-2.5 max-w-[340px] w-[calc(100vw-24px)] sm:w-full pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto relative overflow-hidden rounded-2xl border border-purple-400/40 bg-[#170C2E]/96 rf-glass text-white p-3.5 shadow-2xl shadow-purple-950/50"
            >
              <span
                className="absolute top-2.5 bottom-2.5 start-0 w-1 rounded-full bg-gradient-to-b from-[#A855F7] to-[#2EE6A6]"
                aria-hidden="true"
              />
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#221040] border border-purple-400/35 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src="/respect-hex-logo.png"
                    alt="RESPECT ZONE"
                    className="w-6.5 h-6.5 object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="text-xs font-extrabold text-white leading-snug">{toast.title}</div>
                  {toast.body && (
                    <div className="text-[11px] text-[#D8CCF2] leading-relaxed mt-0.5 line-clamp-3">
                      {toast.body}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
                  className="p-1 rounded-lg text-purple-200/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss'}
                >
                  <CloseIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <OfflineIndicator lang={lang} />

      <Suspense fallback={null}>
        {commandOpen && (
          <CommandPalette
            open={commandOpen}
            lang={lang}
            theme={settings.theme}
            streams={streams}
            isAdmin={isAdmin}
            onClose={() => setCommandOpen(false)}
            onNavigate={openView}
            onWatchChannel={handleWatchChannel}
            onWatchSlug={handleWatchBySlug}
            onToggleLanguage={() =>
              handleUpdateSettings({ language: isAr ? 'en' : 'ar' })
            }
            onCycleTheme={cycleTheme}
            onOpenManualAdd={() => setAddModalOpen(true)}
          />
        )}

        {authModalOpen && (
          <AuthModal
            open={authModalOpen}
            lang={lang}
            allowRegistration={siteConfig.allowRegistration !== false}
            onClose={() => setAuthModalOpen(false)}
            onSuccess={() =>
              showToast(
                isAr ? 'أهلاً بك في RESPECT ZONE' : 'Welcome to RESPECT ZONE',
                isAr ? 'تم تسجيل دخولك بنجاح.' : 'Signed in successfully.'
              )
            }
          />
        )}

        {addModalOpen && (
          <AddStreamerModal
            open={addModalOpen}
            lang={lang}
            onClose={() => setAddModalOpen(false)}
            onAdd={handleAddStreamer}
          />
        )}

        {profileModalChannel && (
          <StreamerProfileModal
            channel={profileModalChannel}
            allStreams={streams}
            isFav={Boolean(profileModalChannel && favoriteSlugs.has(profileModalChannel.slug))}
            lang={lang}
            onClose={() => setProfileModalChannel(null)}
            onWatch={handleWatchChannel}
            onWatchReplay={handleWatchReplay}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {channelRequestModalOpen && (
          <ChannelRequestModal
            open={channelRequestModalOpen}
            lang={lang}
            user={user}
            userDisplayName={effectiveUserProfile?.displayName || user?.displayName || ''}
            isAdmin={isAdmin}
            onClose={() => setChannelRequestModalOpen(false)}
            onRequireSignIn={() => setAuthModalOpen(true)}
            onSuccess={(title, body) => showToast(title, body)}
          />
        )}

        {user && user.emailVerified && needsOnboardingSetup && (
          <ProfileSetupModal
            open
            user={user}
            userPublic={onboardingPublicDoc}
            lang={lang}
            onComplete={() => {
              setNeedsOnboardingSetup(false);
              showToast(
                isAr ? 'أهلاً بك في RESPECT ZONE!' : 'Welcome to RESPECT ZONE!',
                isAr ? 'تم تجهيز ملفك الشخصي بنجاح.' : 'Your profile is ready.'
              );
            }}
          />
        )}

        {feedbackOpen && (
          <FeedbackModal
            open={feedbackOpen}
            lang={lang}
            onClose={() => setFeedbackOpen(false)}
            onRequireSignIn={() => {
              setFeedbackOpen(false);
              setAuthModalOpen(true);
            }}
          />
        )}

        {legalOpen && (
          <LegalModal
            open={legalOpen}
            lang={lang}
            onClose={() => setLegalOpen(false)}
          />
        )}
      </Suspense>
    </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RespectFansApp />
    </ErrorBoundary>
  );
}
