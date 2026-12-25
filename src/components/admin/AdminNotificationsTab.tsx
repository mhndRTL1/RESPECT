import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
  XCircle,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { runDevicePushDiagnostics, type PushDiagnosticReport } from '../../lib/pushNotifications';
import { Language } from '../../types';

interface NotificationTypeRule {
  enabled: boolean;
  cooldownSec: number;
  titleTemplateAr?: string;
  titleTemplateEn?: string;
}

interface NotificationPlatformSettings {
  masterEnabled: boolean;
  kickWebhookEnabled: boolean;
  types: Record<string, NotificationTypeRule>;
  lastKickWebhookAt?: string;
  lastCronRunAt?: string;
  updatedAt: string;
}

interface DeliveryLogEntry {
  id: string;
  eventId: string;
  type: string;
  source: string;
  title: string;
  body: string;
  url: string;
  channelSlug?: string;
  audience: string;
  sent: number;
  failed: number;
  removed: number;
  inAppCreated: number;
  status: 'sent' | 'partial' | 'failed' | 'deduplicated' | 'disabled' | 'no_recipients';
  errorSummary?: string;
  createdAt: string;
}

interface OverviewResponse {
  ok: boolean;
  settings: NotificationPlatformSettings;
  stats: {
    totalDevices: number;
    linkedDevices: number;
    staffDevices: number;
    sentToday: number;
    failedToday: number;
    successRate: number;
    logsCount: number;
  };
  readiness: {
    vapidPersistent: boolean;
    vapidSource: 'env' | 'disk' | 'ephemeral';
    firestoreAdminReady: boolean;
    cronSecretConfigured: boolean;
    kickWebhookPath: string;
    cronTickPath: string;
    lastKickWebhookAt: string | null;
    lastKickWebhookEvent: string | null;
    lastCronRunAt: string | null;
    lastCronLiveCount: number | null;
  };
}

const TYPE_META: Array<{ key: string; labelAr: string; labelEn: string }> = [
  { key: 'live', labelAr: 'بدء البث المباشر', labelEn: 'Live Stream Start' },
  { key: 'broadcast', labelAr: 'الإعلانات الجماعية', labelEn: 'Global Broadcasts' },
  { key: 'community_post', labelAr: 'منشورات المجتمع', labelEn: 'Community Posts' },
  { key: 'mention', labelAr: 'المنشن (@)', labelEn: 'Mentions (@)' },
  { key: 'reply', labelAr: 'الردود على المنشورات', labelEn: 'Replies' },
  { key: 'dm', labelAr: 'الرسائل الخاصة', labelEn: 'Direct Messages' },
  { key: 'admin_request', labelAr: 'طلبات إضافة القنوات', labelEn: 'Channel Requests' },
  { key: 'admin_feedback', labelAr: 'الاقتراحات والبلاغات', labelEn: 'Feedback & Bugs' },
  { key: 'daily_report', labelAr: 'التقرير اليومي (24 ساعة)', labelEn: 'Daily 24h Report' },
];

