import React, { useId, useState } from 'react';
import { AvatarPreset } from '../../types';

interface IconProps {
  className?: string;
}

// الشعار الرسمي السداسي المحدّث: التاج البنفسجي وحرف R الهندسي الحاد
const R_MARK_UPPER_PATH =
  'M18 16 H84 L55 45 L46 36 L58 24 H30 V66 L43 53 L52 62 L18 92 Z';
const R_MARK_LEG_PATH =
  'M56 58 L67 47 L86 92 H66 L49 65 Z';

// الرمز المجرّد الرسمي R Mark بتدرج فضي معدني
export const RespectRMark: React.FC<{
  className?: string;
  variant?: 'gradient' | 'mono-white' | 'mono-ink';
}> = ({ className = 'w-8 h-8', variant = 'gradient' }) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `rsSilver_${uid}`;
  const fillVal =
    variant === 'mono-white'
      ? '#FFFFFF'
      : variant === 'mono-ink'
        ? '#0D0D0F'
        : `url(#${gradId})`;

  return (
    <svg viewBox="0 0 100 100" fill="none" className={`${className} shrink-0`} aria-hidden="true">
      {variant === 'gradient' && (
        <defs>
          <linearGradient id={gradId} x1="20" y1="16" x2="82" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#F3EEFF" />
            <stop offset="100%" stopColor="#D6C8F4" />
          </linearGradient>
        </defs>
      )}
      <path d={R_MARK_UPPER_PATH} fill={fillVal} />
      <path d={R_MARK_LEG_PATH} fill={fillVal} />
    </svg>
  );
};

// الشارة السداسية الرسمية الموحدة للموقع والمجتمع (تاج + حرف R الهندسي + شريط سفلي متوهج)
export const RespectHexBadge: React.FC<{
  sizePx?: number;
  className?: string;
  variant?: 'neon' | 'dark';
}> = ({ sizePx, className = '', variant = 'neon' }) => {
  const uid = useId().replace(/:/g, '');
  const hexGradId = `rsHexGrad_${uid}`;
  const rimGradId = `rsHexRim_${uid}`;
  const clipId = `rsHexClip_${uid}`;
  const markGradId = `rsHexMark_${uid}`;
  const crownGradId = `rsHexCrown_${uid}`;
  const glowGradId = `rsHexGlow_${uid}`;
  const barGradId = `rsHexBar_${uid}`;
  const hexPath =
    'M38 10 H82 Q89 10 93 16 L112 53 Q116 60 112 67 L93 104 Q89 110 82 110 H38 Q31 110 27 104 L8 67 Q4 60 8 53 L27 16 Q31 10 38 10 Z';

  const sizeStyle = sizePx ? { width: sizePx, height: sizePx } : undefined;
  const fallbackSizeClass = !sizePx && !/\bw-\S+/.test(className) ? 'w-11 h-11' : '';

  return (
    <div
      style={sizeStyle}
      className={`relative inline-flex items-center justify-center shrink-0 ${fallbackSizeClass} ${className}`}
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        className="w-full h-full drop-shadow-[0_4px_14px_rgba(151,48,255,0.48)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={hexGradId} x1="14" y1="10" x2="106" y2="110" gradientUnits="userSpaceOnUse">
            {variant === 'dark' ? (
              <>
                <stop offset="0%" stopColor="#140D24" />
                <stop offset="55%" stopColor="#0C0716" />
                <stop offset="100%" stopColor="#07040D" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#170E2A" />
                <stop offset="52%" stopColor="#0E0819" />
                <stop offset="100%" stopColor="#080510" />
              </>
            )}
          </linearGradient>
          <radialGradient id={glowGradId} cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor="#9730FF" stopOpacity={variant === 'dark' ? '0.2' : '0.32'} />
            <stop offset="100%" stopColor="#080510" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={rimGradId} x1="14" y1="10" x2="106" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C77DFF" />
            <stop offset="50%" stopColor="#9730FF" />
            <stop offset="100%" stopColor="#6A00F4" />
          </linearGradient>
          <linearGradient id={crownGradId} x1="42" y1="18" x2="78" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D4A1FF" />
            <stop offset="55%" stopColor="#A855F7" />
            <stop offset="100%" stopColor="#8C2EFF" />
          </linearGradient>
          <linearGradient id={markGradId} x1="34" y1="36" x2="86" y2="90" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="76%" stopColor="#F5EFFF" />
            <stop offset="100%" stopColor="#DACDF5" />
          </linearGradient>
          <linearGradient id={barGradId} x1="44" y1="95" x2="76" y2="95" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7A00FF" />
            <stop offset="50%" stopColor="#BF73FF" />
            <stop offset="100%" stopColor="#7A00FF" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={hexPath} />
          </clipPath>
        </defs>

        {/* جسم السداسي */}
        <path d={hexPath} fill={`url(#${hexGradId})`} />

        {/* الوهج الداخلي والخطوط القطرية المطابقة للشعار المرفق */}
        <g clipPath={`url(#${clipId})`}>
          <rect width="120" height="120" fill={`url(#${glowGradId})`} />
          <polygon points="4,56 48,6 63,6 10,67" fill="#4E1C8E" fillOpacity="0.4" />
          <polygon points="58,114 112,50 118,62 74,114" fill="#4E1C8E" fillOpacity="0.4" />
        </g>

        {/* الإطار السداسي المضيء */}
        <path
          d={hexPath}
          stroke={`url(#${rimGradId})`}
          strokeWidth="4.2"
          strokeLinejoin="round"
        />

        {/* التاج البنفسجي الهندسي */}
        <g transform="translate(26 10) scale(0.68)">
          <polygon points="32,21 42,29 50,17 58,29 68,21 63,36 37,36" fill={`url(#${crownGradId})`} />
        </g>

        {/* حرف R الهندسي الأبيض */}
        <g transform="translate(28 30) scale(0.64)">
          <path d={R_MARK_UPPER_PATH} fill={`url(#${markGradId})`} />
          <path d={R_MARK_LEG_PATH} fill={`url(#${markGradId})`} />
        </g>

        {/* الشريط السفلي المضيء */}
        <rect x="44" y="94" width="32" height="4.2" rx="2.1" fill={`url(#${barGradId})`} />
      </svg>
    </div>
  );
};

