import React from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { Language, SiteConfig } from '../../types';
import { AdminToggleRow } from './adminShared';

interface AdminModulesTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSave: (summary: string) => void;
}

const MODULE_TOGGLES: {
  key: keyof SiteConfig;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}[] = [
  { key: 'enableChat', titleAr: 'الدردشة الحية بالمشغّل', titleEn: 'Live Player Chat', descAr: 'إظهار صندوق المحادثة أسفل وبجانب البث', descEn: 'Show live chat box in player' },
  { key: 'enableKickWsChat', titleAr: 'دمج محادثة Kick المباشرة', titleEn: 'Kick WebSocket Chat', descAr: 'سحب رسائل القناة الحية من Kick مباشرة', descEn: 'Stream live messages from Kick WS' },
  { key: 'enableMultiView', titleAr: 'المشاهدة المتعددة Multi-View', titleEn: 'Multi-View Grid', descAr: 'السماح بمشاهدة عدة قنوات معاً', descEn: 'Allow multi-channel viewing' },
  { key: 'enableStats', titleAr: 'صفحة الإحصائيات والترند', titleEn: 'Analytics Page', descAr: 'إظهار تبويب الإحصائيات والرسوم البيانية', descEn: 'Show analytics navigation & page' },
  { key: 'enableReplays', titleAr: 'إعادة البثوث واللقطات VODs', titleEn: 'Replays & Clips', descAr: 'تمكين مشاهدة تسجيلات البثوث واللقطات', descEn: 'Allow VODs and clips playback' },
  { key: 'enablePolls', titleAr: 'استطلاعات الرأي الحية', titleEn: 'Live Polls', descAr: 'إظهار بطاقة التصويت التفاعلية للجمهور', descEn: 'Show live community polls' },
  { key: 'enableAiMood', titleAr: 'اقتراح الستريمر حسب المزاج', titleEn: 'AI Mood Matcher', descAr: 'تفعيل أداة اختيار البث بالذكاء الاصطناعي', descEn: 'Show AI mood recommendation card' },
  { key: 'enableSearch', titleAr: 'البحث الفوري في الرئيسية', titleEn: 'Homepage Search', descAr: 'إظهار شريط البحث الحي والاختصار السريع', descEn: 'Show live Kick search bar' },
  { key: 'enableManualAdd', titleAr: 'إضافة أي قناة Kick يدوياً', titleEn: 'Manual Channel Add', descAr: 'السماح بإضافة أي اسم مستخدم Kick يدوياً', descEn: 'Allow users to add custom Kick slugs' },
  { key: 'enableFavorites', titleAr: 'صفحة الستريمرز المفضلين', titleEn: 'Favorites Page', descAr: 'تفعيل حفظ وإدارة قائمة الستريمرز', descEn: 'Enable favorites page & saving' },
  { key: 'enableAboutPage', titleAr: 'صفحة حول المنصة', titleEn: 'About & Privacy Page', descAr: 'إظهار رابط صفحة المعلومات والخصوصية', descEn: 'Show About page link in navigation' },
  { key: 'enableTranslation', titleAr: 'الترجمة التلقائية للمتصفح', titleEn: 'Auto-Translate Control', descAr: 'إتاحة زر تشغيل/إيقاف ترجمة المتصفح (عند الإيقاف تُقفل الترجمة تماماً)', descEn: 'Allow users to toggle browser auto-translation (when OFF, locked off site-wide)' },
  { key: 'showHeroSpotlight', titleAr: 'بطاقة البث الأبرز (Hero)', titleEn: 'Hero Spotlight', descAr: 'عرض البطاقة الملكية الكبيرة أعلى الرئيسية', descEn: 'Show top spotlight hero banner' },
  { key: 'showTrendingRow', titleAr: 'شريط الترند الصاعد الآن', titleEn: 'Rising Trending Row', descAr: 'عرض القنوات الصاعدة آخر ساعة', descEn: 'Show hourly rising streams shelf' },
  { key: 'showCategoriesBar', titleAr: 'شريط تصنيف الفئات', titleEn: 'Category Filter Bar', descAr: 'إظهار فلاتر الألعاب واللغات', descEn: 'Show category and language filters' },
  { key: 'showFeaturedRow', titleAr: 'قسم مختارات الإدارة', titleEn: 'Featured Streamers Row', descAr: 'إظهار شريط الستريمرز المثبتين من الإدارة', descEn: 'Show pinned featured streamers' },
  { key: 'showContinueWatching', titleAr: 'قسم تابع المشاهدة', titleEn: 'Continue Watching', descAr: 'إظهار آخر القنوات التي شاهدها العضو', descEn: 'Show recent watched channels row' },
  { key: 'showViewerCounts', titleAr: 'إظهار أعداد المشاهدين', titleEn: 'Show Viewer Counts', descAr: 'عرض أرقام المشاهدين المباشرة في كل مكان', descEn: 'Display viewer numbers across cards & player' },
  { key: 'guestCanWatch', titleAr: 'مشاهدة الزوار بدون حساب', titleEn: 'Guest Streaming Access', descAr: 'عند الإيقاف يُطلب تسجيل الدخول للمشاهدة', descEn: 'When OFF, guests must sign in to watch' },
  { key: 'allowRegistration', titleAr: 'فتح إنشاء حسابات جديدة', titleEn: 'Allow Registration', descAr: 'إتاحة زر تسجيل حساب جديد بالبريد الإلكتروني', descEn: 'Allow new email account signups' },
];

