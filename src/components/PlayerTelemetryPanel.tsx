import React from 'react';
import { Language, StreamTelemetrySnapshot } from '../types';
import { CloseIcon, RefreshIcon, SignalIcon, ZapIcon } from './icons/CustomIcons';

interface PlayerTelemetryPanelProps {
  telemetry: StreamTelemetrySnapshot;
  lang: Language;
  useProxy: boolean;
  onChangeNetworkProfile: (profile: 'auto' | 'survivor' | 'weak-saver' | 'low-latency') => void;
  onReconnect: () => void;
  onToggleProxyRoute: () => void;
  onClose?: () => void;
}

function formatDataSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${Math.round(bytes || 0)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function buildSparklinePoints(values: number[], width: number, height: number, minFixed = 0): string {
  if (!values.length) return `0,${height} ${width},${height}`;
  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
  const maxVal = Math.max(...clean, minFixed + 1);
  const step = clean.length > 1 ? width / (clean.length - 1) : width;
  return clean
    .map((val, idx) => {
      const x = Number((idx * step).toFixed(1));
      const ratio = Math.min(1, Math.max(0, (val - minFixed) / (maxVal - minFixed)));
      const y = Number((height - ratio * (height - 6) - 3).toFixed(1));
      return `${x},${y}`;
    })
    .join(' ');
}

export const PlayerTelemetryPanel: React.FC<PlayerTelemetryPanelProps> = ({
  telemetry,
  lang,
  useProxy,
  onChangeNetworkProfile,
  onReconnect,
  onToggleProxyRoute,
  onClose,
}) => {
  const isAr = lang === 'ar';

  const stabilityTone =
    telemetry.stabilityScore >= 80
      ? 'text-emerald-400 bg-emerald-500/15 border-emerald-400/35'
      : telemetry.stabilityScore >= 50
        ? 'text-amber-400 bg-amber-500/15 border-amber-400/35'
        : 'text-rose-400 bg-rose-500/15 border-rose-400/35';

  const dropTone =
    telemetry.dropRatePct <= 1
      ? 'text-emerald-400'
      : telemetry.dropRatePct <= 4
        ? 'text-amber-400'
        : 'text-rose-400';

  const bwPoints = buildSparklinePoints(telemetry.bandwidthHistory, 160, 42, 0);
  const bufPoints = buildSparklinePoints(telemetry.bufferHistory, 160, 42, 0);

  const profiles: Array<{
    id: 'auto' | 'survivor' | 'weak-saver' | 'low-latency';
    label: string;
    desc: string;
  }> = [
    {
      id: 'auto',
      label: isAr ? 'تلقائي متوازن' : 'Smart Auto',
      desc: isAr ? 'تكيف تنبؤي ذكي مع سرعة الشبكة' : 'Predictive buffer-runway ABR',
    },
    {
      id: 'survivor',
      label: isAr ? 'وضع الصمود الفائق' : 'Ultra Survivor',
      desc: isAr ? 'أقصى مخزن مؤقت وتسريع تبديل المسار للشبكات المتقطعة' : 'Max runway & aggressive failover',
    },
    {
      id: 'weak-saver',
      label: isAr ? 'توفير البيانات' : 'Weak-Net Saver',
      desc: isAr ? 'بداية بأقل دقة واستهلاك منخفض للإنترنت' : 'Low-bitrate start & low data use',
    },
    {
      id: 'low-latency',
      label: isAr ? 'أقل تأخير مباشر' : 'Low Latency',
      desc: isAr ? 'أقرب ما يكون للحافة المباشرة' : 'Closest sync to live edge',
    },
  ];

  const linkClassMeta: Record<string, { label: string; cls: string }> = {
    excellent: {
      label: isAr ? 'ممتاز' : 'Excellent',
      cls: 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/12 border-emerald-500/30',
    },
    good: {
      label: isAr ? 'جيد' : 'Good',
      cls: 'text-sky-600 dark:text-sky-300 bg-sky-500/12 border-sky-500/30',
    },
    jittery: {
      label: isAr ? 'متذبذب' : 'Jittery',
      cls: 'text-amber-600 dark:text-amber-300 bg-amber-500/12 border-amber-500/30',
    },
    weak: {
      label: isAr ? 'ضعيف' : 'Weak',
      cls: 'text-orange-600 dark:text-orange-300 bg-orange-500/12 border-orange-500/30',
    },
    critical: {
      label: isAr ? 'حرج' : 'Critical',
      cls: 'text-rose-600 dark:text-rose-300 bg-rose-500/12 border-rose-500/30',
    },
    offline: {
      label: isAr ? 'منقطع' : 'Offline',
      cls: 'text-rose-600 dark:text-rose-300 bg-rose-500/18 border-rose-500/40',
    },
  };
  const linkInfo = linkClassMeta[telemetry.linkClass || 'good'] || linkClassMeta.good;

  const routeLabel =
    telemetry.routeMode === 'proxy'
      ? isAr
        ? 'بروكسي آمن (HLS Proxy)'
        : 'Safe Proxy Route'
      : telemetry.routeMode === 'native'
        ? isAr
          ? 'HLS أصلي (Safari)'
          : 'Native HLS'
        : telemetry.routeMode === 'mp4'
          ? 'Direct MP4'
          : isAr
            ? 'اتصال مباشر CDN'
            : 'Direct CDN';

  return (
    <div className="rf-surface rf-glass p-4 sm:p-5 space-y-4 border border-purple-400/25 rf-enter">
      {/* رأس وحدة القياس */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-purple-200/40 dark:border-purple-300/15">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-purple-600/20 text-purple-400 flex items-center justify-center shrink-0">
            <SignalIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display-rf text-sm sm:text-base font-extrabold truncate">
              {isAr ? 'مركز الفحص الفوري للشبكة والأداء' : 'Live Network & Stream Telemetry'}
            </h3>
            <p className="text-[11px] opacity-70 truncate">
              {isAr
                ? 'قراءات لحظية حقيقية من محرك HLS ومتصفحك كل ثانية'
                : 'Real-time HLS engine, frame pipeline, and network measurements'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 ${linkInfo.cls}`}
          >
            <span>{isAr ? 'حالة الخط:' : 'Link:'}</span>
            <span>{linkInfo.label}</span>
          </div>
          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold font-tabular flex items-center gap-1.5 ${stabilityTone}`}
          >
            <span>{isAr ? 'ثبات الشبكة' : 'Stability'}</span>
            <span>{telemetry.stabilityScore}%</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق لوحة الفحص' : 'Close telemetry'}
              className="min-w-[34px] min-h-[34px] rounded-xl rf-surface-soft hover:border-purple-400/50 flex items-center justify-center"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* اختيار وضع الشبكة */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold opacity-80">
          {isAr ? 'وضع التكيّف مع سرعة الإنترنت' : 'Network Adaptation Profile'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {profiles.map((p) => {
            const active = telemetry.networkProfile === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeNetworkProfile(p.id)}
                className={`p-2.5 rounded-2xl text-start transition-all border ${
                  active
                    ? 'rf-btn-primary border-transparent shadow-md'
                    : 'rf-surface-soft border-purple-400/15 hover:border-purple-400/45'
                }`}
              >
                <div className="text-xs font-extrabold flex items-center gap-1.5">
                  <ZapIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{p.label}</span>
                </div>
                <div className={`text-[10px] mt-0.5 ${active ? 'text-white/85' : 'opacity-70'}`}>
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* الرسوم البيانية الحية (سرعة التحميل + صحة المخزن المؤقت) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl rf-surface-soft space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold opacity-80">
              {isAr ? 'سرعة التحميل الفعلية' : 'Download Throughput'}
            </span>
            <span className="font-tabular font-extrabold text-purple-500 dark:text-purple-300" dir="ltr">
              {telemetry.downloadMbps !== null ? `${telemetry.downloadMbps} Mbps` : '—'}
            </span>
          </div>
          <svg viewBox="0 0 160 42" className="w-full h-11 overflow-visible" aria-hidden="true">
            <polyline
              fill="none"
              stroke="var(--rf-secondary, #8C00FF)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={bwPoints}
            />
          </svg>
        </div>

        <div className="p-3.5 rounded-2xl rf-surface-soft space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold opacity-80">
              {isAr ? 'صحة المخزن المؤقت (Buffer)' : 'Buffer Ahead'}
            </span>
            <span
              className={`font-tabular font-extrabold ${
                telemetry.bufferSeconds >= 6
                  ? 'text-emerald-400'
                  : telemetry.bufferSeconds >= 2.5
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
              dir="ltr"
            >
              {telemetry.bufferSeconds.toFixed(1)}s
            </span>
          </div>
          <svg viewBox="0 0 160 42" className="w-full h-11 overflow-visible" aria-hidden="true">
            <polyline
              fill="none"
              stroke="#34D399"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={bufPoints}
            />
          </svg>
        </div>
      </div>

      {/* مقاييس الأداء الدقيقة */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'الدقة والجودة' : 'Resolution'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5" dir="ltr">
            {telemetry.resolution || telemetry.activeQuality}
          </div>
          <div className="text-[10px] opacity-65 font-tabular mt-0.5" dir="ltr">
            {telemetry.activeQuality} · {telemetry.codecHint}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'معدل البت الفعلي' : 'Stream Bitrate'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5 text-amber-400" dir="ltr">
            {telemetry.bitrateKbps ? `${telemetry.bitrateKbps.toLocaleString()} kbps` : 'Auto ABR'}
          </div>
          <div className="text-[10px] opacity-65 mt-0.5">
            {telemetry.adaptationState === 'step-down'
              ? isAr
                ? 'خفض تلقائي لتجنب التقطيع'
                : 'Auto step-down active'
              : telemetry.adaptationState === 'locked'
                ? isAr
                  ? 'جودة مقفلة يدوياً'
                  : 'Manually locked'
                : isAr
                  ? 'تكيف مستقر'
                  : 'ABR stable'}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'الإطارات بالثانية (FPS)' : 'Frame Rate & Drops'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5" dir="ltr">
            {telemetry.fps !== null ? `${telemetry.fps} FPS` : '—'}
          </div>
          <div className={`text-[10px] font-tabular font-bold mt-0.5 ${dropTone}`} dir="ltr">
            {telemetry.droppedFrames} dropped ({telemetry.dropRatePct.toFixed(2)}%)
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'التأخير عن المباشر' : 'Live Edge Latency'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5" dir="ltr">
            {telemetry.latencySec !== null ? `${telemetry.latencySec.toFixed(1)}s` : 'VOD'}
          </div>
          <div className="text-[10px] opacity-65 font-tabular mt-0.5" dir="ltr">
            {isAr ? 'إعادة ربط' : 'Reconnects'}: {telemetry.reconnectCount}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'البيانات المستهلكة' : 'Session Data Used'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5 text-purple-500 dark:text-purple-300" dir="ltr">
            {formatDataSize(telemetry.dataConsumedBytes)}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'الشبكة وزمن الاستجابة' : 'Network & RTT'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5 uppercase" dir="ltr">
            {telemetry.networkType || 'online'}
            {telemetry.rttMs !== null ? ` · ${telemetry.rttMs}ms` : ''}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'مسار التوصيل' : 'Delivery Route'}</div>
          <div className="font-bold text-xs mt-1 truncate">{routeLabel}</div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'حالة الصوت' : 'Audio Pipeline'}</div>
          <div className="font-bold text-xs mt-1 truncate text-emerald-600 dark:text-emerald-400">
            {telemetry.audioState}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'أول بايت والتذبذب' : 'TTFB & Jitter'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5" dir="ltr">
            {telemetry.ttfbMs !== null && telemetry.ttfbMs !== undefined ? `${telemetry.ttfbMs}ms` : '—'}
          </div>
          <div className="text-[10px] opacity-65 font-tabular mt-0.5" dir="ltr">
            {isAr ? 'تذبذب' : 'Jitter'}: {telemetry.jitterMs ?? 0}ms
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'معدل تغيّر المخزن' : 'Buffer Drain (dB/dt)'}</div>
          <div
            className={`font-tabular font-extrabold text-sm mt-0.5 ${
              (telemetry.drainVelocity ?? 0) > 0.25
                ? 'text-rose-500 dark:text-rose-400'
                : (telemetry.drainVelocity ?? 0) < -0.1
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : ''
            }`}
            dir="ltr"
          >
            {(telemetry.drainVelocity ?? 0) > 0 ? '-' : '+'}
            {Math.abs(telemetry.drainVelocity ?? 0).toFixed(2)}s/s
          </div>
          <div className="text-[10px] opacity-65 mt-0.5">
            {(telemetry.drainVelocity ?? 0) > 0.25
              ? isAr
                ? 'استنزاف سريع'
                : 'Draining'
              : (telemetry.drainVelocity ?? 0) < -0.1
                ? isAr
                  ? 'شحن جيد'
                  : 'Filling'
                : isAr
                  ? 'متوازن'
                  : 'Steady'}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'معدل المزامنة الدقيقة' : 'Buffer-Guard Rate'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5 text-purple-600 dark:text-purple-300" dir="ltr">
            {(telemetry.microRate ?? 1).toFixed(2)}×
          </div>
          <div className="text-[10px] opacity-65 mt-0.5">
            {telemetry.lowEndGuard
              ? isAr
                ? 'حماية الأجهزة الضعيفة: نشطة'
                : 'Low-end guard: ON'
              : isAr
                ? 'وضع الأداء الكامل'
                : 'Full device mode'}
          </div>
        </div>

        <div className="p-3 rounded-2xl rf-surface-soft">
          <div className="text-[11px] opacity-70">{isAr ? 'إنقاذ المسار التلقائي' : 'Auto-Rescue Saves'}</div>
          <div className="font-tabular font-extrabold text-sm mt-0.5 text-emerald-600 dark:text-emerald-400" dir="ltr">
            {(telemetry.hedgedWins ?? 0) + (telemetry.failoverSaves ?? 0)}
          </div>
          <div className="text-[10px] opacity-65 font-tabular mt-0.5" dir="ltr">
            {isAr ? 'سباق' : 'Hedge'}: {telemetry.hedgedWins ?? 0} · {isAr ? 'تحويل' : 'Failover'}:{' '}
            {telemetry.failoverSaves ?? 0}
          </div>
        </div>
      </div>

      {/* أزرار إجراءات الشبكة السريعة */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onToggleProxyRoute}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold transition-colors"
        >
          {useProxy
            ? isAr
              ? 'العودة للاتصال المباشر (CDN)'
              : 'Switch to Direct CDN'
            : isAr
              ? 'تشغيل عبر بروكسي الحماية (HLS Proxy)'
              : 'Force Safe HLS Proxy'}
        </button>

        <button
          type="button"
          onClick={onReconnect}
          className="min-h-[38px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
        >
          <RefreshIcon className="w-3.5 h-3.5" />
          <span>{isAr ? 'إعادة ضبط وإنعاش التدفق' : 'Reset & Refresh Stream'}</span>
        </button>
      </div>
    </div>
  );
};
