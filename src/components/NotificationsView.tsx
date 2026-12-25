import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { DailyReportData, Language, UserNotification, UserSettings } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  downloadDailyReportPng,
  ensureDailyReportLogoLoaded,
  parseDailyReportData,
  renderDailyReportDataUrl,
} from '../lib/dailyReportCard';
import {
  detectPushEnvironment,
  runDevicePushDiagnostics,
  sendSelfTestPush,
  type PushDiagnosticReport,
} from '../lib/pushNotifications';
import {
  BellIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  PlayIcon,
  SettingsIcon,
  SparkIcon,
  StatsIcon,
  TrashIcon,
} from './icons/CustomIcons';

interface NotificationsViewProps {
  notifications: UserNotification[];
  lang: Language;
  pushEnabled: boolean;
  settings?: UserSettings;
  isStaff?: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onWatchSlug: (slug: string) => void;
  onOpenActionUrl?: (url: string) => void;
  onUpdateSettings?: (patch: Partial<UserSettings>) => Promise<void> | void;
  onRequestBrowserPush: () => Promise<boolean>;
  onOpenNotificationSettings: () => void;
}

type NotifFilter = 'all' | 'unread' | 'live' | 'community' | 'reports' | 'admin';

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  lang,
  pushEnabled,
  settings,
  isStaff = false,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onWatchSlug,
  onOpenActionUrl,
  onUpdateSettings,
  onRequestBrowserPush,
  onOpenNotificationSettings,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [filter, setFilter] = useState<NotifFilter>('all');
  const [lightboxReport, setLightboxReport] = useState<DailyReportData | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [logoReady, setLogoReady] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [showGuide, setShowGuide] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagReport, setDiagReport] = useState<PushDiagnosticReport | null>(null);

  const pushEnv = detectPushEnvironment();
  const pushSupported = pushEnv.notificationSupported;
  const pushPermission = pushEnv.permission;
  const isIframe = pushEnv.isIframe;
  const pushActive = !isIframe && pushEnabled && pushSupported && pushPermission === 'granted';

  // Determine single, unambiguous status mode so copy and buttons never contradict each other
  const statusMode: 'iframe' | 'unsupported' | 'denied' | 'ready' | 'active' = isIframe
    ? 'iframe'
    : !pushSupported
      ? 'unsupported'
      : pushPermission === 'denied'
        ? 'denied'
        : pushActive
          ? 'active'
          : 'ready';

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  useEffect(() => {
    let mounted = true;
    void ensureDailyReportLogoLoaded().then((img) => {
      if (mounted && img) setLogoReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const counts = useMemo(() => {
    let unread = 0;
    let live = 0;
    let community = 0;
    let reports = 0;
    let admin = 0;
    for (const n of notifications) {
      if (!n.isRead) unread += 1;
      if (n.type === 'live') live += 1;
      else if (n.type === 'daily_report') reports += 1;
      else if (n.type === 'admin_request' || n.type === 'admin_feedback') admin += 1;
      else if (
        n.type === 'community_post' ||
        n.type === 'mention' ||
        n.type === 'reply' ||
        n.type === 'dm' ||
        n.type === 'broadcast'
      ) {
        community += 1;
      }
    }
    return { unread, live, community, reports, admin };
  }, [notifications]);

  const displayed = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.isRead);
    if (filter === 'live') return notifications.filter((n) => n.type === 'live');
    if (filter === 'community') {
      return notifications.filter(
        (n) =>
          n.type === 'community_post' ||
          n.type === 'mention' ||
          n.type === 'reply' ||
          n.type === 'dm' ||
          n.type === 'broadcast'
      );
    }
    if (filter === 'reports') return notifications.filter((n) => n.type === 'daily_report');
    if (filter === 'admin') {
      return isStaff
        ? notifications.filter((n) => n.type === 'admin_request' || n.type === 'admin_feedback')
        : [];
    }
    return notifications.filter((n) =>
      isStaff ? true : n.type !== 'admin_request' && n.type !== 'admin_feedback'
    );
  }, [notifications, filter, isStaff]);

  const handleDownloadCard = async (id: string, report: DailyReportData) => {
    setDownloadingId(id);
    try {
      await downloadDailyReportPng(report, lang);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedUrl(true);
      setPushFeedback({
        ok: true,
        text: isAr
          ? 'تم نسخ رابط الموقع — الصقه في Chrome أو Safari لتفعيل الإشعارات.'
          : 'Site link copied — open it in Chrome or Safari to enable notifications.',
      });
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setPushFeedback({
        ok: false,
        text: isAr ? 'تعذر نسخ الرابط تلقائياً.' : 'Could not copy link automatically.',
      });
    }
  };

  const handleEnablePush = async () => {
    setEnablingPush(true);
    setPushFeedback(null);
    try {
      const ok = await onRequestBrowserPush();
      if (ok) {
        setPushFeedback({
          ok: true,
          text: isAr
            ? 'تم تفعيل إشعارات هاتفك بنجاح — ستصلك التنبيهات حتى عند إغلاق الموقع.'
            : 'Phone notifications enabled successfully.',
        });
        setShowGuide(false);
        void handleRunDiagnosis();
      }
    } finally {
      setEnablingPush(false);
    }
  };

  const handleRunDiagnosis = async () => {
    setDiagnosing(true);
    setPushFeedback(null);
    try {
      // Strictly user scope here — server/admin diagnostics live ONLY in AdminNotificationsTab
      const rep = await runDevicePushDiagnostics(lang, false, 'user');
      if (!rep) {
        setPushFeedback({
          ok: false,
          text: isAr
            ? 'تعذر فحص حالة هاتفك حالياً. تحقق من الاتصال وحاول مرة أخرى.'
            : 'Could not check your device right now. Please try again.',
        });
        return;
      }
      setDiagReport(rep);
    } finally {
      setDiagnosing(false);
    }
  };

  const handleSendTest = async () => {
    setTestingPush(true);
    setPushFeedback(null);
    try {
      const res = await sendSelfTestPush(lang);
      if (res.ok) {
        setPushFeedback({
          ok: true,
          text: isAr
            ? 'تم إرسال إشعار تجريبي لهاتفك — تحقق من شريط الإشعارات الآن.'
            : 'Test notification sent — check your device notification tray.',
        });
      } else {
        setPushFeedback({
          ok: false,
          text: isAr
            ? 'لم يتم التسليم بعد — اضغط "فحص حالة هاتفي" لمعرفة الخطوة المطلوبة.'
            : 'Not delivered yet — tap Check My Device to see what is needed.',
        });
      }
    } finally {
      setTestingPush(false);
    }
  };

  const formatNotifTime = (iso: string) => {
    try {
      const ms = Date.parse(iso);
      const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
      if (diffSec < 60) return isAr ? 'الآن' : 'Just now';
      if (diffSec < 3600) {
        const m = Math.floor(diffSec / 60);
        return isAr ? `منذ ${m} د` : `${m}m ago`;
      }
      if (diffSec < 86400) {
        const h = Math.floor(diffSec / 3600);
        return isAr ? `منذ ${h} س` : `${h}h ago`;
      }
      return new Date(ms).toLocaleString(isAr ? 'ar-SA' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const getTypeLabel = (type: UserNotification['type']) => {
    switch (type) {
      case 'live':
        return isAr ? 'بث مباشر' : 'Live';
      case 'broadcast':
        return isAr ? 'إعلان رسمي' : 'Announcement';
      case 'community_post':
        return isAr ? 'منشور مجتمع' : 'Post';
      case 'mention':
        return isAr ? 'منشن' : 'Mention';
      case 'reply':
        return isAr ? 'رد' : 'Reply';
      case 'dm':
        return isAr ? 'رسالة خاصة' : 'DM';
      case 'admin_request':
        return isAr ? 'طلب قناة' : 'Request';
      case 'admin_feedback':
        return isAr ? 'بلاغ / اقتراح' : 'Feedback';
      case 'daily_report':
        return isAr ? 'تقرير يومي' : '24h Report';
      default:
        return isAr ? 'إشعار' : 'Alert';
    }
  };

  const renderTypeVisual = (type: UserNotification['type']) => {
    if (type === 'live') {
      return (
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
          <PlayIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
        </div>
      );
    }
    if (type === 'daily_report') {
      return (
        <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
          <StatsIcon className="w-4 h-4 text-amber-600 dark:text-amber-300" />
        </div>
      );
    }
    if (type === 'dm') {
      return (
        <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
          <MessageCircle className="w-4 h-4 text-sky-600 dark:text-sky-300" />
        </div>
      );
    }
    if (type === 'mention') {
      return (
        <div className="w-10 h-10 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/30 flex items-center justify-center shrink-0">
          <AtSign className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" />
        </div>
      );
    }
    if (type === 'reply' || type === 'community_post') {
      return (
        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
          <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
        </div>
      );
    }
    if (type === 'admin_request' || type === 'admin_feedback') {
      return (
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-300" />
        </div>
      );
    }
    if (type === 'broadcast') {
      return (
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7A00FF]/25 to-[#C9A8FF]/15 border border-purple-400/35 flex items-center justify-center shrink-0 overflow-hidden">
          <img
            src="/respect-hex-logo.png"
            alt="RESPECT ZONE"
            className="w-7 h-7 object-contain"
          />
        </div>
      );
    }
    return (
      <div className="w-10 h-10 rounded-xl bg-[#7A00FF]/15 border border-[#8C00FF]/30 flex items-center justify-center shrink-0">
        <BellIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
      </div>
    );
  };

  const renderDeviceGuideSteps = () => {
    if (pushEnv.isIOS && !pushEnv.isStandalone) {
      return (
        <ol className="space-y-1.5 text-xs text-[#2D1B4E] dark:text-purple-100/90 list-decimal list-inside leading-relaxed">
          <li>
            {isAr
              ? 'في Safari، اضغط زر المشاركة (المربع بسهم للأعلى) أسفل الشاشة.'
              : 'In Safari, tap the Share button at the bottom of the screen.'}
          </li>
          <li>
            {isAr
              ? 'اختر "إضافة إلى الشاشة الرئيسية" ثم اضغط "إضافة".'
              : 'Select Add to Home Screen, then tap Add.'}
          </li>
          <li>
            {isAr
              ? 'افتح التطبيق من شاشتك الرئيسية واضغط "تفعيل إشعارات الهاتف".'
              : 'Open the app from your Home Screen and tap Enable Notifications.'}
          </li>
        </ol>
      );
    }
    return (
      <ol className="space-y-1.5 text-xs text-[#2D1B4E] dark:text-purple-100/90 list-decimal list-inside leading-relaxed">
        <li>
          {isAr
            ? 'اضغط زر "تفعيل إشعارات الهاتف" ثم اختر "سماح" في نافذة المتصفح.'
            : 'Tap Enable Phone Notifications, then choose Allow.'}
        </li>
        <li>
          {isAr
            ? 'لتصلك الإشعارات بأفضل استقرار، أضف الموقع للشاشة الرئيسية من قائمة المتصفح.'
            : 'For the best delivery, add the site to your Home Screen.'}
        </li>
      </ol>
    );
  };

  const togglePref = (key: keyof UserSettings, value: boolean) => {
    if (!onUpdateSettings) return;
    void onUpdateSettings({ [key]: value });
  };

  const prefItems: Array<{ key: keyof UserSettings; labelAr: string; labelEn: string; value: boolean }> = [
    {
      key: 'notifAdminBroadcasts',
      labelAr: 'الإعلانات الرسمية',
      labelEn: 'Official Announcements',
      value: settings?.notifAdminBroadcasts !== false,
    },
    {
      key: 'notifPosts',
      labelAr: 'منشورات المجتمع',
      labelEn: 'Community Posts',
      value: settings?.notifPosts !== false,
    },
    {
      key: 'notifMentions',
      labelAr: 'المنشن (@)',
      labelEn: 'Mentions (@)',
      value: settings?.notifMentions !== false,
    },
    {
      key: 'notifReplies',
      labelAr: 'الردود على منشوراتي',
      labelEn: 'Replies to my posts',
      value: settings?.notifReplies !== false,
    },
    {
      key: 'notifDms',
      labelAr: 'الرسائل الخاصة',
      labelEn: 'Direct Messages',
      value: settings?.notifDms !== false,
    },
    {
      key: 'notifDailyReport',
      labelAr: 'التقرير اليومي (24 ساعة)',
      labelEn: 'Daily 24h Report',
      value: settings?.notifDailyReport !== false,
    },
  ];
  if (isStaff) {
    prefItems.push({
      key: 'notifAdminAlerts',
      labelAr: 'تنبيهات الطلبات والبلاغات',
      labelEn: 'Requests & Feedback Alerts',
      value: settings?.notifAdminAlerts !== false,
    });
  }

  const filterTabs: Array<{ id: NotifFilter; label: string }> = [
    {
      id: 'all',
      label: `${isAr ? 'الكل' : 'All'} (${isStaff ? notifications.length : notifications.filter((n) => n.type !== 'admin_request' && n.type !== 'admin_feedback').length})`,
    },
    { id: 'unread', label: `${isAr ? 'غير مقروء' : 'Unread'} (${counts.unread})` },
    { id: 'live', label: `${isAr ? 'البثوث' : 'Live'} (${counts.live})` },
    { id: 'community', label: `${isAr ? 'المجتمع والخاص' : 'Community'} (${counts.community})` },
    { id: 'reports', label: `${isAr ? 'التقارير' : 'Reports'} (${counts.reports})` },
    ...(isStaff
      ? [{ id: 'admin' as const, label: `${isAr ? 'الإدارة' : 'Admin'} (${counts.admin})` }]
      : []),
  ];

  return (
    <div className="space-y-4 max-w-4xl mx-auto pt-2 sm:pt-0 rf-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display-rf text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5 text-[#170A2E] dark:text-white">
            <span className="w-10 h-10 rounded-2xl bg-[#7A00FF]/15 border border-[#8C00FF]/30 flex items-center justify-center shrink-0">
              <BellIcon className="w-5 h-5 text-[#7A00FF] dark:text-[#C9A8FF]" />
            </span>
            <span>{t.notificationsTitle}</span>
            {counts.unread > 0 && (
              <span className="text-sm font-bold text-[#7A00FF] dark:text-[#C9A8FF] tabular-nums">
                ({counts.unread})
              </span>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-[#4C3674] dark:text-purple-200/75 mt-1">
            {isAr
              ? isStaff
                ? 'إشعارات البث المباشر، المجتمع، المنشن، الردود، الخاص، وطلبات الإدارة.'
                : 'إشعارات البث المباشر، المجتمع، المنشن، الردود، والرسائل الخاصة.'
              : isStaff
                ? 'Live alerts, community posts, mentions, replies, DMs, and staff requests.'
                : 'Live alerts, community posts, mentions, replies, and direct messages.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUpdateSettings && (
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className="min-h-[44px] px-3.5 rounded-xl rf-surface text-xs font-bold flex items-center gap-1.5 whitespace-nowrap hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
              <span>{isAr ? 'تخصيص' : 'Customize'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNotificationSettings}
            className="min-h-[44px] px-3.5 rounded-xl rf-surface text-xs font-bold flex items-center gap-1.5 whitespace-nowrap hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
          >
            <SettingsIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <span>{isAr ? 'قنواتي' : 'Channels'}</span>
          </button>
          {counts.unread > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[44px] px-3.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap hover:border-purple-400/50 transition-colors cursor-pointer"
            >
              <CheckIcon className="w-4 h-4" />
              <span>{t.markAllRead}</span>
            </button>
          )}
        </div>
      </div>

      {/* Clear 5-State Notification Card (Zero Contradictions, Zero Server Internals) */}
      <div className="rounded-3xl rf-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                statusMode === 'active'
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-600 dark:text-emerald-300'
                  : statusMode === 'denied'
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-600 dark:text-amber-300'
                    : statusMode === 'iframe'
                      ? 'bg-sky-500/15 border-sky-400/35 text-sky-600 dark:text-sky-300'
                      : 'bg-[#7A00FF]/15 border-[#8C00FF]/35 text-[#7A00FF] dark:text-[#C9A8FF]'
              }`}
            >
              {statusMode === 'iframe' ? (
                <ExternalLink className="w-5 h-5" />
              ) : (
                <Bell className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#170A2E] dark:text-white">
                {statusMode === 'iframe'
                  ? isAr
                    ? 'افتح الموقع في المتصفح لتفعيل الإشعارات'
                    : 'Open in browser to enable notifications'
                  : statusMode === 'unsupported'
                    ? isAr
                      ? 'متصفحك الحالي لا يدعم إشعارات الهاتف'
                      : 'Notifications are not supported in this browser'
                    : statusMode === 'denied'
                      ? isAr
                        ? 'الإشعارات متوقفة من إعدادات المتصفح'
                        : 'Notifications are turned off in browser settings'
                      : statusMode === 'active'
                        ? isAr
                          ? 'إشعارات هاتفك مفعّلة وتعمل'
                          : 'Phone notifications are active'
                        : isAr
                          ? 'فعّل إشعارات الهاتف لتصلك حتى عند الإغلاق'
                          : 'Enable phone notifications for instant alerts'}
              </div>
              <p className="text-xs text-[#4C3674] dark:text-purple-200/75 mt-0.5 leading-relaxed">
                {statusMode === 'iframe'
                  ? isAr
                    ? 'الإشعارات لا تعمل داخل نافذة المعاينة. افتح الموقع مباشرة في Chrome أو Safari لتفعيلها بسهولة.'
                    : 'Notifications cannot be enabled inside this preview frame. Open the site in Chrome or Safari.'
                  : statusMode === 'unsupported'
                    ? isAr
                      ? 'استخدم متصفح Chrome أو Safari، أو ثبّت الموقع على الشاشة الرئيسية لتصلك الإشعارات.'
                      : 'Open in Chrome or Safari, or add the app to your Home Screen.'
                    : statusMode === 'denied'
                      ? isAr
                        ? 'يمكنك السماح بها في 3 خطوات بسيطة من إعدادات المتصفح بالأسفل.'
                        : 'Follow the 3 quick steps below to allow notifications again.'
                      : statusMode === 'active'
                        ? isAr
                          ? 'ستصلك تنبيهات البث المباشر والردود والرسائل الخاصة على هذا الجهاز.'
                          : 'Live streams, replies, and DMs will arrive on this device.'
                        : isAr
                          ? 'توصلك لحظة بدء البث المباشر ومنشورات المجتمع والرسائل الخاصة.'
                          : 'Get alerted the moment streamers go live or someone messages you.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {statusMode === 'iframe' && (
              <>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl rf-btn-primary text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{isAr ? 'فتح في المتصفح' : 'Open in Browser'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="min-h-[44px] px-3.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>{copiedUrl ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Link'}</span>
                </button>
              </>
            )}

            {statusMode === 'denied' && (
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') window.location.reload();
                }}
                className="min-h-[44px] px-4 rounded-xl rf-btn-primary text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{isAr ? 'تحديث الصفحة بعد السماح' : 'Refresh After Allowing'}</span>
              </button>
            )}

            {statusMode === 'ready' && (
              <>
                <button
                  type="button"
                  disabled={enablingPush}
                  onClick={() => void handleEnablePush()}
                  className="min-h-[44px] px-4 rounded-xl rf-btn-primary text-xs font-extrabold whitespace-nowrap disabled:opacity-60 cursor-pointer"
                >
                  {enablingPush
                    ? isAr
                      ? 'جارٍ التفعيل...'
                      : 'Enabling...'
                    : isAr
                      ? 'تفعيل إشعارات الهاتف'
                      : 'Enable Phone Push'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide((v) => !v)}
                  className="min-h-[44px] px-3.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{isAr ? 'خطوات الجوال' : 'Phone Steps'}</span>
                </button>
              </>
            )}

            {statusMode === 'active' && (
              <>
                <button
                  type="button"
                  disabled={testingPush}
                  onClick={() => void handleSendTest()}
                  className="min-h-[44px] px-4 rounded-xl rf-btn-primary text-xs font-extrabold whitespace-nowrap disabled:opacity-60 cursor-pointer"
                >
                  {testingPush
                    ? isAr
                      ? 'جارٍ الإرسال...'
                      : 'Sending...'
                    : isAr
                      ? 'إرسال إشعار تجريبي'
                      : 'Send Test'}
                </button>
                <button
                  type="button"
                  disabled={diagnosing}
                  onClick={() => void handleRunDiagnosis()}
                  className="min-h-[44px] px-3.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
                  <span>
                    {diagnosing
                      ? isAr
                        ? 'جارٍ الفحص...'
                        : 'Checking...'
                      : isAr
                        ? 'فحص حالة هاتفي'
                        : 'Check My Device'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Inline Unblock Steps when actually denied outside iframe */}
        {statusMode === 'denied' && (
          <div className="border-t border-purple-300/20 pt-3">
            <ol className="space-y-1.5 text-xs text-[#2D1B4E] dark:text-purple-100/90 list-decimal list-inside leading-relaxed">
              <li>
                {isAr
                  ? 'اضغط أيقونة القفل أو الإعدادات بجانب رابط الموقع في أعلى المتصفح.'
                  : 'Tap the lock or settings icon next to the browser address bar.'}
              </li>
              <li>
                {isAr
                  ? 'اختر "الإشعارات" وغيّرها من "حظر" إلى "سماح".'
                  : 'Open Notifications and switch it from Block to Allow.'}
              </li>
              <li>
                {isAr
                  ? 'اضغط زر "تحديث الصفحة بعد السماح" بالأسفل لإكمال التفعيل.'
                  : 'Tap Refresh After Allowing above to finish setup.'}
              </li>
            </ol>
          </div>
        )}

        {/* Inline Feedback Toast */}
        {pushFeedback && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
              pushFeedback.ok
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-700 dark:text-emerald-200'
                : 'bg-amber-500/12 border-amber-400/35 text-amber-800 dark:text-amber-200'
            }`}
          >
            {pushFeedback.text}
          </div>
        )}

        {/* Collapsible Phone Setup Steps (Only for Ready state) */}
        {statusMode === 'ready' && showGuide && (
          <div className="border-t border-purple-300/20 pt-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#170A2E] dark:text-white">
                {pushEnv.isIOS
                  ? isAr
                    ? 'طريقة التفعيل على iPhone'
                    : 'iPhone Setup Steps'
                  : isAr
                    ? 'طريقة التفعيل على الهاتف'
                    : 'Phone Setup Steps'}
              </span>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-[11px] font-semibold text-[#4C3674] dark:text-purple-200/70 hover:underline cursor-pointer"
              >
                {isAr ? 'إخفاء' : 'Hide'}
              </button>
            </div>
            {renderDeviceGuideSteps()}
          </div>
        )}

        {/* Clean Member-Safe Device Check Report */}
        {diagReport && statusMode === 'active' && (
          <div className="border-t border-purple-300/20 pt-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#170A2E] dark:text-white">
                {isAr ? 'حالة إشعارات هاتفي' : 'My Device Status'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={diagnosing}
                  onClick={() => void handleRunDiagnosis()}
                  className="min-h-[34px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  aria-label={isAr ? 'إعادة الفحص' : 'Refresh'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${diagnosing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setDiagReport(null)}
                  className="min-h-[34px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-semibold cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-purple-300/15 rounded-2xl border border-purple-300/20 overflow-hidden">
              {diagReport.checks.map((chk) => (
                <div
                  key={chk.key}
                  className="px-3.5 py-2.5 flex items-start gap-2.5 bg-white/40 dark:bg-white/[0.02]"
                >
                  {chk.status === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#170A2E] dark:text-white">
                      {isAr ? chk.labelAr : chk.labelEn}
                    </div>
                    <div className="text-[11px] text-[#4C3674] dark:text-purple-200/75 mt-0.5 break-words">
                      {isAr ? chk.detailAr : chk.detailEn}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {(isAr ? diagReport.recommendationsAr : diagReport.recommendationsEn).length > 0 && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3 space-y-1">
                <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-100/90 list-disc list-inside">
                  {(isAr ? diagReport.recommendationsAr : diagReport.recommendationsEn).map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Inline Granular Preference Switches */}
        {showPrefs && onUpdateSettings && (
          <div className="border-t border-purple-300/20 pt-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-[#170A2E] dark:text-white">
              {isAr ? 'اختر أنواع الإشعارات التي تريد استلامها' : 'Choose which notification types you want'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {prefItems.map((item) => (
                <label
                  key={item.key}
                  className="min-h-[44px] px-3 py-2 rounded-xl rf-surface-soft flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-[#170A2E] dark:text-white">
                    {isAr ? item.labelAr : item.labelEn}
                  </span>
                  <input
                    type="checkbox"
                    checked={item.value}
                    onChange={(e) => togglePref(item.key, e.target.checked)}
                    className="w-4 h-4 accent-[#7A00FF] shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Single-line Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 tabular-nums transition-colors cursor-pointer ${
                active
                  ? 'rf-btn-primary shadow-sm'
                  : 'rf-surface-soft text-[#3B2560] dark:text-purple-100/80 hover:border-purple-400/50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Compact Notifications Feed */}
      {displayed.length === 0 ? (
        <div className="rounded-3xl rf-surface p-10 text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#7A00FF]/12 border border-[#8C00FF]/25 flex items-center justify-center">
            <BellIcon className="w-6 h-6 text-[#7A00FF] dark:text-[#C9A8FF]" />
          </div>
          <p className="text-sm font-bold text-[#170A2E] dark:text-white">
            {filter === 'all'
              ? t.noNotifications
              : isAr
                ? 'لا توجد إشعارات ضمن هذا التصنيف حالياً.'
                : 'No notifications in this filter.'}
          </p>
          <p className="text-xs text-[#4C3674] dark:text-purple-200/70 max-w-md mx-auto">
            {isAr
              ? isStaff
                ? 'ستظهر هنا فور بدء البثوث، المنشورات، المنشن، الردود، الخاص، وطلبات الإدارة.'
                : 'ستظهر هنا فور بدء البثوث، المنشورات، المنشن، الردود، والرسائل الخاصة.'
              : isStaff
                ? 'Live alerts, posts, mentions, replies, DMs, and staff alerts appear here.'
                : 'Live alerts, posts, mentions, replies, and DMs appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayed.map((n) => {
            const report = n.type === 'daily_report' ? parseDailyReportData(n.reportData) : null;
            const reportDataUrl =
              report && (logoReady || true) ? renderDailyReportDataUrl(report, lang) : '';

            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.isRead) onMarkRead(n.id);
                }}
                className={`rounded-2xl rf-surface px-3.5 py-3 sm:px-4 sm:py-3.5 transition-colors cursor-pointer ${
                  n.isRead ? 'opacity-90' : 'border-[#8C00FF]/45 shadow-sm shadow-[#7A00FF]/10'
                }`}
              >
                <div className="flex items-start gap-3">
                  {renderTypeVisual(n.type)}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-[13px] sm:text-sm font-extrabold text-[#170A2E] dark:text-white truncate">
                        {n.title}
                      </h3>
                      <span className="text-[11px] text-[#5B4485] dark:text-purple-200/60 whitespace-nowrap shrink-0 tabular-nums">
                        {formatNotifTime(n.createdAt)}
                      </span>
                    </div>

                    <div className="text-[11px] font-semibold text-[#7A00FF] dark:text-[#C9A8FF] mt-0.5">
                      {getTypeLabel(n.type)}
                    </div>

                    <p className="text-xs text-[#3B2560] dark:text-purple-100/80 leading-relaxed mt-1 break-words line-clamp-2">
                      {n.body}
                    </p>

                    {report && reportDataUrl && (
                      <div
                        className="mt-2.5 rounded-xl overflow-hidden border border-purple-300/25 bg-[#0F091A] max-w-md cursor-zoom-in"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightboxReport(report);
                        }}
                      >
                        <img
                          src={reportDataUrl}
                          alt={`RESPECT ZONE ${report.date}`}
                          className="w-full h-auto block"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {n.type === 'live' && n.channelSlug && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!n.isRead) onMarkRead(n.id);
                              onWatchSlug(n.channelSlug!);
                            }}
                            className="min-h-[36px] px-3.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <PlayIcon className="w-3.5 h-3.5" />
                            <span>{isAr ? 'شاهد البث الآن' : 'Watch Live'}</span>
                          </button>
                        )}

                        {n.actionUrl && n.type !== 'live' && onOpenActionUrl && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!n.isRead) onMarkRead(n.id);
                              onOpenActionUrl(n.actionUrl!);
                            }}
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#7A00FF]/12 hover:bg-[#7A00FF]/20 border border-[#8C00FF]/30 text-[#5B00D6] dark:text-[#DEC9FF] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <SparkIcon className="w-3.5 h-3.5" />
                            <span>
                              {n.type === 'admin_request' || n.type === 'admin_feedback'
                                ? isAr
                                  ? 'عرض التفاصيل'
                                  : 'Review'
                                : n.type === 'dm'
                                  ? isAr
                                    ? 'فتح المحادثة'
                                    : 'Open Chat'
                                  : isAr
                                    ? 'فتح الرابط'
                                    : 'Open'}
                            </span>
                          </button>
                        )}

                        {report && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxReport(report);
                              }}
                              className="min-h-[36px] px-3 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <EyeIcon className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تكبير' : 'Expand'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={downloadingId === n.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDownloadCard(n.id, report);
                              }}
                              className="min-h-[36px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-700 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                            >
                              <DownloadIcon className="w-3.5 h-3.5" />
                              <span>{isAr ? 'حفظ PNG' : 'Save PNG'}</span>
                            </button>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(n.id);
                        }}
                        className="min-h-[36px] w-[36px] rounded-xl rf-surface-soft hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label={isAr ? 'حذف' : 'Delete'}
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Daily Report Lightbox */}
      {lightboxReport && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxReport(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-3xl bg-[#130C21] border border-purple-400/35 p-3 sm:p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-extrabold text-white">
                {isAr
                  ? `تقرير RESPECT ZONE (${lightboxReport.date})`
                  : `RESPECT ZONE Report (${lightboxReport.date})`}
              </div>
              <button
                type="button"
                onClick={() => setLightboxReport(null)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                aria-label={t.close}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <img
              src={renderDailyReportDataUrl(lightboxReport, lang)}
              alt={`RESPECT ZONE ${lightboxReport.date}`}
              className="w-full h-auto rounded-2xl block"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleDownloadCard('lightbox', lightboxReport)}
                className="min-h-[42px] px-4 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <DownloadIcon className="w-4 h-4" />
                <span>{isAr ? 'تحميل البطاقة PNG' : 'Download PNG'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