const PLAYER_TOGGLES: {
  key: keyof SiteConfig;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}[] = [
  { key: 'enableDvrSeek', titleAr: 'شريط التقديم والترجيع DVR', titleEn: 'DVR Time-Shift Seek', descAr: 'السماح للمشاهد بالترجيع والتقديم -10/+10', descEn: 'Allow -10s/+10s and timeline scrubbing' },
  { key: 'enablePlaybackSpeed', titleAr: 'التحكم بسرعة التشغيل', titleEn: 'Playback Speed Control', descAr: 'تفعيل سرعات 0.5x حتى 2x', descEn: 'Enable 0.5x to 2x playback speeds' },
  { key: 'enableAudioBoost', titleAr: 'مضخم الصوت ومعادل الصوت EQ', titleEn: 'Audio Boost & EQ', descAr: 'تفعيل تعزيز الصوت حتى 200% ووضع البودكاست', descEn: 'Enable up to 200% Web Audio boost' },
  { key: 'enableFrameSnapshot', titleAr: 'التقاط صورة من البث PNG', titleEn: 'Frame Snapshot Capture', descAr: 'السماح بحفظ لقطة فورية عالية الدقة', descEn: 'Allow instant frame PNG download' },
  { key: 'enableSleepTimer', titleAr: 'مؤقت الإيقاف التلقائي', titleEn: 'Sleep Timer', descAr: 'تفعيل إيقاف البث بعد 15-60 دقيقة', descEn: 'Enable automatic sleep timer' },
  { key: 'enableMiniPlayer', titleAr: 'المشغّل العائم أثناء التصفح', titleEn: 'Floating Mini-Player', descAr: 'استمرار البث في نافذة صغيرة عند تصفح الصفحات', descEn: 'Keep floating mini dock when browsing' },
  { key: 'enableCaptions', titleAr: 'الترجمة النصية والشريط السفلي (CC)', titleEn: 'Stream Captions (CC)', descAr: 'إتاحة زر تشغيل/إيقاف الترجمة النصية بالمشغل والإعدادات (عند الإيقاف تُعطل تماماً)', descEn: 'Allow CC captions toggle in player & settings (when OFF, disabled globally)' },
  { key: 'showStreamTelemetry', titleAr: 'مؤشرات المخزن والسرعة والحالة', titleEn: 'Stream Telemetry Readouts', descAr: 'إظهار البفر وسرعة الاتصال ومدة البث', descEn: 'Show buffer, speed, and uptime bar' },
];

