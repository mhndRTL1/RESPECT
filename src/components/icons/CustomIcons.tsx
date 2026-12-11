import React, { useId, useState } from 'react';
import { AvatarPreset } from '../../types';

interface IconProps {
  className?: string;
}

// الشعار الرسمي المطابق لملف الهوية البصرية (حرف R بمثلثات حادة وفراغ سهم مؤشر ↖ يتجه لأعلى اليسار ويلتقي بالساق عند نقطة التقاطع)
const R_MARK_PATH =
  'M17 14 H83 L52 45 L82 75 L72 85 L45 58 L17 86 Z M29 26 H56 L45 37 L50 42 L43 49 L38 44 L29 53 Z';

// الرمز المجرّد الرسمي R Mark بتدرج فضي معدني (أبيض -> رمادي فضي)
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
          <linearGradient id={gradId} x1="50" y1="14" x2="50" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="68%" stopColor="#E6E1F4" />
            <stop offset="100%" stopColor="#9C9C9C" />
          </linearGradient>
        </defs>
      )}
      <path fillRule="evenodd" clipRule="evenodd" d={R_MARK_PATH} fill={fillVal} />
    </svg>
  );
};

// الشارة السداسية الرسمية بزوايا مسطحة الأعلى ومنحنية + هالة نيون منقطة (تحذف الهالة والإطار < 48px حسب ص 4)
export const RespectHexBadge: React.FC<{
  sizePx?: number;
  className?: string;
  variant?: 'neon' | 'dark';
}> = ({ sizePx = 56, className = '', variant = 'neon' }) => {
  const uid = useId().replace(/:/g, '');
  const hexGradId = `rsHexGrad_${uid}`;
  const markGradId = `rsHexMark_${uid}`;

  if (sizePx < 48) {
    return (
      <div
        style={{ width: sizePx, height: sizePx }}
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
      >
        <RespectRMark className="w-[82%] h-[82%]" />
      </div>
    );
  }

  return (
    <div
      style={{ width: sizePx, height: sizePx }}
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <svg viewBox="0 0 120 120" fill="none" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id={hexGradId} x1="16" y1="14" x2="104" y2="106" gradientUnits="userSpaceOnUse">
            {variant === 'dark' ? (
              <>
                <stop offset="0%" stopColor="#1F1C28" />
                <stop offset="100%" stopColor="#0D0D0F" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#8C00FF" />
                <stop offset="50%" stopColor="#7A00FF" />
                <stop offset="100%" stopColor="#5B0DF5" />
              </>
            )}
          </linearGradient>
          <linearGradient id={markGradId} x1="50" y1="14" x2="50" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor="#EAE4FA" />
            <stop offset="100%" stopColor="#9C9C9C" />
          </linearGradient>
        </defs>
        {/* هالة نيون منقطة بزوايا ناعمة */}
        <path
          d="M38 11 H82 Q89 11 93 17 L111 53 Q115 60 111 67 L93 103 Q89 109 82 109 H38 Q31 109 27 103 L9 67 Q5 60 9 53 L27 17 Q31 11 38 11 Z"
          stroke={variant === 'dark' ? 'rgba(201,168,255,0.42)' : '#C9A8FF'}
          strokeOpacity={variant === 'dark' ? 0.55 : 0.68}
          strokeWidth="2"
          strokeDasharray="3.2 4.8"
          strokeLinejoin="round"
        />
        <path
          d="M42 18 H78 Q84 18 87 23 L103 54 Q106 60 103 66 L87 97 Q84 102 78 102 H42 Q36 102 33 97 L17 66 Q14 60 17 54 L33 23 Q36 18 42 18 Z"
          fill={`url(#${hexGradId})`}
          stroke={variant === 'dark' ? 'rgba(201,168,255,0.48)' : 'rgba(255,255,255,0.34)'}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <g transform="translate(31 31) scale(0.58)">
          <path fillRule="evenodd" clipRule="evenodd" d={R_MARK_PATH} fill={`url(#${markGradId})`} />
        </g>
      </svg>
    </div>
  );
};

export const RespectDarkBadge: React.FC<{ sizePx?: number; className?: string }> = ({
  sizePx = 56,
  className = '',
}) => <RespectHexBadge sizePx={sizePx} className={className} variant="dark" />;

