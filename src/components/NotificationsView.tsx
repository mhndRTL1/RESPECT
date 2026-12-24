import React, { useEffect, useMemo, useState } from 'react';
import { DailyReportData, Language, UserNotification } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  downloadDailyReportPng,
  ensureDailyReportLogoLoaded,
  parseDailyReportData,
  renderDailyReportDataUrl,
} from '../lib/dailyReportCard';
import {
  detectPushEnvironment,
  sendSelfTestPush,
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
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onWatchSlug: (slug: string) => void;
  onRequestBrowserPush: () => Promise<boolean>;
  onOpenNotificationSettings: () => void;
}

type NotifFilter = 'all' | 'unread' | 'live' | 'reports';

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  lang,
  pushEnabled,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onWatchSlug,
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
  const [pushFeedback, setPushFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const pushEnv = detectPushEnvironment();
  const pushSupported = pushEnv.notificationSupported;
  const pushPermission = pushEnv.permission;
  const pushActive = pushEnabled && (!pushSupported || pushPermission === 'granted');

  useEffect(() => {
    let mounted = true;
    void ensureDailyReportLogoLoaded().then((img) => {
      if (mounted && img) setLogoReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const liveCount = useMemo(
    () => notifications.filter((n) => n.type === 'live').length,
    [notifications]
  );

  const reportCount = useMemo(
    () => notifications.filter((n) => n.type === 'daily_report').length,
    [notifications]
  );

  const displayed = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.isRead);
    if (filter === 'live') return notifications.filter((n) => n.type === 'live');
    if (filter === 'reports') return notifications.filter((n) => n.type === 'daily_report');
    return notifications;
  }, [notifications, filter]);

  const handleDownloadCard = async (id: string, report: DailyReportData) => {
    setDownloadingId(id);
    try {
      await downloadDailyReportPng(report, lang);
    } finally {
      setDownloadingId(null);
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

  const renderTypeVisual = (type: UserNotification['type'], isRead: boolean) => {
    if (type === 'live') {
      return (
        <div className="relative w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
          <PlayIcon className="w-5 h-5 text-emerald-500 dark:text-emerald-300" />
          {!isRead && (
            <span className="absolute -top-0.5 -end-0.5 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-[#151220]" />
            </span>
          )}
        </div>
      );
    }

    if (type === 'daily_report') {
      return (
        <div className="relative w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
          <StatsIcon className="w-5 h-5 text-amber-500 dark:text-amber-300" />
        </div>
      );
    }

    if (type === 'broadcast') {
      return (
        <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-[#7A00FF]/25 to-[#C9A8FF]/15 border border-purple-400/40 flex items-center justify-center shrink-0 overflow-hidden">
          <img
            src="/respect-hex-logo.png"
            alt="RESPECT ZONE"
            className="w-8 h-8 object-contain"
          />
        </div>
      );
    }

    return (
      <div className="relative w-11 h-11 rounded-2xl bg-purple-500/12 border border-purple-400/25 flex items-center justify-center shrink-0 overflow-hidden">
        <img
          src="/respect-hex-logo.png"
          alt="RESPECT ZONE"
          className="w-7 h-7 object-contain opacity-90"
        />
      </div>
    );
  };

  const getTypeMeta = (type: UserNotification['type']) => {
    if (type === 'live') {
      return {
        label: isAr ? 'بث مباشر' : 'LIVE',
        badgeCls: 'bg-emerald-500/18 text-emerald-600 dark:text-emerald-300 border-emerald-400/30',
        barCls: 'bg-emerald-400',
      };
    }
    if (type === 'daily_report') {
      return {
        label: isAr ? 'تقرير 24 ساعة' : '24H REPORT',
        badgeCls: 'bg-amber-500/18 text-amber-600 dark:text-amber-300 border-amber-400/30',
        barCls: 'bg-amber-400',
      };
    }
    if (type === 'broadcast') {
      return {
        label: isAr ? 'إعلان رسمي' : 'OFFICIAL',
        badgeCls: 'bg-purple-500/20 text-[#7A00FF] dark:text-[#D8B4FE] border-purple-400/35',
        barCls: 'bg-purple-400',
      };
    }
    return {
      label: isAr ? 'تحديث' : 'UPDATE',
      badgeCls: 'bg-slate-500/18 text-slate-600 dark:text-slate-300 border-slate-400/25',
      barCls: 'bg-slate-400',
    };
  };

  return (
    <div className="space-y-5 pt-1 sm:pt-0 rf-enter max-w-4xl mx-auto">
      {/* رأس مركز الإشعارات العصري */}
      <div className="relative overflow-hidden rounded-3xl rf-surface rf-glass border border-purple-400/25 p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-20 -end-16 w-56 h-56 rounded-full bg-[#7A00FF]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-12 w-48 h-48 rounded-full bg-[#2EE6A6]/12 blur-3xl" />

        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#1A0D35] border border-purple-400/40 shadow-lg shadow-purple-900/30 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/respect-hex-logo.png"
                alt="RESPECT ZONE"
                className="w-9 h-9 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display-rf text-xl sm:text-2xl font-extrabold leading-tight">
                  {t.notificationsTitle}
                </h1>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#7A00FF] text-white text-[11px] font-extrabold font-tabular">
                    {unreadCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-purple-800/75 dark:text-[#BDB4D6] mt-0.5">
                {pushActive
                  ? isAr
                    ? 'إشعارات الجهاز مفعّلة وتصلك فورياً'
                    : 'Device alerts are active and instant'
                  : isAr
                    ? 'تابع تنبيهات البثوث المباشرة والتقارير والإعلانات'
                    : 'Live alerts, daily reports, and official announcements'}
              </p>
            </div>
          </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!pushActive ? (
                <button
                  type="button"
                  onClick={async () => {
                    setPushFeedback(null);
                    const ok = await onRequestBrowserPush();
                    if (ok) {
                      setPushFeedback({
                        ok: true,
                        text: isAr
                          ? 'تم تفعيل إشعارات الجهاز بنجاح! يمكنك الضغط على اختبار للتأكد.'
                          : 'Device notifications enabled!',
                      });
                    } else {
                      setPushFeedback({
                        ok: false,
                        text: pushEnv.isIOS && !pushEnv.isStandalone
                          ? isAr
                            ? 'على آيفون: ثبّت الموقع أولاً على الشاشة الرئيسية (مشاركة ← إضافة إلى الشاشة الرئيسية) لتعمل الإشعارات.'
                            : 'On iOS: Add this app to your Home Screen first to enable push notifications.'
                          : pushEnv.isIframe
                            ? isAr
                              ? 'الإشعارات لا تعمل داخل نافذة المعاينة؛ افتح الموقع مباشرة في متصفحك.'
                              : 'Notifications require opening the app directly outside preview iframe.'
                            : pushEnv.permission === 'denied'
                              ? isAr
                                ? 'تم رفض إذن الإشعارات من المتصفح. فعّله من أيقونة القفل بجانب الرابط ثم أعد المحاولة.'
                                : 'Notification permission is blocked in your browser settings.'
                              : isAr
                                ? 'تعذر تفعيل الإشعارات الآن. تأكد من السماح بها في المتصفح وحاول مجدداً.'
                                : 'Could not enable notifications right now.',
                      });
                    }
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 shadow-md shadow-purple-700/25 cursor-pointer"
                >
                  <BellIcon className="w-4 h-4" />
                  <span>{t.notifPushEnable}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={testingPush}
                  onClick={async () => {
                    setTestingPush(true);
                    setPushFeedback(null);
                    const res = await sendSelfTestPush(lang);
                    setTestingPush(false);
                    setPushFeedback({
                      ok: res.ok,
                      text: res.ok
                        ? isAr
                          ? 'تم إرسال إشعار تجريبي لجهازك! يجب أن يظهر خلال ثوانٍ.'
                          : 'Test notification sent to your device!'
                        : isAr
                          ? 'تعذر إرسال الإشعار التجريبي — أعد تفعيل الإشعارات لتحديث الربط مع الخادم.'
                          : 'Could not send test push — try re-enabling notifications.',
                    });
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <SparkIcon className="w-4 h-4" />
                  <span>
                    {testingPush
                      ? isAr
                        ? 'جاري الاختبار...'
                        : 'Testing...'
                      : isAr
                        ? 'اختبار الإشعار'
                        : 'Test Push'}
                  </span>
                </button>
              )}

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:bg-emerald-500/15 hover:text-emerald-500 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckIcon className="w-4 h-4" />
                  <span>{t.markAllRead}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenNotificationSettings}
                className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <SettingsIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
                <span>{isAr ? 'الإعدادات' : 'Settings'}</span>
              </button>
            </div>
          </div>

          {pushFeedback && (
            <div
              className={`relative mt-3.5 px-3.5 py-2.5 rounded-2xl border text-xs font-semibold ${
                pushFeedback.ok
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-500/15 border-amber-400/35 text-amber-800 dark:text-amber-200'
              }`}
            >
              {pushFeedback.text}
            </div>
          )}
        </div>

      {/* شريط الفلترة الانسيابي */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl rf-surface-soft overflow-x-auto no-scrollbar">
        {(
          [
            ['all', isAr ? 'الكل' : 'All', notifications.length],
            ['unread', isAr ? 'غير مقروء' : 'Unread', unreadCount],
            ['live', isAr ? 'البثوث' : 'Live', liveCount],
            ['reports', isAr ? 'تقارير 24س' : '24h Reports', reportCount],
          ] as [NotifFilter, string, number][]
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 ${
              filter === id
                ? 'rf-btn-primary shadow-sm'
                : 'hover:bg-purple-500/12 text-purple-900/80 dark:text-[#D5C9EB]'
            }`}
          >
            <span>{label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-tabular ${
                filter === id ? 'bg-white/20 text-white' : 'bg-purple-500/12 opacity-80'
              }`}
            >
              {count}
            </span>
          </button>
        ))}
      </div>

      {displayed.length === 0 ? (
        <div className="rf-surface rf-glass rounded-3xl border border-purple-400/20 p-10 sm:p-14 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1A0D35] border border-purple-400/35 flex items-center justify-center shadow-lg shadow-purple-900/25">
            <img
              src="/respect-hex-logo.png"
              alt="RESPECT ZONE"
              className="w-11 h-11 object-contain opacity-90"
            />
          </div>
          <div className="space-y-1.5 max-w-sm mx-auto">
            <p className="text-base font-extrabold text-[#2A1452] dark:text-white">
              {filter === 'unread'
                ? isAr
                  ? 'كل شيء مقروء الآن'
                  : 'You are all caught up'
                : t.noNotifications}
            </p>
            <p className="text-xs leading-relaxed text-[#5C4580] dark:text-[#B6ACCE]">
              {isAr
                ? 'ستصلك هنا تنبيهات بدء البثوث المباشرة، الإعلانات الرسمية، والتقرير اليومي المصوّر تلقائياً.'
                : 'Live stream alerts, official announcements, and daily 24h visual reports will appear here automatically.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((n) => {
            const reportObj = n.type === 'daily_report' ? parseDailyReportData(n.reportData) : null;
            // logoReady triggers re-render once /respect-hex-logo.png finishes loading
            const previewUrl = reportObj
              ? renderDailyReportDataUrl(reportObj, lang)
              : null;
            void logoReady;
            const meta = getTypeMeta(n.type);

            return (
              <article
                key={n.id}
                className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-all ${
                  n.isRead
                    ? 'rf-surface border-purple-200/50 dark:border-white/10 opacity-90 hover:opacity-100'
                    : 'bg-gradient-to-br from-purple-100/95 via-white/95 to-purple-50/90 dark:from-[#231043]/90 dark:via-[#181029]/95 dark:to-[#12101D]/95 border-purple-400/50 shadow-lg shadow-purple-900/10 dark:shadow-purple-950/30'
                }`}
              >
                {/* شريط التمييز الجانبي للإشعارات غير المقروءة */}
                {!n.isRead && (
                  <span
                    className={`absolute top-3 bottom-3 start-0 w-1 rounded-full ${meta.barCls}`}
                    aria-hidden="true"
                  />
                )}

                <div className="flex items-start gap-3.5">
                  {renderTypeVisual(n.type, n.isRead)}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold tracking-wide ${meta.badgeCls}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-purple-700/75 dark:text-[#AFA4CC] font-tabular">
                        {formatNotifTime(n.createdAt)}
                      </span>
                    </div>

                    <h2
                      className={`text-sm sm:text-[15px] font-extrabold leading-snug ${
                        n.isRead
                          ? 'text-[#28124D] dark:text-[#EDE8F7]'
                          : 'text-[#1E0E3B] dark:text-white'
                      }`}
                    >
                      {n.title}
                    </h2>

                    {n.body && (
                      <p
                        className={`text-xs sm:text-[13px] leading-relaxed ${
                          n.isRead
                            ? 'text-[#5A4280] dark:text-[#BDB4D6]'
                            : 'text-[#3F2868] dark:text-[#DED5F5]'
                        }`}
                      >
                        {n.body}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {n.channelSlug && (
                        <button
                          type="button"
                          onClick={() => onWatchSlug(n.channelSlug!)}
                          className="min-h-[36px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 shadow-sm"
                        >
                          <PlayIcon className="w-3.5 h-3.5" />
                          <span>{t.watchNow}</span>
                        </button>
                      )}
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(n.id)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/8 hover:bg-emerald-500/20 text-emerald-400 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <CheckIcon className="w-3.5 h-3.5" />
                          <span>{isAr ? 'تمت القراءة' : 'Mark read'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(n.id)}
                        className="min-h-[36px] w-9 rounded-xl bg-white/5 hover:bg-rose-500/20 text-rose-400/85 hover:text-rose-400 flex items-center justify-center transition-colors ms-auto"
                        aria-label={isAr ? 'حذف الإشعار' : 'Delete notification'}
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* بطاقة التقرير اليومي المصوّرة لآخر 24 ساعة */}
                {reportObj && previewUrl && (
                  <div className="rounded-2xl overflow-hidden border border-purple-400/30 bg-[#0D0B14] p-2.5 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setLightboxReport(reportObj)}
                      className="block w-full rounded-xl overflow-hidden hover:opacity-95 transition-opacity"
                      aria-label={t.previewCard}
                    >
                      <img
                        src={previewUrl}
                        alt={n.title}
                        className="w-full aspect-video object-contain bg-[#0D0B14]"
                      />
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => setLightboxReport(reportObj)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <EyeIcon className="w-4 h-4" />
                        <span>{t.previewCard}</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === n.id}
                        onClick={() => void handleDownloadCard(n.id, reportObj)}
                        className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
                      >
                        <DownloadIcon className="w-4 h-4" />
                        <span>{downloadingId === n.id ? '...' : t.downloadCard}</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* عارض الصورة المكبّر للبطاقة اليومية */}
      {lightboxReport && (
        <div
          className="fixed inset-0 z-50 bg-black/85 rf-glass flex items-center justify-center p-4"
          onClick={() => setLightboxReport(null)}
        >
          <div
            className="max-w-4xl w-full rounded-3xl bg-[#130C22] border border-purple-400/40 p-4 sm:p-5 space-y-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/respect-hex-logo.png"
                  alt="RESPECT ZONE"
                  className="w-7 h-7 object-contain shrink-0"
                />
                <div className="text-sm font-extrabold text-white truncate">
                  {isAr
                    ? `تقرير آخر 24 ساعة (${lightboxReport.date})`
                    : `24-Hour Report Card (${lightboxReport.date})`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxReport(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
                aria-label={t.close}
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <img
              src={renderDailyReportDataUrl(lightboxReport, lang)}
              alt={`24h Report ${lightboxReport.date}`}
              className="w-full rounded-2xl aspect-video object-contain bg-[#0D0B14] border border-white/10"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadCard('lightbox', lightboxReport)}
                className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2"
              >
                <SparkIcon className="w-4 h-4" />
                <span>{t.downloadCard}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
