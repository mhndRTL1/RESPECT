import React from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { Language, SiteConfig, ThemeMode, UserSettings } from '../../types';
import { AdminToggleRow, ANNOUNCEMENT_TEMPLATES, COLOR_PRESETS } from './adminShared';

interface AdminConfigTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSave: (summary: string) => void;
}

export const AdminBrandTab: React.FC<AdminConfigTabProps> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSave,
}) => {
  const t = TRANSLATIONS[lang];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave('Updated brand & announcements');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'الهوية والشعار ونصوص الواجهة الرئيسية' : 'Brand Identity, Hero Spotlight & Footer'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'غيّر اسم المنصة، الشعار الفرعي، نصوص البطاقة الملكية، ونص الفوتر لحظياً.'
              : 'Customize platform name, taglines, spotlight copy, and footer text live.'}
          </p>
        </div>
        <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
          {t.save}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'اسم المنصة (Brand Name)' : 'Platform Name'}</span>
          <input
            type="text"
            maxLength={60}
            value={cfgForm.siteName}
            onChange={(e) => setCfgForm((p) => ({ ...p, siteName: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'قناة الهيرو المخصصة في الرئيسية (اختياري)' : 'Pinned Hero Channel Slug (Optional)'}</span>
          <input
            type="text"
            maxLength={64}
            dir="ltr"
            value={cfgForm.heroChannelSlug || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, heroChannelSlug: e.target.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
            placeholder={isAr ? 'اتركه فارغاً لاختيار أعلى بث حي تلقائياً' : 'Leave empty to auto-pick top live stream'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الوسم الترحيبي بالعربية (Hero Badge)' : 'Hero Badge (Arabic)'}</span>
          <input
            type="text"
            maxLength={80}
            value={cfgForm.heroBadgeAr || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, heroBadgeAr: e.target.value }))}
            placeholder="بث مباشر 24/7"
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الوسم الترحيبي بالإنجليزية' : 'Hero Badge (English)'}</span>
          <input
            type="text"
            maxLength={80}
            dir="ltr"
            value={cfgForm.heroBadgeEn || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, heroBadgeEn: e.target.value }))}
            placeholder="LIVE SPOTLIGHT"
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'عنوان بديل للبطاقة الملكية (عربي)' : 'Hero Title Override (AR)'}</span>
          <input
            type="text"
            maxLength={140}
            value={cfgForm.heroTitleAr || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, heroTitleAr: e.target.value }))}
            placeholder={isAr ? 'يظهر فوق عنوان البث عند تعبئته' : 'Overrides spotlight headline when set'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'عنوان بديل للبطاقة الملكية (إنجليزي)' : 'Hero Title Override (EN)'}</span>
          <input
            type="text"
            maxLength={140}
            dir="ltr"
            value={cfgForm.heroTitleEn || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, heroTitleEn: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الوصف التعريفي أسفل العنوان (عربي)' : 'Tagline / Subtitle (Arabic)'}</span>
          <input
            type="text"
            maxLength={140}
            value={cfgForm.taglineAr || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, taglineAr: e.target.value }))}
            placeholder="جميع ستريمرز ريسبكت في مكان واحد."
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الوصف التعريفي أسفل العنوان (إنجليزي)' : 'Tagline / Subtitle (English)'}</span>
          <input
            type="text"
            maxLength={140}
            dir="ltr"
            value={cfgForm.taglineEn || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, taglineEn: e.target.value }))}
            placeholder="All Respect Community streamers in one unified hub."
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الشعار الوصفي في الفوتر (عربي)' : 'Footer Text (Arabic)'}</span>
          <input
            type="text"
            maxLength={180}
            value={cfgForm.footerTextAr || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, footerTextAr: e.target.value }))}
            placeholder="منصة البث المباشر العربية · بثوث حقيقية لحظة بلحظة"
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الشعار الوصفي في الفوتر (إنجليزي)' : 'Footer Text (English)'}</span>
          <input
            type="text"
            maxLength={180}
            dir="ltr"
            value={cfgForm.footerTextEn || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, footerTextEn: e.target.value }))}
            placeholder="Real-Time Kick Streaming Studio"
            className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
          />
        </label>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* شريط الإعلان أعلى الصفحة الرئيسية */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display-rf text-base font-bold">
            {isAr ? 'شريط الإعلان العلوي بالصفحة الرئيسية' : 'Top Homepage Announcement Banner'}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {ANNOUNCEMENT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  setCfgForm((p) => ({
                    ...p,
                    announcementAr: tpl.ar,
                    announcementEn: tpl.en,
                    announcementType: tpl.type,
                  }))
                }
                className="px-2.5 py-1 rounded-lg rf-surface-soft hover:bg-purple-500/20 text-[11px] font-semibold"
              >
                + {isAr ? tpl.labelAr : tpl.labelEn}
              </button>
            ))}
            {(cfgForm.announcementAr || cfgForm.announcementEn) && (
              <button
                type="button"
                onClick={() =>
                  setCfgForm((p) => ({
                    ...p,
                    announcementAr: '',
                    announcementEn: '',
                    announcementLink: '',
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-bold"
              >
                {isAr ? 'مسح الإعلان' : 'Clear'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1.5 block">
            <span className="font-bold">{isAr ? 'نص الإعلان بالعربية' : 'Announcement (Arabic)'}</span>
            <input
              type="text"
              maxLength={240}
              value={cfgForm.announcementAr}
              onChange={(e) => setCfgForm((p) => ({ ...p, announcementAr: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold">{isAr ? 'نص الإعلان بالإنجليزية' : 'Announcement (English)'}</span>
            <input
              type="text"
              maxLength={240}
              dir="ltr"
              value={cfgForm.announcementEn}
              onChange={(e) => setCfgForm((p) => ({ ...p, announcementEn: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold">{isAr ? 'نمط ولون الإعلان' : 'Banner Style'}</span>
            <select
              value={cfgForm.announcementType || 'royal'}
              onChange={(e) =>
                setCfgForm((p) => ({
                  ...p,
                  announcementType: e.target.value as SiteConfig['announcementType'],
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="royal">{isAr ? 'بنفسجي ملكي (Royal)' : 'Royal Violet'}</option>
              <option value="gold">{isAr ? 'ذهبي VIP (Gold)' : 'Gold VIP'}</option>
              <option value="warning">{isAr ? 'تحذير برتقالي (Warning)' : 'Amber Warning'}</option>
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold">{isAr ? 'رابط أو اسم قناة عند الضغط (اختياري)' : 'Target URL or Channel Slug (Optional)'}</span>
            <input
              type="text"
              maxLength={300}
              dir="ltr"
              value={cfgForm.announcementLink || ''}
              onChange={(e) => setCfgForm((p) => ({ ...p, announcementLink: e.target.value }))}
              placeholder="https://... or drb7h"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>
        </div>
      </div>
    </form>
  );
};

export const AdminThemeTab: React.FC<
  AdminConfigTabProps & {
    onApplyDefaultsToSession?: (patch: Partial<UserSettings>) => void;
    onToast: (title: string, body: string) => void;
  }
> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSave,
  onApplyDefaultsToSession,
  onToast,
}) => {
  const t = TRANSLATIONS[lang];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave('Updated global colors & layout');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'تخصيص الألوان الملكية وتخطيط الشبكة' : 'Global Colors, Theme & Grid Layout'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'اختر أي باليت جاهزة أو حدد اللون الرئيسي والثانوي بحرية لتتغير كامل أزرار وتوهج المنصة.'
              : 'Pick a curated theme palette or custom colors to transform buttons and glows site-wide.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onApplyDefaultsToSession && (
            <button
              type="button"
              onClick={() => {
                onApplyDefaultsToSession({
                  theme: cfgForm.defaultTheme || 'dark',
                  language: cfgForm.defaultLanguage || 'ar',
                  defaultQuality: cfgForm.playerDefaultQuality || 'Auto',
                });
                onToast(
                  isAr ? 'تم التطبيق على جلستك' : 'Applied to your session',
                  isAr ? 'تم تحديث مظهر ولغة متصفحك فوراً.' : 'Updated your current browser theme & language.'
                );
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-surface-soft hover:border-purple-400/60 text-xs font-bold"
            >
              {isAr ? 'تطبيق على متصفحي الآن' : 'Apply to My Browser'}
            </button>
          )}
          <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
            {savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : t.save}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {COLOR_PRESETS.map((preset) => {
          const active =
            cfgForm.accentColor.toLowerCase() === preset.primary.toLowerCase() &&
            (cfgForm.secondaryColor || '#8C00FF').toLowerCase() === preset.secondary.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                setCfgForm((p) => ({
                  ...p,
                  accentColor: preset.primary,
                  secondaryColor: preset.secondary,
                }))
              }
              className={`p-3 rounded-2xl border text-start transition-all ${
                active
                  ? 'border-amber-400 bg-purple-600/20 shadow-lg'
                  : 'rf-surface-soft hover:border-purple-400/50'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-2">
                <span className="w-5 h-5 rounded-lg" style={{ backgroundColor: preset.primary }} />
                <span className="w-5 h-5 rounded-lg" style={{ backgroundColor: preset.secondary }} />
              </div>
              <div className="text-xs font-bold truncate">{isAr ? preset.nameAr : preset.nameEn}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'اللون الأساسي (--rf-primary)' : 'Primary Color'}</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={cfgForm.accentColor}
              onChange={(e) => setCfgForm((p) => ({ ...p, accentColor: e.target.value }))}
              className="w-11 h-10 rounded-xl cursor-pointer bg-transparent"
            />
            <input
              type="text"
              maxLength={20}
              value={cfgForm.accentColor}
              onChange={(e) => setCfgForm((p) => ({ ...p, accentColor: e.target.value }))}
              dir="ltr"
              className="flex-1 px-3 py-2 rounded-xl rf-surface-soft font-tabular"
            />
          </div>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'اللون الثانوي (--rf-secondary)' : 'Secondary Glow'}</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={cfgForm.secondaryColor || '#8C00FF'}
              onChange={(e) => setCfgForm((p) => ({ ...p, secondaryColor: e.target.value }))}
              className="w-11 h-10 rounded-xl cursor-pointer bg-transparent"
            />
            <input
              type="text"
              maxLength={20}
              value={cfgForm.secondaryColor || '#8C00FF'}
              onChange={(e) => setCfgForm((p) => ({ ...p, secondaryColor: e.target.value }))}
              dir="ltr"
              className="flex-1 px-3 py-2 rounded-xl rf-surface-soft font-tabular"
            />
          </div>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'المظهر الافتراضي للزوار' : 'Default Guest Theme'}</span>
          <select
            value={cfgForm.defaultTheme || 'dark'}
            onChange={(e) => setCfgForm((p) => ({ ...p, defaultTheme: e.target.value as ThemeMode }))}
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="dark">{t.themeDark}</option>
            <option value="light">{t.themeLight}</option>
            <option value="auto">{t.themeAuto}</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'اللغة الافتراضية' : 'Default Language'}</span>
          <select
            value={cfgForm.defaultLanguage || 'ar'}
            onChange={(e) => setCfgForm((p) => ({ ...p, defaultLanguage: e.target.value as Language }))}
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="ar">العربية RTL</option>
            <option value="en">English LTR</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'عدد القنوات بكل صف (Desktop)' : 'Cards Per Row'}</span>
          <select
            value={cfgForm.streamsPerRow || 4}
            onChange={(e) => setCfgForm((p) => ({ ...p, streamsPerRow: Number(e.target.value) }))}
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value={2}>2 {isAr ? 'بطاقات' : 'Cards'}</option>
            <option value={3}>3 {isAr ? 'بطاقات' : 'Cards'}</option>
            <option value={4}>4 {isAr ? 'بطاقات' : 'Cards'}</option>
            <option value={5}>5 {isAr ? 'بطاقات' : 'Cards'}</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'كثافة البطاقات' : 'Card Density'}</span>
          <select
            value={cfgForm.cardDensity || 'comfortable'}
            onChange={(e) =>
              setCfgForm((p) => ({ ...p, cardDensity: e.target.value as 'comfortable' | 'compact' }))
            }
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="comfortable">{isAr ? 'مريح (Comfortable)' : 'Comfortable'}</option>
            <option value="compact">{isAr ? 'مضغوط (Compact)' : 'Compact'}</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الترتيب الافتراضي للرئيسية' : 'Default Home Sort'}</span>
          <select
            value={cfgForm.defaultHomeSort || 'viewers'}
            onChange={(e) =>
              setCfgForm((p) => ({ ...p, defaultHomeSort: e.target.value as 'viewers' | 'recent' }))
            }
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="viewers">{t.sortViewers}</option>
            <option value="recent">{t.sortRecent}</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <AdminToggleRow
          isAr={isAr}
          value={cfgForm.enableGlass !== false}
          onToggle={() => setCfgForm((p) => ({ ...p, enableGlass: !(p.enableGlass !== false) }))}
          titleAr="التأثير الزجاجي الفاخر (Glassmorphism)"
          titleEn="Glassmorphism Blur"
          descAr="تفعيل الضبابية الزجاجية للبطاقات والقوائم"
          descEn="Enable frosted glass backdrop blur"
        />
        <AdminToggleRow
          isAr={isAr}
          value={cfgForm.enableAnimations !== false}
          onToggle={() => setCfgForm((p) => ({ ...p, enableAnimations: !(p.enableAnimations !== false) }))}
          titleAr="الحركات والانتقالات السلسة"
          titleEn="Smooth Animations"
          descAr="تعطيله يجعل الواجهة فورية بالكامل للأجهزة الضعيفة"
          descEn="Disable for instant zero-motion mode"
        />
      </div>
    </form>
  );
};
