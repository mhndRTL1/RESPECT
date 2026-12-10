import React from 'react';
import { RESPECT_ROSTER } from '../../data/respectRoster';
import { KickProbeResult } from '../../lib/kickApi';
import { StatsSnapshot } from '../../types';
import { DatabaseIcon, RefreshIcon, TrashIcon, ZapIcon } from '../icons/CustomIcons';
import { ConfirmActionButton, HealthReport } from './adminShared';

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
  </div>
);