export const RespectDarkBadge: React.FC<{ sizePx?: number; className?: string }> = ({
  sizePx,
  className = '',
}) => <RespectHexBadge sizePx={sizePx} className={className} variant="dark" />;

// الكلمة المطبوعية المائلة ثنائية السطور (RESPECT / LIVE) المطابقة لملف الهوية البصرية
export const RespectStackedWordmark: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  subtitle?: string;
  forceLightText?: boolean;
  showPlayChevron?: boolean;
  className?: string;
}> = ({
  size = 'sm',
  subtitle,
  forceLightText = false,
  showPlayChevron = false,
  className = '',
}) => {
  const topClass =
    size === 'lg'
      ? 'text-2xl sm:text-3xl leading-[0.88]'
      : size === 'md'
        ? 'text-lg sm:text-xl leading-[0.9]'
        : size === 'xs'
          ? 'text-[13px] leading-[0.92]'
          : 'text-[15px] sm:text-base leading-[0.9]';
  const bottomClass =
    size === 'lg'
      ? 'text-lg sm:text-2xl leading-[0.92]'
      : size === 'md'
        ? 'text-sm sm:text-base leading-[0.94]'
        : size === 'xs'
          ? 'text-[10px] leading-[0.95]'
          : 'text-[11px] sm:text-xs leading-[0.95]';

  return (
    <div dir="ltr" className={`inline-flex flex-col items-start text-left select-none ${className}`}>
      <span
        className={`font-live-kanit uppercase tracking-[0.06em] -skew-x-6 ${topClass} ${
          forceLightText ? 'text-white drop-shadow-[0_2px_10px_rgba(122,0,255,0.45)]' : 'rf-logo-text'
        }`}
      >
        RESPECT
      </span>
      <span className="inline-flex items-center gap-1.5 mt-0.5">
        <span
          className={`font-live-kanit uppercase tracking-[0.12em] -skew-x-6 text-[#7A00FF] dark:text-[#9D4EDD] ${
            forceLightText ? '!text-[#A855F7]' : ''
          } ${bottomClass}`}
        >
          LIVE
        </span>
        {showPlayChevron && (
          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 text-[#8C00FF] shrink-0" aria-hidden="true">
            <polygon points="2,1 11,6 2,11" fill="currentColor" />
          </svg>
        )}
        {subtitle && (
          <span
            dir="auto"
            className={`text-[10px] font-bold ps-1.5 border-s ${
              forceLightText
                ? 'border-white/25 text-[#D8CCF4]'
                : 'border-purple-900/20 dark:border-white/20 text-[#5A4B78] dark:text-[#C9A8FF]'
            } whitespace-nowrap`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </div>
  );
};

// القفل الرسمي لبثوث ريسبكت (أفقي / عمودي) مطابق لصفحات 3، 13، 20، 26، 27
export const RespectLiveLockup: React.FC<{
  layout?: 'horizontal' | 'stacked';
  isLive?: boolean;
  subtitleAr?: string;
  className?: string;
}> = ({ layout = 'horizontal', isLive = true, subtitleAr = 'بثوث ريسبكت', className = '' }) => {
  if (layout === 'stacked') {
    return (
      <div className={`inline-flex flex-col items-center text-center gap-2.5 ${className}`}>
        <div className="flex items-center justify-center gap-3 w-full">
          <span className="h-px w-8 sm:w-12 bg-gradient-to-r from-transparent to-[#C9A8FF]/65" aria-hidden="true" />
          <RespectHexBadge sizePx={58} />
          <span className="h-px w-8 sm:w-12 bg-gradient-to-l from-transparent to-[#C9A8FF]/65" aria-hidden="true" />
        </div>
        <RespectStackedWordmark size="lg" forceLightText className="items-center text-center" />
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-[#D5C9EB]">
          <span className="h-px w-6 bg-[#C9A8FF]/45" aria-hidden="true" />
          {isLive && <span className="w-2 h-2 rounded-full bg-[#2EE6A6]" />}
          <span className="font-display-rf">{subtitleAr}</span>
          <span className="h-px w-6 bg-[#C9A8FF]/45" aria-hidden="true" />
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-3 sm:gap-3.5 ${className}`}>
      <RespectHexBadge sizePx={48} />
      <span className="w-px h-9 bg-[#C9A8FF]/35 -skew-x-12 shrink-0" aria-hidden="true" />
      <RespectStackedWordmark
        size="md"
        subtitle={subtitleAr}
        showPlayChevron={isLive}
      />
    </div>
  );
};

// خلفية الأفق الليلي لمدينة ريسبكت (برج المملكة + ناطحات السحاب + النخيل + كشاف الهليكوبتر) كما في صفحات 5، 12، 15، 24، 27
export const RespectSkylineBackdrop: React.FC<{ className?: string }> = ({ className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const skyId = `rsSky_${uid}`;
  const beamId = `rsBeam_${uid}`;
  const horizonId = `rsHorizon_${uid}`;

  return (
    <svg
      viewBox="0 0 1200 520"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      className={`w-full h-full pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={skyId} cx="52%" cy="38%" r="72%">
          <stop offset="0%" stopColor="#6D00FF" stopOpacity="0.62" />
          <stop offset="45%" stopColor="#260858" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#090710" stopOpacity="1" />
        </radialGradient>
        <linearGradient id={beamId} x1="940" y1="68" x2="540" y2="380" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.48" />
          <stop offset="45%" stopColor="#8C00FF" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#7A00FF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={horizonId} x1="0" y1="395" x2="0" y2="520" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8C00FF" stopOpacity="0.34" />
          <stop offset="35%" stopColor="#140729" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#09080F" stopOpacity="1" />
        </linearGradient>
      </defs>

      <rect width="1200" height="520" fill={`url(#${skyId})`} />

      {/* شعار R العملاق الشفاف في سماء الليل */}
      <g transform="translate(465 36) scale(2.7)" opacity="0.11">
        <path d={R_MARK_UPPER_PATH} fill="#C9A8FF" />
        <path d={R_MARK_LEG_PATH} fill="#C9A8FF" />
      </g>

      {/* أشعة أرينا القطرية */}
      <polygon points="0,0 240,0 0,210" fill="#8C00FF" fillOpacity="0.18" />
      <polygon points="1200,340 1200,520 960,520" fill="#7A00FF" fillOpacity="0.22" />

      {/* مروحية وكشاف إضاءة فوق المدينة */}
      <polygon points="942,68 480,380 650,380" fill={`url(#${beamId})`} />
      <g transform="translate(918 48)" fill="#0D061A">
        <rect x="8" y="10" width="38" height="3" rx="1.5" fill="#C9A8FF" fillOpacity="0.55" />
        <ellipse cx="28" cy="18" rx="16" ry="7" />
        <path d="M42 17 L64 14 L66 18 L42 20 Z" />
        <circle cx="23" cy="24" r="2.2" fill="#E9D5FF" />
      </g>

      {/* أفق الأبراج وناطحات السحاب + برج المملكة */}
      <g fill="#0E0720">
        <rect x="40" y="290" width="48" height="120" />
        <rect x="96" y="250" width="54" height="160" />
        <rect x="162" y="275" width="44" height="135" />
        <rect x="220" y="215" width="58" height="195" />
        <rect x="292" y="265" width="46" height="145" />
        <rect x="352" y="235" width="60" height="175" />
        <rect x="424" y="195" width="52" height="215" />
        <rect x="490" y="160" width="58" height="250" />
        <rect x="562" y="220" width="62" height="190" />
        <rect x="640" y="245" width="48" height="165" />
        <rect x="705" y="185" width="56" height="225" />
        <rect x="774" y="230" width="52" height="180" />
        <rect x="842" y="205" width="54" height="205" />
        {/* برج المملكة */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M936 92 L994 92 L1004 410 L926 410 Z M951 112 L979 112 Q974 162 965 162 Q956 162 951 112 Z"
        />
        <rect x="1020" y="220" width="56" height="190" />
        <rect x="1088" y="260" width="52" height="150" />
      </g>

      {/* نوافذ وإضاءة نيون دقيقة على الأبراج */}
      <g fill="#B366FF" fillOpacity="0.45">
        <rect x="234" y="232" width="4" height="48" />
        <rect x="438" y="212" width="4" height="64" />
        <rect x="504" y="176" width="5" height="90" />
        <rect x="720" y="202" width="4" height="72" />
        <path d="M951 112 Q965 170 979 112" stroke="#D8B4FE" strokeWidth="2.5" fill="none" />
      </g>

      {/* أشجار نخيل على الجانبين */}
      <g fill="#080412">
        <path d="M84 415 Q92 310 104 236 L112 238 Q101 312 96 415 Z" />
        <path d="M106 238 Q62 214 34 242 Q66 232 106 244 Q146 226 176 246 Q148 214 106 238 Z" />
        <path d="M106 238 Q72 194 46 206 Q78 206 106 238 Q134 196 168 208 Q138 192 106 238 Z" />

        <path d="M1116 415 Q1106 320 1094 252 L1086 254 Q1096 322 1104 415 Z" />
        <path d="M1090 254 Q1046 232 1020 258 Q1052 248 1090 260 Q1132 242 1164 262 Q1136 230 1090 254 Z" />
      </g>

      {/* خط الأفق اللامع والانعكاس المائي */}
      <rect y="398" width="1200" height="122" fill={`url(#${horizonId})`} />
      <rect y="397" width="1200" height="2" fill="#B366FF" fillOpacity="0.65" />
    </svg>
  );
};

// طبقة الزخرفة الهندسية الهادئة بالهوامش
export const RespectAmbientLayer: React.FC<{ disabled?: boolean }> = ({ disabled = false }) => {
  if (disabled) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden hidden sm:block opacity-75"
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        className="absolute top-20 end-6 w-28 h-28 text-[#8C00FF]/20 rs-ambient-float-a"
      >
        <path
          d="M36 12 H84 Q91 12 95 18 L113 53 Q117 60 113 67 L95 102 Q91 108 84 108 H36 Q29 108 25 102 L7 67 Q3 60 7 53 L25 18 Q29 12 36 12 Z"
          stroke="currentColor"
          strokeWidth="2.4"
        />
      </svg>

      <svg
        viewBox="0 0 64 64"
        fill="none"
        className="absolute top-1/2 start-6 w-12 h-12 text-[#8C00FF]/20 rs-ambient-float-b"
      >
        <path
          d="M14 14 H44 L33 25 L45 37 L37 45 L25 33 L14 44 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="miter"
        />
      </svg>
    </div>
  );
};

// شعار العلامة الرئيسي: يعرض الشارة السداسية ثلاثية الأبعاد بشكل افتراضي في الترويسة والقوائم
export const BrandLogoMark: React.FC<IconProps & { showFrame?: boolean }> = ({
  className = 'w-9 h-9',
  showFrame = true,
}) => (
  <div className={`${className} inline-flex items-center justify-center shrink-0 rf-icon-glow`}>
    {showFrame ? (
      <RespectHexBadge className="w-full h-full" />
    ) : (
      <RespectRMark className="w-full h-full" />
    )}
  </div>
);

export const AVATAR_PRESET_IDS: AvatarPreset[] = [
  'royal',
  'crown',
  'phoenix',
  'aurora',
  'shield',
  'pulse',
];

const AvatarPresetArtwork: React.FC<{ preset: AvatarPreset; className?: string }> = ({
  preset,
  className = 'w-full h-full',
}) => {
  switch (preset) {
    case 'crown':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avCrownBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7A00FF" />
              <stop offset="100%" stopColor="#1D043E" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avCrownBg)" />
          <path
            d="M14 43L18 22L27 31L32 18L37 31L46 22L50 43H14Z"
            fill="#FFB020"
            stroke="#FDE68A"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <rect x="16" y="45" width="32" height="4" fill="#C9A8FF" />
        </svg>
      );
    case 'phoenix':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avPhoeBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5B0DF5" />
              <stop offset="100%" stopColor="#831843" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avPhoeBg)" />
          <path
            d="M32 14L47 34L38 49H26L17 34L32 14Z"
            fill="#F472B6"
            fillOpacity="0.88"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinejoin="miter"
          />
          <polygon points="32,27 37,37 32,42 27,37" fill="#FDE68A" />
        </svg>
      );
    case 'aurora':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avAurBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#170746" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avAurBg)" />
          <path d="M12 42L28 24L38 32L52 16" stroke="#38BDF8" strokeWidth="4.2" strokeLinecap="square" />
          <path d="M12 49L28 33L40 40L52 28" stroke="#C9A8FF" strokeWidth="3.6" strokeLinecap="square" />
          <polygon points="20,17 24,21 20,25 16,21" fill="#FFFFFF" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avShBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1D043E" />
              <stop offset="100%" stopColor="#7A00FF" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avShBg)" />
          <path
            d="M32 13L47 19V33L32 51L17 33V19L32 13Z"
            fill="rgba(255,255,255,0.14)"
            stroke="#C9A8FF"
            strokeWidth="2.2"
          />
          <path d="M25 32L30 37L40 26" stroke="#2EE6A6" strokeWidth="3" strokeLinecap="square" />
        </svg>
      );
    case 'pulse':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avPlsBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B0764" />
              <stop offset="100%" stopColor="#0D0D0F" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avPlsBg)" />
          <path d="M22 14H42L52 32L42 50H22L12 32Z" stroke="#C9A8FF" strokeOpacity="0.45" strokeWidth="2" />
          <path
            d="M14 32H23L28 20L35 44L40 28L44 32H50"
            stroke="#2EE6A6"
            strokeWidth="3"
            strokeLinecap="square"
          />
        </svg>
      );
    case 'royal':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avRoyBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8C00FF" />
              <stop offset="100%" stopColor="#1D043E" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#avRoyBg)" />
          <g transform="translate(13 13) scale(0.38)">
            <path d={R_MARK_UPPER_PATH} fill="#FFFFFF" />
            <path d={R_MARK_LEG_PATH} fill="#FFFFFF" />
          </g>
        </svg>
      );
  }
};

