import React from 'react';
import { User } from 'firebase/auth';
import { Language, SiteConfig, UserProfile, UserSettings } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { playUISound } from '../lib/audio';
import {
  CaptionsIcon,
  CheckIcon,
  GlobeIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserAvatar,
  UserEditIcon,
  VolumeIcon,
} from './icons/CustomIcons';

interface SettingsViewProps {
  settings: UserSettings;
  siteConfig?: SiteConfig;
  user: User | null;
  profile: UserProfile | null;
  lang: Language;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSignOut: () => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  siteConfig,
  user,
  profile,
  lang,
  onUpdateSettings,
  onSignOut,
  onOpenAuth,
  onOpenProfile,
}) => {
  const t = TRANSLATIONS[lang];
  const adminLockedTranslationOff = siteConfig?.enableTranslation === false;
  const adminLockedCaptionsOff = siteConfig?.enableCaptions === false;
  const translationActive = !adminLockedTranslationOff && settings.translationEnabled === true;
  const captionsActive = !adminLockedCaptionsOff && settings.captionsEnabled === true;

  return (
    <div className="space-y-6 max-w-3xl mx-auto rf-enter">
      <div className="flex items-center gap-2.5">
        <SettingsIcon className="w-6 h-6 text-[#7A00FF] dark:text-[#C9A8FF]" />
        <h1 className="font-display-rf text-2xl font-extrabold text-[#170A2E] dark:text-white leading-snug">{t.settingsTitle}</h1>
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
                  : lang === 'ar'
                    ? 'زائر (غير مسجل)'
                    : 'Guest'}
              </span>
              {user?.emailVerified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  <CheckIcon className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'موثق' : 'Verified'}</span>
                </span>
              )}
            </div>
            <div className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
              {user
                ? `@${profile?.username || 'user'} · ${user.email}`
                : lang === 'ar'
                  ? 'سجّل الدخول لمزامنة المفضلة والإعدادات بين أجهزتك'
                  : 'Sign in to sync favorites and settings across devices'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user && (
            <button
              onClick={onOpenProfile}
              className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-600 hover:text-white transition-colors"
            >
              <UserEditIcon className="w-4 h-4" />
              <span>{t.navProfile}</span>
            </button>
          )}
          {user ? (
            <button
              onClick={onSignOut}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/15 transition-colors"
            >
              {t.signOut}
            </button>
          ) : (
            <button
              onClick={onOpenAuth}
              className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-semibold"
            >
              {t.signIn}
            </button>
          )}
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
              className={`min-h-[36px] px-4 py-1 rounded-lg text-xs font-semibold ${
                settings.language === 'ar' ? 'rf-btn-primary' : ''
              }`}
            >
              العربية RTL
            </button>
            <button
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`min-h-[36px] px-4 py-1 rounded-lg text-xs font-semibold ${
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
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-50 ${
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
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-50 ${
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
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold ${
                settings.theme === 'dark' ? 'rf-btn-primary' : ''
              }`}
            >
              {t.themeDark}
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold ${
                settings.theme === 'light' ? 'rf-btn-primary' : ''
              }`}
            >
              {t.themeLight}
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'auto' })}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold ${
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
                ['sm', lang === 'ar' ? 'صغير' : 'Small'],
                ['md', lang === 'ar' ? 'متوسط' : 'Medium'],
                ['lg', lang === 'ar' ? 'كبير' : 'Large'],
              ] as ['sm' | 'md' | 'lg', string][]
            ).map(([sz, label]) => (
              <button
                key={sz}
                onClick={() => onUpdateSettings({ fontSize: sz })}
                className={`min-h-[36px] px-3.5 py-1 rounded-lg text-xs font-semibold ${
                  settings.fontSize === sz ? 'rf-btn-primary' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* الصوت والمشغل والإشعارات */}
      <section className="rf-surface rf-glass rounded-3xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-sm font-bold block">{t.soundSetting}</span>
            <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
              {lang === 'ar'
                ? 'نغمات هادئة عند حفظ الإعدادات وإضافة الستريمرز'
                : 'Subtle tones for saving preferences and adding streamers'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playUISound('notify', true, settings.soundVolume)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft hover:bg-purple-500/15 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <VolumeIcon className="w-4 h-4 text-purple-700 dark:text-purple-300" />
              <span>{lang === 'ar' ? 'تجربة' : 'Test'}</span>
            </button>
            <button
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold ${
                settings.soundEnabled
                  ? 'rf-btn-primary'
                  : 'rf-surface-soft'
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
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-purple-200/80 dark:border-purple-300/20 bg-white dark:bg-[#26104C] text-xs font-semibold"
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
              {lang === 'ar'
                ? 'تكييف الجودة تلقائياً لتفادي التقطيع دون إعادة تشغيل البث'
                : 'Adapts bitrate smoothly to prevent buffering without reloading the stream'}
            </span>
          </div>
          <button
            onClick={() => onUpdateSettings({ smartContinuity: !settings.smartContinuity })}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
              settings.smartContinuity
                ? 'rf-btn-primary'
                : 'rf-surface-soft'
            }`}
          >
            {settings.smartContinuity ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-sm font-bold block">{t.pushSetting}</span>
            <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
              {lang === 'ar'
                ? 'تنبيهات فورية فور بدء بث أي ستريمر في مفضلتك'
                : 'Instant alerts whenever a favorited streamer goes live'}
            </span>
          </div>
          <button
            onClick={() => onUpdateSettings({ pushNotifications: !settings.pushNotifications })}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
              settings.pushNotifications
                ? 'rf-btn-primary'
                : 'rf-surface-soft'
            }`}
          >
            {settings.pushNotifications ? 'ON' : 'OFF'}
          </button>
        </div>
      </section>
    </div>
  );
};