// القفل الرسمي لبثوث ريسبكت (أفقي / عمودي) مطابق لصفحة 5 و 6
export const RespectLiveLockup: React.FC<{
  layout?: 'horizontal' | 'stacked';
  isLive?: boolean;
  subtitleAr?: string;
  className?: string;
}> = ({ layout = 'horizontal', isLive = true, subtitleAr = 'بثوث ريسبكت', className = '' }) => {
  if (layout === 'stacked') {
    return (
      <div className={`inline-flex flex-col items-center text-center gap-2.5 ${className}`}>
        <RespectHexBadge sizePx={68} />
        <div className="space-y-1">
          <div className="font-display-en text-2xl sm:text-3xl font-black text-white tracking-[0.22em]">
            RESPECT
          </div>
          <div className="flex items-center justify-center gap-2 text-xs">
            <span className="text-[#C9A8FF]/70">—</span>
            {isLive && <span className="w-2 h-2 rounded-full bg-[#2EE6A6]" />}
            <span className="font-live-kanit text-[#C9A8FF]">LIVE</span>
            <span className="text-[#C9A8FF]/70">—</span>
          </div>
          <div className="font-display-rf text-xs font-bold text-[#D5C9EB]">{subtitleAr}</div>
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-3 sm:gap-4 ${className}`}>
      <RespectHexBadge sizePx={50} />
      <span className="w-px h-9 bg-[#C9A8FF]/28 shrink-0" aria-hidden="true" />
      <div className="min-w-0 text-start">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="font-display-en text-lg sm:text-2xl font-black text-[#170A2E] dark:text-white tracking-[0.18em]">
            RESPECT
          </span>
          <span className="inline-flex items-center gap-1.5 font-live-kanit text-xs sm:text-sm text-[#7A00FF] dark:text-[#C9A8FF]">
            {isLive && <span className="w-2 h-2 rounded-full bg-[#2EE6A6]" />}
            <span>LIVE</span>
          </span>
        </div>
        <div className="font-display-rf text-[11px] sm:text-xs font-bold text-[#4B2E7A] dark:text-[#D5C9EB]">
          {subtitleAr}
        </div>
      </div>
    </div>
  );
};

// طبقة الزخرفة الهندسية الهادئة بالهوامش (سداسيات وأسهم مؤشر نيون كما في ص 10 و ص 14)
export const RespectAmbientLayer: React.FC<{ disabled?: boolean }> = ({ disabled = false }) => {
  if (disabled) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden hidden sm:block opacity-80"
    >
      {/* سداسي نيون بزوايا منحنية بالهامش العلوي */}
      <svg
        viewBox="0 0 120 120"
        fill="none"
        className="absolute top-20 end-6 w-28 h-28 text-[#8C00FF]/24 rs-ambient-float-a"
      >
        <path
          d="M40 14 H80 Q86 14 90 20 L108 54 Q111 60 108 66 L90 100 Q86 106 80 106 H40 Q34 106 30 100 L12 66 Q9 60 12 54 L30 20 Q34 14 40 14 Z"
          stroke="currentColor"
          strokeWidth="2.4"
        />
      </svg>

      {/* مؤشر سهم ↖ خافت في الهامش الأوسط */}
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className="absolute top-1/2 start-6 w-12 h-12 text-[#8C00FF]/22 rs-ambient-float-b"
      >
        <path
          d="M14 14 H44 L33 25 L45 37 L37 45 L25 33 L14 44 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="miter"
        />
      </svg>

      {/* مؤشر سهم ↖ مزدوج صاعد أسفل اليمين */}
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className="absolute bottom-28 end-10 w-10 h-10 text-[#C9A8FF]/18 rs-ambient-float-b"
      >
        <path
          d="M18 18 H42 L32 28 L44 40 L38 46 L26 34 L18 42 Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>

      {/* سداسي نيون منقط سفلي بالهامش */}
      <svg
        viewBox="0 0 120 120"
        fill="none"
        className="absolute bottom-20 start-10 w-24 h-24 text-[#C9A8FF]/16 rs-ambient-float-a"
      >
        <path
          d="M40 14 H80 Q86 14 90 20 L108 54 Q111 60 108 66 L90 100 Q86 106 80 106 H40 Q34 106 30 100 L12 66 Q9 60 12 54 L30 20 Q34 14 40 14 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeDasharray="6 6"
        />
      </svg>
    </div>
  );
};

// شعار العلامة الرئيسي: يعرض الرمز المجرّد في الأحجام المدمجة والشارة السداسية عند المقاسات >= 48px
export const BrandLogoMark: React.FC<IconProps & { showFrame?: boolean }> = ({
  className = 'w-9 h-9',
  showFrame = false,
}) => (
  <div className={`${className} inline-flex items-center justify-center shrink-0 rf-icon-glow`}>
    {showFrame ? (
      <RespectHexBadge sizePx={48} className="w-full h-full" />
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
            <path fillRule="evenodd" clipRule="evenodd" d={R_MARK_PATH} fill="#FFFFFF" />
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