export const AdminModulesTab: React.FC<AdminModulesTabProps> = ({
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
        onSave('Updated site modules & permissions');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'التحكم الكامل في كل صفحة وزر بالمنصة' : 'Full Site Modules & Access Matrix'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'فعّل أو أوقف أي قسم، صفحة، أداة، أو صلاحية زوار بنقرة واحدة.'
              : 'Enable or disable any section, page, feature, or guest capability instantly.'}
          </p>
        </div>
        <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
          {t.save}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {MODULE_TOGGLES.map((item) => {
          const val = cfgForm[item.key] !== false && Boolean(cfgForm[item.key] ?? true);
          return (
            <AdminToggleRow
              key={String(item.key)}
              isAr={isAr}
              value={val}
              onToggle={() => setCfgForm((p) => ({ ...p, [item.key]: !val }))}
              titleAr={item.titleAr}
              titleEn={item.titleEn}
              descAr={item.descAr}
              descEn={item.descEn}
            />
          );
        })}
      </div>

      <div className="p-4 rounded-2xl border border-amber-400/35 bg-amber-500/10 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-sm text-amber-700 dark:text-amber-300">
              {isAr ? 'وضع الصيانة الشامل للمنصة' : 'Global Maintenance Mode'}
            </div>
            <div className="opacity-80">
              {isAr
                ? 'يغلق الموقع للزوار والأعضاء برسالة مخصصة مع بقاء صلاحية الدخول كاملة للمؤسس والإدارة.'
                : 'Locks the app for non-admins with a custom notice while keeping Admin access intact.'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCfgForm((p) => ({ ...p, maintenanceMode: !p.maintenanceMode }))}
            className={`min-h-[38px] px-4 rounded-xl font-bold ${
              cfgForm.maintenanceMode ? 'bg-amber-500 text-purple-950' : 'rf-surface-soft'
            }`}
          >
            {cfgForm.maintenanceMode ? (isAr ? 'مفعّل حالياً' : 'MAINTENANCE ON') : isAr ? 'معطّل' : 'OFF'}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            maxLength={300}
            value={cfgForm.maintenanceMessageAr || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, maintenanceMessageAr: e.target.value }))}
            placeholder={isAr ? 'رسالة الصيانة بالعربية...' : 'Maintenance notice (AR)...'}
            className="px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#190836]/85 border border-amber-300/35"
          />
          <input
            type="text"
            maxLength={300}
            dir="ltr"
            value={cfgForm.maintenanceMessageEn || ''}
            onChange={(e) => setCfgForm((p) => ({ ...p, maintenanceMessageEn: e.target.value }))}
            placeholder="Maintenance notice (EN)..."
            className="px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#190836]/85 border border-amber-300/35"
          />
        </div>
      </div>
    </form>
  );
};

export const AdminPlayerTab: React.FC<AdminModulesTabProps> = ({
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
        onSave('Updated player policies');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'التحكم الكامل بمحرك التشغيل والأدوات المتقدمة' : 'Global Smart Player Engine Policies'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'اضبط سلوك hls.js، حدود الشاشات المتعددة، أدوات الصوت والصورة، والمشغل العائم.'
              : 'Configure hls.js stability limits, multi-view max slots, audio boost, DVR, and mini-player.'}
          </p>
        </div>
        <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
          {t.save}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الحد الأقصى لشاشات Multi-View' : 'Max Multi-View Slots'}</span>
          <select
            value={cfgForm.maxMultiViewSlots || 4}
            onChange={(e) => setCfgForm((p) => ({ ...p, maxMultiViewSlots: Number(e.target.value) }))}
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value={2}>2 {isAr ? 'شاشات' : 'Slots'}</option>
            <option value={3}>3 {isAr ? 'شاشات' : 'Slots'}</option>
            <option value={4}>4 {isAr ? 'شاشات' : 'Slots'}</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'نسبة عرض الفيديو الافتراضية' : 'Default Video Aspect'}</span>
          <select
            value={cfgForm.playerDefaultAspect || 'contain'}
            onChange={(e) =>
              setCfgForm((p) => ({ ...p, playerDefaultAspect: e.target.value as 'contain' | 'cover' }))
            }
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="contain">{t.aspectFit}</option>
            <option value="cover">{t.aspectFill}</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'الجودة الافتراضية للمنصة' : 'Global Default Quality'}</span>
          <select
            value={cfgForm.playerDefaultQuality || 'Auto'}
            onChange={(e) => setCfgForm((p) => ({ ...p, playerDefaultQuality: e.target.value }))}
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
          >
            <option value="Auto">{t.qualityAuto}</option>
            <option value="1080p60">1080p60</option>
            <option value="1080p">1080p</option>
            <option value="720p60">720p60</option>
            <option value="720p">720p</option>
            <option value="480p">480p</option>
          </select>
        </label>

        <label className="space-y-1.5 block">
          <span className="font-bold">{isAr ? 'محاولات إعادة الاتصال التلقائي' : 'Auto Reconnect Retries'}</span>
          <input
            type="number"
            min={0}
            max={20}
            value={cfgForm.autoReconnectLimit ?? 8}
            onChange={(e) =>
              setCfgForm((p) => ({ ...p, autoReconnectLimit: Math.min(20, Math.max(0, Number(e.target.value))) }))
            }
            className="w-full px-3 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 font-tabular"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {PLAYER_TOGGLES.map((item) => {
          const val = cfgForm[item.key] !== false && Boolean(cfgForm[item.key] ?? true);
          return (
            <AdminToggleRow
              key={String(item.key)}
              isAr={isAr}
              value={val}
              onToggle={() => setCfgForm((p) => ({ ...p, [item.key]: !val }))}
              titleAr={item.titleAr}
              titleEn={item.titleEn}
              descAr={item.descAr}
              descEn={item.descEn}
            />
          );
        })}
      </div>
    </form>
  );
};
