import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { ADMIN_EMAIL, auth, db, logFirestoreError, OperationType } from '../lib/firebase';
import { clearServerCache, fetchKickChannel, KickProbeResult, probeKickChannel, sanitizeSlug } from '../lib/kickApi';
import {
  AdminAuditLog,
  ChannelRequest,
  ChatMessage,
  DailyReportData,
  FeaturedStreamer,
  KickStreamItem,
  Language,
  LivePoll,
  RespectStreamerEntry,
  SiteConfig,
  StatsSnapshot,
  UserProfile,
  UserSettings,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  BellIcon,
  ChatIcon,
  CheckIcon,
  CloseIcon,
  CommandIcon,
  DownloadIcon,
  EyeIcon,
  FilmIcon,
  PaletteIcon,
  PlayIcon,
  RefreshIcon,
  SearchIcon,
  ShieldIcon,
  SlidersIcon,
  SparkIcon,
  StatsIcon,
  ZapIcon,
} from './icons/CustomIcons';
import {
  AdminTab,
  BroadcastRecord,
  ConfirmActionButton,
  HealthReport,
  normalizeSiteConfigForm,
  SITE_CONFIG_SECTIONS,
  SiteConfigSectionId,
  splitSiteConfigSections,
} from './admin/adminShared';
import { AdminOverviewTab, AutoBackupSummary } from './admin/AdminOverviewTab';
import { AdminBrandTab, AdminThemeTab } from './admin/AdminBrandThemeTabs';
import { AdminModulesTab, AdminPlayerTab } from './admin/AdminModulesPlayerTabs';
import { AdminCatalogTab } from './admin/AdminCatalogTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import { AdminCommunityTab } from './admin/AdminCommunityTab';
import { AdminMediaTab } from './admin/AdminMediaTab';
import { AdminScriptsTab } from './admin/AdminScriptsTab';
import { AdminSecuritySuite } from './admin/AdminSecuritySuite';
import { AdminNotificationsTab } from './admin/AdminNotificationsTab';

