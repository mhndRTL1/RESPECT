import React, { useEffect } from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { Language, UserProfile } from '../../types';
import { DownloadIcon, UserAvatar } from '../icons/CustomIcons';
import { ConfirmActionButton } from './adminShared';

interface AdminUsersTabProps {
  isAr: boolean;
  lang: Language;
  currentUid: string;
  loadingUsers: boolean;
  filteredUsers: UserProfile[];
  userSearch: string;
  setUserSearch: (v: string) => void;
  userFilter: 'all' | 'admins' | 'banned';
  setUserFilter: (v: 'all' | 'admins' | 'banned') => void;
  userSort: 'recent' | 'watch';
  setUserSort: (v: 'recent' | 'watch') => void;
  onExportReport: (type: 'users' | 'users-csv') => void;
  directMsgTarget: UserProfile | null;
  setDirectMsgTarget: (u: UserProfile | null) => void;
  directMsgTitle: string;
  setDirectMsgTitle: (v: string) => void;
  directMsgBody: string;
  setDirectMsgBody: (v: string) => void;
  onSendDirectNotification: (e: React.FormEvent) => void;
  onAdjustWatchMinutes: (u: UserProfile, delta: number) => void;
  onRoleChange: (u: UserProfile, role: UserProfile['role']) => void;
  onResetUsernameQuota: (u: UserProfile) => void;
  onToggleBan: (u: UserProfile) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  isAr,
  lang,
  currentUid,
  loadingUsers,
  filteredUsers,
  userSearch,
  setUserSearch,
  userFilter,
  setUserFilter,
  userSort,
  setUserSort,
  onExportReport,
  directMsgTarget,
  setDirectMsgTarget,
  directMsgTitle,
  setDirectMsgTitle,
  directMsgBody,
  setDirectMsgBody,
  onSendDirectNotification,
  onAdjustWatchMinutes,
  onRoleChange,
  onResetUsernameQuota,
  onToggleBan,
}) => {
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    if (!directMsgTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDirectMsgTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [directMsgTarget, setDirectMsgTarget]);

  return (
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
            onClick={() => onExportReport('users-csv')}
            className="px-3 py-2 rounded-xl rf-surface-soft font-semibold flex items-center gap-1.5 hover:bg-purple-500/15"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onExportReport('users')}
            className="px-3 py-2 rounded-xl rf-surface-soft font-semibold flex items-center gap-1.5 hover:bg-purple-500/15"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {directMsgTarget && (
        <form
          onSubmit={onSendDirectNotification}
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
        <>
          {/* Responsive mobile cards */}
          <div className="md:hidden space-y-3">
            {filteredUsers.map((u) => (
              <div key={u.uid} className="p-3.5 rounded-2xl rf-surface-soft space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      photoURL={u.photoURL}
                      preset={u.avatarPreset || 'royal'}
                      className="w-9 h-9 rounded-xl shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold truncate">{u.displayName}</div>
                      <div className="text-[11px] opacity-75 truncate" dir="ltr">@{u.username}</div>
                    </div>
                  </div>
                  <span className={`font-bold shrink-0 ${u.isBanned ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {u.isBanned ? (isAr ? 'محظور' : 'Banned') : isAr ? 'نشط' : 'Active'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-tabular font-bold">{(u.watchMinutes / 60).toFixed(1)}h</span>
                    <button
                      type="button"
                      onClick={() => onAdjustWatchMinutes(u, 60)}
                      className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold"
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustWatchMinutes(u, -60)}
                      className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 font-bold"
                    >
                      -1h
                    </button>
                  </div>
                  <select
                    value={u.role}
                    disabled={u.uid === currentUid}
                    onChange={(e) => onRoleChange(u, e.target.value as UserProfile['role'])}
                    aria-label={isAr ? 'دور العضو' : 'User role'}
                    className="px-2.5 py-1.5 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] font-semibold"
                  >
                    <option value="user">user</option>
                    <option value="moderator">moderator</option>
                    <option value="admin">admin</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDirectMsgTarget(u)}
                    className="px-2.5 py-1.5 rounded-xl rf-surface-soft font-semibold"
                  >
                    {isAr ? 'تنبيه' : 'Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetUsernameQuota(u)}
                    className="px-2.5 py-1.5 rounded-xl rf-surface-soft font-semibold"
                  >
                    {isAr ? 'تصفير اليوزر' : 'Reset @'}
                  </button>
                  {u.uid !== currentUid && (
                    <ConfirmActionButton
                      onConfirm={() => onToggleBan(u)}
                      confirmLabel={isAr ? 'تأكيد الحظر' : 'Confirm'}
                      ariaLabel={u.isBanned ? 'Unban' : 'Ban'}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap ${
                        u.isBanned ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {u.isBanned ? (isAr ? 'فك الحظر' : 'Unban') : isAr ? 'حظر' : 'Ban'}
                    </ConfirmActionButton>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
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
                          onClick={() => onAdjustWatchMinutes(u, 60)}
                          className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold hover:bg-emerald-500/25"
                          title={isAr ? '+1 ساعة' : '+1h'}
                        >
                          +1h
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustWatchMinutes(u, -60)}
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
                        disabled={u.uid === currentUid}
                        onChange={(e) => onRoleChange(u, e.target.value as UserProfile['role'])}
                        aria-label={isAr ? 'دور العضو' : 'User role'}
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
                          onClick={() => onResetUsernameQuota(u)}
                          className="px-2.5 py-1.5 rounded-xl rf-surface-soft text-[11px] font-semibold hover:bg-purple-500/20 whitespace-nowrap"
                        >
                          {isAr ? 'تصفير اليوزر' : 'Reset @'}
                        </button>
                        {u.uid !== currentUid && (
                          <ConfirmActionButton
                            onConfirm={() => onToggleBan(u)}
                            confirmLabel={isAr ? 'تأكيد' : 'Confirm'}
                            ariaLabel={u.isBanned ? 'Unban user' : 'Ban user'}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap ${
                              u.isBanned
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-rose-500/15 text-rose-500'
                            }`}
                          >
                            {u.isBanned ? (isAr ? 'فك الحظر' : 'Unban') : isAr ? 'حظر' : 'Ban'}
                          </ConfirmActionButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
