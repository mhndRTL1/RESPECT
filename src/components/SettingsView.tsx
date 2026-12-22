import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { KickStreamItem, Language, NotificationMode, SiteConfig, UserProfile, UserSettings } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { playUISound } from '../lib/audio';
import { detectPushEnvironment, getExistingPushSubscription } from '../lib/pushNotifications';
import {
  BellIcon,
  CaptionsIcon,
  CheckIcon,
  GlobeIcon,
  MoonIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
  UserAvatar,
  UserEditIcon,
  VolumeIcon,
} from './icons/CustomIcons';

interface SettingsViewProps {
  settings: UserSettings;
  siteConfig?: SiteConfig;
  streams: KickStreamItem[];
  user: User | null;
  profile: UserProfile | null;
  lang: Language;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onEnableWebPush: () => Promise<boolean>;
  onTestWebPush: () => Promise<void>;
  onDisableWebPush: () => Promise<void>;
  onSignOut: () => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onOpenTour?: () => void;
  onOpenFeedback?: () => void;
  onOpenLegal?: () => void;
  onOpenViewerCard?: () => void;
}

const HOME_ORDER_KEY = 'rf_home_order_v1';
const EXTREME_SAVER_KEY = 'rf_extreme_saver_v1';
const DEFAULT_HOME_ORDER = ['live', 'featured', 'favorites', 'community'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  siteConfig,
  streams,
  user,
  profile,
  lang,
  onUpdateSettings,
  onEnableWebPush,
  onTestWebPush,
  onDisableWebPush,
  onSignOut,
  onOpenAuth,
  onOpenProfile,
  onOpenTour,
  onOpenFeedback,
  onOpenLegal,
  onOpenViewerCard,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const adminLockedTranslationOff = siteConfig?.enableTranslation === false;
  const adminLockedCaptionsOff = siteConfig?.enableCaptions === false;
  const translationActive = !adminLockedTranslationOff && settings.translationEnabled === true;
  const captionsActive = !adminLockedCaptionsOff && settings.captionsEnabled === true;

  const [streamerQuery, setStreamerQuery] = useState('');
  const [enablingPush, setEnablingPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [pushSubActive, setPushSubActive] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const pushEnv = useMemo(() => detectPushEnvironment(), []);

  useEffect(() => {
    let mounted = true;
    getExistingPushSubscription().then((sub) => {
      if (mounted) setPushSubActive(Boolean(sub));
    });
    return () => {
      mounted = false;
    };
  }, [settings.pushNotifications]);

  const notifMode: NotificationMode = !settings.pushNotifications
    ? 'off'
    : settings.notifMode || 'all';
  const selectedSlugs = useMemo(
    () => (settings.notifSelectedSlugs || []).map((s) => s.toLowerCase()),
    [settings.notifSelectedSlugs]
  );
  const selectedSet = useMemo(() => new Set(selectedSlugs), [selectedSlugs]);

  const filteredStreamers = useMemo(() => {
    const q = streamerQuery.trim().toLowerCase();
    const list = q
      ? streams.filter(
          (s) =>
            s.displayName.toLowerCase().includes(q) ||
            s.slug.toLowerCase().includes(q) ||
            (s.characterName && s.characterName.toLowerCase().includes(q))
        )
      : streams;
    return list;
  }, [streams, streamerQuery]);

  const handleModeChange = (mode: NotificationMode) => {
    if (mode === 'off') {
      onUpdateSettings({ pushNotifications: false, notifMode: 'off' });
    } else {
      onUpdateSettings({ pushNotifications: true, notifMode: mode });
    }
  };

  const handleToggleStreamerSlug = (slug: string) => {
    const clean = slug.toLowerCase();
    const next = selectedSet.has(clean)
      ? selectedSlugs.filter((s) => s !== clean)
      : [...selectedSlugs, clean].slice(0, 200);
    onUpdateSettings({
      pushNotifications: true,
      notifMode: 'selected',
      notifSelectedSlugs: next,
    });
  };

  const handleSelectAllStreamers = () => {
    const allSlugs = streams.map((s) => s.slug.toLowerCase()).slice(0, 200);
    onUpdateSettings({
      pushNotifications: true,
      notifMode: 'selected',
      notifSelectedSlugs: allSlugs,
    });
  };

  const handleClearAllStreamers = () => {
    onUpdateSettings({
      notifSelectedSlugs: [],
    });
  };

  const handleEnablePushClick = async () => {
    setEnablingPush(true);
    try {
      const ok = await onEnableWebPush();
      const sub = await getExistingPushSubscription();
      setPushSubActive(Boolean(sub) || ok);
    } finally {
      setEnablingPush(false);
    }
  };

  const handleTestPushClick = async () => {
    setTestingPush(true);
    try {
      await onTestWebPush();
    } finally {
      setTestingPush(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto rf-enter">
      <div className="flex items-center gap-2.5">
        <SettingsIcon className="w-6 h-6 text-[#7A00FF] dark:text-[#C9A8FF]" />
        <h1 className="font-display-rf text-2xl font-extrabold text-[#170A2E] dark:text-white leading-snug">
          {t.settingsTitle}
        </h1>
      </div>

      {/* الحساب */}
      <section className="rf-surface rf-glass rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <UserAvatar
            photoURL={profile?.photoURL || user?.photoURL || undefined}
            preset={profile?.avatarPreset || 'royal'}
            className="w-12 h-12 rounded-2xl"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-base">
                {user
                  ? profile?.displayName || user.displayName || user.email
                  : isAr
                    ? 'زائر (غير مسجل)'
                    : 'Guest'}
              </span>
              {user?.emailVerified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  <CheckIcon className="w-3 h-3" />
                  <span>{isAr ? 'موثق' : 'Verified'}</span>
                </span>
              )}
            </div>
            <div className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
              {user
                ? `@${profile?.username || 'user'} · ${user.email}`
                : isAr
                  ? 'يمكنك ضبط الإشعارات كزائر أو تسجيل الدخول لمزامنتها بين أجهزتك'
                  : 'Configure alerts as a guest or sign in to sync across devices'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user && (
            <button
              onClick={onOpenProfile}
              className="min-h-[44px] px-4 py-2 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-600 hover:text-white transition-colors"
            >
              <UserEditIcon className="w-4 h-4" />
              <span>{t.navProfile}</span>
            </button>
          )}
          {user ? (
            <button
              onClick={onSignOut}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/15 transition-colors"
            >
              {t.signOut}
            </button>
          ) : (
            <button
              onClick={onOpenAuth}
              className="min-h-[44px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-semibold"
            >
              {t.signIn}
            </button>
          )}
        </div>
      </section>

      {/* مركز إعدادات الإشعارات الشامل */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BellIcon className="w-5 h-5 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <div>
              <h2 className="font-display-rf text-base sm:text-lg font-extrabold">
                {isAr ? 'إعدادات الإشعارات الذكية والخلفيّة' : 'Smart & Background Notifications'}
              </h2>
              <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
                {isAr
                  ? 'تصل لجميع الزوار والأعضاء فور بدء البث، مع إشعارات خلفية عند تثبيت التطبيق'
                  : 'Delivered to guests and members whenever streamers go live, with background Web Push'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pushSubActive && pushEnv.permission === 'granted' ? (
              <span className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                <CheckIcon className="w-3.5 h-3.5" />
                <span>{t.notifPushActive}</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={enablingPush}
                onClick={handleEnablePushClick}
                className="min-h-[44px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold disabled:opacity-60"
              >
                {enablingPush ? '...' : t.notifPushEnable}
              </button>
            )}

            <button
              type="button"
              disabled={testingPush}
              onClick={handleTestPushClick}
              className="min-h-[44px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold"
            >
              {testingPush ? '...' : t.notifPushTest}
            </button>

            {pushSubActive && (
              <button
                type="button"
                onClick={() => void onDisableWebPush().then(() => setPushSubActive(false))}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/15"
              >
                {isAr ? 'إلغاء الربط' : 'Disconnect'}
              </button>
            )}
          </div>
        </div>

        {/* دليل الجوال / iOS وبيئة الإطار المضمن */}
        {(pushEnv.isIOS || pushEnv.isIframe || pushEnv.permission === 'denied') && (
          <div className="rounded-2xl border border-purple-400/30 bg-purple-500/10 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#7A00FF] dark:text-[#C9A8FF]">
                {pushEnv.isIOS && !pushEnv.isStandalone
                  ? isAr
                    ? 'تنبيه لمستخدمي iPhone و iPad (iOS):'
                    : 'iPhone / iPad (iOS) Background Push Guide:'
                  : pushEnv.permission === 'denied'
                    ? isAr
                      ? 'إذن المتصفح محجوب — التنبيهات الداخلية شغالة دائماً'
                      : 'Browser Permission Denied — In-App Alerts Always Active'
                    : isAr
                      ? 'حالة إشعارات الخلفية'
                      : 'Background Push Status'}
              </span>
              {pushEnv.isIOS && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="font-bold text-[#7A00FF] dark:text-[#C9A8FF] underline min-h-[32px]"
                >
                  {showIOSGuide
                    ? isAr
                      ? 'إخفاء الخطوات'
                      : 'Hide Guide'
                    : isAr
                      ? 'كيف أثبت التطبيق على الآيفون؟'
                      : 'How to install on iOS?'}
                </button>
              )}
            </div>

            <p className="text-[#4B2E7A] dark:text-[#D5C9EB] leading-relaxed">
              {pushEnv.isIOS && !pushEnv.isStandalone
                ? isAr
                  ? 'للحصول على إشعارات الخلفية حتى عند قفل الشاشة في Safari، افتح قائمة المشاركة واضغط "إضافة إلى الشاشة الرئيسية" ثم افتح التطبيق من الأيقونة وفعّل الإشعارات.'
                  : 'For lock-screen background push on iOS, tap Share → Add to Home Screen, open the installed app, and tap Enable Background Push.'
                : pushEnv.isIframe
                  ? isAr
                    ? 'أنت تتصفح داخل إطار مضمّن؛ بعض المتصفحات تقيد إشعارات الخلفية داخل الإطار. افتح الرابط مباشرة في متصفحك لتفعيل إشعارات الخلفية، بينما ستظل التنبيهات الفورية وسجل الإشعارات والصوت تعمل هنا دائماً.'
                    : 'Running inside an embedded frame; open the app directly in your browser for background Web Push, while in-app alerts, chime, and the notifications log remain active here.'
                  : isAr
                    ? 'يمكنك إعادة السماح بالإشعارات من إعدادات الموقع في المتصفح، وفي جميع الأحوال ستصلك جميع الإشعارات فوراً داخل المنصة مع حفظها في السجل.'
                    : 'You can re-enable browser permission in site settings; all alerts continue arriving inside the app log.'}
            </p>

            {showIOSGuide && (
              <ol className="list-decimal list-inside space-y-1 text-[#4B2E7A] dark:text-[#D5C9EB] pt-1">
                <li>{isAr ? 'افتح المنصة في متصفح Safari مباشرة.' : 'Open RESPECT ZONE directly in Safari.'}</li>
                <li>{isAr ? 'اضغط زر المشاركة (Share) في الأسفل.' : 'Tap the Share button at the bottom.'}</li>
                <li>{isAr ? 'اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).' : 'Select "Add to Home Screen".'}</li>
                <li>{isAr ? 'افتح التطبيق من الشاشة الرئيسية واضغط "تفعيل إشعارات الخلفية".' : 'Launch the app from your Home Screen and tap Enable Background Push.'}</li>
              </ol>
            )}
          </div>
        )}

        {/* وضع الإشعارات: الكل / محددين / إيقاف */}
        <div className="space-y-2.5">
          <div className="text-sm font-bold">{t.notifModeLabel}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                ['all', t.notifModeAll, isAr ? 'أي ستريمر يفتح بث مباشر' : 'Notify on any streamer'],
                [
                  'selected',
                  t.notifModeSelected,
                  isAr ? `محدد (${selectedSlugs.length})` : `Selected (${selectedSlugs.length})`,
                ],
                ['off', t.notifModeOff, isAr ? 'تعطيل تنبيهات البث المباشر' : 'Disable live stream alerts'],
              ] as [NotificationMode, string, string][]
            ).map(([modeId, title, sub]) => (
              <button
                key={modeId}
                type="button"
                onClick={() => handleModeChange(modeId)}
                className={`min-h-[54px] px-4 py-2.5 rounded-2xl text-start transition-all border ${
                  notifMode === modeId
                    ? 'rf-btn-primary border-purple-400 shadow-lg shadow-purple-700/20'
                    : 'rf-surface-soft border-purple-300/20 hover:border-purple-400/50'
                }`}
              >
                <div className="text-xs font-extrabold">{title}</div>
                <div className={`text-[11px] mt-0.5 ${notifMode === modeId ? 'text-white/85' : 'opacity-75'}`}>
                  {sub}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* قائمة اختيار الستريمرز المتعددة مع البحث */}
        {notifMode === 'selected' && (
          <div className="rounded-2xl rf-surface-soft p-3.5 space-y-3 border border-purple-400/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center rounded-xl bg-white/80 dark:bg-[#190B33] border border-purple-300/25 px-3 flex-1 min-w-[180px]">
                <SearchIcon className="w-4 h-4 text-purple-500 shrink-0" />
                <input
                  type="text"
                  value={streamerQuery}
                  onChange={(e) => setStreamerQuery(e.target.value)}
                  placeholder={isAr ? 'ابحث باسم الستريمر أو الشخصية...' : 'Search streamer or RP name...'}
                  className="w-full min-h-[42px] px-2 bg-transparent text-xs focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSelectAllStreamers}
                  className="min-h-[42px] px-3 rounded-xl rf-btn-primary text-xs font-bold"
                >
                  {t.notifSelectAll}
                </button>
                <button
                  type="button"
                  onClick={handleClearAllStreamers}
                  className="min-h-[42px] px-3 rounded-xl rf-surface text-xs font-bold hover:bg-rose-500/15 hover:text-rose-400"
                >
                  {t.notifClearAll}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto rf-scroll-clean pe-1">
              {filteredStreamers.map((ch) => {
                const checked = selectedSet.has(ch.slug.toLowerCase());
                return (
                  <button
                    key={ch.slug}
                    type="button"
                    onClick={() => handleToggleStreamerSlug(ch.slug)}
                    className={`min-h-[46px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-start border transition-colors ${
                      checked
                        ? 'border-purple-400 bg-purple-600/20'
                        : 'border-purple-300/15 bg-white/40 dark:bg-[#160D28]/60 hover:border-purple-400/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-lg bg-purple-600/25 flex items-center justify-center text-[10px] font-bold shrink-0">
                          {ch.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span className="truncate">{ch.displayName}</span>
                          {ch.isLive && (
                            <span className="text-[10px] font-extrabold text-emerald-500 shrink-0">
                              LIVE
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] opacity-70 truncate">@{ch.slug}</div>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-[#7A00FF] border-[#C9A8FF] text-white'
                          : 'border-purple-300/35'
                      }`}
                    >
                      {checked && <CheckIcon className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        {/* مفاتيح التحكم المستقلة للإدارة والتقرير اليومي المصوّر */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-sm font-bold block">{t.notifAdminBroadcasts}</span>
              <span className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
                {isAr
                  ? 'استقبال التنبيهات والإعلانات العاجلة الصادرة من إدارة المنصة'
                  : 'Receive platform announcements and urgent admin broadcasts'}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  notifAdminBroadcasts: settings.notifAdminBroadcasts === false,
                })
              }
              className={`min-h-[44px] min-w-[68px] px-4 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                settings.notifAdminBroadcasts !== false ? 'rf-btn-primary' : 'rf-surface-soft'
              }`}
            >
              {settings.notifAdminBroadcasts !== false ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-sm font-bold block">{t.notifDailyReport}</span>
              <span className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
                {isAr
                  ? 'إشعار يومي يتضمن بطاقة إحصائيات مصوّرة لآخر 24 ساعة جاهزة للتحميل'
                  : 'Daily notification with a downloadable 24h visual stats summary card'}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  notifDailyReport: settings.notifDailyReport === false,
                })
              }
              className={`min-h-[44px] min-w-[68px] px-4 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                settings.notifDailyReport !== false ? 'rf-btn-primary' : 'rf-surface-soft'
              }`}
            >
              {settings.notifDailyReport !== false ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </section>

      {/* المظهر واللغة وحجم الخط */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <GlobeIcon className="w-5 h-5 text-purple-700 dark:text-purple-300" />
            <span>{t.langSetting}</span>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
            <button
              onClick={() => onUpdateSettings({ language: 'ar' })}
              className={`min-h-[40px] px-4 py-1 rounded-lg text-xs font-semibold ${
                settings.language === 'ar' ? 'rf-btn-primary' : ''
              }`}
            >
              العربية RTL
            </button>
            <button
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`min-h-[40px] px-4 py-1 rounded-lg text-xs font-semibold ${
                settings.language === 'en' ? 'rf-btn-primary' : ''
              }`}
            >
              English LTR
            </button>
          </div>
        </div>

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              <GlobeIcon className="w-5 h-5 text-purple-700 dark:text-purple-300 shrink-0" />
              <span>{t.translationSetting}</span>
            </div>
            <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] mt-0.5">
              {adminLockedTranslationOff ? t.adminTranslationLock : t.translationDesc}
            </p>
          </div>
          <button
            type="button"
            disabled={adminLockedTranslationOff}
            onClick={() => onUpdateSettings({ translationEnabled: !translationActive })}
            className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-50 ${
              translationActive ? 'rf-btn-primary' : 'rf-surface-soft'
            }`}
          >
            {translationActive ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              <CaptionsIcon className="w-5 h-5 text-purple-700 dark:text-purple-300 shrink-0" />
              <span>{t.captionsSetting}</span>
            </div>
            <p className="text-xs text-purple-700/75 dark:text-purple-200/75 mt-0.5">
              {adminLockedCaptionsOff ? t.adminTranslationLock : t.captionsDesc}
            </p>
          </div>
          <button
            type="button"
            disabled={adminLockedCaptionsOff}
            onClick={() => onUpdateSettings({ captionsEnabled: !captionsActive })}
            className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-50 ${
              captionsActive ? 'rf-btn-primary' : 'rf-surface-soft'
            }`}
          >
            {captionsActive ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            {settings.theme === 'light' ? (
              <SunIcon className="w-5 h-5 text-amber-500" />
            ) : (
              <MoonIcon className="w-5 h-5 text-purple-400" />
            )}
            <span>{t.themeSetting}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl rf-surface-soft">
            <button
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-semibold ${
                settings.theme === 'dark' ? 'rf-btn-primary' : ''
              }`}
            >
              {t.themeDark}
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-semibold ${
                settings.theme === 'light' ? 'rf-btn-primary' : ''
              }`}
            >
              {t.themeLight}
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'auto' })}
              className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-semibold ${
                settings.theme === 'auto' ? 'rf-btn-primary' : ''
              }`}
            >
              {t.themeAuto}
            </button>
          </div>
        </div>

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold">{t.fontSizeSetting}</span>
          <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
            {(
              [
                ['sm', isAr ? 'صغير' : 'Small'],
                ['md', isAr ? 'متوسط' : 'Medium'],
                ['lg', isAr ? 'كبير' : 'Large'],
              ] as ['sm' | 'md' | 'lg', string][]
            ).map(([sz, label]) => (
              <button
                key={sz}
                onClick={() => onUpdateSettings({ fontSize: sz })}
                className={`min-h-[40px] px-3.5 py-1 rounded-lg text-xs font-semibold ${
                  settings.fontSize === sz ? 'rf-btn-primary' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* الصوت والمشغل */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-sm font-bold block">{t.soundSetting}</span>
            <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
              {isAr
                ? 'نغمات هادئة عند حفظ الإعدادات ووصول الإشعارات'
                : 'Subtle chimes for saving settings and incoming alerts'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playUISound('notify', true, settings.soundVolume)}
              className="min-h-[42px] px-3 py-1.5 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <VolumeIcon className="w-4 h-4 text-purple-700 dark:text-purple-300" />
              <span>{isAr ? 'تجربة' : 'Test'}</span>
            </button>
            <button
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold ${
                settings.soundEnabled ? 'rf-btn-primary' : 'rf-surface-soft'
              }`}
            >
              {settings.soundEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-purple-800/80 dark:text-purple-200/80">
            {t.volumeSetting}
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-tabular font-semibold opacity-75">
              {Math.round(settings.soundVolume * 100)}%
            </span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={settings.soundVolume}
              onChange={(e) => onUpdateSettings({ soundVolume: Number(e.target.value) })}
              style={{ '--range-pct': `${Math.round(((settings.soundVolume - 0.05) / 0.95) * 100)}%` } as React.CSSProperties}
              className="rf-range w-36 sm:w-40"
            />
          </div>
        </div>

        <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold">{t.defaultQualitySetting}</span>
          <select
            value={settings.defaultQuality}
            onChange={(e) => onUpdateSettings({ defaultQuality: e.target.value })}
            className="min-h-[42px] px-3.5 py-1.5 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] text-xs font-semibold"
          >
            <option value="Auto">{t.qualityAuto}</option>
            <option value="1080p60">1080p60</option>
            <option value="1080p">1080p</option>
            <option value="720p60">720p60</option>
            <option value="720p">720p</option>
            <option value="480p">480p</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-sm font-bold block">{t.smartContinuity}</span>
            <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
              {isAr
                ? 'تكييف الجودة تلقائياً لتفادي التقطيع دون إعادة تشغيل البث'
                : 'Adapts bitrate smoothly to prevent buffering without reloading the stream'}
            </span>
          </div>
          <button
            onClick={() => onUpdateSettings({ smartContinuity: !settings.smartContinuity })}
            className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
              settings.smartContinuity ? 'rf-btn-primary' : 'rf-surface-soft'
            }`}
          >
            {settings.smartContinuity ? 'ON' : 'OFF'}
          </button>
        </div>
      </section>

      {/* التخصيص والأدوات الإضافية (#70, #73, #74, #85, #88, #96, #97, #100) */}
      <ExtraSettingsTools
        lang={lang}
        onOpenTour={onOpenTour}
        onOpenFeedback={onOpenFeedback}
        onOpenLegal={onOpenLegal}
        onOpenViewerCard={onOpenViewerCard}
      />
    </div>
  );
};

