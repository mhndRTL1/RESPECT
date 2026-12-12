import React, { useMemo } from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { AdminAuditLog, ChatMessage, DailyReportData, Language, LivePoll, SiteConfig } from '../../types';
import { downloadDailyReportPng, renderDailyReportDataUrl } from '../../lib/dailyReportCard';
import { BellIcon, CloseIcon, DownloadIcon, RefreshIcon, SparkIcon, TrashIcon } from '../icons/CustomIcons';
import { BroadcastRecord, ConfirmActionButton, sanitizeTagList } from './adminShared';

interface AdminCommunityTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSaveConfig: (summary: string) => void;
  newBlockedWord: string;
  setNewBlockedWord: (v: string) => void;
  modSlug: string;
  setModSlug: (v: string) => void;
  onReloadModChannel: (slug: string) => void;
  modPinText: string;
  setModPinText: (v: string) => void;
  onSaveChannelPin: (e: React.FormEvent) => void;
  officialChatMsg: string;
  setOfficialChatMsg: (v: string) => void;
  onSendOfficialChat: (e: React.FormEvent) => void;
  modMessages: ChatMessage[];
  onDeleteChatMessage: (msg: ChatMessage) => void;
  pollQuestion: string;
  setPollQuestion: (v: string) => void;
  pollChannelSlug: string;
  setPollChannelSlug: (v: string) => void;
  pollOpts: string[];
  setPollOpts: React.Dispatch<React.SetStateAction<string[]>>;
  onCreatePoll: (e: React.FormEvent) => void;
  pollsList: LivePoll[];
  onTogglePollActive: (poll: LivePoll) => void;
  onDeletePoll: (pollId: string) => void;
  broadcastTitle: string;
  setBroadcastTitle: (v: string) => void;
  broadcastBody: string;
  setBroadcastBody: (v: string) => void;
  onSendBroadcast: (e: React.FormEvent) => void;
  broadcastHistory: BroadcastRecord[];
  onDeleteBroadcast: (id: string) => void;
  auditLogs: AdminAuditLog[];
  onReloadAuditLogs: () => void;
  dailyReportPreview: DailyReportData | null;
  sendingTestReport: boolean;
  onReloadDailyReport: () => void;
  onTriggerTestDailyReport: (sendPush: boolean) => Promise<void> | void;
}

