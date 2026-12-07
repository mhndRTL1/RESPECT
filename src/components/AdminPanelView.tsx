import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clearServerCache, KickProbeResult, probeKickChannel } from '../lib/kickApi';
import {
  AdminAuditLog,
  ChatMessage,
  FeaturedStreamer,
  KickStreamItem,
  Language,
  LivePoll,
  SiteConfig,
  StatsSnapshot,
  ThemeMode,
  UserProfile,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  BellIcon,
  ChatIcon,
  CheckIcon,
  CloseIcon,
  DatabaseIcon,
  DownloadIcon,
  EyeIcon,
  PaletteIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
  SlidersIcon,
  SparkIcon,
  StatsIcon,
  TrashIcon,
  UserAvatar,
  ZapIcon,
} from './icons/CustomIcons';

interface AdminPanelViewProps {
  user: User;
  userProfile: UserProfile | null;
  lang: Language;
  siteConfig: SiteConfig;
  featured: FeaturedStreamer[];
  streams: KickStreamItem[];
  snapshots: StatsSnapshot[];
  onCaptureSnapshot: () => Promise<void> | void;
  onWatchChannel: (ch: KickStreamItem) => void;
  onToast: (title: string, body: string) => void;
}

type AdminTab =
  | 'overview'
  | 'brand'
  | 'theme'
  | 'modules'
  | 'player'
  | 'catalog'
  | 'users'
  | 'community';

interface BroadcastRecord {
  id: string;
  title: string;
  body: string;
  senderUid: string;
  createdAt: string;
}

interface HealthReport {
  ok: boolean;
  service: string;
  workerConfigured: boolean;
  proxyChain: string[];
  kickTokenConfigured: boolean;
  aiConfigured: boolean;
  timestamp: string;
}

const COLOR_PRESETS: {
  id: string;
  nameAr: string;
  nameEn: string;
  primary: string;
  secondary: string;
}[] = [
  { id: 'royal', nameAr: 'بنفسجي ملكي (الأصلي)', nameEn: 'Royal Violet', primary: '#6C2BD9', secondary: '#A855F7' },
  { id: 'amethyst', nameAr: 'جمشت نيون', nameEn: 'Neon Amethyst', primary: '#7C3AED', secondary: '#E879F9' },
  { id: 'crown', nameAr: 'ملكي ذهبي', nameEn: 'Imperial Gold', primary: '#6D28D9', secondary: '#F59E0B' },
  { id: 'cosmic', nameAr: 'بنفسجي سماوي', nameEn: 'Cosmic Iris', primary: '#5B21B6', secondary: '#38BDF8' },
  { id: 'magenta', nameAr: 'أرجواني متوهج', nameEn: 'Velvet Magenta', primary: '#86198F', secondary: '#EC4899' },
  { id: 'emerald', nameAr: 'زمردي حديث', nameEn: 'Emerald Mint', primary: '#059669', secondary: '#34D399' },
  { id: 'crimson', nameAr: 'ياقوتي حاد', nameEn: 'Ruby Crimson', primary: '#BE123C', secondary: '#FB7185' },
  { id: 'ocean', nameAr: 'أزرق سيبراني', nameEn: 'Cyber Sapphire', primary: '#0284C7', secondary: '#22D3EE' },
];

const ANNOUNCEMENT_TEMPLATES = [
  {
    id: 'event',
    labelAr: 'بث بطولة خاصة',
    labelEn: 'Tournament Live',
    ar: 'بطولة RESPECT الكبرى مباشرة الآن — لا تفوّت التحدي وشاركنا التصويت الحي!',
    en: 'RESPECT Grand Tournament is LIVE now — join the action and vote in the live poll!',
    type: 'gold' as const,
  },
  {
    id: 'upgrade',
    labelAr: 'تحديث المنصة',
    labelEn: 'Platform Upgrade',
    ar: 'تم إطلاق مشغّل RESPECT الذكي الجديد بدعم الترجيع ورفع الصوت واللقطات الفورية.',
    en: 'New RESPECT Smart Player launched with DVR scrub, Audio Boost, and instant snapshots.',
    type: 'royal' as const,
  },
  {
    id: 'notice',
    labelAr: 'تنبيه هام',
    labelEn: 'Important Notice',
    ar: 'تنبيه: يرجى الالتزام بقوانين المحادثة العامة واحترام جميع الأعضاء.',
    en: 'Notice: Please follow community chat guidelines and respect all viewers.',
    type: 'warning' as const,
  },
];