interface ExtraSettingsToolsProps {
  lang: Language;
  onOpenTour?: () => void;
  onOpenFeedback?: () => void;
  onOpenLegal?: () => void;
  onOpenViewerCard?: () => void;
}

const ExtraSettingsTools: React.FC<ExtraSettingsToolsProps> = ({
  lang,
  onOpenTour,
  onOpenFeedback,
  onOpenLegal,
  onOpenViewerCard,
}) => {
  const isAr = lang === 'ar';
  const [extremeSaver, setExtremeSaver] = useState<boolean>(() => {
    try {
      return localStorage.getItem(EXTREME_SAVER_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [homeOrder, setHomeOrder] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(HOME_ORDER_KEY) || '[]') as string[];
      if (Array.isArray(raw) && raw.length === DEFAULT_HOME_ORDER.length) {
        const valid = raw.filter((k) => DEFAULT_HOME_ORDER.includes(k));
        if (valid.length === DEFAULT_HOME_ORDER.length) return valid;
      }
    } catch {
      // ignore
    }
    return DEFAULT_HOME_ORDER;
  });
  const [cacheNotice, setCacheNotice] = useState('');

  const sectionLabels: Record<string, string> = isAr
    ? {
        live: 'المباشرون الآن',
        featured: 'الأقسام السريعة',
        favorites: 'تابع المشاهدة',
        community: 'غير متصل · آخر بث',
      }
    : {
        live: 'Live Now',
        featured: 'Quick Sections',
        favorites: 'Continue Watching',
        community: 'Offline Directory',
      };

  const toggleExtremeSaver = () => {
    const next = !extremeSaver;
    setExtremeSaver(next);
    try {
      localStorage.setItem(EXTREME_SAVER_KEY, next ? '1' : '0');
      window.dispatchEvent(new Event('rf-extreme-saver-updated'));
    } catch {
      // ignore
    }
  };

  const moveOrder = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= homeOrder.length) return;
    const next = [...homeOrder];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setHomeOrder(next);
    try {
      localStorage.setItem(HOME_ORDER_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('rf-home-order-updated'));
    } catch {
      // ignore
    }
  };

  const handleClearCache = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      const tempKeys = [
        'rf_vod_pos_v1',
        'rf_net_quality_v1',
        'rf_offline_favs_v1',
      ];
      tempKeys.forEach((k) => localStorage.removeItem(k));
      setCacheNotice(
        isAr
          ? 'تم مسح الكاش المؤقت بنجاح مع الاحتفاظ بحسابك وإعداداتك.'
          : 'Temporary cache cleared while keeping your account and settings.'
      );
    } catch {
      setCacheNotice(isAr ? 'تعذر مسح الكاش في هذا المتصفح.' : 'Could not clear cache here.');
    }
    window.setTimeout(() => setCacheNotice(''), 4000);
  };

  return (
    <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-extrabold">
          {isAr ? 'التخصيص والأدوات الإضافية' : 'Extra Customization & Tools'}
        </h3>
      </div>

      {/* #73 وضع توفير البيانات الأقصى */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="text-sm font-bold block">
            {isAr ? 'وضع توفير البيانات الأقصى' : 'Extreme Data Saver'}
          </span>
          <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'يقلل من تحميل الصور المصغرة الإضافية والحركات لتوفير باقة الإنترنت.'
              : 'Reduces extra thumbnails and animations to save mobile data.'}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleExtremeSaver}
          className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
            extremeSaver ? 'rf-btn-primary' : 'rf-surface-soft'
          }`}
        >
          {extremeSaver ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* #97 ترتيب أقسام الصفحة الرئيسية */}
      <div className="space-y-2.5">
        <div className="text-sm font-bold">
          {isAr ? 'ترتيب أقسام الرئيسية' : 'Home Section Order'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {homeOrder.map((key, idx) => (
            <div
              key={key}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl rf-surface-soft text-xs font-bold"
            >
              <span className="truncate">
                {idx + 1}. {sectionLabels[key] || key}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveOrder(idx, -1)}
                  aria-label={isAr ? 'تحريك لأعلى' : 'Move up'}
                  className="min-w-[30px] min-h-[30px] rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={idx === homeOrder.length - 1}
                  onClick={() => moveOrder(idx, 1)}
                  aria-label={isAr ? 'تحريك لأسفل' : 'Move down'}
                  className="min-w-[30px] min-h-[30px] rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* #74 دليل التثبيت المخصص للآيفون والأندرويد */}
      <div className="space-y-2.5">
        <div className="text-sm font-bold">
          {isAr ? 'إضافة الموقع للشاشة الرئيسية' : 'Add Site to Home Screen'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl rf-surface-soft p-3.5 space-y-1">
            <div className="font-extrabold text-[#7A00FF] dark:text-[#C9A8FF]">
              iPhone (Safari)
            </div>
            <p className="opacity-85 leading-relaxed">
              {isAr
                ? 'اضغط زر المشاركة أسفل المتصفح ثم اختر «إضافة إلى الشاشة الرئيسية» للفتح السريع بملء الشاشة.'
                : 'Tap the Share button at the bottom of Safari, then select "Add to Home Screen".'}
            </p>
          </div>
          <div className="rounded-2xl rf-surface-soft p-3.5 space-y-1">
            <div className="font-extrabold text-[#047857] dark:text-[#2EE6A6]">
              Android (Chrome)
            </div>
            <p className="opacity-85 leading-relaxed">
              {isAr
                ? 'اضغط قائمة النقاط الثلاث أعلى المتصفح ثم اختر «تثبيت التطبيق» أو «إضافة للشاشة الرئيسية».'
                : 'Tap the three-dot menu in Chrome, then choose "Install app" or "Add to Home screen".'}
            </p>
          </div>
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* #85, #88, #96, #70, #100 أزرار سريعة */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleClearCache}
          className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold cursor-pointer"
        >
          {isAr ? 'مسح الكاش المؤقت' : 'Clear Local Cache'}
        </button>
        {onOpenViewerCard && (
          <button
            type="button"
            onClick={onOpenViewerCard}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold cursor-pointer"
          >
            {isAr ? 'بطاقة المشاهد للمشاركة' : 'Shareable Viewer Card'}
          </button>
        )}
        {onOpenTour && (
          <button
            type="button"
            onClick={onOpenTour}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold cursor-pointer"
          >
            {isAr ? 'إعادة الجولة التعريفية' : 'Replay Welcome Tour'}
          </button>
        )}
        {onOpenFeedback && (
          <button
            type="button"
            onClick={onOpenFeedback}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold cursor-pointer"
          >
            {isAr ? 'اقتراح أو بلاغ مع صور' : 'Feedback / Bug Report'}
          </button>
        )}
        {onOpenLegal && (
          <button
            type="button"
            onClick={onOpenLegal}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-bold cursor-pointer"
          >
            {isAr ? 'الخصوصية والشروط' : 'Privacy & Terms'}
          </button>
        )}
      </div>

      {cacheNotice && (
        <div className="rounded-xl bg-[#2EE6A6]/15 border border-[#2EE6A6]/35 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-[#2EE6A6]">
          {cacheNotice}
        </div>
      )}
    </section>
  );
};
