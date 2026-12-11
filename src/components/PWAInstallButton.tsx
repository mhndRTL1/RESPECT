import React, { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { CloseIcon, DownloadIcon } from './icons/CustomIcons';

export const PWAInstallButton: React.FC<{ lang: Language; showLabel?: boolean }> = ({
  lang,
  showLabel = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = TRANSLATIONS[lang];

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`min-h-[42px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-purple-600/25 text-xs font-semibold text-purple-800 dark:text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
          showLabel ? 'flex-1' : ''
        }`}
      >
        <DownloadIcon className="w-4 h-4" />
        <span className={showLabel ? 'inline' : 'hidden sm:inline'}>{t.installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft hover:bg-purple-600/25 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <DownloadIcon className="w-4 h-4" />
          <span>{t.installIOS}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#12042B]/75 rf-glass p-4">
            <div className="w-full max-w-sm rounded-3xl border border-purple-300/25 bg-[#230E48]/95 p-6 text-white shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display-rf text-lg font-bold">{t.installIOS}</h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 rounded-xl hover:bg-purple-500/20 transition-colors"
                  aria-label={t.close}
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-purple-100/90 leading-relaxed">
                {lang === 'ar'
                  ? '1. اضغط على زر المشاركة (Share) في شريط سفاري.\n2. مرر للأسفل واختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                  : '1. Tap the Share button in Safari toolbar.\n2. Scroll down and tap Add to Home Screen.'}
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl rf-btn-primary text-sm font-semibold"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
