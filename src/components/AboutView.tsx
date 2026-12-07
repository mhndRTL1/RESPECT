import React from 'react';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { InfoIcon, ShieldIcon } from './icons/CustomIcons';

export const AboutView: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  return (
    <div className="space-y-6 max-w-4xl mx-auto rf-enter">
      <div className="flex items-center gap-2.5">
        <InfoIcon className="w-7 h-7 text-purple-700 dark:text-purple-300" />
        <h1 className="font-display-rf text-2xl font-bold">{t.aboutTitle}</h1>
      </div>

      <section className="rf-surface rf-glass rounded-3xl p-6 md:p-8 space-y-4">
        <h2 className="font-display-rf text-xl font-bold">
          {isAr ? 'عن منصة RESPECT FANS' : 'About RESPECT FANS'}
        </h2>
        <p className="text-sm md:text-base text-purple-900/80 dark:text-purple-100/85 leading-relaxed">
          {isAr
            ? 'RESPECT FANS هو تطبيق ويب متكامل (PWA) مصمم خصيصاً لمتابعي البث المباشر على منصة Kick.com، يجمع بين الواجهة العربية الفاخرة RTL والأداء فائق السرعة مع تقنية الاستمرارية الذكية والمشاهدة المتعددة.'
            : 'RESPECT FANS is a full Progressive Web App crafted for Kick.com viewers, combining luxury RTL Arabic and English interfaces with Smart Continuity adaptive streaming and 4-channel Multi-View.'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-2xl rf-surface-soft space-y-1.5">
            <h3 className="font-bold text-sm">
              {isAr ? 'وضع الاستمرارية الذكي (Buffer-First)' : 'Smart Continuity (Buffer-First)'}
            </h3>
            <p className="text-xs text-purple-800/75 dark:text-purple-200/80 leading-relaxed">
              {isAr
                ? 'يراقب سرعة الاتصال وصحة المخزن المؤقت (10-15 ثانية مقدماً) ويبدّل الجودة بسلاسة تامة لتجنب التقطيع المفاجئ.'
                : 'Monitors connection speed and buffer health (10-15s pre-buffer) to step video quality smoothly without buffering stalls.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl rf-surface-soft space-y-1.5">
            <h3 className="font-bold text-sm">
              {isAr ? 'المشاهدة المتعددة والمزامنة السحابية' : 'Multi-View & Cloud Sync'}
            </h3>
            <p className="text-xs text-purple-800/75 dark:text-purple-200/80 leading-relaxed">
              {isAr
                ? 'شاهد حتى 4 قنوات في وقت واحد مع كتم تلقائي لبقية القنوات عند التركيز على إحداها، ومزامنة قائمتك عبر أجهزتك.'
                : 'Watch up to 4 streams simultaneously with automatic muting for background slots and instant cross-device list sync.'}
            </p>
          </div>
        </div>
      </section>

      <section className="rf-surface rf-glass rounded-3xl p-6 md:p-8 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="w-5 h-5 text-emerald-500" />
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'الخصوصية وحماية البيانات' : 'Privacy & Data Protection'}
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-purple-900/80 dark:text-purple-100/85 list-disc list-inside leading-relaxed">
          <li>
            {isAr
              ? 'يتم عزل بيانات الهوية الحساسة (مثل البريد الإلكتروني) في مسار خاص محمي بقواعد أمان Firestore الصارمة ولا يمكن لأي مستخدم آخر الاطلاع عليها.'
              : 'Sensitive identity fields (such as email addresses) are isolated in a private Firestore subcollection accessible strictly to you and verified administrators.'}
          </li>
          <li>
            {isAr
              ? 'تتم معالجة طلبات البث والبحث عبر خادم بروكسي آمن دون كشف أي مفاتيح API في متصفح المستخدم.'
              : 'All Kick API proxy requests run securely through the backend server without exposing any API tokens in client code.'}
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
