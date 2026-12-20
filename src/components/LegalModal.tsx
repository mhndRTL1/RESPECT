import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { Language } from '../types';

interface LegalModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;
  const isAr = lang === 'ar';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[82vh] flex flex-col rounded-3xl bg-[#151220] border border-[#9730FF]/40 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-white font-extrabold text-sm">
            <ShieldCheck className="w-4 h-4 text-[#2EE6A6]" />
            <span>{isAr ? 'سياسة الخصوصية وشروط الاستخدام' : 'Privacy Policy & Terms of Service'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[34px] min-h-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          {isAr ? (
            <>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">1. البيانات التي نجمعها</h3>
                <p>
                  نحتفظ فقط ببيانات حسابك الأساسية عند تسجيل الدخول (الاسم، البريد، الصورة الرمزية) وتفضيلاتك المحلية مثل القنوات المفضلة وإعدادات المشغّل. لا نبيع بياناتك أو نشاركها مع أي طرف إعلاني.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">2. البث المباشر والمحتوى</h3>
                <p>
                  تُعرض البثوث والمقاطع مباشرة من مصادرها العامة على منصة Kick وفقاً لشروطها. تقع مسؤولية الرسائل والمرفقات التي ينشرها الأعضاء في المجتمع على أصحابها.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">3. قواعد المجتمع والإشراف</h3>
                <p>
                  يُمنع السبام، الإساءة، نشر الروابط المشبوهة، أو انتحال الشخصيات. يحق لفريق الإشراف أرشفة أو حذف الرسائل المخالفة (تُحذف المؤرشفة نهائياً بعد 7 أيام) أو كتم الحساب عند تكرار المخالفة.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">4. حذف البيانات</h3>
                <p>
                  يمكنك مسح الذاكرة المؤقتة المحلية في أي وقت من الإعدادات، أو طلب حذف حسابك عبر التواصل مع الإدارة من نموذج الاقتراحات والملاحظات.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">1. Data We Store</h3>
                <p>
                  We only store essential account info when you sign in (name, email, avatar) and your local preferences such as favorite channels and player settings. We never sell personal data.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">2. Live Streams & Content</h3>
                <p>
                  Live streams and replays are embedded from public Kick sources. Community messages, voice notes, and uploaded images are the responsibility of their authors.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-white">3. Moderation & Safety</h3>
                <p>
                  Spam, harassment, phishing links, and impersonation are prohibited. Moderators may archive violating messages (permanently deleted after 7 days) or apply temporary mutes.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