function sanitizeTagList(items: string[] | undefined, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeSiteConfigForm(cfg: SiteConfig): SiteConfig {
  return {
    siteName: (cfg.siteName || 'RESPECT FANS').slice(0, 60),
    taglineAr: (cfg.taglineAr || '').slice(0, 140),
    taglineEn: (cfg.taglineEn || '').slice(0, 140),
    heroBadgeAr: (cfg.heroBadgeAr || '').slice(0, 80),
    heroBadgeEn: (cfg.heroBadgeEn || '').slice(0, 80),
    heroTitleAr: (cfg.heroTitleAr || '').slice(0, 140),
    heroTitleEn: (cfg.heroTitleEn || '').slice(0, 140),
    heroChannelSlug: (cfg.heroChannelSlug || '').slice(0, 64),
    footerTextAr: (cfg.footerTextAr || '').slice(0, 180),
    footerTextEn: (cfg.footerTextEn || '').slice(0, 180),
    accentColor: cfg.accentColor || '#6C2BD9',
    secondaryColor: cfg.secondaryColor || '#A855F7',
    defaultTheme: cfg.defaultTheme || 'dark',
    defaultLanguage: cfg.defaultLanguage || 'ar',
    cardDensity: cfg.cardDensity || 'comfortable',
    streamsPerRow: Math.min(5, Math.max(2, Number(cfg.streamsPerRow || 4))),
    defaultHomeSort: cfg.defaultHomeSort || 'viewers',
    enableGlass: cfg.enableGlass !== false,
    enableAnimations: cfg.enableAnimations !== false,
    announcementAr: (cfg.announcementAr || '').slice(0, 240),
    announcementEn: (cfg.announcementEn || '').slice(0, 240),
    announcementType: cfg.announcementType || 'royal',
    announcementLink: (cfg.announcementLink || '').slice(0, 300),
    enableChat: cfg.enableChat !== false,
    enableKickWsChat: cfg.enableKickWsChat !== false,
    enableMultiView: cfg.enableMultiView !== false,
    maxMultiViewSlots: Math.min(4, Math.max(2, Number(cfg.maxMultiViewSlots || 4))),
    enableStats: cfg.enableStats !== false,
    enableReplays: cfg.enableReplays !== false,
    enablePolls: cfg.enablePolls !== false,
    enableAiMood: cfg.enableAiMood !== false,
    enableSearch: cfg.enableSearch !== false,
    enableManualAdd: cfg.enableManualAdd !== false,
    enableNotifications: cfg.enableNotifications !== false,
    enableFavorites: cfg.enableFavorites !== false,
    enableAboutPage: cfg.enableAboutPage !== false,
    showHeroSpotlight: cfg.showHeroSpotlight !== false,
    showTrendingRow: cfg.showTrendingRow !== false,
    showCategoriesBar: cfg.showCategoriesBar !== false,
    showFeaturedRow: cfg.showFeaturedRow !== false,
    showContinueWatching: cfg.showContinueWatching !== false,
    showViewerCounts: cfg.showViewerCounts !== false,
    allowRegistration: cfg.allowRegistration !== false,
    guestCanWatch: cfg.guestCanWatch !== false,
    playerDefaultQuality: (cfg.playerDefaultQuality || 'Auto').slice(0, 20),
    playerDefaultAspect: cfg.playerDefaultAspect === 'cover' ? 'cover' : 'contain',
    enableDvrSeek: cfg.enableDvrSeek !== false,
    enablePlaybackSpeed: cfg.enablePlaybackSpeed !== false,
    enableAudioBoost: cfg.enableAudioBoost !== false,
    enableFrameSnapshot: cfg.enableFrameSnapshot !== false,
    enableSleepTimer: cfg.enableSleepTimer !== false,
    enableMiniPlayer: cfg.enableMiniPlayer !== false,
    showStreamTelemetry: cfg.showStreamTelemetry !== false,
    autoReconnectLimit: Math.min(20, Math.max(0, Number(cfg.autoReconnectLimit ?? 8))),
    chatSlowModeSec: Math.min(120, Math.max(0, Number(cfg.chatSlowModeSec || 0))),
    chatMaxLength: Math.min(300, Math.max(40, Number(cfg.chatMaxLength || 260))),
    linksAllowedInChat: cfg.linksAllowedInChat !== false,
    blockedWords: sanitizeTagList(cfg.blockedWords, 60, 40),
    hiddenCategories: sanitizeTagList(cfg.hiddenCategories, 40, 60),
    blockedChannels: sanitizeTagList(cfg.blockedChannels, 80, 64),
    maintenanceMode: Boolean(cfg.maintenanceMode),
    maintenanceMessageAr: (cfg.maintenanceMessageAr || '').slice(0, 300),
    maintenanceMessageEn: (cfg.maintenanceMessageEn || '').slice(0, 300),
  };
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  user,
  userProfile,
  lang,
  siteConfig,
  featured,
  streams,
  snapshots,
  onCaptureSnapshot,
  onWatchChannel,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const isFounder = user.email === ADMIN_EMAIL;
  const actorName = (userProfile?.displayName || user.displayName || user.email?.split('@')[0] || 'Founder').slice(0, 80);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [savingConfig, setSavingConfig] = useState(false);

  // نموذج التحكم الكامل بالموقع
  const [cfgForm, setCfgForm] = useState<SiteConfig>(() => normalizeSiteConfigForm(siteConfig));
  const [newBlockedWord, setNewBlockedWord] = useState('');
  const [newHiddenCat, setNewHiddenCat] = useState('');
  const [newBlockedChannel, setNewBlockedChannel] = useState('');

  // تشخيص السيرفر وفحص القناة المباشر
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [probeSlug, setProbeSlug] = useState(streams[0]?.slug || 'drb7h');
  const [probeResult, setProbeResult] = useState<KickProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [capturingSnap, setCapturingSnap] = useState(false);

  // إدارة المستخدمين
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'admins' | 'banned'>('all');
  const [userSort, setUserSort] = useState<'recent' | 'watch'>('recent');
  const [directMsgTarget, setDirectMsgTarget] = useState<UserProfile | null>(null);
  const [directMsgTitle, setDirectMsgTitle] = useState('');
  const [directMsgBody, setDirectMsgBody] = useState('');

  // المميزون
  const [featSlug, setFeatSlug] = useState('');
  const [featName, setFeatName] = useState('');
  const [featCategory, setFeatCategory] = useState('Just Chatting');

  // الإشعارات الجماعية
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastHistory, setBroadcastHistory] = useState<BroadcastRecord[]>([]);

  // استطلاعات المجتمع الحية
  const [pollsList, setPollsList] = useState<LivePoll[]>([]);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollChannelSlug, setPollChannelSlug] = useState('all');
  const [pollOpts, setPollOpts] = useState<string[]>(['', '', '']);

  // مراقبة الشات وتثبيت تنبيه القناة
  const [modSlug, setModSlug] = useState<string>(streams[0]?.slug || featured[0]?.slug || 'drb7h');
  const [modMessages, setModMessages] = useState<ChatMessage[]>([]);
  const [modPinText, setModPinText] = useState('');
  const [officialChatMsg, setOfficialChatMsg] = useState('');

  // سجل التدقيق
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  useEffect(() => {
    setCfgForm(normalizeSiteConfigForm(siteConfig));
  }, [siteConfig]);

  useEffect(() => {
    if (!modSlug && streams[0]?.slug) {
      setModSlug(streams[0].slug);
    }
  }, [modSlug, streams]);

  const logAdminAction = useCallback(
    async (action: string, target: string, details: string) => {
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'admin_audit_logs', logId), {
          id: logId,
          actorUid: user.uid,
          actorName,
          action: action.slice(0, 60),
          target: target.slice(0, 120),
          details: details.slice(0, 300),
          createdAt: serverTimestamp(),
        });
        setAuditLogs((prev) => [
          {
            id: logId,
            actorUid: user.uid,
            actorName,
            action,
            target,
            details,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 39),
        ]);
      } catch {
        // عدم تعطيل الإجراء إذا تعذر سجل التدقيق
      }
    },
    [user.uid, actorName]
  );

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as HealthReport;
        setHealth(data);
      }
    } catch {
      // تجاهل
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(120));
      const snap = await getDocs(q);
      setUsersList(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            displayName: String(data.displayName || 'مستخدم'),
            username: String(data.username || d.id.slice(0, 8)),
            usernameWindowStart:
              data.usernameWindowStart && typeof data.usernameWindowStart.toDate === 'function'
                ? data.usernameWindowStart.toDate()
                : null,
            usernameChangesInWindow: Number(data.usernameChangesInWindow || 0),
            watchMinutes: Number(data.watchMinutes || 0),
            avatarPreset: data.avatarPreset || 'royal',
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
            role: (data.role as UserProfile['role']) || 'user',
            isBanned: Boolean(data.isBanned),
            createdAt:
              data.createdAt && typeof data.createdAt.toDate === 'function'
                ? data.createdAt.toDate()
                : null,
          };
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadBroadcasts = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(20))
      );
      setBroadcastHistory(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            title: String(x.title || ''),
            body: String(x.body || ''),
            senderUid: String(x.senderUid || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch {
      // تجاهل
    }
  }, []);

  const loadPolls = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'polls'), orderBy('createdAt', 'desc'), limit(20))
      );
      setPollsList(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            question: String(x.question || ''),
            channelSlug: String(x.channelSlug || 'all'),
            options: Array.isArray(x.options) ? x.options.map(String) : [],
            count0: Number(x.count0 || 0),
            count1: Number(x.count1 || 0),
            count2: Number(x.count2 || 0),
            count3: Number(x.count3 || 0),
            isActive: Boolean(x.isActive),
            createdByUid: String(x.createdByUid || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch {
      // تجاهل
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(40))
      );
      setAuditLogs(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            actorUid: String(x.actorUid || ''),
            actorName: String(x.actorName || ''),
            action: String(x.action || ''),
            target: String(x.target || ''),
            details: String(x.details || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch {
      // تجاهل
    }
  }, []);

  const loadModerationChannel = useCallback(async (slug: string) => {
    const clean = slug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    try {
      const [msgSnap, pinSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, `channels/${clean}/messages`),
            where('channelSlug', '==', clean),
            orderBy('createdAt', 'desc'),
            limit(40)
          )
        ),
        getDoc(doc(db, 'channel_pins', clean)),
      ]);
      setModMessages(
        msgSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            channelSlug: String(x.channelSlug || clean),
            authorUid: String(x.authorUid || ''),
            authorName: String(x.authorName || ''),
            text: String(x.text || ''),
            isAdminBadge: Boolean(x.isAdminBadge),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
      setModPinText(pinSnap.exists() ? String(pinSnap.data().text || '') : '');
    } catch {
      // تجاهل
    }
  }, []);

  useEffect(() => {
    loadUsers();
    checkHealth();
    loadBroadcasts();
    loadPolls();
    loadAuditLogs();
  }, [loadUsers, checkHealth, loadBroadcasts, loadPolls, loadAuditLogs]);

  useEffect(() => {
    if (tab === 'community' && modSlug) {
      loadModerationChannel(modSlug);
    }
  }, [tab, modSlug, loadModerationChannel]);

  const persistSiteConfig = useCallback(
    async (nextCfg: SiteConfig, actionSummary = 'site_config/global updated') => {
      setSavingConfig(true);
      const clean = normalizeSiteConfigForm(nextCfg);
      try {
        await setDoc(doc(db, 'site_config', 'global'), {
          siteName: clean.siteName.trim() || 'RESPECT FANS',
          taglineAr: clean.taglineAr || '',
          taglineEn: clean.taglineEn || '',
          heroBadgeAr: clean.heroBadgeAr || '',
          heroBadgeEn: clean.heroBadgeEn || '',
          heroTitleAr: clean.heroTitleAr || '',
          heroTitleEn: clean.heroTitleEn || '',
          heroChannelSlug: clean.heroChannelSlug || '',
          footerTextAr: clean.footerTextAr || '',
          footerTextEn: clean.footerTextEn || '',
          accentColor: clean.accentColor || '#6C2BD9',
          secondaryColor: clean.secondaryColor || '#A855F7',
          defaultTheme: clean.defaultTheme || 'dark',
          defaultLanguage: clean.defaultLanguage || 'ar',
          cardDensity: clean.cardDensity || 'comfortable',
          streamsPerRow: clean.streamsPerRow || 4,
          defaultHomeSort: clean.defaultHomeSort || 'viewers',
          enableGlass: clean.enableGlass !== false,
          enableAnimations: clean.enableAnimations !== false,
          announcementAr: clean.announcementAr || '',
          announcementEn: clean.announcementEn || '',
          announcementType: clean.announcementType || 'royal',
          announcementLink: clean.announcementLink || '',
          enableChat: clean.enableChat,
          enableKickWsChat: clean.enableKickWsChat !== false,
          enableMultiView: clean.enableMultiView,
          maxMultiViewSlots: clean.maxMultiViewSlots || 4,
          enableStats: clean.enableStats,
          enableReplays: clean.enableReplays !== false,
          enablePolls: clean.enablePolls !== false,
          enableAiMood: clean.enableAiMood !== false,
          enableSearch: clean.enableSearch !== false,
          enableManualAdd: clean.enableManualAdd !== false,
          enableNotifications: clean.enableNotifications !== false,
          enableFavorites: clean.enableFavorites !== false,
          enableAboutPage: clean.enableAboutPage !== false,
          showHeroSpotlight: clean.showHeroSpotlight !== false,
          showTrendingRow: clean.showTrendingRow !== false,
          showCategoriesBar: clean.showCategoriesBar !== false,
          showFeaturedRow: clean.showFeaturedRow !== false,
          showContinueWatching: clean.showContinueWatching !== false,
          showViewerCounts: clean.showViewerCounts !== false,
          allowRegistration: clean.allowRegistration !== false,
          guestCanWatch: clean.guestCanWatch !== false,
          playerDefaultQuality: clean.playerDefaultQuality || 'Auto',
          playerDefaultAspect: clean.playerDefaultAspect || 'contain',
          enableDvrSeek: clean.enableDvrSeek !== false,
          enablePlaybackSpeed: clean.enablePlaybackSpeed !== false,
          enableAudioBoost: clean.enableAudioBoost !== false,
          enableFrameSnapshot: clean.enableFrameSnapshot !== false,
          enableSleepTimer: clean.enableSleepTimer !== false,
          enableMiniPlayer: clean.enableMiniPlayer !== false,
          showStreamTelemetry: clean.showStreamTelemetry !== false,
          autoReconnectLimit: clean.autoReconnectLimit ?? 8,
          chatSlowModeSec: clean.chatSlowModeSec || 0,
          chatMaxLength: clean.chatMaxLength || 260,
          linksAllowedInChat: clean.linksAllowedInChat !== false,
          blockedWords: clean.blockedWords || [],
          hiddenCategories: clean.hiddenCategories || [],
          blockedChannels: clean.blockedChannels || [],
          maintenanceMode: Boolean(clean.maintenanceMode),
          maintenanceMessageAr: clean.maintenanceMessageAr || '',
          maintenanceMessageEn: clean.maintenanceMessageEn || '',
          updatedAt: serverTimestamp(),
        });
        await logAdminAction('UPDATE_SITE_CONFIG', 'site_config/global', actionSummary);
        onToast(
          isAr ? 'تم تطبيق وحفظ التحكم الكامل' : 'Full Site Config Applied',
          isAr ? 'تم تحديث جميع الزوار لحظياً.' : 'Updated across all visitors live.'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'site_config/global');
      } finally {
        setSavingConfig(false);
      }
    },
    [isAr, logAdminAction, onToast]
  );

  const handleRunProbe = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = probeSlug.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return;
    setProbing(true);
    try {
      const res = await probeKickChannel(clean);
      setProbeResult(res);
    } catch {
      setProbeResult(null);
    } finally {
      setProbing(false);
    }
  };

  const handleClearServerCache = async () => {
    setClearingCache(true);
    try {
      const res = await clearServerCache();
      await logAdminAction('CLEAR_SERVER_CACHE', '/api/admin/clear-cache', `cleared=${res.clearedEntries}`);
      onToast(
        isAr ? 'تم تنظيف كاش الخادم' : 'Server Cache Cleared',
        isAr ? `تم مسح ${res.clearedEntries} عنصر مؤقت` : `Cleared ${res.clearedEntries} entries`
      );
    } catch {
      onToast(isAr ? 'تعذر تنظيف الكاش' : 'Cache Clear Failed', '');
    } finally {
      setClearingCache(false);
    }
  };

  const handleToggleBan = async (target: UserProfile) => {
    if (target.uid === user.uid) return;
    const nextBanned = !target.isBanned;
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        isBanned: nextBanned,
        updatedAt: serverTimestamp(),
      });
      setUsersList((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isBanned: nextBanned } : u))
      );
      await logAdminAction(nextBanned ? 'BAN_USER' : 'UNBAN_USER', target.username, target.displayName);
      onToast(
        isAr ? 'تم تحديث الحالة' : 'Status Updated',
        `${target.displayName}: ${nextBanned ? (isAr ? 'محظور' : 'Banned') : isAr ? 'نشط' : 'Active'}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: UserProfile['role']) => {
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (target.uid !== user.uid) {
        await deleteDoc(doc(db, 'admins', target.uid)).catch(() => {});
      }
      setUsersList((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
      await logAdminAction('CHANGE_ROLE', target.username, `${target.role} -> ${nextRole}`);
      onToast(isAr ? 'تمت الترقية' : 'Role Updated', `${target.displayName} → ${nextRole}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdjustWatchMinutes = async (target: UserProfile, delta: number) => {
    const nextMinutes = Math.min(1000000, Math.max(0, target.watchMinutes + delta));
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        watchMinutes: nextMinutes,
        updatedAt: serverTimestamp(),
      });
      setUsersList((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, watchMinutes: nextMinutes } : u))
      );
      await logAdminAction('ADJUST_WATCH_TIME', target.username, `${target.watchMinutes}m -> ${nextMinutes}m`);
      onToast(
        isAr ? 'تم تحديث وقت المشاهدة' : 'Watch Time Updated',
        `${target.displayName}: ${(nextMinutes / 60).toFixed(1)}h`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleResetUsernameQuota = async (target: UserProfile) => {
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        usernameChangesInWindow: 0,
        usernameWindowStart: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setUsersList((prev) =>
        prev.map((u) =>
          u.uid === target.uid
            ? { ...u, usernameChangesInWindow: 0, usernameWindowStart: new Date() }
            : u
        )
      );
      await logAdminAction('RESET_USERNAME_QUOTA', target.username, `Reset 24h cooldown`);
      onToast(isAr ? 'تم تصفير عداد اليوزر' : 'Username Cooldown Reset', `@${target.username}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSendDirectNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directMsgTarget || !directMsgTitle.trim() || !directMsgBody.trim()) return;
    const notifId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const path = `users/${directMsgTarget.uid}/notifications/${notifId}`;
    try {
      await setDoc(doc(db, 'users', directMsgTarget.uid, 'notifications', notifId), {
        id: notifId,
        ownerId: directMsgTarget.uid,
        title: directMsgTitle.trim().slice(0, 120),
        body: directMsgBody.trim().slice(0, 400),
        type: 'system',
        isRead: false,
        createdAt: serverTimestamp(),
      });
      await logAdminAction('DIRECT_NOTIFICATION', directMsgTarget.username, directMsgTitle.trim());
      onToast(isAr ? 'تم إرسال التنبيه الخاص' : 'Direct Alert Sent', directMsgTarget.displayName);
      setDirectMsgTarget(null);
      setDirectMsgTitle('');
      setDirectMsgBody('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleAddFeatured = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = featSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!slug || !featName.trim()) return;
    try {
      await setDoc(doc(db, 'featured_streamers', slug), {
        slug,
        username: slug,
        displayName: featName.trim().slice(0, 80),
        category: featCategory.trim().slice(0, 80) || 'Just Chatting',
        language: 'ar',
        priority: featured.length + 1,
        isPinned: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('PIN_FEATURED', slug, featName.trim());
      setFeatSlug('');
      setFeatName('');
      onToast(isAr ? 'تم التثبيت بالرئيسية' : 'Pinned', slug);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `featured_streamers/${slug}`);
    }
  };

  const handleQuickPinLive = async (ch: KickStreamItem) => {
    try {
      await setDoc(doc(db, 'featured_streamers', ch.slug), {
        slug: ch.slug,
        username: ch.username,
        displayName: ch.displayName.slice(0, 80),
        category: ch.category.slice(0, 80) || 'Just Chatting',
        language: ch.language.slice(0, 16) || 'ar',
        priority: featured.length + 1,
        isPinned: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('QUICK_PIN_FEATURED', ch.slug, ch.displayName);
      onToast(isAr ? 'تم التثبيت بالرئيسية' : 'Pinned to Home', ch.displayName);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `featured_streamers/${ch.slug}`);
    }
  };

  const handleMoveFeatured = async (index: number, dir: -1 | 1) => {
    const swapIdx = index + dir;
    if (swapIdx < 0 || swapIdx >= featured.length) return;
    const a = featured[index];
    const b = featured[swapIdx];
    try {
      await Promise.all([
        updateDoc(doc(db, 'featured_streamers', a.slug), {
          priority: swapIdx + 1,
          updatedAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'featured_streamers', b.slug), {
          priority: index + 1,
          updatedAt: serverTimestamp(),
        }),
      ]);
      await logAdminAction('REORDER_FEATURED', a.slug, `priority -> ${swapIdx + 1}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `featured_streamers/${a.slug}`);
    }
  };

  const handleDeleteFeatured = async (slug: string) => {
    try {
      await deleteDoc(doc(db, 'featured_streamers', slug));
      await logAdminAction('UNPIN_FEATURED', slug, 'Removed from featured list');
      onToast(isAr ? 'تمت الإزالة' : 'Removed', slug);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `featured_streamers/${slug}`);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastBody.trim()) return;
    const id = `bc_${Date.now()}`;
    try {
      await setDoc(doc(db, 'broadcasts', id), {
        id,
        title: broadcastTitle.trim().slice(0, 120),
        body: broadcastBody.trim().slice(0, 400),
        senderUid: user.uid,
        createdAt: serverTimestamp(),
      });
      await logAdminAction('GLOBAL_BROADCAST', id, broadcastTitle.trim());
      onToast(isAr ? 'تم إرسال الإشعار الجماعي' : 'Broadcast Sent', broadcastTitle);
      setBroadcastTitle('');
      setBroadcastBody('');
      loadBroadcasts();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `broadcasts/${id}`);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'broadcasts', id));
      setBroadcastHistory((prev) => prev.filter((b) => b.id !== id));
      await logAdminAction('DELETE_BROADCAST', id, 'Deleted global broadcast');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `broadcasts/${id}`);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOpts = pollOpts.map((o) => o.trim().slice(0, 80)).filter(Boolean);
    if (pollQuestion.trim().length < 3 || cleanedOpts.length < 2) {
      onToast(
        isAr ? 'أكمل الاستطلاع' : 'Complete Poll',
        isAr ? 'اكتب سؤالاً وخيارين على الأقل.' : 'Provide a question and at least 2 options.'
      );
      return;
    }
    const pollId = `poll_${Date.now()}`;
    const slug = pollChannelSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'all';
    try {
      await setDoc(doc(db, 'polls', pollId), {
        id: pollId,
        question: pollQuestion.trim().slice(0, 160),
        channelSlug: slug,
        options: cleanedOpts.slice(0, 4),
        count0: 0,
        count1: 0,
        count2: 0,
        count3: 0,
        isActive: true,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('CREATE_POLL', slug, pollQuestion.trim());
      setPollQuestion('');
      setPollOpts(['', '', '']);
      loadPolls();
      onToast(isAr ? 'تم نشر التصويت المباشر' : 'Live Poll Launched', pollQuestion);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `polls/${pollId}`);
    }
  };

  const handleTogglePollActive = async (poll: LivePoll) => {
    try {
      await updateDoc(doc(db, 'polls', poll.id), {
        isActive: !poll.isActive,
        updatedAt: serverTimestamp(),
      });
      setPollsList((prev) =>
        prev.map((p) => (p.id === poll.id ? { ...p, isActive: !poll.isActive } : p))
      );
      await logAdminAction('TOGGLE_POLL', poll.id, `isActive -> ${!poll.isActive}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `polls/${poll.id}`);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    try {
      await deleteDoc(doc(db, 'polls', pollId));
      setPollsList((prev) => prev.filter((p) => p.id !== pollId));
      await logAdminAction('DELETE_POLL', pollId, 'Deleted poll');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `polls/${pollId}`);
    }
  };

  const handleSaveChannelPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = modSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    try {
      if (!modPinText.trim()) {
        await deleteDoc(doc(db, 'channel_pins', clean)).catch(() => {});
        await logAdminAction('CLEAR_CHANNEL_PIN', clean, 'Cleared pinned chat notice');
        onToast(isAr ? 'تم إزالة التثبيت' : 'Pin Cleared', clean);
      } else {
        await setDoc(doc(db, 'channel_pins', clean), {
          channelSlug: clean,
          text: modPinText.trim().slice(0, 240),
          pinnedByName: actorName,
          pinnedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        await logAdminAction('SET_CHANNEL_PIN', clean, modPinText.trim());
        onToast(isAr ? 'تم تثبيت التنبيه في الشات' : 'Notice Pinned in Chat', clean);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `channel_pins/${clean}`);
    }
  };

  const handleSendOfficialChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = modSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean || !officialChatMsg.trim()) return;
    const msgId = `adm_m_${Date.now()}`;
    try {
      await setDoc(doc(db, `channels/${clean}/messages`, msgId), {
        id: msgId,
        channelSlug: clean,
        authorUid: user.uid,
        authorName: actorName,
        text: officialChatMsg.trim().slice(0, 300),
        isAdminBadge: true,
        createdAt: serverTimestamp(),
      });
      setOfficialChatMsg('');
      await logAdminAction('OFFICIAL_CHAT_MSG', clean, officialChatMsg.trim());
      loadModerationChannel(clean);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `channels/${clean}/messages/${msgId}`);
    }
  };

  const handleDeleteChatMessage = async (msg: ChatMessage) => {
    try {
      await deleteDoc(doc(db, `channels/${msg.channelSlug}/messages`, msg.id));
      setModMessages((prev) => prev.filter((m) => m.id !== msg.id));
      await logAdminAction('DELETE_CHAT_MSG', msg.channelSlug, `${msg.authorName}: ${msg.text}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `channels/${msg.channelSlug}/messages/${msg.id}`
      );
    }
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    try {
      await deleteDoc(doc(db, 'stats_snapshots', snapId));
      await logAdminAction('DELETE_SNAPSHOT', snapId, 'Deleted historical snapshot');
      onToast(isAr ? 'تم حذف اللقطة' : 'Snapshot Deleted', snapId);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stats_snapshots/${snapId}`);
    }
  };

  const handleExportReport = (type: 'users' | 'users-csv' | 'platform') => {
    if (type === 'users-csv') {
      const rows = [
        ['UID', 'DisplayName', 'Username', 'Role', 'Banned', 'WatchHours'],
        ...usersList.map((u) => [
          u.uid,
          u.displayName,
          `@${u.username}`,
          u.role,
          String(u.isBanned),
          (u.watchMinutes / 60).toFixed(1),
        ]),
      ];
      const csv = rows
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `respect-fans-users-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const payload =
      type === 'users'
        ? usersList
        : {
            exportedAt: new Date().toISOString(),
            siteConfig: cfgForm,
            totalUsers: usersList.length,
            totalPlatformWatchHours: Number(
              (usersList.reduce((acc, u) => acc + u.watchMinutes, 0) / 60).toFixed(1)
            ),
            liveStreamsCount: streams.length,
            totalLiveViewers: streams.reduce((acc, s) => acc + s.viewersCount, 0),
            featured,
            snapshots,
          };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respect-fans-${type}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalLiveViewers = useMemo(
    () => streams.reduce((acc, s) => acc + s.viewersCount, 0),
    [streams]
  );
  const totalWatchHours = useMemo(
    () => Number((usersList.reduce((acc, u) => acc + u.watchMinutes, 0) / 60).toFixed(1)),
    [usersList]
  );
  const bannedCount = useMemo(() => usersList.filter((u) => u.isBanned).length, [usersList]);
  const staffCount = useMemo(
    () => usersList.filter((u) => u.role === 'admin' || u.role === 'moderator').length,
    [usersList]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList
      .filter((u) => {
        if (userFilter === 'admins' && u.role === 'user') return false;
        if (userFilter === 'banned' && !u.isBanned) return false;
        if (!q) return true;
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (userSort === 'watch') return b.watchMinutes - a.watchMinutes;
        return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
      });
  }, [usersList, userSearch, userFilter, userSort]);

  const liveMap = useMemo(() => new Map(streams.map((s) => [s.slug, s])), [streams]);

  const tabItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: isAr ? 'القيادة والفحص' : 'Command', icon: <ZapIcon className="w-4 h-4" /> },
    { id: 'brand', label: isAr ? 'الهوية والإعلان' : 'Brand', icon: <SparkIcon className="w-4 h-4" /> },
    { id: 'theme', label: isAr ? 'الألوان والتخطيط' : 'Theme', icon: <PaletteIcon className="w-4 h-4" /> },
    { id: 'modules', label: isAr ? 'أقسام الموقع' : 'Modules', icon: <SlidersIcon className="w-4 h-4" /> },
    { id: 'player', label: isAr ? 'سياسة المشغّل' : 'Player', icon: <PlayIcon className="w-4 h-4" /> },
    { id: 'catalog', label: isAr ? 'التصفية والمميزون' : 'Catalog', icon: <EyeIcon className="w-4 h-4" /> },
    { id: 'users', label: `${isAr ? 'الأعضاء' : 'Users'} (${usersList.length})`, icon: <ShieldIcon className="w-4 h-4" /> },
    { id: 'community', label: isAr ? 'الدردشة والتدقيق' : 'Shield & Audit', icon: <ChatIcon className="w-4 h-4" /> },
  ];

  const renderToggleRow = (
    key: keyof SiteConfig,
    titleAr: string,
    titleEn: string,
    descAr: string,
    descEn: string
  ) => {
    const val = cfgForm[key] !== false && Boolean(cfgForm[key] ?? true);
    return (
      <div
        key={String(key)}
        className="flex items-center justify-between gap-3 p-3.5 rounded-2xl rf-surface-soft"
      >
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold">{isAr ? titleAr : titleEn}</div>
          <div className="text-[11px] text-purple-700/75 dark:text-purple-200/75 leading-relaxed">
            {isAr ? descAr : descEn}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCfgForm((prev) => ({ ...prev, [key]: !val }))}
          className={`min-w-[58px] min-h-[34px] px-3 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
            val
              ? 'rf-btn-primary'
              : 'bg-purple-950/10 dark:bg-white/10 text-purple-900/70 dark:text-purple-200/75'
          }`}
        >
          {val ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6 rf-enter">
      {/* رأس استوديو التحكم الكامل */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center">
            <ShieldIcon className="w-6 h-6 text-amber-500" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display-rf text-xl sm:text-2xl font-bold">{t.adminTitle}</h1>
              {isFounder && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-600 dark:text-amber-300 text-[11px] font-bold">
                  {t.founderBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-purple-700/75 dark:text-purple-200/75">{user.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => persistSiteConfig(cfgForm, 'Full site config save from header')}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-md shadow-emerald-600/25 disabled:opacity-60"
          >
            <CheckIcon className="w-4 h-4" />
            <span>{savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'تطبيق كل تغييرات الموقع' : 'Apply All Site Changes'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportReport('platform')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:border-purple-400/50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-4 h-4" />
            <span>{isAr ? 'تصدير JSON' : 'Export JSON'}</span>
          </button>

          <button
            type="button"
            disabled={capturingSnap}
            onClick={async () => {
              setCapturingSnap(true);
              await onCaptureSnapshot();
              await logAdminAction('CAPTURE_SNAPSHOT', 'stats_snapshots', `${totalLiveViewers} viewers`);
              setCapturingSnap(false);
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <StatsIcon className="w-4 h-4" />
            <span>{t.captureSnapshot}</span>
          </button>
        </div>
      </div>

      {/* شريط التبويبات المنظمة للتحكم الشامل */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl rf-surface-soft">
        {tabItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              tab === item.id ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* 1. مركز القيادة والفحص المباشر */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {[
              { label: isAr ? 'المستخدمون' : 'Users', val: usersList.length.toLocaleString() },
              { label: isAr ? 'ساعات المشاهدة' : 'Watch Hours', val: `${totalWatchHours}h` },
              { label: isAr ? 'الطاقم الإداري' : 'Staff', val: staffCount.toLocaleString() },
              { label: isAr ? 'المحظورون' : 'Banned', val: bannedCount.toLocaleString() },
              { label: isAr ? 'المشاهدات الحية' : 'Live Viewers', val: totalLiveViewers.toLocaleString() },
              { label: isAr ? 'اللقطات التاريخية' : 'Snapshots', val: snapshots.length.toLocaleString() },
            ].map((kpi) => (
              <div key={kpi.label} className="rf-surface rf-glass rounded-3xl p-4">
                <div className="text-xs text-purple-700/75 dark:text-purple-200/75">{kpi.label}</div>
                <div className="font-tabular text-2xl font-extrabold mt-1">{kpi.val}</div>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* صحة الخادم وكاش البث */}
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <DatabaseIcon className="w-5 h-5 text-purple-700 dark:text-purple-300" />
                  <h2 className="font-display-rf text-base font-bold">
                    {isAr ? 'حالة الخادم والبروكسي والكاش' : 'Server, Proxy & Cache Engine'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearServerCache}
                    disabled={clearingCache}
                    className="px-3 py-1.5 rounded-xl rf-surface-soft hover:bg-amber-500/20 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <TrashIcon className="w-3.5 h-3.5 text-amber-500" />
                    <span>{clearingCache ? '...' : t.clearCacheBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={checkHealth}
                    disabled={checkingHealth}
                    className="px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-500/15 whitespace-nowrap"
                  >
                    <RefreshIcon className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
                    <span>{isAr ? 'فحص' : 'Check'}</span>
                  </button>
                </div>
              </div>

              {health ? (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
                    <span>Cloudflare Worker Proxy</span>
                    <span className={health.workerConfigured ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                      {health.workerConfigured ? (isAr ? 'مفعل' : 'Active') : isAr ? 'سلسلة البروكسي' : 'Fallback Chain'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
                    <span>Kick Official API Token</span>
                    <span className={health.kickTokenConfigured ? 'text-emerald-500 font-bold' : 'text-purple-400 font-semibold'}>
                      {health.kickTokenConfigured ? (isAr ? 'متصل' : 'Configured') : isAr ? 'اختياري' : 'Optional'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
                    <span>AI Mood Concierge</span>
                    <span className={health.aiConfigured ? 'text-emerald-500 font-bold' : 'text-purple-400 font-semibold'}>
                      {health.aiConfigured ? (isAr ? 'جاهز' : 'Ready') : isAr ? 'معطل' : 'Disabled'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span>{isAr ? 'مسار البث المعتمد' : 'Proxy Chain'}</span>
                    <span className="font-tabular text-purple-800/80 dark:text-purple-200/80" dir="ltr">
                      {health.proxyChain.join(' -> ')}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs opacity-75">{isAr ? 'جاري الفحص...' : 'Checking health...'}</p>
              )}
            </section>

            {/* فحص قناة مباشر Live Channel Probe */}
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ZapIcon className="w-5 h-5 text-amber-500" />
                <h2 className="font-display-rf text-base font-bold">
                  {isAr ? 'أداة فحص قناة Kick واستخراج البث' : 'Live Kick Channel Probe & Diagnostics'}
                </h2>
              </div>

              <form onSubmit={handleRunProbe} className="flex items-center gap-2">
                <input
                  type="text"
                  value={probeSlug}
                  onChange={(e) => setProbeSlug(e.target.value)}
                  placeholder="drb7h..."
                  dir="ltr"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs focus:outline-none focus:border-purple-400"
                />
                <button
                  type="submit"
                  disabled={probing}
                  className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {probing ? (isAr ? 'جاري الفحص...' : 'Probing...') : t.probeStreamBtn}
                </button>
              </form>

              {probeResult ? (
                <div className="rounded-2xl rf-surface-soft p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <div className="opacity-70">{isAr ? 'القناة' : 'Channel'}</div>
                    <div className="font-bold font-tabular" dir="ltr">@{probeResult.slug}</div>
                  </div>
                  <div>
                    <div className="opacity-70">{isAr ? 'الحالة' : 'Status'}</div>
                    <div className={`font-bold ${probeResult.isLive ? 'text-emerald-500' : 'text-amber-500'}`}>
                      {probeResult.isLive ? (isAr ? 'مباشر' : 'LIVE') : isAr ? 'غير متصل' : 'OFFLINE'}
                    </div>
                  </div>
                  <div>
                    <div className="opacity-70">{isAr ? 'رابط HLS' : 'Playback URL'}</div>
                    <div className={`font-bold ${probeResult.hasPlaybackUrl ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {probeResult.hasPlaybackUrl ? 'm3u8 OK' : 'NULL'}
                    </div>
                  </div>
                  <div>
                    <div className="opacity-70">{isAr ? 'زمن الاستجابة' : 'Latency'}</div>
                    <div className="font-bold font-tabular">{probeResult.latencyMs}ms</div>
                  </div>
                  <div>
                    <div className="opacity-70">{isAr ? 'المصدر' : 'Source'}</div>
                    <div className="font-bold truncate">{probeResult.source}</div>
                  </div>
                  <div>
                    <div className="opacity-70">{isAr ? 'المشاهدون' : 'Viewers'}</div>
                    <div className="font-bold font-tabular">{probeResult.viewersCount.toLocaleString()}</div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
                  {isAr
                    ? 'اختبر استجابة أي قناة مباشرة وتحقق من وجود رابط m3u8 وسرعة البروكسي.'
                    : 'Test any Kick channel in real time to verify m3u8 availability and proxy latency.'}
                </p>
              )}
            </section>
          </div>

          {/* إدارة اللقطات التاريخية */}
          <section className="rf-surface rf-glass rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? `سجل اللقطات التاريخية (${snapshots.length})` : `Historical Snapshots (${snapshots.length})`}
              </h2>
            </div>
            {snapshots.length === 0 ? (
              <p className="text-xs opacity-75">
                {isAr ? 'لا توجد لقطات محفوظة بعد.' : 'No snapshots saved yet.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {snapshots.slice(-9).reverse().map((snap) => (
                  <div
                    key={snap.id}
                    className="p-3 rounded-2xl rf-surface-soft flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold font-tabular">{snap.totalViewers.toLocaleString()} {t.viewers}</div>
                      <div className="opacity-75 truncate">
                        {snap.hourKey} · {snap.topChannelSlug}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSnapshot(snap.id)}
                      className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-500 shrink-0"
                      aria-label="Delete snapshot"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 2. الهوية والعلامة التجارية والواجهة الرئيسية والإعلان */}
      {tab === 'brand' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persistSiteConfig(cfgForm, 'Updated brand & announcements');
          }}
          className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-lg font-bold">
                {isAr ? 'الهوية والشعار ونصوص الواجهة الرئيسية' : 'Brand Identity, Hero Spotlight & Footer'}
              </h2>
              <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
                {isAr
                  ? 'غيّر اسم المنصة، الشعار الفرعي، نصوص البطاقة الملكية، ونص الفوتر لحظياً.'
                  : 'Customize platform name, taglines, spotlight copy, and footer text live.'}
              </p>
            </div>
            <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
              {t.save}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'اسم المنصة (Brand Name)' : 'Platform Name'}</span>
              <input
                type="text"
                maxLength={60}
                value={cfgForm.siteName}
                onChange={(e) => setCfgForm((p) => ({ ...p, siteName: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'قناة الهيرو المخصصة في الرئيسية (اختياري)' : 'Pinned Hero Channel Slug (Optional)'}</span>
              <input
                type="text"
                maxLength={64}
                dir="ltr"
                value={cfgForm.heroChannelSlug || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroChannelSlug: e.target.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
                placeholder={isAr ? 'اتركه فارغاً لاختيار أعلى بث حي تلقائياً' : 'Leave empty to auto-pick top live stream'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الوسم الترحيبي بالعربية (Hero Badge)' : 'Hero Badge (Arabic)'}</span>
              <input
                type="text"
                maxLength={80}
                value={cfgForm.heroBadgeAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroBadgeAr: e.target.value }))}
                placeholder="بث مباشر 24/7"
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الوسم الترحيبي بالإنجليزية' : 'Hero Badge (English)'}</span>
              <input
                type="text"
                maxLength={80}
                dir="ltr"
                value={cfgForm.heroBadgeEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroBadgeEn: e.target.value }))}
                placeholder="LIVE SPOTLIGHT"
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'عنوان بديل للبطاقة الملكية (عربي)' : 'Hero Title Override (AR)'}</span>
              <input
                type="text"
                maxLength={140}
                value={cfgForm.heroTitleAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroTitleAr: e.target.value }))}
                placeholder={isAr ? 'يظهر فوق عنوان البث عند تعبئته' : 'Overrides spotlight headline when set'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'عنوان بديل للبطاقة الملكية (إنجليزي)' : 'Hero Title Override (EN)'}</span>
              <input
                type="text"
                maxLength={140}
                dir="ltr"
                value={cfgForm.heroTitleEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroTitleEn: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الشعار الوصفي في الفوتر (عربي)' : 'Footer Text (Arabic)'}</span>
              <input
                type="text"
                maxLength={180}
                value={cfgForm.footerTextAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, footerTextAr: e.target.value }))}
                placeholder="منصة البث المباشر العربية · بثوث حقيقية لحظة بلحظة"
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الشعار الوصفي في الفوتر (إنجليزي)' : 'Footer Text (English)'}</span>
              <input
                type="text"
                maxLength={180}
                dir="ltr"
                value={cfgForm.footerTextEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, footerTextEn: e.target.value }))}
                placeholder="Real-Time Kick Streaming Studio"
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>
          </div>

          <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

          {/* شريط الإعلان أعلى الصفحة الرئيسية */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display-rf text-base font-bold">
                {isAr ? 'شريط الإعلان العلوي بالصفحة الرئيسية' : 'Top Homepage Announcement Banner'}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {ANNOUNCEMENT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() =>
                      setCfgForm((p) => ({
                        ...p,
                        announcementAr: tpl.ar,
                        announcementEn: tpl.en,
                        announcementType: tpl.type,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg rf-surface-soft hover:bg-purple-500/20 text-[11px] font-semibold"
                  >
                    + {isAr ? tpl.labelAr : tpl.labelEn}
                  </button>
                ))}
                {(cfgForm.announcementAr || cfgForm.announcementEn) && (
                  <button
                    type="button"
                    onClick={() =>
                      setCfgForm((p) => ({
                        ...p,
                        announcementAr: '',
                        announcementEn: '',
                        announcementLink: '',
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-bold"
                  >
                    {isAr ? 'مسح الإعلان' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'نص الإعلان بالعربية' : 'Announcement (Arabic)'}</span>
                <input
                  type="text"
                  maxLength={240}
                  value={cfgForm.announcementAr}
                  onChange={(e) => setCfgForm((p) => ({ ...p, announcementAr: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'نص الإعلان بالإنجليزية' : 'Announcement (English)'}</span>
                <input
                  type="text"
                  maxLength={240}
                  dir="ltr"
                  value={cfgForm.announcementEn}
                  onChange={(e) => setCfgForm((p) => ({ ...p, announcementEn: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'نمط ولون الإعلان' : 'Banner Style'}</span>
                <select
                  value={cfgForm.announcementType || 'royal'}
                  onChange={(e) =>
                    setCfgForm((p) => ({
                      ...p,
                      announcementType: e.target.value as SiteConfig['announcementType'],
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
                >
                  <option value="royal">{isAr ? 'بنفسجي ملكي (Royal)' : 'Royal Violet'}</option>
                  <option value="gold">{isAr ? 'ذهبي VIP (Gold)' : 'Gold VIP'}</option>
                  <option value="warning">{isAr ? 'تحذير برتقالي (Warning)' : 'Amber Warning'}</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'رابط أو اسم قناة عند الضغط (اختياري)' : 'Target URL or Channel Slug (Optional)'}</span>
                <input
                  type="text"
                  maxLength={300}
                  dir="ltr"
                  value={cfgForm.announcementLink || ''}
                  onChange={(e) => setCfgForm((p) => ({ ...p, announcementLink: e.target.value }))}
                  placeholder="https://... or drb7h"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
              </label>
            </div>
          </div>
        </form>
      )}

      {/* 3. الألوان والتخطيط والجماليات */}
      {tab === 'theme' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persistSiteConfig(cfgForm, 'Updated global colors & layout');
          }}
          className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-lg font-bold">
                {isAr ? 'تخصيص الألوان الملكية وتخطيط الشبكة' : 'Global Colors, Theme & Grid Layout'}
              </h2>
              <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
                {isAr
                  ? 'اختر أي باليت جاهزة أو حدد اللون الرئيسي والثانوي بحرية لتتغير كامل أزرار وتوهج المنصة.'
                  : 'Pick a curated theme palette or custom colors to transform buttons and glows site-wide.'}
              </p>
            </div>
            <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
              {t.save}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {COLOR_PRESETS.map((preset) => {
              const active =
                cfgForm.accentColor.toLowerCase() === preset.primary.toLowerCase() &&
                (cfgForm.secondaryColor || '#A855F7').toLowerCase() === preset.secondary.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setCfgForm((p) => ({
                      ...p,
                      accentColor: preset.primary,
                      secondaryColor: preset.secondary,
                    }))
                  }
                  className={`p-3 rounded-2xl border text-start transition-all ${
                    active
                      ? 'border-amber-400 bg-purple-600/20 shadow-lg'
                      : 'rf-surface-soft hover:border-purple-400/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="w-5 h-5 rounded-lg" style={{ backgroundColor: preset.primary }} />
                    <span className="w-5 h-5 rounded-lg" style={{ backgroundColor: preset.secondary }} />
                  </div>
                  <div className="text-xs font-bold truncate">{isAr ? preset.nameAr : preset.nameEn}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'اللون الأساسي (--rf-primary)' : 'Primary Color'}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={cfgForm.accentColor}
                  onChange={(e) => setCfgForm((p) => ({ ...p, accentColor: e.target.value }))}
                  className="w-11 h-10 rounded-xl cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={cfgForm.accentColor}
                  onChange={(e) => setCfgForm((p) => ({ ...p, accentColor: e.target.value }))}
                  dir="ltr"
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft font-tabular"
                />
              </div>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'اللون الثانوي (--rf-secondary)' : 'Secondary Glow'}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={cfgForm.secondaryColor || '#A855F7'}
                  onChange={(e) => setCfgForm((p) => ({ ...p, secondaryColor: e.target.value }))}
                  className="w-11 h-10 rounded-xl cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={cfgForm.secondaryColor || '#A855F7'}
                  onChange={(e) => setCfgForm((p) => ({ ...p, secondaryColor: e.target.value }))}
                  dir="ltr"
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft font-tabular"
                />
              </div>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'المظهر الافتراضي للزوار' : 'Default Guest Theme'}</span>
              <select
                value={cfgForm.defaultTheme || 'dark'}
                onChange={(e) => setCfgForm((p) => ({ ...p, defaultTheme: e.target.value as ThemeMode }))}
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="dark">{t.themeDark}</option>
                <option value="light">{t.themeLight}</option>
                <option value="auto">{t.themeAuto}</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'اللغة الافتراضية' : 'Default Language'}</span>
              <select
                value={cfgForm.defaultLanguage || 'ar'}
                onChange={(e) => setCfgForm((p) => ({ ...p, defaultLanguage: e.target.value as Language }))}
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="ar">العربية RTL</option>
                <option value="en">English LTR</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'عدد القنوات بكل صف (Desktop)' : 'Cards Per Row'}</span>
              <select
                value={cfgForm.streamsPerRow || 4}
                onChange={(e) => setCfgForm((p) => ({ ...p, streamsPerRow: Number(e.target.value) }))}
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value={2}>2 {isAr ? 'بطاقات' : 'Cards'}</option>
                <option value={3}>3 {isAr ? 'بطاقات' : 'Cards'}</option>
                <option value={4}>4 {isAr ? 'بطاقات' : 'Cards'}</option>
                <option value={5}>5 {isAr ? 'بطاقات' : 'Cards'}</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'كثافة البطاقات' : 'Card Density'}</span>
              <select
                value={cfgForm.cardDensity || 'comfortable'}
                onChange={(e) =>
                  setCfgForm((p) => ({ ...p, cardDensity: e.target.value as 'comfortable' | 'compact' }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="comfortable">{isAr ? 'مريح (Comfortable)' : 'Comfortable'}</option>
                <option value="compact">{isAr ? 'مضغوط (Compact)' : 'Compact'}</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الترتيب الافتراضي للرئيسية' : 'Default Home Sort'}</span>
              <select
                value={cfgForm.defaultHomeSort || 'viewers'}
                onChange={(e) =>
                  setCfgForm((p) => ({ ...p, defaultHomeSort: e.target.value as 'viewers' | 'recent' }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="viewers">{t.sortViewers}</option>
                <option value="recent">{t.sortRecent}</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {renderToggleRow(
              'enableGlass',
              'التأثير الزجاجي الفاخر (Glassmorphism)',
              'Glassmorphism Blur',
              'تفعيل الضبابية الزجاجية للبطاقات والقوائم',
              'Enable frosted glass backdrop blur'
            )}
            {renderToggleRow(
              'enableAnimations',
              'الحركات والانتقالات السلسة',
              'Smooth Animations',
              'تعطيله يجعل الواجهة فورية بالكامل للأجهزة الضعيفة',
              'Disable for instant zero-motion mode'
            )}
          </div>
        </form>
      )}

      {/* 4. التحكم الكامل بجميع أقسام الموقع وصلاحيات الزوار */}
      {tab === 'modules' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persistSiteConfig(cfgForm, 'Updated site modules & permissions');
          }}
          className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-lg font-bold">
                {isAr ? 'التحكم الكامل في كل صفحة وزر بالمنصة' : 'Full Site Modules & Access Matrix'}
              </h2>
              <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
                {isAr
                  ? 'فعّل أو أوقف أي قسم، صفحة، أداة، أو صلاحية زوار بنقرة واحدة.'
                  : 'Enable or disable any section, page, feature, or guest capability instantly.'}
              </p>
            </div>
            <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
              {t.save}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {renderToggleRow('enableChat', 'الدردشة الحية بالمشغّل', 'Live Player Chat', 'إظهار صندوق المحادثة أسفل وبجانب البث', 'Show live chat box in player')}
            {renderToggleRow('enableKickWsChat', 'دمج محادثة Kick المباشرة', 'Kick WebSocket Chat', 'سحب رسائل القناة الحية من Kick مباشرة', 'Stream live messages from Kick WS')}
            {renderToggleRow('enableMultiView', 'المشاهدة المتعددة Multi-View', 'Multi-View Grid', 'السماح بمشاهدة عدة قنوات معاً', 'Allow multi-channel viewing')}
            {renderToggleRow('enableStats', 'صفحة الإحصائيات والترند', 'Analytics Page', 'إظهار تبويب الإحصائيات والرسوم البيانية', 'Show analytics navigation & page')}
            {renderToggleRow('enableReplays', 'إعادة البثوث واللقطات VODs', 'Replays & Clips', 'تمكين مشاهدة تسجيلات البثوث واللقطات', 'Allow VODs and clips playback')}
            {renderToggleRow('enablePolls', 'استطلاعات الرأي الحية', 'Live Polls', 'إظهار بطاقة التصويت التفاعلية للجمهور', 'Show live community polls')}
            {renderToggleRow('enableAiMood', 'اقتراح الستريمر حسب المزاج', 'AI Mood Matcher', 'تفعيل أداة اختيار البث بالذكاء الاصطناعي', 'Show AI mood recommendation card')}
            {renderToggleRow('enableSearch', 'البحث الفوري في الرئيسية', 'Homepage Search', 'إظهار شريط البحث الحي والاختصار السريع', 'Show live Kick search bar')}
            {renderToggleRow('enableManualAdd', 'إضافة أي قناة Kick يدوياً', 'Manual Channel Add', 'السماح بإضافة أي اسم مستخدم Kick يدوياً', 'Allow users to add custom Kick slugs')}
            {renderToggleRow('enableFavorites', 'صفحة الستريمرز المفضلين', 'Favorites Page', 'تفعيل حفظ وإدارة قائمة الستريمرز', 'Enable favorites page & saving')}
            {renderToggleRow('enableNotifications', 'مركز الإشعارات', 'Notifications Center', 'إظهار جرس الإشعارات وتنبيهات البث', 'Show notifications bell & inbox')}
            {renderToggleRow('enableAboutPage', 'صفحة حول المنصة', 'About & Privacy Page', 'إظهار رابط صفحة المعلومات والخصوصية', 'Show About page link in navigation')}
            {renderToggleRow('showHeroSpotlight', 'بطاقة البث الأبرز (Hero)', 'Hero Spotlight', 'عرض البطاقة الملكية الكبيرة أعلى الرئيسية', 'Show top spotlight hero banner')}
            {renderToggleRow('showTrendingRow', 'شريط الترند الصاعد الآن', 'Rising Trending Row', 'عرض القنوات الصاعدة آخر ساعة', 'Show hourly rising streams shelf')}
            {renderToggleRow('showCategoriesBar', 'شريط تصنيف الفئات', 'Category Filter Bar', 'إظهار فلاتر الألعاب واللغات', 'Show category and language filters')}
            {renderToggleRow('showFeaturedRow', 'قسم مختارات الإدارة', 'Featured Streamers Row', 'إظهار شريط الستريمرز المثبتين من الإدارة', 'Show pinned featured streamers')}
            {renderToggleRow('showContinueWatching', 'قسم تابع المشاهدة', 'Continue Watching', 'إظهار آخر القنوات التي شاهدها العضو', 'Show recent watched channels row')}
            {renderToggleRow('showViewerCounts', 'إظهار أعداد المشاهدين', 'Show Viewer Counts', 'عرض أرقام المشاهدين المباشرة في كل مكان', 'Display viewer numbers across cards & player')}
            {renderToggleRow('guestCanWatch', 'مشاهدة الزوار بدون حساب', 'Guest Streaming Access', 'عند الإيقاف يُطلب تسجيل الدخول للمشاهدة', 'When OFF, guests must sign in to watch')}
            {renderToggleRow('allowRegistration', 'فتح إنشاء حسابات جديدة', 'Allow Registration', 'إتاحة زر تسجيل حساب جديد بالبريد الإلكتروني', 'Allow new email account signups')}
          </div>

          <div className="p-4 rounded-2xl border border-amber-400/35 bg-amber-500/10 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-amber-700 dark:text-amber-300">
                  {isAr ? 'وضع الصيانة الشامل للمنصة' : 'Global Maintenance Mode'}
                </div>
                <div className="opacity-80">
                  {isAr
                    ? 'يغلق الموقع للزوار والأعضاء برسالة مخصصة مع بقاء صلاحية الدخول كاملة للمؤسس والإدارة.'
                    : 'Locks the app for non-admins with a custom notice while keeping Admin access intact.'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCfgForm((p) => ({ ...p, maintenanceMode: !p.maintenanceMode }))}
                className={`min-h-[38px] px-4 rounded-xl font-bold ${
                  cfgForm.maintenanceMode ? 'bg-amber-500 text-purple-950' : 'rf-surface-soft'
                }`}
              >
                {cfgForm.maintenanceMode ? (isAr ? 'مفعّل حالياً' : 'MAINTENANCE ON') : isAr ? 'معطّل' : 'OFF'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={300}
                value={cfgForm.maintenanceMessageAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, maintenanceMessageAr: e.target.value }))}
                placeholder={isAr ? 'رسالة الصيانة بالعربية...' : 'Maintenance notice (AR)...'}
                className="px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#190836]/85 border border-amber-300/35"
              />
              <input
                type="text"
                maxLength={300}
                dir="ltr"
                value={cfgForm.maintenanceMessageEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, maintenanceMessageEn: e.target.value }))}
                placeholder="Maintenance notice (EN)..."
                className="px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#190836]/85 border border-amber-300/35"
              />
            </div>
          </div>
        </form>
      )}

      {/* 5. سياسات محرك التشغيل على مستوى الموقع */}
      {tab === 'player' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persistSiteConfig(cfgForm, 'Updated player policies');
          }}
          className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-lg font-bold">
                {isAr ? 'التحكم الكامل بمحرك التشغيل والأدوات المتقدمة' : 'Global Smart Player Engine Policies'}
              </h2>
              <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
                {isAr
                  ? 'اضبط سلوك hls.js، حدود الشاشات المتعددة، أدوات الصوت والصورة، والمشغل العائم.'
                  : 'Configure hls.js stability limits, multi-view max slots, audio boost, DVR, and mini-player.'}
              </p>
            </div>
            <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
              {t.save}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الحد الأقصى لشاشات Multi-View' : 'Max Multi-View Slots'}</span>
              <select
                value={cfgForm.maxMultiViewSlots || 4}
                onChange={(e) => setCfgForm((p) => ({ ...p, maxMultiViewSlots: Number(e.target.value) }))}
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value={2}>2 {isAr ? 'شاشات' : 'Slots'}</option>
                <option value={3}>3 {isAr ? 'شاشات' : 'Slots'}</option>
                <option value={4}>4 {isAr ? 'شاشات' : 'Slots'}</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'نسبة عرض الفيديو الافتراضية' : 'Default Video Aspect'}</span>
              <select
                value={cfgForm.playerDefaultAspect || 'contain'}
                onChange={(e) =>
                  setCfgForm((p) => ({ ...p, playerDefaultAspect: e.target.value as 'contain' | 'cover' }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="contain">{t.aspectFit}</option>
                <option value="cover">{t.aspectFill}</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'الجودة الافتراضية للمنصة' : 'Global Default Quality'}</span>
              <select
                value={cfgForm.playerDefaultQuality || 'Auto'}
                onChange={(e) => setCfgForm((p) => ({ ...p, playerDefaultQuality: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="Auto">{t.qualityAuto}</option>
                <option value="1080p60">1080p60</option>
                <option value="1080p">1080p</option>
                <option value="720p60">720p60</option>
                <option value="720p">720p</option>
                <option value="480p">480p</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="font-bold">{isAr ? 'محاولات إعادة الاتصال التلقائي' : 'Auto Reconnect Retries'}</span>
              <input
                type="number"
                min={0}
                max={20}
                value={cfgForm.autoReconnectLimit ?? 8}
                onChange={(e) =>
                  setCfgForm((p) => ({ ...p, autoReconnectLimit: Math.min(20, Math.max(0, Number(e.target.value))) }))
                }
                className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 font-tabular"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {renderToggleRow('enableDvrSeek', 'شريط التقديم والترجيع DVR', 'DVR Time-Shift Seek', 'السماح للمشاهد بالترجيع والتقديم -10/+10', 'Allow -10s/+10s and timeline scrubbing')}
            {renderToggleRow('enablePlaybackSpeed', 'التحكم بسرعة التشغيل', 'Playback Speed Control', 'تفعيل سرعات 0.5x حتى 2x', 'Enable 0.5x to 2x playback speeds')}
            {renderToggleRow('enableAudioBoost', 'مضخم الصوت ومعادل الصوت EQ', 'Audio Boost & EQ', 'تفعيل تعزيز الصوت حتى 200% ووضع البودكاست', 'Enable up to 200% Web Audio boost')}
            {renderToggleRow('enableFrameSnapshot', 'التقاط صورة من البث PNG', 'Frame Snapshot Capture', 'السماح بحفظ لقطة فورية عالية الدقة', 'Allow instant frame PNG download')}
            {renderToggleRow('enableSleepTimer', 'مؤقت الإيقاف التلقائي', 'Sleep Timer', 'تفعيل إيقاف البث بعد 15-60 دقيقة', 'Enable automatic sleep timer')}
            {renderToggleRow('enableMiniPlayer', 'المشغّل العائم أثناء التصفح', 'Floating Mini-Player', 'استمرار البث في نافذة صغيرة عند تصفح الصفحات', 'Keep floating mini dock when browsing')}
            {renderToggleRow('showStreamTelemetry', 'مؤشرات المخزن والسرعة والحالة', 'Stream Telemetry Readouts', 'إظهار البفر وسرعة الاتصال ومدة البث', 'Show buffer, speed, and uptime bar')}
          </div>
        </form>
      )}

      {/* 6. التصفية العامة والقنوات المميزة */}
      {tab === 'catalog' && (
        <div className="space-y-5">
          {/* فلاتر إخفاء الفئات والقنوات المحظورة */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display-rf text-base font-bold">
                  {isAr ? 'الفئات المخفية من الصفحة الرئيسية' : 'Hidden Categories'}
                </h2>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => persistSiteConfig(cfgForm, 'Updated hidden categories')}
                  className="px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold"
                >
                  {t.save}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newHiddenCat}
                  onChange={(e) => setNewHiddenCat(e.target.value)}
                  maxLength={60}
                  placeholder={isAr ? 'مثال: Slots أو Gambling...' : 'e.g. Slots or Gambling...'}
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newHiddenCat.trim().slice(0, 60);
                    if (!clean) return;
                    setCfgForm((p) => ({
                      ...p,
                      hiddenCategories: sanitizeTagList([...(p.hiddenCategories || []), clean], 40, 60),
                    }));
                    setNewHiddenCat('');
                  }}
                  className="px-3.5 py-2 rounded-xl rf-btn-primary text-xs font-bold"
                >
                  {isAr ? 'إخفاء' : 'Hide'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(cfgForm.hiddenCategories || []).length === 0 ? (
                  <span className="text-xs opacity-70">{isAr ? 'لا توجد فئات مخفية.' : 'No hidden categories.'}</span>
                ) : (
                  (cfgForm.hiddenCategories || []).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setCfgForm((p) => ({
                          ...p,
                          hiddenCategories: (p.hiddenCategories || []).filter((c) => c !== cat),
                        }))
                      }
                      className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1"
                    >
                      <span>{cat}</span>
                      <CloseIcon className="w-3 h-3" />
                    </button>
                  ))
                )}
              </div>
            </section>

            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display-rf text-base font-bold">
                  {isAr ? 'القنوات المحجوبة على مستوى المنصة' : 'Globally Blocked Channels'}
                </h2>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => persistSiteConfig(cfgForm, 'Updated blocked channels')}
                  className="px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold"
                >
                  {t.save}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBlockedChannel}
                  onChange={(e) => setNewBlockedChannel(e.target.value)}
                  maxLength={64}
                  dir="ltr"
                  placeholder="channel_slug..."
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newBlockedChannel.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
                    if (!clean) return;
                    setCfgForm((p) => ({
                      ...p,
                      blockedChannels: sanitizeTagList([...(p.blockedChannels || []), clean], 80, 64),
                    }));
                    setNewBlockedChannel('');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1"
                >
                  <BanIcon className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حجب' : 'Block'}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(cfgForm.blockedChannels || []).length === 0 ? (
                  <span className="text-xs opacity-70">{isAr ? 'لا توجد قنوات محجوبة.' : 'No blocked channels.'}</span>
                ) : (
                  (cfgForm.blockedChannels || []).map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      onClick={() =>
                        setCfgForm((p) => ({
                          ...p,
                          blockedChannels: (p.blockedChannels || []).filter((s) => s !== slug),
                        }))
                      }
                      className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1"
                      dir="ltr"
                    >
                      <span>@{slug}</span>
                      <CloseIcon className="w-3 h-3" />
                    </button>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* إدارة الستريمرز المميزين */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? 'تثبيت ستريمر مميز بالرئيسية' : 'Pin Featured Streamer'}
              </h2>
              <form onSubmit={handleAddFeatured} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={featSlug}
                    onChange={(e) => setFeatSlug(e.target.value)}
                    placeholder="Kick slug (e.g. drb7h)"
                    dir="ltr"
                    required
                    className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                  />
                  <input
                    type="text"
                    value={featName}
                    onChange={(e) => setFeatName(e.target.value)}
                    placeholder={isAr ? 'الاسم الظاهر' : 'Display Name'}
                    required
                    className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                  />
                </div>
                <input
                  type="text"
                  value={featCategory}
                  onChange={(e) => setFeatCategory(e.target.value)}
                  placeholder="Category"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
                >
                  <PlusIcon className="w-4 h-4" />
                  <span>{isAr ? 'تثبيت بالرئيسية' : 'Pin Streamer'}</span>
                </button>
              </form>

              <div className="space-y-2 max-h-60 overflow-y-auto pt-2">
                {streams.slice(0, 12).map((ch) => {
                  const alreadyPinned = featured.some((f) => f.slug === ch.slug);
                  return (
                    <div key={ch.slug} className="p-2.5 rounded-xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold truncate">{ch.displayName}</div>
                        <div className="opacity-70 font-tabular">@{ch.slug} · {ch.viewersCount.toLocaleString()}</div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyPinned}
                        onClick={() => handleQuickPinLive(ch)}
                        className={`px-3 py-1 rounded-xl font-bold whitespace-nowrap shrink-0 ${
                          alreadyPinned ? 'opacity-50' : 'rf-btn-primary'
                        }`}
                      >
                        {alreadyPinned ? (isAr ? 'مثبت' : 'Pinned') : isAr ? 'تثبيت' : 'Pin'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-3">
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? `الستريمرز المثبتون (${featured.length})` : `Pinned Streamers (${featured.length})`}
              </h2>
              {featured.length === 0 ? (
                <p className="text-xs opacity-75">{isAr ? 'القائمة فارغة.' : 'Empty list.'}</p>
              ) : (
                <div className="space-y-2">
                  {featured.map((item, idx) => {
                    const live = liveMap.get(item.slug);
                    return (
                      <div key={item.slug} className="p-3 rounded-2xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold truncate">{item.displayName}</span>
                            {live?.isLive && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-bold">
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="opacity-70">@{item.slug} · #{idx + 1}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {live && (
                            <button
                              type="button"
                              onClick={() => onWatchChannel(live)}
                              className="p-1.5 rounded-lg hover:bg-purple-500/20 text-purple-400"
                              aria-label="Watch"
                            >
                              <PlayIcon className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveFeatured(idx, -1)}
                            className="p-1.5 rounded-lg hover:bg-purple-500/20 disabled:opacity-30"
                            aria-label="Move up"
                          >
                            <ArrowUpIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === featured.length - 1}
                            onClick={() => handleMoveFeatured(idx, 1)}
                            className="p-1.5 rounded-lg hover:bg-purple-500/20 disabled:opacity-30"
                            aria-label="Move down"
                          >
                            <ArrowDownIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFeatured(item.slug)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500"
                            aria-label="Delete"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* 7. إدارة الأعضاء والأدوار وساعات المشاهدة */}
      {tab === 'users' && (
        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={isAr ? 'ابحث بالاسم أو @username...' : 'Search name or @username...'}
              className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs focus:outline-none focus:border-purple-400"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value as typeof userFilter)}
                className="px-3 py-2 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] font-semibold"
              >
                <option value="all">{isAr ? 'الكل' : 'All Users'}</option>
                <option value="admins">{isAr ? 'الطاقم الإداري' : 'Staff Only'}</option>
                <option value="banned">{isAr ? 'المحظورون' : 'Banned'}</option>
              </select>
              <select
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as typeof userSort)}
                className="px-3 py-2 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] font-semibold"
              >
                <option value="recent">{isAr ? 'الأحدث' : 'Newest'}</option>
                <option value="watch">{isAr ? 'الأكثر مشاهدة' : 'Most Watch Time'}</option>
              </select>
              <button
                type="button"
                onClick={() => handleExportReport('users-csv')}
                className="px-3 py-2 rounded-xl rf-surface-soft font-semibold flex items-center gap-1.5 hover:bg-purple-500/15"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportReport('users')}
                className="px-3 py-2 rounded-xl rf-surface-soft font-semibold flex items-center gap-1.5 hover:bg-purple-500/15"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {directMsgTarget && (
            <form
              onSubmit={handleSendDirectNotification}
              className="rounded-2xl border border-purple-400/45 bg-purple-600/15 p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span>
                  {isAr ? 'تنبيه خاص إلى:' : 'Direct Alert to:'} {directMsgTarget.displayName} (@{directMsgTarget.username})
                </span>
                <button
                  type="button"
                  onClick={() => setDirectMsgTarget(null)}
                  className="hover:text-rose-500"
                >
                  {t.cancel}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={directMsgTitle}
                  onChange={(e) => setDirectMsgTitle(e.target.value)}
                  maxLength={120}
                  required
                  placeholder={isAr ? 'عنوان التنبيه' : 'Alert title'}
                  className="px-3 py-2 rounded-xl bg-white/85 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs"
                />
                <input
                  type="text"
                  value={directMsgBody}
                  onChange={(e) => setDirectMsgBody(e.target.value)}
                  maxLength={400}
                  required
                  placeholder={isAr ? 'نص الرسالة' : 'Message body'}
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-white/85 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold">
                {isAr ? 'إرسال التنبيه' : 'Send Alert'}
              </button>
            </form>
          )}

          {loadingUsers ? (
            <p className="text-sm py-6 text-center">{isAr ? 'جاري التحميل...' : 'Loading...'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-purple-200/70 dark:border-purple-300/15 text-xs text-purple-700/75 dark:text-purple-200/75">
                    <th className="py-2.5 text-start">{isAr ? 'العضو' : 'User'}</th>
                    <th className="py-2.5 text-start">{isAr ? 'المشاهدة' : 'Watch'}</th>
                    <th className="py-2.5 text-start">{isAr ? 'الدور' : 'Role'}</th>
                    <th className="py-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="py-2.5 text-end">{isAr ? 'أدوات التحكم' : 'Controls'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="border-b border-purple-100/70 dark:border-purple-300/10">
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            photoURL={u.photoURL}
                            preset={u.avatarPreset || 'royal'}
                            className="w-8 h-8 rounded-xl"
                          />
                          <div>
                            <div className="font-bold text-xs sm:text-sm">{u.displayName}</div>
                            <div className="text-[11px] text-purple-700/70 dark:text-purple-200/70" dir="ltr">
                              @{u.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-tabular font-bold">{(u.watchMinutes / 60).toFixed(1)}h</span>
                          <button
                            type="button"
                            onClick={() => handleAdjustWatchMinutes(u, 60)}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold hover:bg-emerald-500/25"
                            title={isAr ? '+1 ساعة' : '+1h'}
                          >
                            +1h
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdjustWatchMinutes(u, -60)}
                            className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 font-bold hover:bg-rose-500/25"
                            title={isAr ? '-1 ساعة' : '-1h'}
                          >
                            -1h
                          </button>
                        </div>
                      </td>
                      <td className="py-3">
                        <select
                          value={u.role}
                          disabled={u.uid === user.uid}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserProfile['role'])}
                          className="px-2.5 py-1.5 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] text-xs font-semibold"
                        >
                          <option value="user">user</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-3">
                        <span
                          className={`text-xs font-bold ${
                            u.isBanned ? 'text-rose-500' : 'text-emerald-500'
                          }`}
                        >
                          {u.isBanned ? (isAr ? 'محظور' : 'Banned') : isAr ? 'نشط' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 text-end">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDirectMsgTarget(u)}
                            className="px-2.5 py-1.5 rounded-xl rf-surface-soft text-[11px] font-semibold hover:bg-purple-500/20 whitespace-nowrap"
                          >
                            {isAr ? 'تنبيه' : 'Alert'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetUsernameQuota(u)}
                            className="px-2.5 py-1.5 rounded-xl rf-surface-soft text-[11px] font-semibold hover:bg-purple-500/20 whitespace-nowrap"
                          >
                            {isAr ? 'تصفير اليوزر' : 'Reset @'}
                          </button>
                          {u.uid !== user.uid && (
                            <button
                              type="button"
                              onClick={() => handleToggleBan(u)}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap ${
                                u.isBanned
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {u.isBanned ? (isAr ? 'فك الحظر' : 'Unban') : isAr ? 'حظر' : 'Ban'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 8. درع الدردشة، الاستطلاعات، البثوث الجماعية وسجل التدقيق */}
      {tab === 'community' && (
        <div className="space-y-5">
          {/* درع الحماية للدردشة */}
          <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? 'درع الحماية وقواعد الدردشة العامة' : 'Global Chat Shield & Slow Mode'}
              </h2>
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => persistSiteConfig(cfgForm, 'Updated chat shield settings')}
                className="px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold"
              >
                {t.save}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'الوضع البطيء (ثوانٍ)' : 'Slow Mode (seconds)'}</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={cfgForm.chatSlowModeSec || 0}
                  onChange={(e) =>
                    setCfgForm((p) => ({
                      ...p,
                      chatSlowModeSec: Math.min(120, Math.max(0, Number(e.target.value))),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl rf-surface-soft font-tabular"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="font-bold">{isAr ? 'الحد الأقصى لطول الرسالة' : 'Max Message Length'}</span>
                <input
                  type="number"
                  min={40}
                  max={300}
                  value={cfgForm.chatMaxLength || 260}
                  onChange={(e) =>
                    setCfgForm((p) => ({
                      ...p,
                      chatMaxLength: Math.min(300, Math.max(40, Number(e.target.value))),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl rf-surface-soft font-tabular"
                />
              </label>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    setCfgForm((p) => ({
                      ...p,
                      linksAllowedInChat: p.linksAllowedInChat === false,
                    }))
                  }
                  className={`w-full min-h-[38px] px-3 py-2 rounded-xl font-bold ${
                    cfgForm.linksAllowedInChat !== false
                      ? 'rf-btn-primary'
                      : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  {cfgForm.linksAllowedInChat !== false
                    ? isAr
                      ? 'الروابط بالدردشة: مسموحة'
                      : 'Links in Chat: Allowed'
                    : isAr
                      ? 'الروابط بالدردشة: ممنوعة'
                      : 'Links in Chat: Blocked'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBlockedWord}
                  onChange={(e) => setNewBlockedWord(e.target.value)}
                  maxLength={40}
                  placeholder={isAr ? 'أضف كلمة ممنوعة لفلترتها تلقائياً...' : 'Add blocked word for chat filter...'}
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newBlockedWord.trim().slice(0, 40);
                    if (!clean) return;
                    setCfgForm((p) => ({
                      ...p,
                      blockedWords: sanitizeTagList([...(p.blockedWords || []), clean], 60, 40),
                    }));
                    setNewBlockedWord('');
                  }}
                  className="px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold"
                >
                  {isAr ? 'حظر كلمة' : 'Add Word'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(cfgForm.blockedWords || []).map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() =>
                      setCfgForm((p) => ({
                        ...p,
                        blockedWords: (p.blockedWords || []).filter((w) => w !== word),
                      }))
                    }
                    className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1"
                  >
                    <span>{word}</span>
                    <CloseIcon className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* مراقبة محادثة القناة + التثبيت + الاستطلاعات + الإشعارات الجماعية */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display-rf text-base font-bold">
                  {isAr ? 'مراقبة وتثبيت إعلان القناة' : 'Channel Chat Moderation & Pin'}
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={modSlug}
                    onChange={(e) => setModSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                    dir="ltr"
                    className="w-28 px-2.5 py-1.5 rounded-xl rf-surface-soft text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => loadModerationChannel(modSlug)}
                    className="p-2 rounded-xl rf-surface-soft hover:bg-purple-500/15"
                    aria-label="Reload chat"
                  >
                    <RefreshIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveChannelPin} className="flex gap-2">
                <input
                  type="text"
                  value={modPinText}
                  onChange={(e) => setModPinText(e.target.value)}
                  maxLength={240}
                  placeholder={isAr ? 'رسالة مثبتة أعلى شات هذه القناة...' : 'Pinned notice for this chat...'}
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs"
                />
                <button type="submit" className="px-3.5 py-2 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap">
                  {isAr ? 'تثبيت' : 'Pin'}
                </button>
              </form>

              <form onSubmit={handleSendOfficialChat} className="flex gap-2">
                <input
                  type="text"
                  value={officialChatMsg}
                  onChange={(e) => setOfficialChatMsg(e.target.value)}
                  maxLength={300}
                  placeholder={isAr ? 'أرسل رسالة بشارة المسؤول الرسمية...' : 'Send official admin badge message...'}
                  className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs"
                />
                <button type="submit" className="px-3.5 py-2 rounded-xl bg-amber-500 text-purple-950 text-xs font-extrabold whitespace-nowrap">
                  {isAr ? 'إرسال رسمي' : 'Official'}
                </button>
              </form>

              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {modMessages.length === 0 ? (
                  <p className="text-xs opacity-70">{isAr ? 'لا توجد رسائل مسجلة لهذه القناة.' : 'No chat messages recorded.'}</p>
                ) : (
                  modMessages.map((msg) => (
                    <div key={msg.id} className="p-2.5 rounded-xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-purple-500 dark:text-purple-300">{msg.authorName}: </span>
                        <span className="break-words">{msg.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteChatMessage(msg)}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500 shrink-0"
                        aria-label="Delete message"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* الاستطلاعات والإشعارات الجماعية */}
            <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
              <div className="space-y-3">
                <h2 className="font-display-rf text-base font-bold">
                  {isAr ? 'إطلاق استطلاع جماهيري حي' : 'Launch Live Community Poll'}
                </h2>
                <form onSubmit={handleCreatePoll} className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      maxLength={160}
                      placeholder={isAr ? 'سؤال الاستطلاع...' : 'Poll question...'}
                      className="sm:col-span-2 px-3 py-2 rounded-xl rf-surface-soft"
                    />
                    <input
                      type="text"
                      value={pollChannelSlug}
                      onChange={(e) => setPollChannelSlug(e.target.value)}
                      dir="ltr"
                      placeholder="all or slug"
                      className="px-3 py-2 rounded-xl rf-surface-soft"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {pollOpts.map((opt, idx) => (
                      <input
                        key={idx}
                        type="text"
                        value={opt}
                        maxLength={80}
                        onChange={(e) =>
                          setPollOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder={`${isAr ? 'خيار' : 'Option'} ${idx + 1}`}
                        className="px-3 py-2 rounded-xl rf-surface-soft"
                      />
                    ))}
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold">
                    {isAr ? 'نشر التصويت' : 'Publish Poll'}
                  </button>
                </form>

                {pollsList.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {pollsList.map((poll) => (
                      <div key={poll.id} className="p-2.5 rounded-xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 truncate font-semibold">{poll.question}</div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePollActive(poll)}
                            className={`px-2 py-1 rounded-lg font-bold ${
                              poll.isActive ? 'bg-emerald-500/15 text-emerald-500' : 'opacity-60'
                            }`}
                          >
                            {poll.isActive ? 'LIVE' : 'CLOSED'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePoll(poll.id)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <BellIcon className="w-4 h-4 text-amber-500" />
                  <h2 className="font-display-rf text-base font-bold">{t.adminBroadcast}</h2>
                </div>
                <form onSubmit={handleSendBroadcast} className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    maxLength={120}
                    required
                    placeholder={isAr ? 'عنوان التنبيه الجماعي' : 'Broadcast title'}
                    className="w-full px-3 py-2 rounded-xl rf-surface-soft"
                  />
                  <textarea
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    maxLength={400}
                    rows={2}
                    required
                    placeholder={isAr ? 'نص الإشعار لجميع المتابعين...' : 'Global alert message...'}
                    className="w-full px-3 py-2 rounded-xl rf-surface-soft"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold">
                    {isAr ? 'إرسال للجميع' : 'Broadcast Now'}
                  </button>
                </form>

                {broadcastHistory.length > 0 && (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {broadcastHistory.map((b) => (
                      <div key={b.id} className="p-2 rounded-xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold">{b.title}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteBroadcast(b.id)}
                          className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-500 shrink-0"
                        >
                          <TrashIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* سجل التدقيق */}
          <section className="rf-surface rf-glass rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display-rf text-base font-bold">
                {t.adminAudit} ({auditLogs.length})
              </h2>
              <button
                type="button"
                onClick={loadAuditLogs}
                className="px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1"
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث' : 'Refresh'}</span>
              </button>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs opacity-70">{isAr ? 'لا توجد سجلات إدارية بعد.' : 'No audit logs yet.'}</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl rf-surface-soft flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-amber-500 me-2">[{log.action}]</span>
                      <span className="font-semibold">{log.actorName}</span>
                      <span className="opacity-70"> → {log.target}: {log.details}</span>
                    </div>
                    <span className="text-[11px] font-tabular opacity-65">
                      {new Date(log.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
