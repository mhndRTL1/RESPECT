import React from 'react';
import { RESPECT_ROSTER } from '../../data/respectRoster';
import { KickProbeResult } from '../../lib/kickApi';
import { StatsSnapshot } from '../../types';
import { DatabaseIcon, DownloadIcon, RefreshIcon, ShieldIcon, TrashIcon, ZapIcon } from '../icons/CustomIcons';
import { ConfirmActionButton, HealthReport } from './adminShared';

export interface AutoBackupItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  fileCount: number;
}

export interface AutoBackupSummary {
  enabled: boolean;
  intervalHours: number;
  maxRetained: number;
  lastBackupAt: string | null;
  totalBackups: number;
  backups: AutoBackupItem[];
}

interface AdminOverviewTabProps {
  isAr: boolean;
  viewersLabel: string;
  clearCacheLabel: string;
  probeStreamLabel: string;
  usersCount: number;
  totalWatchHours: number;
  staffCount: number;
  bannedCount: number;
  totalLiveViewers: number;
  snapshots: StatsSnapshot[];
  health: HealthReport | null;
  healthError: string | null;
  checkingHealth: boolean;
  clearingCache: boolean;
  onCheckHealth: () => void;
  onClearServerCache: () => void;
  probeSlug: string;
  onChangeProbeSlug: (v: string) => void;
  probeResult: KickProbeResult | null;
  probeError: string | null;
  probing: boolean;
  onRunProbe: (e?: React.FormEvent) => void;
  onDeleteSnapshot: (snapId: string) => void;
  backupSummary?: AutoBackupSummary | null;
  backupLoading?: boolean;
  backupRunning?: boolean;
  backupRestoring?: string | null;
  backupError?: string | null;
  onRefreshBackups?: () => void;
  onRunBackupNow?: () => void;
  onDownloadBackup?: (filename: string) => void;
  onRestoreBackup?: (filename: string) => void;
}

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  isAr,
  viewersLabel,
  clearCacheLabel,
  probeStreamLabel,
  usersCount,
  totalWatchHours,
  staffCount,
  bannedCount,
  totalLiveViewers,
  snapshots,
  health,
  healthError,
  checkingHealth,
  clearingCache,
  onCheckHealth,
  onClearServerCache,
  probeSlug,
  onChangeProbeSlug,
  probeResult,
  probeError,
  probing,
  onRunProbe,
  onDeleteSnapshot,
  backupSummary,
  backupLoading,
  backupRunning,
  backupRestoring,
  backupError,
  onRefreshBackups,
  onRunBackupNow,
  onDownloadBackup,
  onRestoreBackup,
}) => (
  <div className="space-y-5">
    <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {[
        { label: isAr ? 'المستخدمون' : 'Users', val: usersCount.toLocaleString() },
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
              onClick={onClearServerCache}
              disabled={clearingCache}
              className="px-3 py-1.5 rounded-xl rf-surface-soft hover:bg-amber-500/20 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <TrashIcon className="w-3.5 h-3.5 text-amber-500" />
              <span>{clearingCache ? '...' : clearCacheLabel}</span>
            </button>
            <button
              type="button"
              onClick={onCheckHealth}
              disabled={checkingHealth}
              className="px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-500/15 whitespace-nowrap"
            >
              <RefreshIcon className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'فحص' : 'Check'}</span>
            </button>
          </div>
        </div>

        {healthError && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-400">
            {healthError}
          </div>
        )}

        {health ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
              <span>Cloudflare Worker Proxy</span>
              <span className={health.proxyUrl || health.workerConfigured ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                {health.proxyUrl || health.workerConfigured ? (isAr ? 'متصل ومفعل' : 'Active') : isAr ? 'سلسلة البروكسي' : 'Fallback Chain'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
              <span>{isAr ? 'قائمة ستريمرز ريسبكت' : 'Respect Community Roster'}</span>
              <span className="text-emerald-500 font-bold font-tabular">
                {(health.rosterSize ?? RESPECT_ROSTER.length).toLocaleString()} {isAr ? 'قناة' : 'channels'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-purple-200/70 dark:border-purple-300/15">
              <span>AI Mood Concierge</span>
              <span className={health.aiConfigured ? 'text-emerald-500 font-bold' : 'text-purple-400 font-semibold'}>
                {health.aiConfigured ? (isAr ? 'جاهز' : 'Ready') : isAr ? 'معطل' : 'Disabled'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 py-1">
              <span className="shrink-0">{isAr ? 'مسار البث المعتمد' : 'Proxy Route'}</span>
              <span className="font-tabular text-purple-800/80 dark:text-purple-200/80 truncate" dir="ltr">
                {Array.isArray(health.proxyChain) && health.proxyChain.length > 0
                  ? health.proxyChain.join(' -> ')
                  : health.proxyUrl || 'kick-proxy.mhnd-respect.workers.dev'}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs opacity-75">
            {checkingHealth
              ? isAr ? 'جاري الفحص...' : 'Checking health...'
              : isAr ? 'اضغط فحص لقراءة حالة الخادم.' : 'Click Check to read server status.'}
          </p>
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

        <form onSubmit={onRunProbe} className="flex items-center gap-2">
          <input
            type="text"
            value={probeSlug}
            onChange={(e) => onChangeProbeSlug(e.target.value)}
            placeholder="drb7h..."
            dir="ltr"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs focus:outline-none focus:border-purple-400"
          />
          <button
            type="submit"
            disabled={probing}
            className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {probing ? (isAr ? 'جاري الفحص...' : 'Probing...') : probeStreamLabel}
          </button>
        </form>

        {probeError && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-400">
            {probeError}
          </div>
        )}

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
                <div className="font-bold font-tabular">{snap.totalViewers.toLocaleString()} {viewersLabel}</div>
                <div className="opacity-75 truncate">
                  {snap.hourKey} · {snap.topChannelSlug}
                </div>
              </div>
              <ConfirmActionButton
                onConfirm={() => onDeleteSnapshot(snap.id)}
                confirmLabel={isAr ? 'تأكيد الحذف' : 'Confirm'}
                ariaLabel={isAr ? 'حذف اللقطة' : 'Delete snapshot'}
                className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-500 shrink-0"
              >
                <TrashIcon className="w-4 h-4" />
              </ConfirmActionButton>
            </div>
          ))}
        </div>
      )}
    </section>

    {/* النسخ الاحتياطي التلقائي */}
    <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
            <ShieldIcon className="w-4.5 h-4.5 text-emerald-500" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display-rf text-base font-bold truncate">
              {isAr ? 'النسخ الاحتياطي التلقائي' : 'Automatic Rotating Backups'}
            </h2>
            <p className="text-[11px] opacity-75">
              {isAr
                ? `يحفظ بيانات الإحصائيات والبنرات والتصويتات تلقائياً كل ${backupSummary?.intervalHours ?? 6} ساعات ويحتفظ بآخر ${backupSummary?.maxRetained ?? 14} نسخة (بدون مفاتيح سرية).`
                : `Automatically backs up analytics, banners, and polls every ${backupSummary?.intervalHours ?? 6}h, keeping the latest ${backupSummary?.maxRetained ?? 14} snapshots (no secret keys).`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onRefreshBackups && (
            <button
              type="button"
              disabled={backupLoading}
              onClick={onRefreshBackups}
              className="min-h-[36px] px-3 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-500/15 disabled:opacity-60"
            >
              <RefreshIcon className={`w-3.5 h-3.5 ${backupLoading ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          )}
          {onRunBackupNow && (
            <button
              type="button"
              disabled={backupRunning}
              onClick={onRunBackupNow}
              className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <DatabaseIcon className="w-3.5 h-3.5" />
              <span>
                {backupRunning
                  ? isAr
                    ? 'جاري النسخ...'
                    : 'Backing up...'
                  : isAr
                    ? 'إنشاء نسخة الآن'
                    : 'Backup Now'}
              </span>
            </button>
          )}
        </div>
      </div>

      {backupError && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-400">
          {backupError}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="opacity-70">{isAr ? 'الحالة' : 'Status'}</div>
          <div className="font-bold text-emerald-500 mt-0.5">
            {backupSummary?.enabled !== false ? (isAr ? 'مفعّل تلقائياً' : 'Active') : isAr ? 'متوقف' : 'Paused'}
          </div>
        </div>
        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="opacity-70">{isAr ? 'النسخ المحفوظة' : 'Saved Snapshots'}</div>
          <div className="font-bold font-tabular mt-0.5">
            {(backupSummary?.totalBackups ?? 0).toLocaleString()} / {backupSummary?.maxRetained ?? 14}
          </div>
        </div>
        <div className="p-3 rounded-2xl rf-surface-soft col-span-2 sm:col-span-1">
          <div className="opacity-70">{isAr ? 'آخر نسخة' : 'Last Backup'}</div>
          <div className="font-bold truncate mt-0.5" dir="ltr">
            {backupSummary?.lastBackupAt
              ? new Date(backupSummary.lastBackupAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')
              : isAr
                ? 'لا توجد بعد'
                : 'None yet'}
          </div>
        </div>
      </div>

      {backupSummary && backupSummary.backups.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {backupSummary.backups.slice(0, 6).map((bk) => (
            <div
              key={bk.filename}
              className="p-3 rounded-2xl rf-surface-soft flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold font-tabular truncate" dir="ltr">
                  {bk.filename}
                </div>
                <div className="opacity-70 text-[11px] flex flex-wrap items-center gap-2">
                  <span>{new Date(bk.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')}</span>
                  <span>·</span>
                  <span>{(bk.sizeBytes / 1024).toFixed(1)} KB</span>
                  <span>·</span>
                  <span>
                    {bk.fileCount} {isAr ? 'ملفات' : 'files'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onDownloadBackup && (
                  <button
                    type="button"
                    onClick={() => onDownloadBackup(bk.filename)}
                    className="min-h-[32px] px-2.5 rounded-xl bg-white/10 hover:bg-purple-500/20 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <DownloadIcon className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تحميل' : 'Download'}</span>
                  </button>
                )}
                {onRestoreBackup && (
                  <ConfirmActionButton
                    onConfirm={() => onRestoreBackup(bk.filename)}
                    confirmLabel={isAr ? 'تأكيد الاستعادة' : 'Confirm Restore'}
                    ariaLabel={isAr ? 'استعادة هذه النسخة' : 'Restore this backup'}
                    className="min-h-[32px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 text-[11px] font-bold disabled:opacity-60"
                  >
                    {backupRestoring === bk.filename
                      ? '...'
                      : isAr
                        ? 'استعادة'
                        : 'Restore'}
                  </ConfirmActionButton>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  </div>
);