export const AdminNotificationsTab: React.FC<{
  lang: Language;
  onToast: (title: string, body: string) => void;
}> = ({ lang, onToast }) => {
  const isAr = lang === 'ar';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [settingsForm, setSettingsForm] = useState<NotificationPlatformSettings | null>(null);
  const [logs, setLogs] = useState<DeliveryLogEntry[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState('all');
  const [logStatusFilter, setLogStatusFilter] = useState('all');

  const [sendTitle, setSendTitle] = useState('');
  const [sendBody, setSendBody] = useState('');
  const [sendAudience, setSendAudience] = useState<'broadcast_custom' | 'staff_by_permission' | 'channel_subscribers'>(
    'broadcast_custom'
  );
  const [sendSlug, setSendSlug] = useState('');
  const [sending, setSending] = useState(false);
  const [busyLogId, setBusyLogId] = useState<string | null>(null);
  const [runningDiag, setRunningDiag] = useState(false);
  const [diagReport, setDiagReport] = useState<PushDiagnosticReport | null>(null);

  const getToken = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error(isAr ? 'انتهت جلسة الدخول' : 'Session expired');
    return token;
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (logTypeFilter !== 'all') params.set('type', logTypeFilter);
      if (logStatusFilter !== 'all') params.set('status', logStatusFilter);
      if (logSearch.trim()) params.set('q', logSearch.trim());

      const [ovRes, logsRes] = await Promise.all([
        fetch('/api/admin/notifications/overview', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
        fetch(`/api/admin/notifications/logs?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
      ]);
      if (ovRes.ok) {
        const ov = (await ovRes.json()) as OverviewResponse;
        setOverview(ov);
        setSettingsForm((prev) => prev || ov.settings);
      }
      if (logsRes.ok) {
        const ld = (await logsRes.json()) as { logs?: DeliveryLogEntry[] };
        setLogs(Array.isArray(ld.logs) ? ld.logs : []);
      }
    } catch (err) {
      onToast(
        isAr ? 'تعذر تحميل مركز الإشعارات' : 'Failed to load hub',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  }, [isAr, logSearch, logStatusFilter, logTypeFilter, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSettings = async () => {
    if (!settingsForm) return;
    setSaving(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/notifications/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settingsForm),
      });
      if (!res.ok) throw new Error(isAr ? 'فشل الحفظ' : 'Save failed');
      const data = (await res.json()) as { settings: NotificationPlatformSettings };
      setSettingsForm(data.settings);
      onToast(
        isAr ? 'تم حفظ إعدادات الإشعارات' : 'Notification Settings Saved',
        isAr ? 'طُبقت التغييرات فوراً على الخادم.' : 'Changes applied immediately.'
      );
    } catch (err) {
      onToast(isAr ? 'خطأ' : 'Error', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleSendManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendTitle.trim() || !sendBody.trim()) return;
    setSending(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/notifications/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type: sendAudience === 'channel_subscribers' ? 'live' : 'broadcast',
          audience: sendAudience,
          title: sendTitle.trim(),
          body: sendBody.trim(),
          channelSlug: sendAudience === 'channel_subscribers' ? sendSlug.trim().toLowerCase() : undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; sent?: number; failed?: number; inAppCreated?: number };
      if (!res.ok || !data.ok) throw new Error(isAr ? 'فشل الإرسال' : 'Send failed');
      onToast(
        isAr ? 'تم إرسال الإشعار' : 'Notification Sent',
        isAr
          ? `وصلت لـ ${data.sent ?? 0} جهاز (${data.inAppCreated ?? 0} داخل التطبيق)`
          : `Sent to ${data.sent ?? 0} devices (${data.inAppCreated ?? 0} in-app)`
      );
      setSendTitle('');
      setSendBody('');
      void loadData();
    } catch (err) {
      onToast(isAr ? 'تعذر الإرسال' : 'Send Failed', err instanceof Error ? err.message : '');
    } finally {
      setSending(false);
    }
  };

  const handleResendLog = async (id: string) => {
    setBusyLogId(id);
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/notifications/logs/${encodeURIComponent(id)}/resend`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { sent?: number };
      if (!res.ok) throw new Error();
      onToast(isAr ? 'تمت إعادة الإرسال' : 'Resent', isAr ? `وصلت لـ ${data.sent ?? 0} جهاز` : `${data.sent ?? 0} devices`);
      void loadData();
    } catch {
      onToast(isAr ? 'فشلت إعادة الإرسال' : 'Resend failed', '');
    } finally {
      setBusyLogId(null);
    }
  };

  const handleDeleteLog = async (id: string) => {
    setBusyLogId(id);
    try {
      const token = await getToken();
      await fetch(`/api/admin/notifications/logs/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setLogs((prev) => prev.filter((l) => l.id !== id));
    } finally {
      setBusyLogId(null);
    }
  };

  const handleRunServerDiag = async () => {
    setRunningDiag(true);
    try {
      const rep = await runDevicePushDiagnostics(lang, false, 'admin');
      if (!rep) {
        onToast(
          isAr ? 'تعذر تشغيل الفحص' : 'Diagnostic failed',
          isAr ? 'تحقق من صلاحية الحساب واتصال الخادم.' : 'Check permissions and connection.'
        );
        return;
      }
      setDiagReport(rep);
    } finally {
      setRunningDiag(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://respect-zone.vercel.app';
  const webhookUrl = `${origin}${overview?.readiness.kickWebhookPath || '/api/webhooks/kick'}`;

  const copyText = (val: string) => {
    try {
      void navigator.clipboard.writeText(val);
      onToast(isAr ? 'تم النسخ' : 'Copied', val);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusMeta = (status: DeliveryLogEntry['status']) => {
    switch (status) {
      case 'sent':
        return { label: isAr ? 'تم الإرسال' : 'Sent', cls: 'text-emerald-600 dark:text-emerald-300' };
      case 'partial':
        return { label: isAr ? 'جزئي' : 'Partial', cls: 'text-amber-600 dark:text-amber-300' };
      case 'failed':
        return { label: isAr ? 'فشل' : 'Failed', cls: 'text-rose-600 dark:text-rose-300' };
      case 'deduplicated':
        return { label: isAr ? 'مُنع التكرار' : 'Deduplicated', cls: 'text-sky-600 dark:text-sky-300' };
      case 'disabled':
        return { label: isAr ? 'معطل' : 'Disabled', cls: 'text-purple-600 dark:text-purple-300' };
      default:
        return { label: isAr ? 'بدون أجهزة' : 'No devices', cls: 'text-slate-500 dark:text-slate-300' };
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#7A00FF]/15 border border-[#8C00FF]/30 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5 text-[#7A00FF] dark:text-[#C9A8FF]" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#170A2E] dark:text-white">
              {isAr ? 'مركز التحكم الكامل بالإشعارات' : 'Notification Control Center'}
            </h2>
            <p className="text-xs text-[#4C3674] dark:text-purple-200/70">
              {isAr
                ? 'خاص بالمسؤول والمشرفين المصرّح لهم فقط — لا يظهر للأعضاء.'
                : 'Admin & authorized staff only — never visible to regular members.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="min-h-[40px] px-3.5 rounded-xl rf-surface-soft text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {/* 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: isAr ? 'الأجهزة المسجلة' : 'Devices',
            value: overview?.stats.totalDevices ?? 0,
            sub: isAr
              ? `${overview?.stats.linkedDevices ?? 0} مربوط بحساب · ${overview?.stats.staffDevices ?? 0} إدارة`
              : `${overview?.stats.linkedDevices ?? 0} linked · ${overview?.stats.staffDevices ?? 0} staff`,
          },
          {
            label: isAr ? 'نسبة نجاح التسليم' : 'Success Rate',
            value: `${overview?.stats.successRate ?? 100}%`,
            sub: isAr ? 'آخر 24 ساعة' : 'Last 24h',
          },
          {
            label: isAr ? 'تم إرسالها اليوم' : 'Sent Today',
            value: overview?.stats.sentToday ?? 0,
            sub: isAr ? 'إشعار دفع (Web Push)' : 'Web Push delivered',
          },
          {
            label: isAr ? 'المحاولات الفاشلة' : 'Failed Attempts',
            value: overview?.stats.failedToday ?? 0,
            sub: isAr ? 'تُنظف تلقائياً عند 410/404' : 'Auto-cleaned on 410/404',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl rf-surface p-4 space-y-1">
            <div className="text-[11px] font-semibold text-[#4C3674] dark:text-purple-200/70">
              {kpi.label}
            </div>
            <div className="text-2xl font-extrabold tabular-nums text-[#170A2E] dark:text-white">
              {kpi.value}
            </div>
            <div className="text-[11px] text-[#5B4485] dark:text-purple-200/60 tabular-nums">
              {kpi.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Readiness & Kick Webhook Card (Admin Only) */}
      <div className="rounded-3xl rf-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#170A2E] dark:text-white">
            <Webhook className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <span>{isAr ? 'حالة الخادم وربط Kick Webhook (للمسؤول فقط)' : 'Server Diagnostics & Kick Webhook (Admin Only)'}</span>
          </div>
          <button
            type="button"
            disabled={runningDiag}
            onClick={() => void handleRunServerDiag()}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#7A00FF]/12 hover:bg-[#7A00FF]/20 border border-[#8C00FF]/30 text-[#5B00D6] dark:text-[#DEC9FF] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>
              {runningDiag
                ? isAr
                  ? 'جارٍ الفحص...'
                  : 'Running...'
                : isAr
                  ? 'فحص شامل للخادم'
                  : 'Run Server Check'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            {
              ok: Boolean(overview?.readiness.vapidPersistent),
              label: isAr ? 'مفاتيح VAPID الثابتة' : 'Persistent VAPID Env',
              detail: overview?.readiness.vapidPersistent
                ? isAr
                  ? 'مضبوطة بالخادم'
                  : 'Configured'
                : isAr
                  ? 'أضف VAPID_PUBLIC_KEY و VAPID_PRIVATE_KEY في Vercel'
                  : 'Set VAPID_* in Vercel',
            },
            {
              ok: Boolean(overview?.readiness.firestoreAdminReady),
              label: isAr ? 'Firestore Admin' : 'Firestore Admin',
              detail: overview?.readiness.firestoreAdminReady
                ? isAr
                  ? 'متصل — حفظ دائم'
                  : 'Connected'
                : isAr
                  ? 'أضف FIREBASE_SERVICE_ACCOUNT_JSON في Vercel'
                  : 'Set FIREBASE_SERVICE_ACCOUNT_JSON',
            },
            {
              ok: Boolean(overview?.readiness.cronSecretConfigured),
              label: isAr ? 'سر الفحص السريع (CRON_SECRET)' : 'Fast Poll Secret',
              detail: overview?.readiness.cronSecretConfigured
                ? isAr
                  ? 'محمي ومفعّل'
                  : 'Configured'
                : isAr
                  ? 'اختياري لحماية /api/cron/tick'
                  : 'Optional for /api/cron/tick',
            },
          ].map((chk) => (
            <div key={chk.label} className="rounded-2xl rf-surface-soft p-3 flex items-start gap-2.5">
              {chk.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#170A2E] dark:text-white">{chk.label}</div>
                <div className="text-[11px] text-[#4C3674] dark:text-purple-200/70 break-words mt-0.5">
                  {chk.detail}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl rf-surface-soft p-3 flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-[#4C3674] dark:text-purple-200/75">
              {isAr
                ? 'رابط Kick Webhook الرسمي (فعّل حدث livestream.status.updated):'
                : 'Kick Webhook URL (subscribe to livestream.status.updated):'}
            </div>
            <div className="text-xs font-mono text-[#170A2E] dark:text-white truncate mt-0.5" dir="ltr">
              {webhookUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyText(webhookUrl)}
            className="min-h-[38px] px-3 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{isAr ? 'نسخ الرابط' : 'Copy URL'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-4 text-[11px] text-[#4C3674] dark:text-purple-200/70 tabular-nums">
          <span>
            {isAr ? 'آخر إشارة Webhook:' : 'Last Webhook:'}{' '}
            <strong className="text-[#170A2E] dark:text-white">
              {overview?.readiness.lastKickWebhookAt
                ? new Date(overview.readiness.lastKickWebhookAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')
                : isAr
                  ? 'لم تصل بعد'
                  : 'None yet'}
            </strong>
          </span>
          <span>
            {isAr ? 'آخر فحص تلقائي:' : 'Last Poll:'}{' '}
            <strong className="text-[#170A2E] dark:text-white">
              {overview?.readiness.lastCronRunAt
                ? new Date(overview.readiness.lastCronRunAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')
                : isAr
                  ? 'لم يُسجل بعد'
                  : 'None yet'}
            </strong>
          </span>
        </div>

        {/* Full Technical Diagnostic Report (Admin Only) */}
        {diagReport && (
          <div className="border-t border-purple-300/20 pt-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#170A2E] dark:text-white">
                <ShieldCheck className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
                <span>{isAr ? 'تقرير الفحص التقني الشامل (للمسؤول فقط)' : 'Full Server Diagnostic Report'}</span>
              </div>
              <button
                type="button"
                onClick={() => setDiagReport(null)}
                className="min-h-[32px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-semibold cursor-pointer"
              >
                {isAr ? 'إخفاء' : 'Hide'}
              </button>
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
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3 space-y-1">
                <div className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
                  {isAr ? 'خطوات مطلوبة من المسؤول:' : 'Admin actions needed:'}
                </div>
                <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-100/90 list-disc list-inside">
                  {(isAr ? diagReport.recommendationsAr : diagReport.recommendationsEn).map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Global Controls per Notification Type */}
      {settingsForm && (
        <div className="rounded-3xl rf-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-extrabold text-[#170A2E] dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.masterEnabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, masterEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[#7A00FF]"
                />
                <span>{isAr ? 'تشغيل الإشعارات بالمنصة بالكامل' : 'Master Notifications Switch'}</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-[#4C3674] dark:text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.kickWebhookEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, kickWebhookEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#7A00FF]"
                />
                <span>{isAr ? 'استقبال Kick Webhook الفوري' : 'Accept Kick Webhook'}</span>
              </label>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSettings()}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ القواعد' : 'Save Rules'}
            </button>
          </div>

          <div className="divide-y divide-purple-300/15 rounded-2xl border border-purple-300/20 overflow-hidden">
            {TYPE_META.map((item) => {
              const rule = settingsForm.types[item.key] || { enabled: true, cooldownSec: 0 };
              return (
                <div
                  key={item.key}
                  className="p-3 grid grid-cols-1 md:grid-cols-[200px_110px_1fr] gap-2.5 items-center bg-white/35 dark:bg-white/[0.02]"
                >
                  <label className="flex items-center gap-2 text-xs font-bold text-[#170A2E] dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          types: {
                            ...settingsForm.types,
                            [item.key]: { ...rule, enabled: e.target.checked },
                          },
                        })
                      }
                      className="w-4 h-4 accent-[#7A00FF] shrink-0"
                    />
                    <span>{isAr ? item.labelAr : item.labelEn}</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#4C3674] dark:text-purple-200/70 whitespace-nowrap">
                      {isAr ? 'تبريد (ث):' : 'Cooldown:'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={86400}
                      value={rule.cooldownSec}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          types: {
                            ...settingsForm.types,
                            [item.key]: {
                              ...rule,
                              cooldownSec: Math.max(0, Math.min(86400, Number(e.target.value) || 0)),
                            },
                          },
                        })
                      }
                      className="w-16 min-h-[34px] px-2 rounded-lg rf-surface-soft text-xs font-bold tabular-nums focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    value={rule.titleTemplateAr || ''}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        types: {
                          ...settingsForm.types,
                          [item.key]: { ...rule, titleTemplateAr: e.target.value.slice(0, 120) },
                        },
                      })
                    }
                    placeholder={isAr ? 'قالب العنوان ({name} / {title})' : 'Title template ({name})'}
                    className="w-full min-h-[34px] px-2.5 rounded-lg rf-surface-soft text-xs focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Targeted Manual Send */}
      <form onSubmit={handleSendManual} className="rounded-3xl rf-surface p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#170A2E] dark:text-white">
          <Send className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
          <span>{isAr ? 'إرسال إشعار مستهدف فوري' : 'Send Targeted Push'}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select
            value={sendAudience}
            onChange={(e) =>
              setSendAudience(
                e.target.value as 'broadcast_custom' | 'staff_by_permission' | 'channel_subscribers'
              )
            }
            className="min-h-[42px] px-3 rounded-xl rf-surface-soft text-xs font-bold focus:outline-none"
          >
            <option value="broadcast_custom">{isAr ? 'جميع المشتركين' : 'All Subscribers'}</option>
            <option value="staff_by_permission">{isAr ? 'المؤسس والمشرفون فقط' : 'Founder & Staff Only'}</option>
            <option value="channel_subscribers">{isAr ? 'متابعي قناة محددة' : 'Specific Channel Followers'}</option>
          </select>

          {sendAudience === 'channel_subscribers' ? (
            <input
              type="text"
              value={sendSlug}
              onChange={(e) => setSendSlug(e.target.value)}
              placeholder={isAr ? 'اسم القناة في Kick (مثال: drb7h)' : 'Kick channel slug (e.g. drb7h)'}
              className="min-h-[42px] px-3 rounded-xl rf-surface-soft text-xs focus:outline-none"
              dir="ltr"
            />
          ) : (
            <input
              type="text"
              value={sendTitle}
              onChange={(e) => setSendTitle(e.target.value)}
              placeholder={isAr ? 'عنوان الإشعار' : 'Notification title'}
              className="min-h-[42px] px-3 rounded-xl rf-surface-soft text-xs focus:outline-none"
            />
          )}
        </div>

        {sendAudience === 'channel_subscribers' && (
          <input
            type="text"
            value={sendTitle}
            onChange={(e) => setSendTitle(e.target.value)}
            placeholder={isAr ? 'عنوان الإشعار' : 'Notification title'}
            className="w-full min-h-[42px] px-3 rounded-xl rf-surface-soft text-xs focus:outline-none"
          />
        )}

        <textarea
          value={sendBody}
          onChange={(e) => setSendBody(e.target.value)}
          rows={2}
          placeholder={isAr ? 'نص الإشعار الذي سيظهر على هواتف المستخدمين...' : 'Notification message...'}
          className="w-full p-3 rounded-xl rf-surface-soft text-xs focus:outline-none resize-none"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending || !sendTitle.trim() || !sendBody.trim()}
            className="min-h-[42px] px-5 rounded-xl rf-btn-primary text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-55 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : isAr ? 'إرسال الآن' : 'Send Now'}</span>
          </button>
        </div>
      </form>

      {/* Delivery Log */}
      <div className="rounded-3xl rf-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="text-sm font-extrabold text-[#170A2E] dark:text-white">
            {isAr ? `سجل التسليم الفعلي (${logs.length})` : `Live Delivery Log (${logs.length})`}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl rf-surface-soft px-2.5">
              <Search className="w-3.5 h-3.5 text-[#7A00FF]" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder={isAr ? 'بحث...' : 'Search...'}
                className="w-32 min-h-[36px] bg-transparent text-xs focus:outline-none"
              />
            </div>
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value)}
              className="min-h-[36px] px-2.5 rounded-xl rf-surface-soft text-xs font-semibold focus:outline-none"
            >
              <option value="all">{isAr ? 'كل الأنواع' : 'All types'}</option>
              {TYPE_META.map((t) => (
                <option key={t.key} value={t.key}>
                  {isAr ? t.labelAr : t.labelEn}
                </option>
              ))}
            </select>
            <select
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value)}
              className="min-h-[36px] px-2.5 rounded-xl rf-surface-soft text-xs font-semibold focus:outline-none"
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All status'}</option>
              <option value="sent">{isAr ? 'تم الإرسال' : 'Sent'}</option>
              <option value="partial">{isAr ? 'جزئي' : 'Partial'}</option>
              <option value="failed">{isAr ? 'فشل' : 'Failed'}</option>
              <option value="deduplicated">{isAr ? 'مُنع التكرار' : 'Deduplicated'}</option>
              <option value="no_recipients">{isAr ? 'بدون أجهزة' : 'No devices'}</option>
            </select>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#4C3674] dark:text-purple-200/65">
            {isAr ? 'لا توجد سجلات تسليم مطابقة بعد.' : 'No matching delivery logs yet.'}
          </div>
        ) : (
          <div className="divide-y divide-purple-300/15 rounded-2xl border border-purple-300/20 overflow-hidden">
            {logs.map((entry) => {
              const st = statusMeta(entry.status);
              return (
                <div
                  key={entry.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white/35 dark:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-extrabold ${st.cls}`}>{st.label}</span>
                      <span className="text-xs font-bold text-[#170A2E] dark:text-white truncate">
                        {entry.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4C3674] dark:text-purple-200/75 truncate">
                      {entry.body}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#5B4485] dark:text-purple-200/60 tabular-nums">
                      <span>{entry.type}</span>
                      <span>
                        {isAr ? 'وصل:' : 'sent:'} {entry.sent}
                      </span>
                      <span>
                        {isAr ? 'فشل:' : 'failed:'} {entry.failed}
                      </span>
                      <span>
                        {isAr ? 'داخل التطبيق:' : 'in-app:'} {entry.inAppCreated}
                      </span>
                      <span>{new Date(entry.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')}</span>
                    </div>
                    {entry.errorSummary && (
                      <div className="text-[10px] text-rose-500 flex items-center gap-1 mt-0.5">
                        <XCircle className="w-3 h-3 shrink-0" />
                        <span className="truncate">{entry.errorSummary}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyLogId === entry.id}
                      onClick={() => void handleResendLog(entry.id)}
                      className="min-h-[34px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title={isAr ? 'إعادة الإرسال' : 'Resend'}
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إعادة' : 'Resend'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyLogId === entry.id}
                      onClick={() => void handleDeleteLog(entry.id)}
                      className="min-h-[34px] w-[34px] rounded-lg rf-surface-soft hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center cursor-pointer disabled:opacity-50"
                      aria-label={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