export const UserAvatar: React.FC<{
  photoURL?: string;
  preset?: AvatarPreset;
  alt?: string;
  className?: string;
}> = ({ photoURL, preset = 'royal', alt = 'User Avatar', className = 'w-10 h-10 rounded-xl' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const validHttps = Boolean(photoURL && photoURL.startsWith('https://') && !imgFailed);

  if (validHttps && photoURL) {
    return (
      <img
        src={photoURL}
        alt={alt}
        referrerPolicy="no-referrer"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${className} object-cover border border-white/25`}
      />
    );
  }

  return (
    <div className={`${className} overflow-hidden shrink-0 border border-white/20`}>
      <AvatarPresetArtwork preset={preset} />
    </div>
  );
};

// ============================================================================
// عائلة أيقونات RESPECT الهندسية الموحّدة (حواف حادة بزاوية 45° + خطوط تقنية نظيفة)
// ============================================================================

export const HomeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4 10.5L12 3.8L20 10.5V19.5H15V14H9V19.5H4V10.5Z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="miter"
    />
    <path d="M12 7.2L14 9.2H10L12 7.2Z" fill="currentColor" />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon
      points="7,5 19.5,12 7,19"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="miter"
    />
    <path d="M10.5 9.2L15 12L10.5 14.8V9.2Z" fill="currentColor" />
  </svg>
);

export const PauseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M6.5 5H10.2V19H6.5V5Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.9" />
    <path d="M13.8 5H17.5V19H13.8V5Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.9" />
  </svg>
);

export const VolumeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4 9.5H8L13.5 5V19L8 14.5H4V9.5Z"
      fill="currentColor"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="miter"
    />
    <path d="M16.8 8.5L18.8 10.5V13.5L16.8 15.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <path d="M19.5 6L21.5 8V16L19.5 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeOpacity="0.65" />
  </svg>
);

export const MuteIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4 9.5H8L13.5 5V19L8 14.5H4V9.5Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="miter"
    />
    <path d="M16.5 9.2L21 14.8M21 9.2L16.5 14.8" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const FullscreenIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
    />
    <polygon points="8.5,8.5 12,8.5 8.5,12" fill="currentColor" />
  </svg>
);

export const PipIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M3 5H21V19H3V5Z" stroke="currentColor" strokeWidth="1.85" />
    <path d="M12 11.5H18.5V16.5H12V11.5Z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.65" />
    <path d="M7 8.5L10.2 11.7M10.2 11.7H7.8M10.2 11.7V9.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);

export const TheaterIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M2.5 5.5H21.5V18.5H2.5V5.5Z" stroke="currentColor" strokeWidth="1.85" />
    <path d="M5.5 9L7.5 7H16.5L18.5 9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" />
    <path d="M5.5 15.5H18.5" stroke="currentColor" strokeWidth="1.75" strokeOpacity="0.65" />
  </svg>
);

export const MultiViewIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M3.5 3.5H10.5V10.5H3.5V3.5Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
    <path d="M13.5 3.5H20.5V10.5H13.5V3.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3.5 13.5H10.5V20.5H3.5V13.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M13.5 13.5H20.5V20.5H13.5V13.5Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const HeartIcon: React.FC<IconProps & { filled?: boolean }> = ({ className = 'w-5 h-5', filled }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M12 20.5L3.5 12V7.2L6.8 4H10.2L12 6.2L13.8 4H17.2L20.5 7.2V12L12 20.5Z"
      fill="currentColor"
      fillOpacity={filled ? '0.95' : '0.16'}
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="miter"
    />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M7 3.5H17L20.5 7V17L17 20.5H7L3.5 17V7L7 3.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 8V16M8 12H16" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M7.5 4H13.5L17 7.5V13.5L13.5 17H7.5L4 13.5V7.5L7.5 4Z" stroke="currentColor" strokeWidth="1.9" />
    <path d="M15.8 15.8L20.2 20.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="square" />
  </svg>
);

export const StatsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4 17L9.5 11L13.5 13.5L19.5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    <path d="M15.5 6H19.5V10" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    <path d="M4 20H20" stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.6" />
  </svg>
);

export const BellIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M7 9.5L12 4.5L17 9.5V15.2L19.5 17.5H4.5L7 15.2V9.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="miter"
    />
    <path d="M10 19.5H14" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const SettingsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8.5 3.5H15.5L20.5 12L15.5 20.5H8.5L3.5 12L8.5 3.5Z" stroke="currentColor" strokeWidth="1.85" />
    <polygon points="10.2,9 13.8,9 15.5,12 13.8,15 10.2,15 8.5,12" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M12 3.2L19.5 6.4V12.4L12 20.8L4.5 12.4V6.4L12 3.2Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="miter"
    />
    <path d="M9 12L11.2 14.2L15.5 9.8" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const InfoIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M7.5 3.8H16.5L20.2 7.5V16.5L16.5 20.2H7.5L3.8 16.5V7.5L7.5 3.8Z" stroke="currentColor" strokeWidth="1.85" />
    <path d="M12 11V16.2" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    <rect x="11" y="7" width="2" height="2" fill="currentColor" />
  </svg>
);

export const ChatIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4 4.5H20V16H10L5 20V16H4V4.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="miter"
    />
    <path d="M8 9H16M8 12.5H13" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const SendIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M3.8 11.5L20.2 4.2L16.2 19.8L11.4 14.2L3.8 11.5Z"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="miter"
    />
    <path d="M11.4 14.2L20.2 4.2" stroke="currentColor" strokeWidth="1.65" />
  </svg>
);

export const DragHandleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="7.5" y="5.5" width="3" height="3" fill="currentColor" />
    <rect x="13.5" y="5.5" width="3" height="3" fill="currentColor" />
    <rect x="7.5" y="10.5" width="3" height="3" fill="currentColor" />
    <rect x="13.5" y="10.5" width="3" height="3" fill="currentColor" />
    <rect x="7.5" y="15.5" width="3" height="3" fill="currentColor" />
    <rect x="13.5" y="15.5" width="3" height="3" fill="currentColor" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M5 7H19M9.5 7V4.5H14.5V7M7.2 7L8.2 19.5H15.8L16.8 7" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
    <path d="M10.5 10.5V16M13.5 10.5V16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" />
  </svg>
);

export const ShareIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon points="18,3.5 20.5,6 18,8.5 15.5,6" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.75" />
    <polygon points="6,9.5 8.5,12 6,14.5 3.5,12" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.75" />
    <polygon points="18,15.5 20.5,18 18,20.5 15.5,18" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.75" />
    <path d="M8.5 10.8L15.5 7.2M8.5 13.2L15.5 16.8" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 4V14.5M8 11L12 15L16 11" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    <path d="M4.5 16.5V19.5H19.5V16.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M5 10.5H19V19.5H5V10.5Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.85" />
    <path d="M8 10.5V7.2L10.2 5H13.8L16 7.2V10.5" stroke="currentColor" strokeWidth="1.85" />
    <rect x="11" y="13.5" width="2" height="3" fill="currentColor" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M5 12.2L9.8 17L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="square" />
  </svg>
);

export const UserIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon points="12,4 16,7.5 14.8,12 9.2,12 8,7.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4.5 19.8L7.2 14.5H16.8L19.5 19.8" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
  </svg>
);

export const UserEditIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon points="10,4 13.5,7 12.5,11 7.5,11 6.5,7" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4 19.5L6.5 14H13.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    <path d="M14.5 18.8L19.4 13.9L21 15.5L16.1 20.4H14.5V18.8Z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const SunIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon points="12,7 15.5,9 15.5,15 12,17 8.5,15 8.5,9" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 2.8V5M12 19V21.2M2.8 12H5M19 12H21.2M5.5 5.5L7.1 7.1M16.9 16.9L18.5 18.5M18.5 5.5L16.9 7.1M7.1 16.9L5.5 18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const MoonIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M19.5 14.5L14.5 19.5H7.5L4 14.5V8.5L9.5 4H11L9 9.5L14.5 14.5H19.5Z"
      fill="currentColor"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="miter"
    />
  </svg>
);

export const GlobeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8 3.5H16L20.5 8V16L16 20.5H8L3.5 16V8L8 3.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 3.5L9 12L12 20.5M12 3.5L15 12L12 20.5M3.5 12H20.5" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const SignalIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4.5 19V14.5M9.5 19V11.2M14.5 19V7.8M19.5 19V4.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
  </svg>
);

export const SparkIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M12 2.8L14.8 9.2L21.2 12L14.8 14.8L12 21.2L9.2 14.8L2.8 12L9.2 9.2L12 2.8Z"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="miter"
    />
  </svg>
);

export const CommandIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8.5 8.5V4H4V8.5H20V4H15.5V20H20V15.5H4V20H8.5V8.5Z" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const RefreshIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M19.5 9.5L16 5H8L4.5 9.5M4.5 5V9.5H9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <path d="M4.5 14.5L8 19H16L19.5 14.5M19.5 19V14.5H15" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8 3.8H16L20.2 8V16L16 20.2H8L3.8 16V8L8 3.8Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 7.5V12L15.2 14.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const ArrowUpIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 19V5.5M6.5 11L12 5.5L17.5 11" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const ArrowDownIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 5V18.5M6.5 13L12 18.5L17.5 13" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const CameraIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M3.5 7H8L9.8 4.5H14.2L16 7H20.5V19H3.5V7Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
    <polygon points="12,9.5 15,11.2 15,14.8 12,16.5 9,14.8 9,11.2" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const SlidersIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4 6.5H20M4 12H20M4 17.5H20" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
    <rect x="7" y="4.5" width="4" height="4" fill="currentColor" />
    <rect x="13" y="10" width="4" height="4" fill="currentColor" />
    <rect x="8" y="15.5" width="4" height="4" fill="currentColor" />
  </svg>
);

export const EyeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M2.5 12L7.5 6.5H16.5L21.5 12L16.5 17.5H7.5L2.5 12Z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.8" />
    <polygon points="12,9 15,12 12,15 9,12" fill="currentColor" />
  </svg>
);

export const ZapIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M13.5 2.8L5 13.5H11.5L10.5 21.2L19 10.5H12.5L13.5 2.8Z"
      fill="currentColor"
      fillOpacity="0.25"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="miter"
    />
  </svg>
);

export const RadioIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <polygon points="12,9.2 14.8,12 12,14.8 9.2,12" fill="currentColor" />
    <path d="M7.5 16.5L5.5 14V10L7.5 7.5M16.5 7.5L18.5 10V14L16.5 16.5" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
    <path d="M5 19L2.5 15.5V8.5L5 5M19 5L21.5 8.5V15.5L19 19" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" strokeOpacity="0.65" />
  </svg>
);

export const FilmIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M3.5 5H20.5V19H3.5V5Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
    <path d="M7.5 5V19M16.5 5V19M3.5 9.5H7.5M3.5 14.5H7.5M16.5 9.5H20.5M16.5 14.5H20.5" stroke="currentColor" strokeWidth="1.65" />
    <polygon points="10.5,9.5 14.5,12 10.5,14.5" fill="currentColor" />
  </svg>
);

export const BanIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8 3.8H16L20.2 8V16L16 20.2H8L3.8 16V8L8 3.8Z" stroke="currentColor" strokeWidth="1.85" />
    <path d="M6.5 6.5L17.5 17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const PaletteIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M8 3.8H16L20.5 8.5V13.5L16.5 16H14.5V19.5H8L3.5 15V8.5L8 3.8Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <rect x="7" y="10" width="2.4" height="2.4" fill="currentColor" />
    <rect x="10.5" y="7" width="2.4" height="2.4" fill="currentColor" />
    <rect x="14.5" y="8.5" width="2.4" height="2.4" fill="currentColor" />
  </svg>
);

export const DatabaseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4.5 6.5L8 4H16L19.5 6.5L16 9H8L4.5 6.5Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4.5 6.5V17.5L8 20H16L19.5 17.5V6.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4.5 12L8 14.5H16L19.5 12" stroke="currentColor" strokeWidth="1.65" />
  </svg>
);

export const CaptionsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M3 5.5H21V18.5H3V5.5Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
    <path d="M10.5 9.8H7.2L6 11V13L7.2 14.2H10.5" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
    <path d="M18 9.8H14.7L13.5 11V13L14.7 14.2H18" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" />
  </svg>
);

export const ExitFullscreenIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M9 4V9H4M15 4V9H20M20 15H15V20M4 15H9V20"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
    />
  </svg>
);

export const Rewind10Icon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M9.5 6.5L5 10L9.5 13.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <path d="M5.5 10H14.5C17.8 10 19.5 11.9 19.5 14.8C19.5 17.7 17.5 19.5 14.2 19.5H10" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <text x="12.5" y="16.4" textAnchor="middle" fill="currentColor" fontSize="6.5" fontWeight="800" fontFamily="monospace">
      10
    </text>
  </svg>
);

export const Forward10Icon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M14.5 6.5L19 10L14.5 13.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <path d="M18.5 10H9.5C6.2 10 4.5 11.9 4.5 14.8C4.5 17.7 6.5 19.5 9.8 19.5H14" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
    <text x="11.5" y="16.4" textAnchor="middle" fill="currentColor" fontSize="6.5" fontWeight="800" fontFamily="monospace">
      10
    </text>
  </svg>
);

export const CommunityIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M6.5 4.5H13.5L16.5 7.5V12.5H11L7.5 15.5V12.5H4.5V6.5L6.5 4.5Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="miter" />
    <path d="M14.5 10.5H19.5V17.5H17V20L13.5 17.5H10.5V14.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="miter" />
  </svg>
);

