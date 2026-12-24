import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Loader2,
  Megaphone,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { KickStreamItem, Language, SiteConfig } from '../../types';

interface SecurityAlert {
  id: string;
  ts: string;
  endpoint: string;
  method: string;
  status: number;
  reason: string;
  ip: string;
}

interface HealthCheckResult {
  ok: boolean;
  checkedAt: string;
  checks?: Array<{ name: string; ok: boolean; latencyMs?: number; detail?: string }>;
}

interface FeedbackDoc {
  id: string;
  title: string;
  description: string;
  category: string;
  authorName: string;
  status: string;
  images: string[];
  cleanBody: string;
}

interface ReportGroup {
  reason: string;
  count: number;
  ids: string[];
  sampleTarget: string;
}

interface AdminSecuritySuiteProps {
  isAr: boolean;
  lang: Language;
  streams: KickStreamItem[];
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  onSaveConfig: (summary: string) => void;
}

function parseFeedbackImages(raw: string): { cleanBody: string; images: string[] } {
  const marker = '\n\n[IMAGES]: ';
  const idx = raw.indexOf(marker);
  if (idx === -1) return { cleanBody: raw, images: [] };
  const body = raw.slice(0, idx).trim();
  const urls = raw
    .slice(idx + marker.length)
    .split(',')
    .map((u) => u.trim())
    .filter((u) => u.startsWith('/api/media/') || u.startsWith('https://'));
  return { cleanBody: body, images: urls };
}