interface AdminPanelViewProps {
  user: User;
  userProfile: UserProfile | null;
  lang: Language;
  siteConfig: SiteConfig;
  featured: FeaturedStreamer[];
  streams: KickStreamItem[];
  snapshots: StatsSnapshot[];
  onCaptureSnapshot: () => Promise<void> | void;
  onWatchChannel: (ch: KickStreamItem) => void;
  onApplyDefaultsToSession?: (patch: Partial<UserSettings>) => void;
  onTestDailyReportTriggered?: (report: DailyReportData) => void;
  onToast: (title: string, body: string) => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  user,
  userProfile,
  lang,
  siteConfig,
  featured,
  streams,
  snapshots,
  onCaptureSnapshot,
  onWatchChannel,
  onApplyDefaultsToSession,
  onTestDailyReportTriggered,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const isFounder = user.email?.toLowerCase() === ADMIN_EMAIL;
  const actorName = (
    userProfile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Founder'
  ).slice(0, 80);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaveError, setConfigSaveError] = useState<string | null>(null);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);
  const loadedTabsRef = useRef<Set<AdminTab>>(new Set());

  const [cfgForm, setCfgForm] = useState<SiteConfig>(() => normalizeSiteConfigForm(siteConfig));
  const lastServerSerializedRef = useRef<string>(JSON.stringify(normalizeSiteConfigForm(siteConfig)));
  const cfgFormRef = useRef<SiteConfig>(cfgForm);
  cfgFormRef.current = cfgForm;
  const savedNoticeTimerRef = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [adminQuickSearch, setAdminQuickSearch] = useState('');
  const [newBlockedWord, setNewBlockedWord] = useState('');
  const [newHiddenCat, setNewHiddenCat] = useState('');
  const [newBlockedChannel, setNewBlockedChannel] = useState('');

  // Overview diagnostics
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [probeSlug, setProbeSlug] = useState(streams[0]?.slug || 'drb7h');
  const [probeResult, setProbeResult] = useState<KickProbeResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [capturingSnap, setCapturingSnap] = useState(false);

  // Automatic rotating backups
  const [backupSummary, setBackupSummary] = useState<AutoBackupSummary | null>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupRunning, setBackupRunning] = useState(false);
  const [backupRestoring, setBackupRestoring] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  // Users
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'admins' | 'banned'>('all');
  const [userSort, setUserSort] = useState<'recent' | 'watch'>('recent');
  const [directMsgTarget, setDirectMsgTarget] = useState<UserProfile | null>(null);
  const [directMsgTitle, setDirectMsgTitle] = useState('');
  const [directMsgBody, setDirectMsgBody] = useState('');

  // Featured & Roster
  const [featSlug, setFeatSlug] = useState('');
  const [featName, setFeatName] = useState('');
  const [featCategory, setFeatCategory] = useState('Just Chatting');
  const [adminRoster, setAdminRoster] = useState<RespectStreamerEntry[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [rosterSlug, setRosterSlug] = useState('');
  const [rosterName, setRosterName] = useState('');
  const [rosterCharName, setRosterCharName] = useState('');
  const [rosterCategory, setRosterCategory] = useState('GTA V');
  const [addingRoster, setAddingRoster] = useState(false);
  const [channelRequests, setChannelRequests] = useState<ChannelRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Broadcasts, Polls, Moderation, Audit
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastHistory, setBroadcastHistory] = useState<BroadcastRecord[]>([]);
  const [pollsList, setPollsList] = useState<LivePoll[]>([]);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollChannelSlug, setPollChannelSlug] = useState('all');
  const [pollOpts, setPollOpts] = useState<string[]>(['', '', '']);
  const [modSlug, setModSlug] = useState<string>(streams[0]?.slug || featured[0]?.slug || 'drb7h');
  const [modMessages, setModMessages] = useState<ChatMessage[]>([]);
  const [modPinText, setModPinText] = useState('');
  const [officialChatMsg, setOfficialChatMsg] = useState('');
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [dailyReportPreview, setDailyReportPreview] = useState<DailyReportData | null>(null);
  const [sendingTestReport, setSendingTestReport] = useState(false);

  const normalizedServerConfig = useMemo(() => normalizeSiteConfigForm(siteConfig), [siteConfig]);
  const serverSerialized = useMemo(() => JSON.stringify(normalizedServerConfig), [normalizedServerConfig]);
  const formSerialized = useMemo(() => JSON.stringify(normalizeSiteConfigForm(cfgForm)), [cfgForm]);
  const hasUnsavedChanges = formSerialized !== serverSerialized;

  useEffect(() => {
    const currentFormSerialized = JSON.stringify(normalizeSiteConfigForm(cfgFormRef.current));
    const hadLocalEdits = currentFormSerialized !== lastServerSerializedRef.current;
    lastServerSerializedRef.current = serverSerialized;
    if (!hadLocalEdits) {
      setCfgForm(normalizedServerConfig);
    }
  }, [normalizedServerConfig, serverSerialized]);

  useEffect(() => {
    if (!modSlug && streams[0]?.slug) {
      setModSlug(streams[0].slug);
    }
  }, [modSlug, streams]);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  const reportAdminWriteError = useCallback(
    (err: unknown, path: string) => {
      const errInfo = logFirestoreError(err, OperationType.WRITE, path);
      const raw = errInfo.error;
      const isPerm = raw.toLowerCase().includes('permission') || raw.includes('insufficient');
      const verifiedFounder =
        (auth.currentUser?.email?.toLowerCase() === ADMIN_EMAIL || isFounder) &&
        Boolean(auth.currentUser?.emailVerified ?? user.emailVerified);
      const hint = isPerm
        ? verifiedFounder
          ? isAr
            ? `تم رفض الحفظ من قواعد قاعدة البيانات رغم تسجيل الدخول بحساب المؤسس — حدّث الصفحة (Refresh) وحاول مجدداً (${raw.slice(0, 80)}).`
            : `Write rejected by Firestore rules despite verified founder session — refresh and retry (${raw.slice(0, 80)}).`
          : isAr
            ? 'تم رفض الصلاحية من قواعد قاعدة البيانات — تأكد من تسجيل الدخول بحساب المسؤول المؤكد عبر Google.'
            : 'Permission denied by Firestore security rules — ensure verified Google admin sign-in.'
        : raw.slice(0, 140);
      setConfigSaveError(`${path}: ${hint}`);
      onToast(isAr ? 'تعذر حفظ التغييرات' : 'Save Failed', hint);
    },
    [isAr, isFounder, onToast, user.emailVerified]
  );

  const logAdminAction = useCallback(
    async (action: string, target: string, details: string) => {
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'admin_audit_logs', logId), {
          id: logId,
          actorUid: user.uid,
          actorName,
          action: action.slice(0, 60),
          target: target.slice(0, 120),
          details: details.slice(0, 300),
          createdAt: serverTimestamp(),
        });
        setAuditLogs((prev) => [
          {
            id: logId,
            actorUid: user.uid,
            actorName,
            action,
            target,
            details,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 39),
        ]);
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `admin_audit_logs/${logId}`);
      }
    },
    [user.uid, actorName]
  );

  const parseJsonSafe = useCallback(async <T,>(res: Response): Promise<T | null> => {
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!text.trim()) return null;
    if (!contentType.includes('application/json') && !text.trim().startsWith('{') && !text.trim().startsWith('[')) {
      return null;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }, []);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const res = await fetch('/api/health');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await parseJsonSafe<HealthReport>(res);
      if (!data) {
        throw new Error(isAr ? 'استجابة غير متوقعة من الخادم' : 'Unexpected server response');
      }
      setHealth(data);
    } catch (err) {
      setHealthError(
        isAr
          ? `تعذر قراءة حالة الخادم: ${err instanceof Error ? err.message : String(err)}`
          : `Health check failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setCheckingHealth(false);
    }
  }, [isAr, parseJsonSafe]);

  const loadBackups = useCallback(async () => {
    setBackupLoading(true);
    setBackupError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/backups', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await parseJsonSafe<AutoBackupSummary & { ok?: boolean; error?: string }>(res);
      if (!res.ok || !data?.ok) {
        if (res.status === 404) {
          setBackupError(
            isAr
              ? 'النسخ الاحتياطي التلقائي متاح على خادم المنصة المستمر.'
              : 'Automatic backups require the persistent server.'
          );
          return;
        }
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setBackupSummary({
        enabled: data.enabled,
        intervalHours: data.intervalHours,
        maxRetained: data.maxRetained,
        lastBackupAt: data.lastBackupAt,
        totalBackups: data.totalBackups,
        backups: Array.isArray(data.backups) ? data.backups : [],
      });
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupLoading(false);
    }
  }, [isAr, parseJsonSafe]);

  const handleRunBackupNow = useCallback(async () => {
    setBackupRunning(true);
    setBackupError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error(isAr ? 'انتهت جلسة الدخول' : 'Missing session');
      const res = await fetch('/api/admin/backups/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseJsonSafe<AutoBackupSummary & { ok?: boolean; error?: string }>(res);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setBackupSummary({
        enabled: data.enabled,
        intervalHours: data.intervalHours,
        maxRetained: data.maxRetained,
        lastBackupAt: data.lastBackupAt,
        totalBackups: data.totalBackups,
        backups: Array.isArray(data.backups) ? data.backups : [],
      });
      onToast(
        isAr ? 'تم إنشاء نسخة احتياطية' : 'Backup Created',
        isAr ? 'تم حفظ لقطة جديدة من بيانات المنصة بأمان.' : 'A new platform data snapshot was saved safely.'
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupRunning(false);
    }
  }, [isAr, onToast, parseJsonSafe]);

  const handleDownloadBackup = useCallback(
    async (filename: string) => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error(isAr ? 'انتهت جلسة الدخول' : 'Missing session');
        const res = await fetch(`/api/admin/backups/download/${encodeURIComponent(filename)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        onToast(
          isAr ? 'تعذر تحميل النسخة' : 'Download Failed',
          err instanceof Error ? err.message : String(err)
        );
      }
    },
    [isAr, onToast]
  );

  const handleRestoreBackup = useCallback(
    async (filename: string) => {
      setBackupRestoring(filename);
      setBackupError(null);
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error(isAr ? 'انتهت جلسة الدخول' : 'Missing session');
        const res = await fetch('/api/admin/backups/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ filename }),
        });
        const data = await parseJsonSafe<
          AutoBackupSummary & { ok?: boolean; error?: string; restoredFiles?: string[] }
        >(res);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || `HTTP ${res.status}`);
        }
        setBackupSummary({
          enabled: data.enabled,
          intervalHours: data.intervalHours,
          maxRetained: data.maxRetained,
          lastBackupAt: data.lastBackupAt,
          totalBackups: data.totalBackups,
          backups: Array.isArray(data.backups) ? data.backups : [],
        });
        onToast(
          isAr ? 'تمت استعادة النسخة بنجاح' : 'Backup Restored',
          isAr
            ? `تمت استعادة ${data.restoredFiles?.length ?? 0} ملفات (مع حفظ نسخة أمان تلقائية قبل الاستعادة).`
            : `Restored ${data.restoredFiles?.length ?? 0} files (a safety snapshot was created first).`
        );
      } catch (err) {
        setBackupError(err instanceof Error ? err.message : String(err));
      } finally {
        setBackupRestoring(null);
      }
    },
    [isAr, onToast, parseJsonSafe]
  );

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(120));
      const snap = await getDocs(q);
      setUsersList(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            displayName: String(data.displayName || 'مستخدم'),
            username: String(data.username || d.id.slice(0, 8)),
            usernameWindowStart:
              data.usernameWindowStart && typeof data.usernameWindowStart.toDate === 'function'
                ? data.usernameWindowStart.toDate()
                : null,
            usernameChangesInWindow: Number(data.usernameChangesInWindow || 0),
            watchMinutes: Number(data.watchMinutes || 0),
            avatarPreset: data.avatarPreset || 'royal',
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
            role: (data.role as UserProfile['role']) || 'user',
            isBanned: Boolean(data.isBanned),
            createdAt:
              data.createdAt && typeof data.createdAt.toDate === 'function'
                ? data.createdAt.toDate()
                : null,
          };
        })
      );
    } catch (err) {
      const info = logFirestoreError(err, OperationType.LIST, 'users');
      onToast(isAr ? 'تعذر تحميل الأعضاء' : 'Failed loading users', info.error);
    } finally {
      setLoadingUsers(false);
    }
  }, [isAr, onToast]);

  const loadBroadcasts = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(20)));
      setBroadcastHistory(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            title: String(x.title || ''),
            body: String(x.body || ''),
            senderUid: String(x.senderUid || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, 'broadcasts');
    }
  }, []);

  const loadDailyReportPreview = useCallback(async () => {
    try {
      const res = await fetch('/api/stats/daily-report', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await parseJsonSafe<{ ok?: boolean; report?: DailyReportData }>(res);
      if (data?.ok && data.report) {
        setDailyReportPreview(data.report);
      }
    } catch {
      // ignore preview error
    }
  }, [parseJsonSafe]);

  const loadPolls = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'polls'), orderBy('createdAt', 'desc'), limit(20)));
      setPollsList(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            question: String(x.question || ''),
            channelSlug: String(x.channelSlug || 'all'),
            options: Array.isArray(x.options) ? x.options.map(String) : [],
            count0: Number(x.count0 || 0),
            count1: Number(x.count1 || 0),
            count2: Number(x.count2 || 0),
            count3: Number(x.count3 || 0),
            isActive: Boolean(x.isActive),
            createdByUid: String(x.createdByUid || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, 'polls');
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(40)));
      setAuditLogs(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            actorUid: String(x.actorUid || ''),
            actorName: String(x.actorName || ''),
            action: String(x.action || ''),
            target: String(x.target || ''),
            details: String(x.details || ''),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, 'admin_audit_logs');
    }
  }, []);

  const loadModerationChannel = useCallback(async (slug: string) => {
    const clean = slug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    try {
      const [msgSnap, pinSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, `channels/${clean}/messages`),
            where('channelSlug', '==', clean),
            orderBy('createdAt', 'desc'),
            limit(40)
          )
        ),
        getDoc(doc(db, 'channel_pins', clean)),
      ]);
      setModMessages(
        msgSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            channelSlug: String(x.channelSlug || clean),
            authorUid: String(x.authorUid || ''),
            authorName: String(x.authorName || ''),
            text: String(x.text || ''),
            isAdminBadge: Boolean(x.isAdminBadge),
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
      setModPinText(pinSnap.exists() ? String(pinSnap.data().text || '') : '');
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, `channels/${clean}/messages`);
    }
  }, []);

  const loadRosterAndRequests = useCallback(async () => {
    setLoadingRoster(true);
    setLoadingRequests(true);
    try {
      const [rosterSnap, reqSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'respect_streamers'),
            where('priority', '>=', 0),
            orderBy('priority', 'asc'),
            limit(200)
          )
        ),
        getDocs(query(collection(db, 'channel_requests'), orderBy('createdAt', 'desc'), limit(60))),
      ]);
      setAdminRoster(
        rosterSnap.docs.map((d) => {
          const x = d.data();
          return {
            slug: String(x.slug || d.id),
            displayName: String(x.displayName || d.id),
            characterName: String(x.characterName || x.displayName || d.id),
            category: typeof x.category === 'string' ? x.category : 'GTA V',
            avatarUrl: typeof x.avatarUrl === 'string' ? x.avatarUrl : '',
            addedByAdmin: Boolean(x.addedByAdmin),
            priority: typeof x.priority === 'number' ? x.priority : 999,
            lastSeenHint: typeof x.lastSeenHint === 'string' ? x.lastSeenHint : undefined,
          };
        })
      );
      setChannelRequests(
        reqSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            channelSlug: String(x.channelSlug || ''),
            displayName: String(x.displayName || ''),
            characterName: String(x.characterName || ''),
            notes: typeof x.notes === 'string' ? x.notes : typeof x.reason === 'string' ? x.reason : '',
            requesterUid: String(x.requesterUid || ''),
            requesterName: String(x.requesterName || ''),
            status: (x.status as ChannelRequest['status']) || 'pending',
            createdAt:
              x.createdAt && typeof x.createdAt.toDate === 'function'
                ? x.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        })
      );
    } catch (err) {
      const info = logFirestoreError(err, OperationType.LIST, 'respect_streamers');
      onToast(isAr ? 'تعذر تحميل القائمة والطلبات' : 'Roster Load Error', info.error);
    } finally {
      setLoadingRoster(false);
      setLoadingRequests(false);
    }
  }, [isAr, onToast]);

  // Lazy load tab data to minimize Firestore read quota waste on mount
  useEffect(() => {
    if (!loadedTabsRef.current.has('overview')) {
      loadedTabsRef.current.add('overview');
      checkHealth();
      loadUsers();
      loadBackups();
    }
  }, [checkHealth, loadUsers, loadBackups]);

  useEffect(() => {
    if (tab === 'catalog' && !loadedTabsRef.current.has('catalog')) {
      loadedTabsRef.current.add('catalog');
      loadRosterAndRequests();
    } else if (tab === 'users' && !loadedTabsRef.current.has('users')) {
      loadedTabsRef.current.add('users');
      loadUsers();
    } else if (tab === 'community') {
      if (!loadedTabsRef.current.has('community')) {
        loadedTabsRef.current.add('community');
        loadBroadcasts();
        loadPolls();
        loadAuditLogs();
        loadDailyReportPreview();
      }
      if (modSlug) {
        loadModerationChannel(modSlug);
      }
    }
  }, [tab, modSlug, loadRosterAndRequests, loadUsers, loadBroadcasts, loadPolls, loadAuditLogs, loadDailyReportPreview, loadModerationChannel]);

  const persistSiteConfig = useCallback(
    async (nextCfg: SiteConfig, actionSummary = 'site_config updated', saveAllSections = false) => {
      setSavingConfig(true);
      setConfigSaveError(null);
      setConfigSavedNotice(null);

      const clean = normalizeSiteConfigForm(nextCfg);
      const nextSections = splitSiteConfigSections(clean);
      const prevSections = splitSiteConfigSections(normalizedServerConfig);

      const changedSections = SITE_CONFIG_SECTIONS.filter(
        (sectionId) => JSON.stringify(nextSections[sectionId]) !== JSON.stringify(prevSections[sectionId])
      );

      const fallbackSections: SiteConfigSectionId[] =
        tab === 'brand'
          ? ['global', 'branding']
          : tab === 'media'
            ? ['media_brand', 'media_stage', 'media_slot1', 'media_slot2']
            : tab === 'theme'
              ? ['global', 'appearance']
              : tab === 'modules'
                ? ['global', 'modules']
                : tab === 'player' || tab === 'catalog' || tab === 'community'
                  ? ['global', 'player']
                  : tab === 'scripts'
                    ? ['scripts', 'advanced']
                    : ['global'];

      const targetSections: SiteConfigSectionId[] = saveAllSections
        ? [...SITE_CONFIG_SECTIONS]
        : changedSections.length > 0
          ? changedSections
          : fallbackSections;

      let activeSection: SiteConfigSectionId = targetSections[0];
      try {
        for (const sectionId of targetSections) {
          activeSection = sectionId;
          const sectionRef = doc(db, 'site_config', sectionId);
          const writeSection = () =>
            setDoc(sectionRef, {
              ...nextSections[sectionId],
              updatedAt: serverTimestamp(),
            });

          try {
            await writeSection();
          } catch (firstErr) {
            const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
            const isPerm = msg.toLowerCase().includes('permission') || msg.includes('insufficient');
            if (isPerm && auth.currentUser) {
              await auth.currentUser.getIdToken(true).catch(() => {});
              await writeSection();
            } else {
              throw firstErr;
            }
          }
        }

        lastServerSerializedRef.current = JSON.stringify(clean);
        setCfgForm(clean);
        setConfigSavedNotice(
          isAr ? 'تم حفظ وتطبيق الإعدادات في قاعدة البيانات بنجاح' : 'Settings saved and applied live'
        );
        if (savedNoticeTimerRef.current) {
          window.clearTimeout(savedNoticeTimerRef.current);
        }
        savedNoticeTimerRef.current = window.setTimeout(() => setConfigSavedNotice(null), 4000);
        await logAdminAction(
          'UPDATE_SITE_CONFIG',
          targetSections.map((s) => `site_config/${s}`).join(', '),
          actionSummary
        );
        onToast(
          isAr ? 'تم تطبيق وحفظ التحكم الكامل' : 'Full Site Config Applied',
          isAr ? 'تم تحديث جميع الزوار لحظياً.' : 'Updated across all visitors live.'
        );
      } catch (err) {
        reportAdminWriteError(err, `site_config/${activeSection}`);
      } finally {
        setSavingConfig(false);
      }
    },
    [isAr, logAdminAction, normalizedServerConfig, onToast, reportAdminWriteError, tab]
  );

  const handleRunProbe = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = probeSlug.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return;
    setProbing(true);
    setProbeError(null);
    try {
      const res = await probeKickChannel(clean);
      setProbeResult(res);
    } catch (err) {
      setProbeResult(null);
      setProbeError(err instanceof Error ? err.message : String(err));
    } finally {
      setProbing(false);
    }
  };

  const handleClearServerCache = async () => {
    setClearingCache(true);
    try {
      const res = await clearServerCache();
      await logAdminAction('CLEAR_SERVER_CACHE', '/api/admin/clear-cache', `cleared=${res.clearedEntries}`);
      onToast(
        isAr ? 'تم تنظيف كاش الخادم' : 'Server Cache Cleared',
        isAr ? `تم مسح ${res.clearedEntries} عنصر مؤقت` : `Cleared ${res.clearedEntries} entries`
      );
    } catch (err) {
      onToast(
        isAr ? 'تعذر تنظيف الكاش' : 'Cache Clear Failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setClearingCache(false);
    }
  };

  const handleToggleBan = async (target: UserProfile) => {
    if (target.uid === user.uid) return;
    const nextBanned = !target.isBanned;
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), { isBanned: nextBanned, updatedAt: serverTimestamp() });
      setUsersList((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, isBanned: nextBanned } : u)));
      await logAdminAction(nextBanned ? 'BAN_USER' : 'UNBAN_USER', target.username, target.displayName);
      onToast(
        isAr ? 'تم تحديث الحالة' : 'Status Updated',
        `${target.displayName}: ${nextBanned ? (isAr ? 'محظور' : 'Banned') : isAr ? 'نشط' : 'Active'}`
      );
    } catch (err) {
      reportAdminWriteError(err, path);
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: UserProfile['role']) => {
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), { role: nextRole, updatedAt: serverTimestamp() });
      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (target.uid !== user.uid) {
        await deleteDoc(doc(db, 'admins', target.uid)).catch((err) =>
          logFirestoreError(err, OperationType.DELETE, `admins/${target.uid}`)
        );
      }
      setUsersList((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u)));
      await logAdminAction('CHANGE_ROLE', target.username, `${target.role} -> ${nextRole}`);
      onToast(isAr ? 'تمت الترقية' : 'Role Updated', `${target.displayName} → ${nextRole}`);
    } catch (err) {
      reportAdminWriteError(err, path);
    }
  };

  const handleAdjustWatchMinutes = async (target: UserProfile, delta: number) => {
    const nextMinutes = Math.min(1000000, Math.max(0, target.watchMinutes + delta));
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), { watchMinutes: nextMinutes, updatedAt: serverTimestamp() });
      setUsersList((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, watchMinutes: nextMinutes } : u)));
      await logAdminAction('ADJUST_WATCH_TIME', target.username, `${target.watchMinutes}m -> ${nextMinutes}m`);
      onToast(
        isAr ? 'تم تحديث وقت المشاهدة' : 'Watch Time Updated',
        `${target.displayName}: ${(nextMinutes / 60).toFixed(1)}h`
      );
    } catch (err) {
      reportAdminWriteError(err, path);
    }
  };

  const handleResetUsernameQuota = async (target: UserProfile) => {
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        usernameChangesInWindow: 0,
        usernameWindowStart: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setUsersList((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, usernameChangesInWindow: 0, usernameWindowStart: new Date() } : u
        )
      );
      await logAdminAction('RESET_USERNAME_QUOTA', target.username, 'Reset 24h cooldown');
      onToast(isAr ? 'تم تصفير عداد اليوزر' : 'Username Cooldown Reset', `@${target.username}`);
    } catch (err) {
      reportAdminWriteError(err, path);
    }
  };

  const handleSendDirectNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directMsgTarget || !directMsgTitle.trim() || !directMsgBody.trim()) return;
    const notifId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const path = `users/${directMsgTarget.uid}/notifications/${notifId}`;
    try {
      await setDoc(doc(db, 'users', directMsgTarget.uid, 'notifications', notifId), {
        id: notifId,
        ownerId: directMsgTarget.uid,
        title: directMsgTitle.trim().slice(0, 120),
        body: directMsgBody.trim().slice(0, 400),
        type: 'system',
        isRead: false,
        createdAt: serverTimestamp(),
      });
      await logAdminAction('DIRECT_NOTIFICATION', directMsgTarget.username, directMsgTitle.trim());
      onToast(isAr ? 'تم إرسال التنبيه الخاص' : 'Direct Alert Sent', directMsgTarget.displayName);
      setDirectMsgTarget(null);
      setDirectMsgTitle('');
      setDirectMsgBody('');
    } catch (err) {
      reportAdminWriteError(err, path);
    }
  };

  const handleAddFeatured = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = featSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!slug || !featName.trim()) return;
    try {
      const ref = doc(db, 'featured_streamers', slug);
      const existingFeat = await getDoc(ref);
      if (existingFeat.exists()) {
        await updateDoc(ref, {
          username: slug,
          displayName: featName.trim().slice(0, 80),
          category: featCategory.trim().slice(0, 80) || 'Just Chatting',
          language: 'ar',
          isPinned: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          slug,
          username: slug,
          displayName: featName.trim().slice(0, 80),
          category: featCategory.trim().slice(0, 80) || 'Just Chatting',
          language: 'ar',
          priority: featured.length + 1,
          isPinned: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAdminAction('PIN_FEATURED', slug, featName.trim());
      setFeatSlug('');
      setFeatName('');
      onToast(isAr ? 'تم التثبيت بالرئيسية' : 'Pinned', slug);
    } catch (err) {
      reportAdminWriteError(err, `featured_streamers/${slug}`);
    }
  };

  const handleQuickPinLive = async (ch: KickStreamItem) => {
    try {
      const ref = doc(db, 'featured_streamers', ch.slug);
      const existingFeat = await getDoc(ref);
      if (existingFeat.exists()) {
        await updateDoc(ref, {
          username: ch.username,
          displayName: ch.displayName.slice(0, 80),
          category: ch.category.slice(0, 80) || 'Just Chatting',
          language: ch.language.slice(0, 16) || 'ar',
          isPinned: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          slug: ch.slug,
          username: ch.username,
          displayName: ch.displayName.slice(0, 80),
          category: ch.category.slice(0, 80) || 'Just Chatting',
          language: ch.language.slice(0, 16) || 'ar',
          priority: featured.length + 1,
          isPinned: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAdminAction('QUICK_PIN_FEATURED', ch.slug, ch.displayName);
      onToast(isAr ? 'تم التثبيت بالرئيسية' : 'Pinned to Home', ch.displayName);
    } catch (err) {
      reportAdminWriteError(err, `featured_streamers/${ch.slug}`);
    }
  };

  const handleMoveFeatured = async (index: number, dir: -1 | 1) => {
    const swapIdx = index + dir;
    if (swapIdx < 0 || swapIdx >= featured.length) return;
    const a = featured[index];
    const b = featured[swapIdx];
    try {
      await Promise.all([
        updateDoc(doc(db, 'featured_streamers', a.slug), { priority: swapIdx + 1, updatedAt: serverTimestamp() }),
        updateDoc(doc(db, 'featured_streamers', b.slug), { priority: index + 1, updatedAt: serverTimestamp() }),
      ]);
      await logAdminAction('REORDER_FEATURED', a.slug, `priority -> ${swapIdx + 1}`);
    } catch (err) {
      reportAdminWriteError(err, `featured_streamers/${a.slug}`);
    }
  };

  const handleDeleteFeatured = async (slug: string) => {
    try {
      await deleteDoc(doc(db, 'featured_streamers', slug));
      await logAdminAction('UNPIN_FEATURED', slug, 'Removed from featured list');
      onToast(isAr ? 'تمت الإزالة' : 'Removed', slug);
    } catch (err) {
      reportAdminWriteError(err, `featured_streamers/${slug}`);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = broadcastTitle.trim().slice(0, 120);
    const cleanBody = broadcastBody.trim().slice(0, 400);
    if (!cleanTitle || !cleanBody) return;
    const id = `bc_${Date.now()}`;
    try {
      await setDoc(doc(db, 'broadcasts', id), {
        id,
        title: cleanTitle,
        body: cleanBody,
        senderUid: user.uid,
        createdAt: serverTimestamp(),
      });
      let pushCountInfo = '';
      try {
        const token = await auth.currentUser?.getIdToken();
        if (token) {
          const pushRes = await fetch('/api/admin/push-broadcast', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              broadcastId: id,
              title: cleanTitle,
              body: cleanBody,
            }),
          });
          if (pushRes.ok) {
            const pData = (await pushRes.json()) as { sent?: number; failed?: number; deduplicated?: boolean };
            if (pData.deduplicated) {
              pushCountInfo = isAr ? ' (تم منع التكرار تلقائياً)' : ' (deduplicated)';
            } else if (typeof pData.sent === 'number' && pData.sent > 0) {
              pushCountInfo = isAr ? ` (وصلت لـ ${pData.sent} جهاز)` : ` (${pData.sent} push devices)`;
            } else {
              pushCountInfo = isAr ? ' (لا يوجد أجهزة مفعّلة بالخلفية حالياً)' : ' (0 active push devices)';
            }
          } else {
            pushCountInfo = isAr ? ' (تنبيه: فشل إرسال الخلفية)' : ' (push dispatch warning)';
          }
        }
      } catch {
        pushCountInfo = isAr ? ' (تنبيه: تعذر الوصول لخادم الخلفية)' : ' (push endpoint unreachable)';
      }
      await logAdminAction('GLOBAL_BROADCAST', id, cleanTitle);
      onToast(
        isAr ? 'تم إرسال الإشعار الجماعي' : 'Broadcast Sent',
        `${cleanTitle}${pushCountInfo}`
      );
      setBroadcastTitle('');
      setBroadcastBody('');
      loadBroadcasts();
    } catch (err) {
      reportAdminWriteError(err, `broadcasts/${id}`);
    }
  };

  const handleTriggerTestDailyReport = async (sendPush = true) => {
    setSendingTestReport(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error(isAr ? 'انتهت جلسة الدخول — أعد تسجيل الدخول.' : 'Missing auth session.');
      }
      const res = await fetch('/api/admin/test-daily-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sendPush }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        error?: string;
        report?: DailyReportData;
        pushResult?: { sent: number; failed: number; removed: number };
      }>(res);
      if (!res.ok || !data?.ok || !data?.report) {
        if (res.status === 404) {
          throw new Error(
            isAr
              ? 'مسار التقرير التجريبي غير متوفر بعد على هذا النشر — أعد نشر أحدث نسخة لتفعيله.'
              : 'Test report endpoint is not deployed yet on this host — redeploy the latest version.'
          );
        }
        throw new Error(data?.error || (isAr ? `استجابة غير صالحة من الخادم (${res.status})` : `Invalid server response (${res.status})`));
      }
      setDailyReportPreview(data.report);
      onTestDailyReportTriggered?.(data.report);
      await logAdminAction(
        'TEST_DAILY_24H_REPORT',
        data.report.date,
        `peak=${data.report.peakViewers}, pushSent=${data.pushResult?.sent ?? 0}`
      );
      if (sendPush) {
        onToast(
          isAr ? 'تم إرسال التقرير اليومي التجريبي' : 'Test 24h Report Dispatched',
          isAr
            ? `تم حفظ الإشعار المصوّر وإرسال Push لـ ${data.pushResult?.sent ?? 0} جهاز.`
            : `Saved visual report and dispatched Web Push to ${data.pushResult?.sent ?? 0} devices.`
        );
      } else {
        onToast(
          isAr ? 'تم تحديث معاينة بطاقة الـ 24 ساعة' : '24h Report Card Refreshed',
          data.report.date
        );
      }
    } catch (err) {
      onToast(
        isAr ? 'تعذر إرسال التقرير التجريبي' : 'Test Report Failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSendingTestReport(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'broadcasts', id));
      setBroadcastHistory((prev) => prev.filter((b) => b.id !== id));
      await logAdminAction('DELETE_BROADCAST', id, 'Deleted global broadcast');
    } catch (err) {
      reportAdminWriteError(err, `broadcasts/${id}`);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOpts = pollOpts.map((o) => o.trim().slice(0, 80)).filter(Boolean);
    if (pollQuestion.trim().length < 3 || cleanedOpts.length < 2) {
      onToast(
        isAr ? 'أكمل الاستطلاع' : 'Complete Poll',
        isAr ? 'اكتب سؤالاً وخيارين على الأقل.' : 'Provide a question and at least 2 options.'
      );
      return;
    }
    const pollId = `poll_${Date.now()}`;
    const slug = pollChannelSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'all';
    try {
      await setDoc(doc(db, 'polls', pollId), {
        id: pollId,
        question: pollQuestion.trim().slice(0, 160),
        channelSlug: slug,
        options: cleanedOpts.slice(0, 4),
        count0: 0,
        count1: 0,
        count2: 0,
        count3: 0,
        isActive: true,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAction('CREATE_POLL', slug, pollQuestion.trim());
      setPollQuestion('');
      setPollOpts(['', '', '']);
      loadPolls();
      onToast(isAr ? 'تم نشر التصويت المباشر' : 'Live Poll Launched', pollQuestion);
    } catch (err) {
      reportAdminWriteError(err, `polls/${pollId}`);
    }
  };

  const handleTogglePollActive = async (poll: LivePoll) => {
    try {
      await updateDoc(doc(db, 'polls', poll.id), { isActive: !poll.isActive, updatedAt: serverTimestamp() });
      setPollsList((prev) => prev.map((p) => (p.id === poll.id ? { ...p, isActive: !poll.isActive } : p)));
      await logAdminAction('TOGGLE_POLL', poll.id, `isActive -> ${!poll.isActive}`);
    } catch (err) {
      reportAdminWriteError(err, `polls/${poll.id}`);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    try {
      await deleteDoc(doc(db, 'polls', pollId));
      setPollsList((prev) => prev.filter((p) => p.id !== pollId));
      await logAdminAction('DELETE_POLL', pollId, 'Deleted poll');
    } catch (err) {
      reportAdminWriteError(err, `polls/${pollId}`);
    }
  };

  const handleSaveChannelPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = modSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    try {
      if (!modPinText.trim()) {
        await deleteDoc(doc(db, 'channel_pins', clean)).catch((err) =>
          logFirestoreError(err, OperationType.DELETE, `channel_pins/${clean}`)
        );
        await logAdminAction('CLEAR_CHANNEL_PIN', clean, 'Cleared pinned chat notice');
        onToast(isAr ? 'تم إزالة التثبيت' : 'Pin Cleared', clean);
      } else {
        await setDoc(doc(db, 'channel_pins', clean), {
          channelSlug: clean,
          text: modPinText.trim().slice(0, 240),
          pinnedByName: actorName,
          pinnedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        await logAdminAction('SET_CHANNEL_PIN', clean, modPinText.trim());
        onToast(isAr ? 'تم تثبيت التنبيه في الشات' : 'Notice Pinned in Chat', clean);
      }
    } catch (err) {
      reportAdminWriteError(err, `channel_pins/${clean}`);
    }
  };

  const handleSendOfficialChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = modSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean || !officialChatMsg.trim()) return;
    const msgId = `adm_m_${Date.now()}`;
    try {
      await setDoc(doc(db, `channels/${clean}/messages`, msgId), {
        id: msgId,
        channelSlug: clean,
        authorUid: user.uid,
        authorName: actorName,
        text: officialChatMsg.trim().slice(0, 300),
        isAdminBadge: true,
        createdAt: serverTimestamp(),
      });
      setOfficialChatMsg('');
      await logAdminAction('OFFICIAL_CHAT_MSG', clean, officialChatMsg.trim());
      loadModerationChannel(clean);
    } catch (err) {
      reportAdminWriteError(err, `channels/${clean}/messages/${msgId}`);
    }
  };

  const handleDeleteChatMessage = async (msg: ChatMessage) => {
    try {
      await deleteDoc(doc(db, `channels/${msg.channelSlug}/messages`, msg.id));
      setModMessages((prev) => prev.filter((m) => m.id !== msg.id));
      await logAdminAction('DELETE_CHAT_MSG', msg.channelSlug, `${msg.authorName}: ${msg.text}`);
    } catch (err) {
      reportAdminWriteError(err, `channels/${msg.channelSlug}/messages/${msg.id}`);
    }
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    try {
      await deleteDoc(doc(db, 'stats_snapshots', snapId));
      await logAdminAction('DELETE_SNAPSHOT', snapId, 'Deleted historical snapshot');
      onToast(isAr ? 'تم حذف اللقطة' : 'Snapshot Deleted', snapId);
    } catch (err) {
      reportAdminWriteError(err, `stats_snapshots/${snapId}`);
    }
  };

  const handleAddRosterStreamer = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeSlug(rosterSlug);
    if (!clean || addingRoster) return;
    setAddingRoster(true);
    try {
      const ref = doc(db, 'respect_streamers', clean);
      const [info, existingSnap] = await Promise.all([
        fetchKickChannel(clean).catch(() => null),
        getDoc(ref),
      ]);
      const displayName = (rosterName.trim() || info?.channel.displayName || clean).slice(0, 80);
      const characterName = (rosterCharName.trim() || displayName).slice(0, 120);
      const category = (rosterCategory.trim() || info?.channel.category || 'GTA V').slice(0, 80);
      const priority = existingSnap.exists()
        ? Number(existingSnap.data().priority ?? adminRoster.length)
        : adminRoster.length;
      const entry: RespectStreamerEntry = {
        slug: clean,
        displayName,
        characterName,
        category,
        avatarUrl: (info?.channel.avatarUrl || '').slice(0, 500),
        addedByAdmin: true,
        priority,
      };
      await setDoc(ref, {
        ...entry,
        createdByUid: existingSnap.exists() ? String(existingSnap.data().createdByUid || user.uid) : user.uid,
        createdAt: existingSnap.exists() ? existingSnap.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAdminRoster((prev) => [...prev.filter((item) => item.slug !== clean), entry]);
      setRosterSlug('');
      setRosterName('');
      setRosterCharName('');
      await logAdminAction('ADD_RESPECT_ROSTER', clean, `${displayName} (${characterName})`);
      onToast(isAr ? 'تمت إضافة الستريمر لقائمة ريسبكت' : 'Added to Respect Roster', `${displayName} (@${clean})`);
    } catch (err) {
      reportAdminWriteError(err, `respect_streamers/${clean}`);
    } finally {
      setAddingRoster(false);
    }
  };

  const handleDeleteRosterStreamer = async (slug: string) => {
    try {
      await deleteDoc(doc(db, 'respect_streamers', slug));
      setAdminRoster((prev) => prev.filter((r) => r.slug !== slug));
      await logAdminAction('REMOVE_RESPECT_ROSTER', slug, 'Removed streamer from Respect roster');
      onToast(isAr ? 'تمت إزالة القناة من القائمة' : 'Removed from Roster', `@${slug}`);
    } catch (err) {
      reportAdminWriteError(err, `respect_streamers/${slug}`);
    }
  };

  const handleApproveRequest = async (req: ChannelRequest) => {
    const clean = sanitizeSlug(req.channelSlug);
    if (!clean) return;
    try {
      const ref = doc(db, 'respect_streamers', clean);
      const [info, existingSnap] = await Promise.all([
        fetchKickChannel(clean).catch(() => null),
        getDoc(ref),
      ]);
      const displayName = (req.displayName || info?.channel.displayName || clean).slice(0, 80);
      const characterName = (req.characterName || displayName).slice(0, 120);
      const category = (info?.channel.category || 'Respect RP').slice(0, 80);
      const priority = existingSnap.exists()
        ? Number(existingSnap.data().priority ?? adminRoster.length)
        : adminRoster.length;
      const entry: RespectStreamerEntry = {
        slug: clean,
        displayName,
        characterName,
        category,
        avatarUrl: (info?.channel.avatarUrl || '').slice(0, 500),
        addedByAdmin: true,
        priority,
      };
      await setDoc(ref, {
        ...entry,
        createdByUid: existingSnap.exists() ? String(existingSnap.data().createdByUid || user.uid) : user.uid,
        createdAt: existingSnap.exists() ? existingSnap.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'channel_requests', req.id), { status: 'approved', updatedAt: serverTimestamp() });
      setAdminRoster((prev) => [...prev.filter((r) => r.slug !== clean), entry]);
      setChannelRequests((prev) => prev.map((item) => (item.id === req.id ? { ...item, status: 'approved' } : item)));
      await logAdminAction('APPROVE_CHANNEL_REQUEST', clean, `Approved request from ${req.requesterName}`);
      onToast(isAr ? 'تمت الموافقة ونشر القناة' : 'Request Approved & Published', `${displayName} (@${clean})`);
    } catch (err) {
      reportAdminWriteError(err, `channel_requests/${req.id}`);
    }
  };

  const handleRejectRequest = async (req: ChannelRequest) => {
    try {
      await updateDoc(doc(db, 'channel_requests', req.id), { status: 'rejected', updatedAt: serverTimestamp() });
      setChannelRequests((prev) => prev.map((item) => (item.id === req.id ? { ...item, status: 'rejected' } : item)));
      await logAdminAction('REJECT_CHANNEL_REQUEST', req.channelSlug, `Rejected request ${req.id}`);
      onToast(isAr ? 'تم رفض الطلب' : 'Request Rejected', `@${req.channelSlug}`);
    } catch (err) {
      reportAdminWriteError(err, `channel_requests/${req.id}`);
    }
  };

  const handleDeleteRequest = async (reqId: string) => {
    try {
      await deleteDoc(doc(db, 'channel_requests', reqId));
      setChannelRequests((prev) => prev.filter((item) => item.id !== reqId));
      await logAdminAction('DELETE_CHANNEL_REQUEST', reqId, 'Deleted channel request');
    } catch (err) {
      reportAdminWriteError(err, `channel_requests/${reqId}`);
    }
  };

  const liveOnly = useMemo(() => streams.filter((s) => s.isLive), [streams]);
  const liveMap = useMemo(() => new Map(streams.map((s) => [s.slug, s])), [streams]);
  const totalLiveViewers = useMemo(() => liveOnly.reduce((acc, s) => acc + s.viewersCount, 0), [liveOnly]);
  const totalWatchHours = useMemo(
    () => Number((usersList.reduce((acc, u) => acc + u.watchMinutes, 0) / 60).toFixed(1)),
    [usersList]
  );
  const bannedCount = useMemo(() => usersList.filter((u) => u.isBanned).length, [usersList]);
  const staffCount = useMemo(
    () => usersList.filter((u) => u.role === 'admin' || u.role === 'moderator').length,
    [usersList]
  );
  const pendingRequestsCount = useMemo(
    () => channelRequests.filter((r) => r.status === 'pending').length,
    [channelRequests]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList
      .filter((u) => {
        if (userFilter === 'admins' && u.role === 'user') return false;
        if (userFilter === 'banned' && !u.isBanned) return false;
        if (!q) return true;
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (userSort === 'watch') return b.watchMinutes - a.watchMinutes;
        return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
      });
  }, [usersList, userSearch, userFilter, userSort]);

  const handleExportReport = (type: 'users' | 'users-csv' | 'platform') => {
    if (type === 'users-csv') {
      const rows = [
        ['UID', 'DisplayName', 'Username', 'Role', 'Banned', 'WatchHours'],
        ...usersList.map((u) => [
          u.uid,
          u.displayName,
          `@${u.username}`,
          u.role,
          String(u.isBanned),
          (u.watchMinutes / 60).toFixed(1),
        ]),
      ];
      const csv = rows
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `respect-fans-users-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    const payload =
      type === 'users'
        ? usersList
        : {
            exportedAt: new Date().toISOString(),
            siteConfig: cfgForm,
            totalUsers: usersList.length,
            totalPlatformWatchHours: totalWatchHours,
            liveStreamsCount: liveOnly.length,
            totalLiveViewers,
            featured,
            snapshots,
          };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respect-fans-${type}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportConfigJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const rawCfg =
        parsed && typeof parsed.siteConfig === 'object' && parsed.siteConfig !== null
          ? (parsed.siteConfig as SiteConfig)
          : (parsed as unknown as SiteConfig);
      const clean = normalizeSiteConfigForm({ ...cfgForm, ...rawCfg });
      setCfgForm(clean);
      onToast(
        isAr ? 'تم استيراد الإعدادات' : 'Config Imported',
        isAr ? 'تمت تعبئة الإعدادات في المحرر — اضغط حفظ لتطبيقها على الموقع.' : 'Loaded into editor — click Save & Apply to publish live.'
      );
    } catch {
      onToast(
        isAr ? 'ملف JSON غير صالح' : 'Invalid JSON File',
        isAr ? 'تأكد من اختيار ملف تصدير صحيح للمنصة.' : 'Please select a valid platform JSON export file.'
      );
    }
  };

  const handleResetAllDefaults = () => {
    const baseDefaults = normalizeSiteConfigForm({} as SiteConfig);
    setCfgForm(baseDefaults);
    onToast(
      isAr ? 'تمت استعادة الإعدادات الافتراضية' : 'Defaults Restored',
      isAr ? 'اضغط "حفظ وتطبيق الآن" لتأكيد التصفير في قاعدة البيانات.' : 'Click Save & Apply to publish default values live.'
    );
  };

  const tabGroups: {
    id: string;
    label: string;
    items: { id: AdminTab; label: string; desc: string; keywords: string; icon: React.ReactNode }[];
  }[] = [
    {
      id: 'ops',
      label: isAr ? 'التشغيل والفحص' : 'Operations',
      items: [
        { id: 'overview', label: isAr ? 'القيادة والفحص' : 'Command', desc: isAr ? 'الصحة والنسخ الاحتياطي' : 'Health & backups', keywords: 'health api probe cache stats backup', icon: <ZapIcon className="w-4 h-4 shrink-0" /> },
        { id: 'player', label: isAr ? 'المشغّل' : 'Player', desc: isAr ? 'الجودة، التأخير، DVR' : 'Quality, latency, DVR', keywords: 'player quality captions dvr boost snapshot reconnect latency', icon: <PlayIcon className="w-4 h-4 shrink-0" /> },
        { id: 'modules', label: isAr ? 'أقسام الموقع' : 'Modules', desc: isAr ? 'تشغيل أو إيقاف الميزات' : 'Toggle features', keywords: 'modules features translation chat multiview stats replays polls', icon: <SlidersIcon className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'design',
      label: isAr ? 'الشكل والمحتوى' : 'Design & Content',
      items: [
        { id: 'brand', label: isAr ? 'الهوية والإعلان' : 'Brand', desc: isAr ? 'الاسم، الإعلان، الفوتر' : 'Name, banner, footer', keywords: 'logo name announcement tagline footer', icon: <SparkIcon className="w-4 h-4 shrink-0" /> },
        { id: 'theme', label: isAr ? 'الألوان والتخطيط' : 'Theme', desc: isAr ? 'المظهر والبطاقات' : 'Colors & layout', keywords: 'color accent glass animations theme layout cards', icon: <PaletteIcon className="w-4 h-4 shrink-0" /> },
        { id: 'scripts', label: isAr ? 'الخط والسكربتات' : 'Font & Scripts', desc: isAr ? 'حجم الخط 55%+ و CSS' : 'Font 55%+ & CSS', keywords: 'script css analytics ga gtm ticker font size scale radius blur seo links watermark خط تصغير', icon: <CommandIcon className="w-4 h-4 shrink-0" /> },
        { id: 'media', label: isAr ? 'الصور والخلفيات' : 'Media', desc: isAr ? 'الشعار والبانرات الحرة' : 'Logo & banners', keywords: 'image photo logo wallpaper banner hero watermark custom placement position upload', icon: <FilmIcon className="w-4 h-4 shrink-0" /> },
      ],
    },
    {
      id: 'people',
      label: isAr ? 'القنوات والأعضاء والأمان' : 'Channels & Safety',
      items: [
        {
          id: 'catalog',
          label: `${isAr ? 'الستريمرز والطلبات' : 'Roster & Requests'}${pendingRequestsCount > 0 ? ` (${pendingRequestsCount})` : ''}`,
          desc: isAr ? 'إضافة قناة وقبول الطلبات' : 'Manage roster',
          keywords: 'streamers roster requests featured blocked categories قنوات ستريمر',
          icon: <EyeIcon className="w-4 h-4 shrink-0" />,
        },
        { id: 'users', label: `${isAr ? 'الأعضاء' : 'Users'} (${usersList.length})`, desc: isAr ? 'الرتب والحظر والوقت' : 'Roles, bans & time', keywords: 'users members ban role admin watch time اعضاء حظر', icon: <ShieldIcon className="w-4 h-4 shrink-0" /> },
        { id: 'community', label: isAr ? 'الدردشة والتدقيق' : 'Shield & Audit', desc: isAr ? 'الإشراف والتصويتات والسجل' : 'Moderation & logs', keywords: 'chat polls broadcast audit logs moderation شات بلاغات', icon: <ChatIcon className="w-4 h-4 shrink-0" /> },
        { id: 'notifications', label: isAr ? 'مركز الإشعارات' : 'Notifications Hub', desc: isAr ? 'القواعد، Webhook، وسجل التسليم' : 'Rules, webhook & logs', keywords: 'push notification webhook kick delivery log vapid اشعارات إشعارات تسليم', icon: <BellIcon className="w-4 h-4 shrink-0" /> },
      ],
    },
  ];

  const adminQuickHits = useMemo(() => {
    const q = adminQuickSearch.trim().toLowerCase();
    if (!q) return [];
    const shortcuts: { tab: AdminTab; title: string; subtitle: string; keys: string }[] = [
      { tab: 'scripts', title: isAr ? 'تصغير/تكبير خط الموقع (55% - 125%)' : 'Site Font Scale (55% - 125%)', subtitle: isAr ? 'الخط والسكربتات' : 'Font & Scripts', keys: 'خط font scale تصغير تكبير حجم 55 85' },
      { tab: 'scripts', title: isAr ? 'محرر CSS وضبابية الزجاج والاستدارة' : 'Custom CSS, Glass Blur & Radius', subtitle: isAr ? 'الخط والسكربتات' : 'Font & Scripts', keys: 'css blur زجاج تمويه radius عرض width' },
      { tab: 'scripts', title: isAr ? 'إدارة السكربتات والمحرّكات (10 سكربتات)' : 'Runtime Scripts Matrix', subtitle: isAr ? 'الخط والسكربتات' : 'Font & Scripts', keys: 'سكربتات scripts hls poller hotkeys sound telemetry' },
      { tab: 'scripts', title: isAr ? 'الشريط الإخباري وروابط المجتمع' : 'News Ticker, SEO & Custom Links', subtitle: isAr ? 'الخط والسكربتات' : 'Font & Scripts', keys: 'شريط إخباري ticker seo analytics روابط links' },
      { tab: 'media', title: isAr ? 'تغيير شعار الموقع (Logo)' : 'Brand Logo Override', subtitle: isAr ? 'الصور والخلفيات' : 'Media', keys: 'شعار logo icon صورة' },
      { tab: 'media', title: isAr ? 'خلفية الصفحة العامة (Wallpaper)' : 'Global Wallpaper', subtitle: isAr ? 'الصور والخلفيات' : 'Media', keys: 'خلفية wallpaper background' },
      { tab: 'media', title: isAr ? 'خلفيات الهيرو والمشغّل والبطاقات' : 'Hero, Player Stage & Card Watermark', subtitle: isAr ? 'الصور والخلفيات' : 'Media', keys: 'hero player card watermark بطاقة' },
      { tab: 'media', title: isAr ? 'صور وبانرات حرة بأي مكان بالموقع' : 'Free-Placement Custom Banners', subtitle: isAr ? 'الصور والخلفيات' : 'Media', keys: 'صورة حرة banner custom placement موقع مكان' },
      { tab: 'brand', title: isAr ? 'اسم الموقع والإعلان ونص الفوتر' : 'Site Name, Announcement & Footer', subtitle: isAr ? 'الهوية والإعلان' : 'Brand', keys: 'فوتر footer اعلان announcement اسم name' },
      { tab: 'theme', title: isAr ? 'الألوان والمظهر والزجاج' : 'Theme Colors & Layout', subtitle: isAr ? 'الألوان والتخطيط' : 'Theme', keys: 'الوان color theme وضع ليلي نهاري' },
      { tab: 'modules', title: isAr ? 'إغلاق/تشغيل الترجمة والدردشة والأقسام' : 'Toggle Translation, Chat & Modules', subtitle: isAr ? 'أقسام الموقع' : 'Modules', keys: 'ترجمة translation modules chat multiview' },
      { tab: 'player', title: isAr ? 'إعدادات المشغّل والترجمة CC والتأخير' : 'Player Policy, Captions & DVR', subtitle: isAr ? 'المشغّل' : 'Player', keys: 'مشغل quality captions cc dvr بث تاخير' },
      { tab: 'catalog', title: isAr ? 'ستريمرز ريسبكت وطلبات إضافة القنوات' : 'Roster & Channel Requests', subtitle: isAr ? 'الستريمرز والطلبات' : 'Roster & Requests', keys: 'ستريمر streamer طلب قناة request' },
      { tab: 'users', title: isAr ? 'إدارة الأعضاء والرتب والحظر' : 'Manage Members, Roles & Bans', subtitle: isAr ? 'الأعضاء' : 'Users', keys: 'اعضاء users ban حظر مشرف' },
      { tab: 'community', title: isAr ? 'إشراف الدردشة والتصويتات والسجل' : 'Chat Moderation, Polls & Audit', subtitle: isAr ? 'الدردشة والتدقيق' : 'Shield & Audit', keys: 'دردشة شات تصويت poll بلاغ سجل audit' },
      { tab: 'notifications', title: isAr ? 'مركز التحكم الكامل بالإشعارات و Kick Webhook' : 'Notification Control Center & Kick Webhook', subtitle: isAr ? 'مركز الإشعارات' : 'Notifications Hub', keys: 'اشعارات إشعارات push webhook kick تسليم delivery vapid' },
      { tab: 'overview', title: isAr ? 'فحص السيرفر والنسخ الاحتياطي' : 'Health Check & Auto Backups', subtitle: isAr ? 'القيادة والفحص' : 'Command', keys: 'فحص health backup نسخ احتياطي كاش cache' },
    ];
    return shortcuts.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.keys.toLowerCase().includes(q)
    );
  }, [adminQuickSearch, isAr]);

  return (
    <div className="space-y-4 sm:space-y-5 pt-2 sm:pt-0 rf-enter">
      {/* رأس استوديو التحكم الكامل */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-3xl rf-surface rf-glass p-4 sm:p-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
            <ShieldIcon className="w-6 h-6 text-amber-500" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display-rf text-lg sm:text-2xl font-bold leading-tight">{t.adminTitle}</h1>
              {isFounder && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-600 dark:text-amber-300 text-[11px] font-bold whitespace-nowrap">
                  {t.founderBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-purple-700/75 dark:text-purple-200/75 truncate" dir="ltr">
              {user.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportConfigJson}
          />
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => persistSiteConfig(cfgForm, 'Full site config save from header', true)}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-md shadow-emerald-600/25 disabled:opacity-60"
          >
            <CheckIcon className="w-4 h-4" />
            <span>{savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ وتطبيق الكل' : 'Save All Changes'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportReport('platform')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:border-purple-400/50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-4 h-4" />
            <span>{isAr ? 'تصدير' : 'Export'}</span>
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:border-purple-400/50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshIcon className="w-4 h-4" />
            <span>{isAr ? 'استيراد' : 'Import'}</span>
          </button>

          <ConfirmActionButton
            onConfirm={handleResetAllDefaults}
            confirmLabel={isAr ? 'تأكيد التصفير' : 'Confirm Reset'}
            ariaLabel={isAr ? 'استعادة الإعدادات الافتراضية' : 'Reset all to defaults'}
            className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold text-rose-500 hover:bg-rose-500/15 transition-colors whitespace-nowrap shrink-0"
            confirmClassName="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold whitespace-nowrap shrink-0"
          >
            {isAr ? 'تصفير' : 'Reset'}
          </ConfirmActionButton>

          <button
            type="button"
            disabled={capturingSnap}
            onClick={async () => {
              setCapturingSnap(true);
              try {
                await onCaptureSnapshot();
                await logAdminAction('CAPTURE_SNAPSHOT', 'stats_snapshots', `${totalLiveViewers} viewers`);
              } finally {
                setCapturingSnap(false);
              }
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <StatsIcon className="w-4 h-4" />
            <span>{t.captureSnapshot}</span>
          </button>
        </div>
      </div>

      {/* بحث فوري + تنقّل مقسّم بوضوح إلى 3 مجموعات للوصول لأي خيار بضغطة واحدة */}
      <div className="space-y-3 rounded-3xl rf-surface p-3 sm:p-4 border border-purple-300/20">
        <div className="flex items-center gap-2 rounded-2xl rf-surface-soft px-3.5">
          <SearchIcon className="w-4 h-4 text-purple-500 shrink-0" />
          <input
            type="text"
            value={adminQuickSearch}
            onChange={(e) => setAdminQuickSearch(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث للوصول الفوري (خط، تصغير، شعار، خلفية، مشغل، حظر، أعضاء، طلبات، نسخ احتياطي...)'
                : 'Jump to any setting (font, logo, wallpaper, player, ban, users, requests, backup...)'
            }
            className="w-full min-h-[40px] bg-transparent text-xs focus:outline-none"
          />
          {adminQuickSearch && (
            <button
              type="button"
              onClick={() => setAdminQuickSearch('')}
              className="p-1.5 rounded-lg hover:bg-purple-500/15"
              aria-label={t.close}
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {adminQuickHits.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {adminQuickHits.map((hit, idx) => (
              <button
                key={`${hit.tab}_${idx}`}
                type="button"
                onClick={() => {
                  setTab(hit.tab);
                  setAdminQuickSearch('');
                }}
                className="p-2.5 rounded-xl rf-surface-soft hover:border-[#8C00FF]/60 text-start transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold">{hit.title}</div>
                <div className="text-[11px] opacity-70">{hit.subtitle}</div>
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
          {tabGroups.map((group) => (
            <div key={group.id} className="rounded-2xl rf-surface-soft p-2 space-y-1.5">
              <div className="px-2 text-[10px] font-extrabold tracking-wide text-[#7A00FF] dark:text-[#C9A8FF]/85">
                {group.label}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1">
                {group.items.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`px-2.5 py-2 rounded-xl text-start transition-all flex items-center gap-2.5 cursor-pointer ${
                        active
                          ? 'rf-btn-primary shadow-md'
                          : 'hover:bg-purple-500/12 text-[#170A2E] dark:text-white'
                      }`}
                    >
                      <span className={active ? 'text-white' : 'text-[#7A00FF] dark:text-[#C9A8FF]'}>
                        {item.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">{item.label}</div>
                        <div className={`text-[10px] truncate ${active ? 'text-white/85' : 'opacity-65'}`}>
                          {item.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {configSaveError && (
        <div className="rounded-2xl border border-rose-400/50 bg-rose-500/15 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{configSaveError}</span>
          <button
            type="button"
            onClick={() => setConfigSaveError(null)}
            className="p-1 rounded-lg hover:bg-rose-500/25 shrink-0"
            aria-label={t.close}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {configSavedNotice && !hasUnsavedChanges && (
        <div className="rounded-2xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-2.5 flex items-center gap-2 text-xs font-bold text-emerald-300">
          <CheckIcon className="w-4 h-4 shrink-0" />
          <span>{configSavedNotice}</span>
        </div>
      )}

      {hasUnsavedChanges && (
        <div className="sticky top-[72px] sm:top-20 z-20 rounded-2xl border border-amber-400/55 bg-[#1B0D34]/95 rf-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl text-xs text-white">
          <div className="font-bold text-amber-300">
            {isAr
              ? 'لديك تعديلات غير محفوظة — اضغط حفظ لتطبيقها على الموقع بالكامل'
              : 'You have unsaved changes — click Save to apply live across the site'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => setCfgForm(normalizedServerConfig)}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 font-semibold"
            >
              {isAr ? 'تراجع' : 'Discard'}
            </button>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => persistSiteConfig(cfgForm, 'Saved pending site config edits')}
              className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            >
              <CheckIcon className="w-4 h-4" />
              <span>{savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ وتطبيق الآن' : 'Save & Apply'}</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-5">
          <AdminSecuritySuite
            isAr={isAr}
            lang={lang}
            streams={streams}
            cfgForm={cfgForm}
            setCfgForm={setCfgForm}
            onSaveConfig={(summary) => persistSiteConfig(cfgForm, summary)}
          />
          <AdminOverviewTab
            isAr={isAr}
            viewersLabel={t.viewers}
            clearCacheLabel={t.clearCacheBtn}
            probeStreamLabel={t.probeStreamBtn}
            usersCount={usersList.length}
            totalWatchHours={totalWatchHours}
            staffCount={staffCount}
            bannedCount={bannedCount}
            totalLiveViewers={totalLiveViewers}
            snapshots={snapshots}
            health={health}
            healthError={healthError}
            checkingHealth={checkingHealth}
            clearingCache={clearingCache}
            onCheckHealth={checkHealth}
            onClearServerCache={handleClearServerCache}
            probeSlug={probeSlug}
            onChangeProbeSlug={setProbeSlug}
            probeResult={probeResult}
            probeError={probeError}
            probing={probing}
            onRunProbe={handleRunProbe}
            onDeleteSnapshot={handleDeleteSnapshot}
            backupSummary={backupSummary}
            backupLoading={backupLoading}
            backupRunning={backupRunning}
            backupRestoring={backupRestoring}
            backupError={backupError}
            onRefreshBackups={loadBackups}
            onRunBackupNow={handleRunBackupNow}
            onDownloadBackup={handleDownloadBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        </div>
      )}

      {tab === 'brand' && (
        <AdminBrandTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
        />
      )}

      {tab === 'media' && (
        <AdminMediaTab
          isAr={isAr}
          lang={lang}
          uid={user.uid}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
        />
      )}

      {tab === 'theme' && (
        <AdminThemeTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
          onApplyDefaultsToSession={onApplyDefaultsToSession}
          onToast={onToast}
        />
      )}

      {tab === 'modules' && (
        <AdminModulesTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
        />
      )}

      {tab === 'player' && (
        <AdminPlayerTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
        />
      )}

      {tab === 'scripts' && (
        <AdminScriptsTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSave={(summary) => persistSiteConfig(cfgForm, summary)}
        />
      )}

      {tab === 'catalog' && (
        <AdminCatalogTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSaveConfig={(summary) => persistSiteConfig(cfgForm, summary)}
          adminRoster={adminRoster}
          loadingRoster={loadingRoster}
          rosterSlug={rosterSlug}
          setRosterSlug={setRosterSlug}
          rosterName={rosterName}
          setRosterName={setRosterName}
          rosterCharName={rosterCharName}
          setRosterCharName={setRosterCharName}
          rosterCategory={rosterCategory}
          setRosterCategory={setRosterCategory}
          addingRoster={addingRoster}
          onAddRosterStreamer={handleAddRosterStreamer}
          onDeleteRosterStreamer={handleDeleteRosterStreamer}
          channelRequests={channelRequests}
          loadingRequests={loadingRequests}
          onReloadRosterAndRequests={loadRosterAndRequests}
          onApproveRequest={handleApproveRequest}
          onRejectRequest={handleRejectRequest}
          onDeleteRequest={handleDeleteRequest}
          newHiddenCat={newHiddenCat}
          setNewHiddenCat={setNewHiddenCat}
          newBlockedChannel={newBlockedChannel}
          setNewBlockedChannel={setNewBlockedChannel}
          featSlug={featSlug}
          setFeatSlug={setFeatSlug}
          featName={featName}
          setFeatName={setFeatName}
          featCategory={featCategory}
          setFeatCategory={setFeatCategory}
          onAddFeatured={handleAddFeatured}
          onQuickPinLive={handleQuickPinLive}
          onMoveFeatured={handleMoveFeatured}
          onDeleteFeatured={handleDeleteFeatured}
          featured={featured}
          streams={streams}
          liveOnly={liveOnly}
          liveMap={liveMap}
          onWatchChannel={onWatchChannel}
        />
      )}

      {tab === 'users' && (
        <AdminUsersTab
          isAr={isAr}
          lang={lang}
          currentUid={user.uid}
          loadingUsers={loadingUsers}
          filteredUsers={filteredUsers}
          userSearch={userSearch}
          setUserSearch={setUserSearch}
          userFilter={userFilter}
          setUserFilter={setUserFilter}
          userSort={userSort}
          setUserSort={setUserSort}
          onExportReport={(type) => handleExportReport(type)}
          directMsgTarget={directMsgTarget}
          setDirectMsgTarget={setDirectMsgTarget}
          directMsgTitle={directMsgTitle}
          setDirectMsgTitle={setDirectMsgTitle}
          directMsgBody={directMsgBody}
          setDirectMsgBody={setDirectMsgBody}
          onSendDirectNotification={handleSendDirectNotification}
          onAdjustWatchMinutes={handleAdjustWatchMinutes}
          onRoleChange={handleRoleChange}
          onResetUsernameQuota={handleResetUsernameQuota}
          onToggleBan={handleToggleBan}
        />
      )}

      {tab === 'community' && (
        <AdminCommunityTab
          isAr={isAr}
          lang={lang}
          cfgForm={cfgForm}
          setCfgForm={setCfgForm}
          savingConfig={savingConfig}
          onSaveConfig={(summary) => persistSiteConfig(cfgForm, summary)}
          newBlockedWord={newBlockedWord}
          setNewBlockedWord={setNewBlockedWord}
          modSlug={modSlug}
          setModSlug={setModSlug}
          onReloadModChannel={loadModerationChannel}
          modPinText={modPinText}
          setModPinText={setModPinText}
          onSaveChannelPin={handleSaveChannelPin}
          officialChatMsg={officialChatMsg}
          setOfficialChatMsg={setOfficialChatMsg}
          onSendOfficialChat={handleSendOfficialChat}
          modMessages={modMessages}
          onDeleteChatMessage={handleDeleteChatMessage}
          pollQuestion={pollQuestion}
          setPollQuestion={setPollQuestion}
          pollChannelSlug={pollChannelSlug}
          setPollChannelSlug={setPollChannelSlug}
          pollOpts={pollOpts}
          setPollOpts={setPollOpts}
          onCreatePoll={handleCreatePoll}
          pollsList={pollsList}
          onTogglePollActive={handleTogglePollActive}
          onDeletePoll={handleDeletePoll}
          broadcastTitle={broadcastTitle}
          setBroadcastTitle={setBroadcastTitle}
          broadcastBody={broadcastBody}
          setBroadcastBody={setBroadcastBody}
          onSendBroadcast={handleSendBroadcast}
          broadcastHistory={broadcastHistory}
          onDeleteBroadcast={handleDeleteBroadcast}
          auditLogs={auditLogs}
          onReloadAuditLogs={loadAuditLogs}
          dailyReportPreview={dailyReportPreview}
          sendingTestReport={sendingTestReport}
          onReloadDailyReport={loadDailyReportPreview}
          onTriggerTestDailyReport={handleTriggerTestDailyReport}
        />
      )}

      {tab === 'notifications' && (
        <AdminNotificationsTab lang={lang} onToast={onToast} />
      )}
    </div>
  );
};
