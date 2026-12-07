import React, { useMemo, useState } from 'react';
import { Language, UserNotification } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { BellIcon, CheckIcon, PlayIcon, TrashIcon } from './icons/CustomIcons';

interface NotificationsViewProps {
  notifications: UserNotification[];
  lang: Language;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onWatchSlug: (slug: string) => void;
  onRequestBrowserPush: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  lang,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onWatchSlug,
  onRequestBrowserPush,
}) => {
  const t = TRANSLATIONS[lang];
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const pushSupported = typeof window !== 'undefined' && 'Notification' in window;
  const pushPermission = pushSupported ? Notification.permission : 'denied';

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const displayed = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  return (
    <div className="space-y-6 rf-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BellIcon className="w-6 h-6 text-purple-700 dark:text-purple-300" />
          <h1 className="font-display-rf text-2xl font-bold">{t.notificationsTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notifications.length > 0 && (
            <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
              <button
                onClick={() => setFilter('all')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  filter === 'all' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                }`}
              >
                {lang === 'ar' ? `الكل (${notifications.length})` : `All (${notifications.length})`}
              </button>
              <button
                onClick={() => setFilter('unread')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  filter === 'unread' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                }`}
              >
                {lang === 'ar' ? `غير مقروء (${unreadCount})` : `Unread (${unreadCount})`}
              </button>
            </div>
          )}

          {pushSupported && pushPermission !== 'granted' && (
            <button
              onClick={onRequestBrowserPush}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-semibold"
            >
              {lang === 'ar' ? 'تفعيل إشعارات المتصفح Push' : 'Enable Browser Push'}
            </button>
          )}
          {unreadCount > 0 && (
            <button
              onClick={onMarkAllRead}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-surface-soft text-xs font-semibold hover:bg-purple-500/15 transition-colors"
            >
              {t.markAllRead}
            </button>
          )}
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="rf-surface rf-glass rounded-3xl p-10 text-center text-sm text-purple-800/80 dark:text-purple-200/80">
          {filter === 'unread'
            ? lang === 'ar'
              ? 'جميع الإشعارات مقروءة.'
              : 'All notifications are read.'
            : t.noNotifications}
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 rf-glass flex flex-wrap items-center justify-between gap-3 transition-colors ${
                n.isRead
                  ? 'rf-surface opacity-80'
                  : 'border-purple-400/50 bg-purple-600/15 dark:bg-purple-600/25'
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">{n.title}</span>
                  <span className="text-[11px] text-purple-700/70 dark:text-purple-200/70 font-tabular">
                    {new Date(n.createdAt).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-purple-800/80 dark:text-purple-100/85">{n.body}</p>
              </div>

              <div className="flex items-center gap-1.5">
                {n.channelSlug && (
                  <button
                    onClick={() => onWatchSlug(n.channelSlug!)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-semibold flex items-center gap-1"
                  >
                    <PlayIcon className="w-3.5 h-3.5" />
                    <span>{t.watchNow}</span>
                  </button>
                )}
                {!n.isRead && (
                  <button
                    onClick={() => onMarkRead(n.id)}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl rf-surface-soft hover:bg-emerald-500/20 text-emerald-500"
                    aria-label="Mark read"
                  >
                    <CheckIcon className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => onDelete(n.id)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-rose-500"
                  aria-label="Delete"
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