export const AdminCommunityTab: React.FC<AdminCommunityTabProps> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSaveConfig,
  newBlockedWord,
  setNewBlockedWord,
  modSlug,
  setModSlug,
  onReloadModChannel,
  modPinText,
  setModPinText,
  onSaveChannelPin,
  officialChatMsg,
  setOfficialChatMsg,
  onSendOfficialChat,
  modMessages,
  onDeleteChatMessage,
  pollQuestion,
  setPollQuestion,
  pollChannelSlug,
  setPollChannelSlug,
  pollOpts,
  setPollOpts,
  onCreatePoll,
  pollsList,
  onTogglePollActive,
  onDeletePoll,
  broadcastTitle,
  setBroadcastTitle,
  broadcastBody,
  setBroadcastBody,
  onSendBroadcast,
  broadcastHistory,
  onDeleteBroadcast,
  auditLogs,
  onReloadAuditLogs,
  dailyReportPreview,
  sendingTestReport,
  onReloadDailyReport,
  onTriggerTestDailyReport,
}) => {
  const t = TRANSLATIONS[lang];
  const reportPreviewUrl = useMemo(
    () => (dailyReportPreview ? renderDailyReportDataUrl(dailyReportPreview, lang) : ''),
    [dailyReportPreview, lang]
  );

  return (
    <div className="space-y-5">
      {/* استوديو التقرير اليومي المصوّر (كل 24 ساعة) */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4 border border-purple-400/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SparkIcon className="w-5 h-5 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <div>
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? 'استوديو التقرير اليومي المصوّر (كل 24 ساعة)' : '24-Hour Daily Visual Report Studio'}
              </h2>
              <p className="text-xs opacity-75">
                {isAr
                  ? 'يعاين البطاقة المصوّرة لآخر 24 ساعة ويتيح إرسال إشعار تجريبي فوري لكل الأجهزة المشتركة وسجل الإشعارات.'
                  : 'Preview the automated 24h visual card and dispatch an instant test notification to subscribers.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onReloadDailyReport}
              disabled={sendingTestReport}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 hover:border-purple-400/50"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{t.previewCard}</span>
            </button>
            {dailyReportPreview && (
              <button
                type="button"
                onClick={() => downloadDailyReportPng(dailyReportPreview, lang)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 hover:border-purple-400/50"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>{t.downloadCard}</span>
              </button>
            )}
            <button
              type="button"
              disabled={sendingTestReport}
              onClick={() => onTriggerTestDailyReport(true)}
              className="min-h-[40px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <BellIcon className="w-3.5 h-3.5" />
              <span>
                {sendingTestReport
                  ? '...'
                  : isAr
                    ? 'إرسال تقرير 24 ساعة تجريبي الآن'
                    : 'Send Test 24h Report Now'}
              </span>
            </button>
          </div>
        </div>

        {dailyReportPreview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            {reportPreviewUrl && (
              <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-purple-400/25">
                <img
                  src={reportPreviewUrl}
                  alt={isAr ? 'معاينة التقرير اليومي' : 'Daily Report Card Preview'}
                  className="w-full h-auto object-cover"
                />
              </div>
            )}
            <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl rf-surface-soft">
                <div className="opacity-70">{isAr ? 'التاريخ' : 'Date'}</div>
                <div className="font-tabular font-extrabold text-sm mt-0.5">{dailyReportPreview.date}</div>
              </div>
              <div className="p-3 rounded-2xl rf-surface-soft">
                <div className="opacity-70">{isAr ? 'الذروة' : 'Peak Viewers'}</div>
                <div className="font-tabular font-extrabold text-sm text-[#7A00FF] dark:text-[#C9A8FF] mt-0.5">
                  {dailyReportPreview.peakViewers.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-2xl rf-surface-soft">
                <div className="opacity-70">{isAr ? 'ساعات البث' : 'Live Hours'}</div>
                <div className="font-tabular font-extrabold text-sm text-emerald-500 mt-0.5">
                  {dailyReportPreview.totalLiveHours.toFixed(1)}h
                </div>
              </div>
              <div className="p-3 rounded-2xl rf-surface-soft">
                <div className="opacity-70">{isAr ? 'المتصدر #1' : 'Top #1'}</div>
                <div className="font-bold text-sm truncate mt-0.5">
                  {dailyReportPreview.topStreamers[0]?.displayName || '—'}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
      {/* درع الحماية للدردشة */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display-rf text-base font-bold">
            {isAr ? 'درع الحماية وقواعد الدردشة العامة' : 'Global Chat Shield & Slow Mode'}
          </h2>
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => onSaveConfig('Updated chat shield settings')}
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
                onClick={() => onReloadModChannel(modSlug)}
                className="p-2 rounded-xl rf-surface-soft hover:bg-purple-500/15"
                aria-label="Reload chat"
              >
                <RefreshIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={onSaveChannelPin} className="flex gap-2">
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

          <form onSubmit={onSendOfficialChat} className="flex gap-2">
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
                  <ConfirmActionButton
                    onConfirm={() => onDeleteChatMessage(msg)}
                    confirmLabel={isAr ? 'تأكيد' : 'Delete'}
                    ariaLabel={isAr ? 'حذف الرسالة' : 'Delete message'}
                    className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500 shrink-0"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                  </ConfirmActionButton>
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
            <form onSubmit={onCreatePoll} className="space-y-2.5 text-xs">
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
                        onClick={() => onTogglePollActive(poll)}
                        className={`px-2 py-1 rounded-lg font-bold ${
                          poll.isActive ? 'bg-emerald-500/15 text-emerald-500' : 'opacity-60'
                        }`}
                      >
                        {poll.isActive ? 'LIVE' : 'CLOSED'}
                      </button>
                      <ConfirmActionButton
                        onConfirm={() => onDeletePoll(poll.id)}
                        confirmLabel={isAr ? 'حذف' : 'Delete'}
                        ariaLabel={isAr ? 'حذف الاستطلاع' : 'Delete poll'}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </ConfirmActionButton>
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
            <form onSubmit={onSendBroadcast} className="space-y-2 text-xs">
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
                    <ConfirmActionButton
                      onConfirm={() => onDeleteBroadcast(b.id)}
                      confirmLabel={isAr ? 'حذف' : 'Delete'}
                      ariaLabel={isAr ? 'حذف الإشعار' : 'Delete broadcast'}
                      className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-500 shrink-0"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </ConfirmActionButton>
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
            onClick={onReloadAuditLogs}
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
  );
};
