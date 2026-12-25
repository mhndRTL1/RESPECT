import React from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { Language, SiteConfig } from '../../types';
import {
  AdminToggleRow,
  CSS_SCRIPT_PRESETS,
  sanitizeCustomCss,
} from './adminShared';

interface AdminScriptsTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSave: (summary: string) => void;
}

export const AdminScriptsTab: React.FC<AdminScriptsTabProps> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSave,
}) => {
  const t = TRANSLATIONS[lang];
  const sanitizedPreview = sanitizeCustomCss(cfgForm.customCss);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave('Updated runtime scripts, CSS & advanced controls');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'السكربتات والمحرّكات والشريط الإخباري والتحكم المتقدم' : 'Runtime Scripts, Safe CSS, Ticker & Advanced Control'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'تحكم بكل سلوكيات المنصة الداخلية، محرك البث، الأنيميشن، الشريط الإخباري، الخطوط، SEO، وروابط المجتمع.'
              : 'Control internal site scripts, HLS engine parameters, CSS overrides, ticker, SEO metadata, and links.'}
          </p>
        </div>
        <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
          {savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : t.save}
        </button>
      </div>

      {/* 1. محرك السكربتات الداخلية */}
      <div className="space-y-3">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '1. التحكم الكامل بالسكربتات والعمليات الداخلية (Runtime Engines)' : '1. Runtime Behavioral Scripts'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptStreamPoller !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptStreamPoller: !(p.scriptStreamPoller !== false) }))}
            titleAr="سكربت الفحص التلقائي للقنوات (Auto-Poller)"
            titleEn="Auto Stream Poller Script"
            descAr="يجلب حالة جميع ستريمرز ريسبكت وأعداد المشاهدين تلقائياً بالخلفية"
            descEn="Periodically polls live channel status and viewer counts"
          />
          <AdminToggleRow
            isAr={isAr}
            value={Boolean(cfgForm.scriptHlsLowLatency)}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptHlsLowLatency: !p.scriptHlsLowLatency }))}
            titleAr="سكربت الكمون فائق الانخفاض (HLS Low-Latency)"
            titleEn="HLS Low-Latency Mode"
            descAr="يقلل تأخر البث عن الواقع إلى الحد الأدنى (مناسب للإنترنت السريع)"
            descEn="Reduces glass-to-glass stream latency for fast connections"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptHotkeys !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptHotkeys: !(p.scriptHotkeys !== false) }))}
            titleAr="سكربت اختصارات لوحة المفاتيح (Hotkeys)"
            titleEn="Keyboard Shortcuts Script"
            descAr="Ctrl+K و / للبحث السريع + Space/F/M/J/L/P بالمشغّل"
            descEn="Global Ctrl+K palette and player hotkeys"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptSoundFx !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptSoundFx: !(p.scriptSoundFx !== false) }))}
            titleAr="سكربت المؤثرات الصوتية التفاعلية (Web Audio)"
            titleEn="UI Audio Synth Script"
            descAr="أصوات الإشعارات وتنبيهات الأزرار عبر معالج الصوت المدمج"
            descEn="Audio feedback chimes on alerts and actions"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptLiveDocTitle !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptLiveDocTitle: !(p.scriptLiveDocTitle !== false) }))}
            titleAr="سكربت عنوان التبويب الحي (Dynamic Title)"
            titleEn="Live Browser Tab Title"
            descAr="يعرض عدد البثوث الحية أو اسم الستريمر في عنوان متصفح الزائر"
            descEn="Reflects active stream count or channel name in browser tab"
          />
          <AdminToggleRow
            isAr={isAr}
            value={Boolean(cfgForm.scriptRightClickGuard)}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptRightClickGuard: !p.scriptRightClickGuard }))}
            titleAr="سكربت حماية المشغّل والصور من النقر الأيمن"
            titleEn="Right-Click Media Protection"
            descAr="يمنع قائمة الزر الأيمن فوق الفيديو والصور المخصصة للزوار"
            descEn="Disables right-click context menu over video and placed images"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptAutoSnapshot !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptAutoSnapshot: !(p.scriptAutoSnapshot !== false) }))}
            titleAr="سكربت اللقطات الساعية التلقائية (Stats Cron)"
            titleEn="Hourly Stats Snapshot Script"
            descAr="يسجل لقطة تاريخية تلقائية لأعلى مشاهدات كل ساعة"
            descEn="Records hourly platform telemetry snapshot automatically"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptKickStatusSync !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptKickStatusSync: !(p.scriptKickStatusSync !== false) }))}
            titleAr="سكربت فحص المشاهدين داخل المشغّل"
            titleEn="In-Player Viewer Sync Script"
            descAr="يحدث عدد المشاهدين وحالة القناة الحي كل 90 ثانية داخل المشغّل"
            descEn="Refreshes viewer count inside active SmartPlayer every 90s"
          />
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.scriptSmoothScroll !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptSmoothScroll: !(p.scriptSmoothScroll !== false) }))}
            titleAr="سكربت التمرير الانسيابي (Smooth Scroll)"
            titleEn="Smooth Scroll Engine"
            descAr="تفعيل التمرير السلس في المتصفح عبر كامل صفحات المنصة"
            descEn="Enables smooth native page scrolling"
          />
          <AdminToggleRow
            isAr={isAr}
            value={Boolean(cfgForm.scriptReducedMotionForce)}
            onToggle={() => setCfgForm((p) => ({ ...p, scriptReducedMotionForce: !p.scriptReducedMotionForce }))}
            titleAr="فرض وضع توفير البطارية والأداء الفوري"
            titleEn="Force Zero-Motion Performance Mode"
            descAr="يعطل كل الحركات الثقيلة على كل الأجهزة لتحقيق أقصى سرعة استجابة"
            descEn="Disables motion animations globally across all devices"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs p-4 rounded-2xl rf-surface-soft">
          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'فترة التحديث التلقائي للبثوث (ثانية)' : 'Poller Interval (Seconds)'}</span>
              <span className="font-tabular">{cfgForm.pollIntervalSec ?? 90}s</span>
            </span>
            <input
              type="range"
              min={20}
              max={300}
              step={10}
              value={cfgForm.pollIntervalSec ?? 90}
              onChange={(e) => setCfgForm((p) => ({ ...p, pollIntervalSec: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'حجم المخزن المؤقت للـ HLS (ثانية)' : 'HLS Max Buffer (Seconds)'}</span>
              <span className="font-tabular">{cfgForm.hlsMaxBufferSec ?? 45}s</span>
            </span>
            <input
              type="range"
              min={15}
              max={90}
              step={5}
              value={cfgForm.hlsMaxBufferSec ?? 45}
              onChange={(e) => setCfgForm((p) => ({ ...p, hlsMaxBufferSec: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* 2. الخطوط والأبعاد والتمويه الزجاجي */}
      <div className="space-y-3">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '2. الخطوط، الاستدارة العامة، شدة الزجاج، وعرض الحاوية' : '2. Typography, Radii, Glass Blur & Max Width'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs p-4 rounded-2xl rf-surface-soft">
          <label className="space-y-1.5 block">
            <span className="font-bold">{isAr ? 'نوع الخط الأساسي' : 'Primary Font'}</span>
            <select
              value={cfgForm.fontBody || 'Tajawal'}
              onChange={(e) => setCfgForm((p) => ({ ...p, fontBody: e.target.value as SiteConfig['fontBody'] }))}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="Tajawal">Tajawal (الأصلي)</option>
              <option value="Cairo">Cairo (حديث)</option>
              <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic</option>
              <option value="system">System UI</option>
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'مقياس الخط (55% - 125%)' : 'Font Scale (55% - 125%)'}</span>
              <span className="font-tabular">{cfgForm.fontScalePct ?? 100}%</span>
            </span>
            <input
              type="range"
              min={55}
              max={125}
              step={1}
              value={cfgForm.fontScalePct ?? 100}
              onChange={(e) => setCfgForm((p) => ({ ...p, fontScalePct: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {[60, 70, 80, 90, 100, 115].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCfgForm((p) => ({ ...p, fontScalePct: val }))}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold font-tabular cursor-pointer ${
                    (cfgForm.fontScalePct ?? 100) === val
                      ? 'bg-[#7A00FF] text-white'
                      : 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-900 dark:text-purple-100'
                  }`}
                >
                  {val}%
                </button>
              ))}
            </div>
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'استدارة البطاقات' : 'Global Radius'}</span>
              <span className="font-tabular">{cfgForm.globalRadiusPx ?? 18}px</span>
            </span>
            <input
              type="range"
              min={0}
              max={32}
              value={cfgForm.globalRadiusPx ?? 18}
              onChange={(e) => setCfgForm((p) => ({ ...p, globalRadiusPx: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'ضبابية الزجاج' : 'Glass Blur'}</span>
              <span className="font-tabular">{cfgForm.glassBlurPx ?? 20}px</span>
            </span>
            <input
              type="range"
              min={0}
              max={36}
              value={cfgForm.glassBlurPx ?? 20}
              onChange={(e) => setCfgForm((p) => ({ ...p, glassBlurPx: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'عرض الموقع' : 'Max Width'}</span>
              <span className="font-tabular">{cfgForm.pageMaxWidthPx ?? 1280}px</span>
            </span>
            <input
              type="range"
              min={1080}
              max={1680}
              step={40}
              value={cfgForm.pageMaxWidthPx ?? 1280}
              onChange={(e) => setCfgForm((p) => ({ ...p, pageMaxWidthPx: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* 3. الشريط الإخباري + سلوك البدء + البطاقات الأوفلاين */}
      <div className="space-y-3">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '3. الشريط الإخباري المتحرك، صفحة البدء، والقنوات المغلقة' : '3. Live Ticker, Startup View & Offline Directory'}
        </h3>
        <div className="p-4 rounded-2xl rf-surface-soft space-y-4 text-xs">
          <AdminToggleRow
            isAr={isAr}
            value={Boolean(cfgForm.tickerEnabled)}
            onToggle={() => setCfgForm((p) => ({ ...p, tickerEnabled: !p.tickerEnabled }))}
            titleAr="تفعيل الشريط الإخباري المتحرك أعلى المنصة"
            titleEn="Enable Top Breaking Ticker Bar"
            descAr="شريط إخباري متدفق للأخبار العاجلة، البطولات، وتحديثات ريسبكت"
            descEn="Scrolling announcement ticker across the top header"
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'نص الشريط المتحرك (عربي)' : 'Ticker Text (AR)'}</span>
              <input
                type="text"
                maxLength={300}
                value={cfgForm.tickerTextAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, tickerTextAr: e.target.value }))}
                placeholder="مباشر الآن · تابع أقوى أحداث ريسبكت لحظة بلحظة"
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'نص الشريط المتحرك (إنجليزي)' : 'Ticker Text (EN)'}</span>
              <input
                type="text"
                maxLength={300}
                dir="ltr"
                value={cfgForm.tickerTextEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, tickerTextEn: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-bold flex justify-between">
                <span>{isAr ? 'سرعة الشريط (ثانية)' : 'Ticker Speed'}</span>
                <span className="font-tabular">{cfgForm.tickerSpeedSec ?? 24}s</span>
              </span>
              <input
                type="range"
                min={10}
                max={60}
                value={cfgForm.tickerSpeedSec ?? 24}
                onChange={(e) => setCfgForm((p) => ({ ...p, tickerSpeedSec: Number(e.target.value) }))}
                className="w-full accent-[#7A00FF]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-purple-300/15">
            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'الصفحة الافتراضية عند الدخول' : 'Startup Default Page'}</span>
              <select
                value={cfgForm.defaultView || 'home'}
                onChange={(e) => setCfgForm((p) => ({ ...p, defaultView: e.target.value as SiteConfig['defaultView'] }))}
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
              >
                <option value="home">{t.navHome}</option>
                <option value="player">{t.navPlayer}</option>
                <option value="stats">{t.navStats}</option>
                <option value="favorites">{t.navFavorites}</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'نص زر الهيرو الرئيسي (عربي)' : 'Hero CTA Text (AR)'}</span>
              <input
                type="text"
                maxLength={40}
                value={cfgForm.heroCtaLabelAr || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroCtaLabelAr: e.target.value }))}
                placeholder="شاهد البث الآن"
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'نص زر الهيرو (إنجليزي)' : 'Hero CTA Text (EN)'}</span>
              <input
                type="text"
                maxLength={40}
                dir="ltr"
                value={cfgForm.heroCtaLabelEn || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, heroCtaLabelEn: e.target.value }))}
                placeholder="Watch Live Now"
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">{isAr ? 'نص العلامة المائية في الفوتر/المشغّل' : 'Watermark Badge Text'}</span>
              <input
                type="text"
                maxLength={60}
                value={cfgForm.siteWatermarkText || ''}
                onChange={(e) => setCfgForm((p) => ({ ...p, siteWatermarkText: e.target.value }))}
                placeholder="RESPECT VIP"
                className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
            <AdminToggleRow
              isAr={isAr}
              value={Boolean(cfgForm.hideOfflineChannels)}
              onToggle={() => setCfgForm((p) => ({ ...p, hideOfflineChannels: !p.hideOfflineChannels }))}
              titleAr="إخفاء القنوات غير المتصلة"
              titleEn="Hide Offline Channels"
              descAr="عرض البثوث الحية فقط في الرئيسية"
              descEn="Show only live channels in Home"
            />
            <AdminToggleRow
              isAr={isAr}
              value={cfgForm.offlineGrayscale !== false}
              onToggle={() => setCfgForm((p) => ({ ...p, offlineGrayscale: !(p.offlineGrayscale !== false) }))}
              titleAr="تمييز القنوات غير المتصلة بهدوء"
              titleEn="Subtle Grayscale Offline"
              descAr="تدرج هادئ لصور القنوات الأوفلاين لتمييز المباشر"
              descEn="Mutes offline avatars relative to live creators"
            />
            <label className="space-y-1 block">
              <span className="font-bold flex justify-between">
                <span>{isAr ? 'شفافية بطاقات الأوفلاين' : 'Offline Card Opacity'}</span>
                <span className="font-tabular">{cfgForm.offlineCardOpacity ?? 88}%</span>
              </span>
              <input
                type="range"
                min={30}
                max={100}
                value={cfgForm.offlineCardOpacity ?? 88}
                onChange={(e) => setCfgForm((p) => ({ ...p, offlineCardOpacity: Number(e.target.value) }))}
                className="w-full accent-[#7A00FF]"
              />
            </label>
          </div>
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* 4. محرر CSS المباشر + سكربتات التحليلات */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display-rf text-base font-bold">
              {isAr ? '4. محرر CSS المخصص السريع + سكربتات التحليل (GA4 / GTM)' : '4. Safe Live CSS Injector & Analytics Scripts'}
            </h3>
            <p className="text-[11px] opacity-75">
              {isAr
                ? 'اكتب قواعد CSS لتعديل أي عنصر وتطبق فوراً بأمان، مع فلترة أي شيفرات ضارة تلقائياً.'
                : 'Write custom CSS rules applied live across all visitors with built-in sanitization.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CSS_SCRIPT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  setCfgForm((p) => ({
                    ...p,
                    customCss: `${(p.customCss || '').trim()}\n${preset.css}`.trim().slice(0, 4000),
                  }))
                }
                className="px-2.5 py-1 rounded-lg rf-surface-soft hover:bg-purple-500/20 text-[11px] font-bold"
              >
                + {isAr ? preset.labelAr : preset.labelEn}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={5}
          dir="ltr"
          maxLength={4000}
          value={cfgForm.customCss || ''}
          onChange={(e) => setCfgForm((p) => ({ ...p, customCss: e.target.value }))}
          placeholder={`/* Example */\n.rf-card-cinematic { border-width: 1.5px; }\n.rf-logo-text { letter-spacing: 0.04em; }`}
          className="w-full p-3.5 rounded-2xl bg-[#0D0D0F] text-emerald-300 border border-[#C9A8FF]/20 font-mono text-xs focus:outline-none focus:border-[#8C00FF]"
        />

        {cfgForm.customCss && sanitizedPreview !== cfgForm.customCss && (
          <div className="text-[11px] font-bold text-amber-400">
            {isAr
              ? 'ملاحظة: يتم تنقية أي تعليمات @import أو expression غير الآمنة تلقائياً عند الحفظ.'
              : 'Note: Unsafe CSS directives like @import or expression() are automatically stripped.'}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'معرّف Google Analytics 4 (اختياري)' : 'Google Analytics 4 ID (Optional)'}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={24}
              value={cfgForm.gaMeasurementId || ''}
              onChange={(e) => setCfgForm((p) => ({ ...p, gaMeasurementId: e.target.value.toUpperCase() }))}
              placeholder="G-XXXXXXXXXX"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 font-tabular"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'معرّف Google Tag Manager (اختياري)' : 'Google Tag Manager ID (Optional)'}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={24}
              value={cfgForm.gtmContainerId || ''}
              onChange={(e) => setCfgForm((p) => ({ ...p, gtmContainerId: e.target.value.toUpperCase() }))}
              placeholder="GTM-XXXXXXX"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 font-tabular"
            />
          </label>
        </div>
      </div>

      <div className="h-px bg-purple-200/70 dark:bg-purple-300/15" />

      {/* 5. SEO وروابط المجتمع المخصصة */}
      <div className="space-y-4">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '5. تحسين محركات البحث (SEO) وروابط المجتمع الخارجية' : '5. SEO Metadata & Custom Community Links'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'عنوان المتصفح الرئيسي (Title)' : 'SEO Browser Title'}</span>
            <input
              type="text"
              maxLength={100}
              value={cfgForm.seoTitle || ''}
              onChange={(e) => setCfgForm((p) => ({ ...p, seoTitle: e.target.value }))}
              placeholder="RESPECT ZONE — بثوث ريسبكت"
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'وصف المنصة لمحركات البحث' : 'Meta Description'}</span>
            <input
              type="text"
              maxLength={240}
              value={cfgForm.seoDescription || ''}
              onChange={(e) => setCfgForm((p) => ({ ...p, seoDescription: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'لون شريط المتصفح بالجوال (Theme-Color)' : 'Mobile Browser Theme Color'}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={cfgForm.themeMetaColor || cfgForm.accentColor || '#7A00FF'}
                onChange={(e) => setCfgForm((p) => ({ ...p, themeMetaColor: e.target.value }))}
                className="w-10 h-9 rounded-xl cursor-pointer bg-transparent"
              />
              <input
                type="text"
                dir="ltr"
                maxLength={20}
                value={cfgForm.themeMetaColor || cfgForm.accentColor || '#7A00FF'}
                onChange={(e) => setCfgForm((p) => ({ ...p, themeMetaColor: e.target.value }))}
                className="flex-1 px-3 py-2 rounded-xl rf-surface-soft font-tabular"
              />
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {([1, 2, 3] as const).map((idx) => {
            const lblKey = `customLink${idx}Label` as keyof SiteConfig;
            const urlKey = `customLink${idx}Url` as keyof SiteConfig;
            return (
              <div key={idx} className="p-3 rounded-2xl rf-surface-soft space-y-2">
                <div className="font-bold">
                  {isAr ? `رابط سريع #${idx} (ديسكورد / X / Kick)` : `Quick Link #${idx}`}
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={String(cfgForm[lblKey] || '')}
                  onChange={(e) => setCfgForm((p) => ({ ...p, [lblKey]: e.target.value }))}
                  placeholder={isAr ? 'اسم الزر (مثلاً: Discord)' : 'Label (e.g. Discord)'}
                  className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
                <input
                  type="url"
                  dir="ltr"
                  maxLength={300}
                  value={String(cfgForm[urlKey] || '')}
                  onChange={(e) => setCfgForm((p) => ({ ...p, [urlKey]: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
                />
              </div>
            );
          })}
        </div>
      </div>
    </form>
  );
};
