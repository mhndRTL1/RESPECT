import React from 'react';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { DownloadIcon, InfoIcon, RespectHexBadge, RespectLiveLockup, ShieldIcon } from './icons/CustomIcons';

export const AboutView: React.FC<{ lang: Language; onOpenShowcase?: () => void }> = ({
  lang,
  onOpenShowcase,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  return (
    <div className="space-y-6 max-w-4xl mx-auto rf-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <InfoIcon className="w-7 h-7 text-[#7A00FF] dark:text-[#C9A8FF]" />
          <h1 className="font-display-rf text-2xl font-bold">{t.aboutTitle}</h1>
        </div>
        {onOpenShowcase && (
          <button
            type="button"
            onClick={onOpenShowcase}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-extrabold flex items-center gap-2"
          >
            <DownloadIcon className="w-4 h-4" />
            <span>{isAr ? 'صور ومنشور X (معاينة وتنزيل)' : 'X Showcase Images'}</span>
          </button>
        )}
      </div>

      <section className="rf-surface rf-glass rounded-[18px] p-6 md:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-purple-200/40 dark:border-[#C9A8FF]/18">
          <RespectLiveLockup
            layout="horizontal"
            subtitleAr={isAr ? 'بثوث ريسبكت · الهوية الرسمية' : 'RESPECT LIVE · Official Arena'}
          />
          <RespectHexBadge sizePx={64} />
        </div>

        <h2 className="font-display-rf text-xl font-bold">
          {isAr ? 'عن منصة RESPECT LIVE (بثوث ريسبكت)' : 'About RESPECT LIVE'}
        </h2>
        <p className="text-sm md:text-base text-purple-900/80 dark:text-[#A9A3C2] leading-[1.8]">
          {isAr
            ? 'RESPECT LIVE (بثوث ريسبكت) هي منصة بث مباشر متكاملة (PWA) مصممة بهوية حبر داكن وتوهج نيون بنفسجي لمتابعة نجوم ريسبكت على Kick.com، وتجمع بين الاستمرارية الذكية للشبكات الضعيفة، المشاهدة المتعددة حتى 4 قنوات، إعادة البثوث، والمحادثة الحية.'
            : 'RESPECT LIVE is a full Progressive Web App crafted in high-contrast Ink Dark & Neon Violet identity for Respect creators on Kick.com, combining Smart Continuity adaptive streaming, 4-channel Multi-View, instant replays, and live chat.'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-[12px] rf-surface-soft space-y-1.5">
            <h3 className="font-bold text-sm text-[#170A2E] dark:text-white">
              {isAr ? 'وضع الاستمرارية الذكي (Buffer-First)' : 'Smart Continuity (Buffer-First)'}
            </h3>
            <p className="text-xs text-purple-800/75 dark:text-[#A9A3C2] leading-[1.75]">
              {isAr
                ? 'يراقب سرعة الاتصال وصحة المخزن المؤقت (10-15 ثانية مقدماً) ويبدّل الجودة بسلاسة تامة لتجنب التقطيع المفاجئ حتى على أضعف الشبكات.'
                : 'Monitors connection speed and buffer health (10-15s pre-buffer) to step video quality smoothly without buffering stalls even on weak networks.'}
            </p>
          </div>

          <div className="p-4 rounded-[12px] rf-surface-soft space-y-1.5">
            <h3 className="font-bold text-sm text-[#170A2E] dark:text-white">
              {isAr ? 'المشاهدة المتعددة والمزامنة السحابية' : 'Multi-View & Cloud Sync'}
            </h3>
            <p className="text-xs text-purple-800/75 dark:text-[#A9A3C2] leading-[1.75]">
              {isAr
                ? 'شاهد حتى 4 قنوات في وقت واحد مع كتم تلقائي لبقية القنوات عند التركيز على إحداها، ومزامنة قائمتك عبر أجهزتك.'
                : 'Watch up to 4 streams simultaneously with automatic muting for background slots and instant cross-device list sync.'}
            </p>
          </div>
        </div>
      </section>

      <section className="rf-surface rf-glass rounded-[18px] p-6 md:p-8 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="w-5 h-5 text-[#2EE6A6]" />
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'الخصوصية وحماية البيانات' : 'Privacy & Data Protection'}
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-purple-900/80 dark:text-[#A9A3C2] list-disc list-inside leading-[1.8]">
          <li>
            {isAr
              ? 'يتم عزل بيانات الهوية الحساسة (مثل البريد الإلكتروني) في مسار خاص محمي بقواعد أمان Firestore الصارمة ولا يمكن لأي مستخدم آخر الاطلاع عليها.'
              : 'Sensitive identity fields (such as email addresses) are isolated in a private Firestore subcollection accessible strictly to you and verified administrators.'}
          </li>
          <li>
            {isAr
              ? 'تتم معالجة طلبات البث والبحث عبر خادم المنصة الآمن دون كشف أي مفاتيح API في متصفح المستخدم.'
              : 'All live stream and search requests run securely through the platform server without exposing any API tokens in client code.'}
          </li>
          <li>
            {isAr
              ? 'يمكنك حذف أي قناة من مفضلتك أو مسح سجل المشاهدة أو تسجيل الخروج في أي وقت بنقرة واحدة.'
              : 'You can remove favorites, clear history, or sign out at any time with a single click.'}
          </li>
        </ul>
      </section>
    </div>
  );
};
