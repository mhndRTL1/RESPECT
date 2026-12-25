import React, { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { CloseIcon, DownloadIcon } from './icons/CustomIcons';

export const PWAInstallButton: React.FC<{
  lang: Language;
  showLabel?: boolean;
  compact?: boolean;
}> = ({ lang, showLabel = false, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  // Hide completely once installed as a standalone PWA
  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={isAr ? 'تثبيت RESPECT ZONE كتطبيق على جهازك' : 'Install RESPECT ZONE app'}
        aria-label={isAr ? 'تثبيت التطبيق' : 'Install App'}
        className={`rounded-xl bg-gradient-to-l from-[#7A00FF] to-[#9B30FF] hover:brightness-110 text-white border border-white/20 shadow-[0_6px_20px_-6px_rgba(122,0,255,0.65)] font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
          compact
            ? 'min-h-[36px] px-2.5 text-[11px]'
            : showLabel
              ? 'min-h-[42px] px-3.5 py-2 text-xs flex-1'
              : 'min-h-[38px] px-3 py-1.5 text-xs'
        }`}
      >
        <DownloadIcon className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        <span>
          {compact
            ? isAr
              ? 'تثبيت'
              : 'Install'
            : isAr
              ? 'تثبيت التطبيق'
              : t.installApp}
        </span>
      </button>

      {showGuide && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/20 bg-[#1B0D33]/92 backdrop-blur-2xl p-5 sm:p-6 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#8C00FF]/35 border border-[#C9A8FF]/35 flex items-center justify-center">
                  <DownloadIcon className="w-4 h-4 text-[#2EE6A6]" />
                </div>
                <h3 className="font-display-rf text-base sm:text-lg font-extrabold">
                  {isAr ? 'تثبيت التطبيق على جهازك' : 'Install RESPECT ZONE App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
                aria-label={t.close}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs sm:text-sm text-purple-50/95 leading-relaxed list-decimal list-inside">
                <li>
                  {isAr
                    ? 'افتح الموقع في متصفح Safari (سفاري).'
                    : 'Open this site in Safari.'}
                </li>
                <li>
                  {isAr
                    ? 'اضغط على زر المشاركة (Share) أسفل الشاشة.'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {isAr
                    ? 'اختر «إضافة إلى الشاشة الرئيسية» ثم اضغط «إضافة».'
                    : 'Select "Add to Home Screen" then tap "Add".'}
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs sm:text-sm text-purple-50/95 leading-relaxed list-decimal list-inside">
                <li>
                  {isAr
                    ? 'افتح قائمة المتصفح (الثلاث نقاط ⋮ في الأعلى أو الأسفل).'
                    : 'Open your browser menu (three dots ⋮).'}
                </li>
                <li>
                  {isAr
                    ? 'اضغط على «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
                    : 'Tap "Install app" or "Add to Home Screen".'}
                </li>
                <li>
                  {isAr
                    ? 'أكّد التثبيت ليظهر RESPECT ZONE كتطبيق مستقل بدون إطارات المتصفح.'
                    : 'Confirm to launch RESPECT ZONE as a standalone app.'}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] py-2.5 rounded-xl rf-btn-primary text-xs sm:text-sm font-bold cursor-pointer"
            >
              {isAr ? 'فهمت' : t.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-5 left-5 z-50 rounded-2xl bg-amber-600/95 text-white px-4 py-2.5 text-xs font-semibold shadow-xl border border-amber-300/30 rf-glass">
      {TRANSLATIONS[lang].offlineBanner}
    </div>
  );
};