export const AdminSecuritySuite: React.FC<AdminSecuritySuiteProps> = ({
  isAr,
  streams,
  cfgForm,
  setCfgForm,
  onSaveConfig,
}) => {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackDoc[]>([]);
  const [reportGroups, setReportGroups] = useState<ReportGroup[]>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [bannerText, setBannerText] = useState('');
  const [bannerUntil, setBannerUntil] = useState('');
  const [bannerSaved, setBannerSaved] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [pollStats, setPollStats] = useState<{
    questionAr: string;
    optionsAr: string[];
    counts: number[];
    totalVotes: number;
  } | null>(null);
  const [pollResetBusy, setPollResetBusy] = useState(false);

  const liveViewers = streams.reduce((acc, s) => acc + (s.isLive ? s.viewersCount : 0), 0);

  const fetchAlerts = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setAlertsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/security-alerts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { alerts?: SecurityAlert[] };
        if (Array.isArray(json.alerts)) setAlerts(json.alerts);
      }
    } catch {
      // ignore
    } finally {
      setAlertsLoading(false);
    }
  };

  const clearAlerts = async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/security-alerts/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setAlerts([]);
    } catch {
      // ignore
    }
  };

  const runFullHealth = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setHealthLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/full-health-check', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({ ok: false }))) as HealthCheckResult;
      setHealthResult(json);
    } catch {
      setHealthResult({ ok: false, checkedAt: new Date().toISOString(), checks: [] });
    } finally {
      setHealthLoading(false);
    }
  };

  const loadInboxAndReports = async () => {
    try {
      const fbSnap = await getDocs(
        query(collection(db, 'featureRequests'), orderBy('createdAt', 'desc'), limit(25))
      );
      setFeedbackItems(
        fbSnap.docs.map((d) => {
          const x = d.data();
          const { cleanBody, images } = parseFeedbackImages(String(x.description || ''));
          return {
            id: d.id,
            title: String(x.title || ''),
            description: String(x.description || ''),
            category: String(x.category || 'feature'),
            authorName: String(x.authorName || 'عضو'),
            status: String(x.status || 'قيد المراجعة'),
            images,
            cleanBody,
          };
        })
      );
    } catch {
      // ignore if restricted
    }

    try {
      const rpSnap = await getDocs(
        query(collection(db, 'smartReports'), limit(50))
      );
      const map = new Map<string, ReportGroup>();
      rpSnap.docs.forEach((d) => {
        const x = d.data();
        if (x.status === 'resolved' || x.status === 'dismissed') return;
        const reason = String(x.reason || 'أخرى').slice(0, 60);
        const existing = map.get(reason) || {
          reason,
          count: 0,
          ids: [],
          sampleTarget: String(x.targetId || ''),
        };
        existing.count += 1;
        existing.ids.push(d.id);
        map.set(reason, existing);
      });
      setReportGroups(Array.from(map.values()).sort((a, b) => b.count - a.count));
    } catch {
      // ignore
    }
  };

  const loadBannerAndPoll = async () => {
    try {
      const [bRes, pRes] = await Promise.all([
        fetch('/api/site/scheduled-banner'),
        fetch('/api/community/quick-poll'),
      ]);
      if (bRes.ok) {
        const bJson = (await bRes.json()) as { banner?: { text?: string; until?: string } };
        if (bJson.banner) {
          setBannerText(bJson.banner.text || '');
          setBannerUntil(bJson.banner.until || '');
        }
      }
      if (pRes.ok) {
        const pJson = (await pRes.json()) as {
          poll?: { questionAr: string; optionsAr: string[]; counts: number[]; totalVotes: number };
        };
        if (pJson.poll) setPollStats(pJson.poll);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void fetchAlerts();
    void loadInboxAndReports();
    void loadBannerAndPoll();
  }, []);

  const updateFeedbackStatus = async (id: string, status: string) => {
    try {
      await updateDoc(doc(db, 'featureRequests', id), {
        status,
        adminNote: '',
        updatedAt: serverTimestamp(),
      });
      setFeedbackItems((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
    } catch {
      // ignore
    }
  };

  const saveScheduledBanner = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBannerBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/scheduled-banner', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: bannerText.trim(), until: bannerUntil }),
      });
      if (res.ok) {
        setBannerSaved(true);
        window.setTimeout(() => setBannerSaved(false), 2000);
        window.dispatchEvent(new Event('rf-banner-updated'));
      }
    } catch {
      // ignore
    } finally {
      setBannerBusy(false);
    }
  };

  const resetQuickPoll = async () => {
    const user = auth.currentUser;
    if (!user || pollResetBusy) return;
    setPollResetBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/quick-poll/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          poll?: { questionAr: string; optionsAr: string[]; counts: number[]; totalVotes: number };
        };
        if (json.poll) setPollStats(json.poll);
      }
    } catch {
      // ignore
    } finally {
      setPollResetBusy(false);
    }
  };

  const openReportsCount = reportGroups.reduce((a, g) => a + g.count, 0);
  const openFeedbackCount = feedbackItems.filter((f) => f.status === 'open').length;

  const killSwitches: Array<{ key: keyof SiteConfig; label: string }> = [
    { key: 'enableChat', label: isAr ? 'الدردشة' : 'Chat' },
    { key: 'enableReplays', label: isAr ? 'الإعادات' : 'Replays' },
    { key: 'enablePolls', label: isAr ? 'التصويتات' : 'Polls' },
    { key: 'enableMultiView', label: isAr ? 'المشاهدة المتعددة' : 'Multi-View' },
    { key: 'enableDvrSeek', label: isAr ? 'ترجيع DVR' : 'DVR Seek' },
    { key: 'enableStats', label: isAr ? 'الإحصائيات' : 'Stats' },
  ];

  return (
    <div className="space-y-4">
      {/* #55 Daily Executive Summary */}
      <div className="rounded-3xl rf-surface p-4 sm:p-5 space-y-3 border border-[#8C00FF]/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#2EE6A6]" />
            <h3 className="text-sm sm:text-base font-extrabold">
              {isAr ? 'الملخص التنفيذي اليومي والأمان' : 'Daily Executive Summary & Security'}
            </h3>
          </div>
          <button
            type="button"
            onClick={runFullHealth}
            disabled={healthLoading}
            className="min-h-[36px] px-3.5 rounded-xl rf-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {healthLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            <span>{isAr ? 'فحص شامل بضغطة واحدة' : 'Run Full Health Check'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-2xl bg-black/25 border border-white/10 p-3">
            <div className="text-[11px] opacity-70">{isAr ? 'المشاهدون الآن' : 'Live Viewers'}</div>
            <div className="font-tabular text-xl font-black text-[#2EE6A6]">{liveViewers.toLocaleString()}</div>
          </div>
          <div className="rounded-2xl bg-black/25 border border-white/10 p-3">
            <div className="text-[11px] opacity-70">{isAr ? 'بلاغات معلقة' : 'Pending Reports'}</div>
            <div className="font-tabular text-xl font-black text-amber-300">{openReportsCount}</div>
          </div>
          <div className="rounded-2xl bg-black/25 border border-white/10 p-3">
            <div className="text-[11px] opacity-70">{isAr ? 'اقتراحات وشكاوى' : 'Feedback Inbox'}</div>
            <div className="font-tabular text-xl font-black text-[#C9A8FF]">{openFeedbackCount}</div>
          </div>
          <div className="rounded-2xl bg-black/25 border border-white/10 p-3">
            <div className="text-[11px] opacity-70">{isAr ? 'محاولات دخول مرفوضة' : 'Blocked Auth'}</div>
            <div className={`font-tabular text-xl font-black ${alerts.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {alerts.length}
            </div>
          </div>
        </div>

        {/* #63 Full Health Check Result */}
        {healthResult && (
          <div className="rounded-2xl bg-black/30 border border-white/10 p-3 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              {healthResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#2EE6A6]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-300" />
              )}
              <span>{healthResult.ok ? (isAr ? 'جميع الأنظمة تعمل بكفاءة' : 'All systems healthy') : (isAr ? 'توجد ملاحظات في بعض الخدمات' : 'Some checks need attention')}</span>
            </div>
            {Array.isArray(healthResult.checks) && healthResult.checks.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                {healthResult.checks.map((c) => (
                  <div
                    key={c.name}
                    className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                      c.ok ? 'border-emerald-400/25 bg-emerald-500/10' : 'border-rose-400/30 bg-rose-500/10'
                    }`}
                  >
                    <span className="font-semibold truncate">{c.name}</span>
                    <span className="font-tabular opacity-85 shrink-0">
                      {c.ok ? (c.latencyMs ? `${c.latencyMs}ms` : 'OK') : 'ERR'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* #60 Unauthorized Access Alerts + #57 Tiered Roles Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl rf-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              <span>{isAr ? 'تنبيهات المحاولات غير المصرح بها' : 'Unauthorized Access Alerts'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={fetchAlerts}
                className="min-h-[30px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${alertsLoading ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'تحديث' : 'Refresh'}</span>
              </button>
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={clearAlerts}
                  className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isAr ? 'مسح' : 'Clear'}</span>
                </button>
              )}
            </div>
          </div>
          {alerts.length === 0 ? (
            <p className="text-xs opacity-65 py-4 text-center">
              {isAr ? 'لا توجد محاولات دخول غير مصرح بها مسجلة.' : 'No unauthorized access alerts recorded.'}
            </p>
          ) : (
            <div className="max-h-52 overflow-y-auto space-y-1.5 text-[11px]">
              {alerts.slice(0, 15).map((a) => (
                <div key={a.id} className="rounded-xl bg-rose-950/25 border border-rose-500/25 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-rose-200 truncate" dir="ltr">
                      {a.status} {a.method} {a.endpoint}
                    </div>
                    <div className="opacity-70 truncate">{a.reason} · {a.ip}</div>
                  </div>
                  <span className="font-tabular text-[10px] opacity-60 shrink-0">
                    {new Date(a.ts).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* #57 Tiered Roles & #66 Feature Kill-Switches */}
        <div className="rounded-3xl rf-surface p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
            <Power className="w-4 h-4 text-[#C9A8FF]" />
            <span>{isAr ? 'مفاتيح إيقاف/تشغيل الميزات الفردية' : 'Feature Kill-Switches'}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {killSwitches.map((sw) => {
              const enabled = cfgForm[sw.key] !== false;
              return (
                <button
                  key={String(sw.key)}
                  type="button"
                  onClick={() =>
                    setCfgForm((prev) => ({
                      ...prev,
                      [sw.key]: !enabled,
                    }))
                  }
                  className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                    enabled
                      ? 'bg-[#2EE6A6]/15 border-[#2EE6A6]/40 text-[#9BF8D4]'
                      : 'bg-rose-500/12 border-rose-400/35 text-rose-300'
                  }`}
                >
                  <span className="truncate">{sw.label}</span>
                  <span>{enabled ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onSaveConfig(isAr ? 'تحديث مفاتيح الميزات' : 'Update feature switches')}
            className="w-full min-h-[36px] rounded-xl rf-btn-primary text-xs font-bold cursor-pointer"
          >
            {isAr ? 'حفظ تغييرات الميزات' : 'Save Feature Changes'}
          </button>

          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="text-[11px] font-bold text-[#C9A8FF]">
              {isAr ? 'مستويات الصلاحيات المعتمدة:' : 'Tiered Roles:'}
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {[
                { label: isAr ? 'مالك' : 'Owner', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/30' },
                { label: isAr ? 'سوبر مود' : 'Super Mod', cls: 'bg-purple-500/20 text-purple-200 border-purple-400/30' },
                { label: isAr ? 'مشرف مجتمع' : 'Community Mod', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30' },
                { label: isAr ? 'محرر' : 'Editor', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30' },
              ].map((r) => (
                <span key={r.label} className={`px-2 py-0.5 rounded-full border font-semibold ${r.cls}`}>
                  {r.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* #64 Scheduled Announcement Banner + #65 Grouped Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl rf-surface p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
            <Megaphone className="w-4 h-4 text-amber-300" />
            <span>{isAr ? 'شريط إعلان/أخبار مجدول (#94 / #64)' : 'Scheduled Ticker Banner'}</span>
          </div>
          <input
            type="text"
            maxLength={140}
            value={bannerText}
            onChange={(e) => setBannerText(e.target.value)}
            placeholder={isAr ? 'مثال: بث البطولة يبدأ الساعة 9 مساءً بتوقيت السعودية' : 'Banner announcement text...'}
            className="w-full min-h-[38px] rounded-xl bg-black/35 border border-white/15 px-3 text-xs text-white"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={bannerUntil}
              onChange={(e) => setBannerUntil(e.target.value)}
              className="flex-1 min-h-[36px] rounded-xl bg-black/35 border border-white/15 px-3 text-xs text-white"
            />
            <button
              type="button"
              disabled={bannerBusy}
              onClick={saveScheduledBanner}
              className="min-h-[36px] px-4 rounded-xl rf-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {bannerSaved
                ? isAr ? 'تم النشر للجميع ✓' : 'Live for all ✓'
                : bannerBusy
                  ? isAr ? 'جاري النشر...' : 'Saving...'
                  : isAr ? 'نشر للجميع' : 'Publish Banner'}
            </button>
          </div>
          {pollStats && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="text-[#C9A8FF] truncate">
                  {isAr ? 'نتائج الاستطلاع العام' : 'Global Quick Poll'} ({pollStats.totalVotes})
                </span>
                <button
                  type="button"
                  disabled={pollResetBusy}
                  onClick={resetQuickPoll}
                  className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] cursor-pointer disabled:opacity-50"
                >
                  {isAr ? 'تصفير' : 'Reset'}
                </button>
              </div>
              <div className="space-y-1">
                {pollStats.optionsAr.map((opt, idx) => {
                  const c = pollStats.counts[idx] || 0;
                  const pct = pollStats.totalVotes > 0 ? Math.round((c / pollStats.totalVotes) * 100) : 0;
                  return (
                    <div key={opt} className="space-y-0.5 text-[10px]">
                      <div className="flex items-center justify-between">
                        <span className="truncate opacity-85">{opt}</span>
                        <span className="font-tabular opacity-90">{c} ({pct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-[#2EE6A6]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-3xl rf-surface p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs sm:text-sm font-extrabold">
            <span>{isAr ? 'البلاغات المجمّعة حسب السبب' : 'Grouped Reports Queue'}</span>
            <span className="font-tabular text-[11px] text-amber-300">{openReportsCount}</span>
          </div>
          {reportGroups.length === 0 ? (
            <p className="text-xs opacity-65 py-4 text-center">
              {isAr ? 'لا توجد بلاغات معلقة حالياً.' : 'No open reports right now.'}
            </p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {reportGroups.slice(0, 6).map((g) => (
                <div key={g.reason} className="rounded-xl bg-black/25 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{g.reason}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-tabular text-[10px] font-bold">
                    {g.count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* #100 Feedback & Bug Reports Inbox with Image Thumbnails */}
      <div className="rounded-3xl rf-surface p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
            <Inbox className="w-4 h-4 text-[#C9A8FF]" />
            <span>{isAr ? 'صندوق اقتراحات وشكاوى الأعضاء (مع الصور)' : 'Member Feedback & Bug Inbox'}</span>
          </div>
          <button
            type="button"
            onClick={loadInboxAndReports}
            className="min-h-[30px] px-2.5 rounded-lg rf-surface-soft text-[11px] font-bold cursor-pointer"
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </button>
        </div>

        {feedbackItems.length === 0 ? (
          <p className="text-xs opacity-65 py-6 text-center">
            {isAr ? 'لا توجد اقتراحات أو بلاغات جديدة بعد.' : 'No feedback submissions yet.'}
          </p>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto rf-scroll-clean">
            {feedbackItems.map((item) => (
              <div key={item.id} className="rounded-2xl bg-black/25 border border-white/10 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="text-[10px] opacity-65">{item.authorName} · {item.category}</div>
                  </div>
                  <select
                    value={item.status}
                    onChange={(e) => updateFeedbackStatus(item.id, e.target.value)}
                    className="min-h-[30px] px-2 rounded-lg bg-[#161321] border border-white/15 text-[11px] text-white"
                  >
                    <option value="قيد المراجعة">{isAr ? 'قيد المراجعة' : 'Under Review'}</option>
                    <option value="مقبول">{isAr ? 'مقبول' : 'Accepted'}</option>
                    <option value="قيد التنفيذ">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
                    <option value="مكتمل">{isAr ? 'مكتمل' : 'Done'}</option>
                    <option value="غير مقبول / غير ممكن">{isAr ? 'مؤرشف / غير ممكن' : 'Declined'}</option>
                  </select>
                </div>
                <p className="text-xs opacity-85 whitespace-pre-wrap break-words">{item.cleanBody}</p>
                {item.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {item.images.map((url) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setLightboxUrl(url)}
                        className="w-16 h-16 rounded-xl overflow-hidden border border-white/20 hover:border-[#C9A8FF] cursor-pointer"
                      >
                        <img src={url} alt="مرفق" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox for feedback images */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 end-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="معاينة الصورة"
            className="max-w-full max-h-[85vh] rounded-2xl border border-white/15 object-contain"
          />
        </div>
      )}
    </div>
  );
};
