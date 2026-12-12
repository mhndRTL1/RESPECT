import React, { useMemo, useState } from 'react';
import { DailyReportData, Language, UserNotification } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  downloadDailyReportPng,
  parseDailyReportData,
  renderDailyReportDataUrl,
} from '../lib/dailyReportCard';
import {
  BellIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  PlayIcon,
  SettingsIcon,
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
  const pushSupported = typeof window !== 'undefined' && 'Notification' in window;
  const pushPermission = pushSupported ? Notification.permission : 'denied';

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

  return (
    <div className="space-y-6 rf-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BellIcon className="w-6 h-6 text-[#7A00FF] dark:text-[#C9A8FF]" />
          <h1 className="font-display-rf text-2xl font-extrabold">{t.notificationsTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenNotificationSettings}
            className="min-h-[44px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold flex items-center gap-1.5"
          >
            <SettingsIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <span>{isAr ? 'تخصيص الإشعارات' : 'Preferences'}</span>
          </button>

          {(!pushEnabled || (pushSupported && pushPermission !== 'granted')) && (
            <button
              type="button"
              onClick={() => void onRequestBrowserPush()}
              className="min-h-[44px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold"
            >
              {t.notifPushEnable}
            </button>
          )}

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[44px] px-4 py-2 rounded-xl rf-surface-soft text-xs font-bold hover:bg-purple-500/15 transition-colors"
            >
              {t.markAllRead}
            </button>
          )}
        </div>
      </div>

      {/* شريط الفلترة */}
      <div className="flex items-center gap-1 p-1 rounded-2xl rf-surface-soft overflow-x-auto rf-scroll-clean">
        {(
          [
            ['all', `${isAr ? 'الكل' : 'All'} (${notifications.length})`],
            ['unread', `${isAr ? 'غير مقروء' : 'Unread'} (${unreadCount})`],
            ['live', `${isAr ? 'البثوث' : 'Live'} (${liveCount})`],
            ['reports', `${isAr ? 'تقارير 24س' : '24h Reports'} (${reportCount})`],
          ] as [NotifFilter, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              filter === id ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {displayed.length === 0 ? (
        <div className="rf-surface rf-glass rounded-3xl p-8 sm:p-10 text-center space-y-3">
          <p className="text-sm text-[#4B2E7A] dark:text-[#D5C9EB]">
            {filter === 'unread'
              ? isAr
                ? 'جميع الإشعارات مقروءة.'
                : 'All notifications are read.'
              : t.noNotifications}
          </p>
          <p className="text-xs opacity-75">
            {isAr
              ? 'ستظهر هنا تنبيهات بدء بث الستريمرز، رسائل الإدارة، والتقرير اليومي المصوّر لآخر 24 ساعة.'
              : 'Live alerts, admin announcements, and daily 24h visual reports will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((n) => {
            const reportObj = n.type === 'daily_report' ? parseDailyReportData(n.reportData) : null;
            const previewUrl = reportObj ? renderDailyReportDataUrl(reportObj, lang) : null;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                  n.isRead
                    ? 'rf-surface opacity-85'
                    : 'border-purple-400/50 bg-purple-600/12 dark:bg-purple-600/22'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase ${
                          n.type === 'live'
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                            : n.type === 'daily_report'
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                              : n.type === 'broadcast'
                                ? 'bg-purple-500/20 text-[#7A00FF] dark:text-[#C9A8FF]'
                                : 'bg-slate-500/20'
                        }`}
                      >
                        {n.type === 'live'
                          ? isAr
                            ? 'بث مباشر'
                            : 'LIVE'
                          : n.type === 'daily_report'
                            ? isAr
                              ? 'تقرير 24 ساعة'
                              : '24H REPORT'
                            : n.type === 'broadcast'
                              ? isAr
                                ? 'إعلان إداري'
                                : 'ADMIN'
                              : isAr
                                ? 'النظام'
                                : 'SYSTEM'}
                      </span>
                      <span className="font-bold text-sm">{n.title}</span>
                      <span className="text-[11px] text-purple-700/75 dark:text-purple-200/75 font-tabular">
                        {new Date(n.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-[#4B2E7A] dark:text-[#E5DCF8]">{n.body}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {n.channelSlug && (
                      <button
                        type="button"
                        onClick={() => onWatchSlug(n.channelSlug!)}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                        <span>{t.watchNow}</span>
                      </button>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(n.id)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl rf-surface-soft hover:bg-emerald-500/20 text-emerald-500"
                        aria-label="Mark read"
                      >
                        <CheckIcon className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(n.id)}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-rose-500"
                      aria-label="Delete"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* بطاقة التقرير اليومي المصوّرة لآخر 24 ساعة */}
                {reportObj && previewUrl && (
                  <div className="rounded-2xl overflow-hidden border border-purple-400/35 bg-[#0D0D0F] space-y-2 p-2.5">
                    <button
                      type="button"
                      onClick={() => setLightboxReport(reportObj)}
                      className="block w-full rounded-xl overflow-hidden hover:opacity-95 transition-opacity"
                      aria-label={t.previewCard}
                    >
                      <img
                        src={previewUrl}
                        alt={n.title}
                        className="w-full aspect-video object-contain bg-[#0D0D0F]"
                      />
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => setLightboxReport(reportObj)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <EyeIcon className="w-4 h-4" />
                        <span>{t.previewCard}</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === n.id}
                        onClick={() => void handleDownloadCard(n.id, reportObj)}
                        className="min-h-[44px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
                      >
                        <DownloadIcon className="w-4 h-4" />
                        <span>{downloadingId === n.id ? '...' : t.downloadCard}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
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
            className="max-w-4xl w-full rounded-3xl bg-[#130C22] border border-purple-400/40 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-white">
                {isAr
                  ? `تقرير آخر 24 ساعة (${lightboxReport.date})`
                  : `24-Hour Report Card (${lightboxReport.date})`}
              </div>
              <button
                type="button"
                onClick={() => setLightboxReport(null)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                aria-label={t.close}
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <img
              src={renderDailyReportDataUrl(lightboxReport, lang)}
              alt={`24h Report ${lightboxReport.date}`}
              className="w-full rounded-2xl aspect-video object-contain bg-[#0D0D0F]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadCard('lightbox', lightboxReport)}
                className="min-h-[44px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2"
              >
                <DownloadIcon className="w-4 h-4" />
                <span>{t.downloadCard}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
