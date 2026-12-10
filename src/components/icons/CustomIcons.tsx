import React, { useState } from 'react';
import { AvatarPreset } from '../../types';

interface IconProps {
  className?: string;
}

// شعار مجتمع ريسبكت السداسي الأنيق بحرف R متدرج الأبعاد
export const BrandLogoMark: React.FC<IconProps> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <defs>
      <linearGradient id="rfMarkBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#7C3AED" />
        <stop offset="55%" stopColor="#5B21B6" />
        <stop offset="100%" stopColor="#260E4D" />
      </linearGradient>
      <linearGradient id="rfMarkRim" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#A855F7" stopOpacity="0.35" />
      </linearGradient>
      <linearGradient id="rfMarkAccent" x1="20" y1="16" x2="44" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#DDD6FE" />
      </linearGradient>
    </defs>
    <path
      d="M32 3L57 17.5V46.5L32 61L7 46.5V17.5L32 3Z"
      fill="url(#rfMarkBg)"
      stroke="url(#rfMarkRim)"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M32 8.5L52 20V44L32 55.5L12 44V20L32 8.5Z"
      stroke="rgba(255,255,255,0.16)"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <path
      d="M21 18.5C21 17.9 21.4 17.5 22 17.5H34.5C40.5 17.5 44.5 21.1 44.5 26.3C44.5 30.3 42.1 33.4 38.2 34.6L45.4 46.5H37.8L31.4 35.6H27.4V46.5H21V18.5ZM27.4 23.1V30.3H33.9C36.4 30.3 38.1 28.8 38.1 26.7C38.1 24.6 36.4 23.1 33.9 23.1H27.4Z"
      fill="url(#rfMarkAccent)"
    />
    <circle cx="46.5" cy="17.5" r="2.6" fill="#34D399" />
  </svg>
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
              <stop offset="0%" stopColor="#6C2BD9" />
              <stop offset="100%" stopColor="#1A0B2E" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avCrownBg)" />
          <path
            d="M14 43L18 22L27 31L32 18L37 31L46 22L50 43H14Z"
            fill="#F59E0B"
            fillOpacity="0.9"
            stroke="#FDE68A"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="16" y="45" width="32" height="4" rx="2" fill="#C4B5FD" />
        </svg>
      );
    case 'phoenix':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avPhoeBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4C1D95" />
              <stop offset="100%" stopColor="#831843" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avPhoeBg)" />
          <path
            d="M32 14C39 22 47 26 47 36C47 43.5 40.3 49 32 49C23.7 49 17 43.5 17 36C17 28 23 24 27 19C28 24 30 26 32 14Z"
            fill="#F472B6"
            fillOpacity="0.85"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="37" r="5" fill="#FDE68A" />
        </svg>
      );
    case 'aurora':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avAurBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E1B4B" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avAurBg)" />
          <path
            d="M12 40C20 26 28 22 36 28C43 33 48 25 52 18"
            stroke="#38BDF8"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path
            d="M12 48C22 34 32 34 40 38C46 41 50 36 52 30"
            stroke="#A78BFA"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="22" cy="21" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avShBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2D1B4E" />
              <stop offset="100%" stopColor="#6C2BD9" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avShBg)" />
          <path
            d="M32 13L47 19.5V31.5C47 41.5 40.5 48.5 32 51.5C23.5 48.5 17 41.5 17 31.5V19.5L32 13Z"
            fill="rgba(255,255,255,0.16)"
            stroke="#DDD6FE"
            strokeWidth="2.2"
          />
          <path d="M26 32L30.5 36.5L39 27.5" stroke="#34D399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'pulse':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avPlsBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B0764" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avPlsBg)" />
          <circle cx="32" cy="32" r="18" stroke="#A78BFA" strokeOpacity="0.4" strokeWidth="2" />
          <path
            d="M15 33H24L28 21L35 43L40 29L44 33H49"
            stroke="#38BDF8"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'royal':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="avRoyBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#1A0B2E" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="url(#avRoyBg)" />
          <circle cx="32" cy="24" r="8.5" fill="rgba(255,255,255,0.9)" />
          <path
            d="M17 49C18.8 40.2 24.5 36 32 36C39.5 36 45.2 40.2 47 49"
            fill="rgba(196,181,253,0.45)"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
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

// أيقونات SVG مخصصة منحنية من الصفر مع توهج تفاعلي عند الضغط والتحويم
export const HomeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4.2 10.6C4.2 9.8 4.6 9.1 5.2 8.6L10.7 4.4C11.5 3.8 12.5 3.8 13.3 4.4L18.8 8.6C19.4 9.1 19.8 9.8 19.8 10.6V17.6C19.8 19.4 18.4 20.8 16.6 20.8H7.4C5.6 20.8 4.2 19.4 4.2 17.6V10.6Z"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.6 20.5V15.4C9.6 14.1 10.7 13 12 13C13.3 13 14.4 14.1 14.4 15.4V20.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M7.8 6.3C7.8 5.1 9.1 4.4 10.1 5.1L18.3 10.6C19.2 11.2 19.2 12.6 18.3 13.2L10.1 18.7C9.1 19.4 7.8 18.7 7.8 17.5V6.3Z"
      fill="currentColor"
      fillOpacity="0.28"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
  </svg>
);

export const PauseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M8.5 6.5C8.5 5.7 9.1 5 9.9 5C10.7 5 11.3 5.7 11.3 6.5V17.5C11.3 18.3 10.7 19 9.9 19C9.1 19 8.5 18.3 8.5 17.5V6.5Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.7" />
    <path d="M13.7 6.5C13.7 5.7 14.3 5 15.1 5C15.9 5 16.5 5.7 16.5 6.5V17.5C16.5 18.3 15.9 19 15.1 19C14.3 19 13.7 18.3 13.7 17.5V6.5Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const VolumeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M5 10.2C5 9.5 5.5 9 6.2 9H8.8L12.7 5.8C13.5 5.1 14.6 5.7 14.6 6.7V17.3C14.6 18.3 13.5 18.9 12.7 18.2L8.8 15H6.2C5.5 15 5 14.5 5 13.8V10.2Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M17.2 9.2C18.3 10.1 18.9 11 18.9 12C18.9 13 18.3 13.9 17.2 14.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M19.3 7C20.8 8.3 21.6 10 21.6 12C21.6 14 20.8 15.7 19.3 17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeOpacity="0.6" />
  </svg>
);

export const MuteIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M5 10.2C5 9.5 5.5 9 6.2 9H8.8L12.7 5.8C13.5 5.1 14.6 5.7 14.6 6.7V17.3C14.6 18.3 13.5 18.9 12.7 18.2L8.8 15H6.2C5.5 15 5 14.5 5 13.8V10.2Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M17 9.6C18.4 11 19.6 12.4 21 14.2M21 9.6C19.6 11.2 18.4 12.6 17 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const FullscreenIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4.5 9V6.8C4.5 5.5 5.5 4.5 6.8 4.5H9M15 4.5H17.2C18.5 4.5 19.5 5.5 19.5 6.8V9M19.5 15V17.2C19.5 18.5 18.5 19.5 17.2 19.5H15M9 19.5H6.8C5.5 19.5 4.5 18.5 4.5 17.2V15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const PipIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="3.2" y="5" width="17.6" height="14" rx="3.4" stroke="currentColor" strokeWidth="1.7" />
    <rect x="11.2" y="10.8" width="7.4" height="5.6" rx="1.8" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const TheaterIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="3" y="5.8" width="18" height="12.4" rx="3.2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" />
    <path d="M6.8 10C10.2 9.4 13.8 9.4 17.2 10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M7.2 14.5H13.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeOpacity="0.6" />
  </svg>
);

export const MultiViewIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="3.8" y="4" width="7.2" height="7" rx="2.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.65" />
    <rect x="13" y="4" width="7.2" height="7" rx="2.2" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.65" />
    <rect x="3.8" y="13" width="7.2" height="7" rx="2.2" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.65" />
    <rect x="13" y="13" width="7.2" height="7" rx="2.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.65" />
  </svg>
);

export const HeartIcon: React.FC<IconProps & { filled?: boolean }> = ({ className = 'w-5 h-5', filled }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M12 20C12 20 4.2 14.7 4.2 9.1C4.2 6.4 6.3 4.4 8.8 4.4C10.3 4.4 11.4 5.2 12 6.2C12.6 5.2 13.7 4.4 15.2 4.4C17.7 4.4 19.8 6.4 19.8 9.1C19.8 14.7 12 20 12 20Z"
      fill="currentColor"
      fillOpacity={filled ? '0.9' : '0.14'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" />
    <path d="M12 8.2V15.8M8.2 12H15.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="10.8" cy="10.8" r="6.4" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.8" />
    <path d="M15.8 15.8C17.2 17.2 18.6 18.6 19.8 19.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const StatsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4.5 16.5C7 14 9 10.5 11.5 11.5C13.8 12.5 15.8 7 19.5 5.5"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M4.5 19.5H19.5"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeOpacity="0.55"
    />
    <circle cx="19.5" cy="5.5" r="2" fill="currentColor" />
  </svg>
);

export const BellIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M6.6 15.2V10.6C6.6 7.5 9 5.2 12 5.2C15 5.2 17.4 7.5 17.4 10.6V15.2C17.4 16 18.2 16.8 19 17.4H5C5.8 16.8 6.6 16 6.6 15.2Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M10 19.3C10.5 20.2 11.2 20.6 12 20.6C12.8 20.6 13.5 20.2 14 19.3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const SettingsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="3.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M12 3.8V5.6M12 18.4V20.2M3.8 12H5.6M18.4 12H20.2M6.2 6.2L7.5 7.5M16.5 16.5L17.8 17.8M17.8 6.2L16.5 7.5M7.5 16.5L6.2 17.8"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M12 3.8C14.8 5.2 16.8 6 18.8 6.6V11.8C18.8 16.2 15.8 19.3 12 20.6C8.2 19.3 5.2 16.2 5.2 11.8V6.6C7.2 6 9.2 5.2 12 3.8Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M9.5 12.2C10.2 12.9 10.7 13.4 11.3 13.9C12.5 12.6 13.6 11.5 14.8 10.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const InfoIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.75" />
    <path d="M12 11.2V16" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="12" cy="8.2" r="1.1" fill="currentColor" />
  </svg>
);

export const ChatIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path
      d="M4.5 7.4C4.5 5.8 5.8 4.5 7.4 4.5H16.6C18.2 4.5 19.5 5.8 19.5 7.4V13.6C19.5 15.2 18.2 16.5 16.6 16.5H10L5.3 19.8V16.2C4.8 15.6 4.5 14.6 4.5 13.6V7.4Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M8.5 9.5H15.5M8.5 12.5H13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const SendIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4.4 11.8C8.8 9.7 13.8 7.3 19.5 4.8C18.3 9.7 17.2 14.5 16.2 19.2L11.5 14.5L4.4 11.8Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
  </svg>
);

export const DragHandleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="9" cy="7" r="1.4" fill="currentColor" />
    <circle cx="15" cy="7" r="1.4" fill="currentColor" />
    <circle cx="9" cy="12" r="1.4" fill="currentColor" />
    <circle cx="15" cy="12" r="1.4" fill="currentColor" />
    <circle cx="9" cy="17" r="1.4" fill="currentColor" />
    <circle cx="15" cy="17" r="1.4" fill="currentColor" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M5.5 7.2H18.5M9.5 7.2V5.4C9.5 4.8 10 4.4 10.5 4.4H13.5C14 4.4 14.5 4.8 14.5 5.4V7.2M7.6 7.2L8.3 17.8C8.4 18.8 9.2 19.5 10.2 19.5H13.8C14.8 19.5 15.6 18.8 15.7 17.8L16.4 7.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ShareIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="17.5" cy="6" r="2.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="6.5" cy="12" r="2.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="17.5" cy="18" r="2.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
    <path d="M8.8 10.8L15.2 7.2M8.8 13.2L15.2 16.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 4.5V14.8M12 14.8C10.7 13.5 9.5 12.3 8.2 11M12 14.8C13.3 13.5 14.5 12.3 15.8 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5.2 18.5C9.7 19.1 14.3 19.1 18.8 18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="5.5" y="10.5" width="13" height="9" rx="3" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.7" />
    <path d="M8.5 10.5V7.8C8.5 5.8 10 4.5 12 4.5C14 4.5 15.5 5.8 15.5 7.8V10.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M5.5 12.5C7.1 14.1 8.4 15.4 9.8 16.8C12.7 13.7 15.6 10.6 18.5 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M6.8 6.8C10.4 10.4 13.6 13.6 17.2 17.2M17.2 6.8C13.6 10.4 10.4 13.6 6.8 17.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const UserIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="8.4" r="3.6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
    <path d="M5.2 19.4C6 16.1 8.6 14.3 12 14.3C15.4 14.3 18 16.1 18.8 19.4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const UserEditIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="10" cy="8" r="3.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.7" />
    <path d="M4.2 19C4.7 15.8 7.2 14 10 14C11.4 14 12.7 14.4 13.7 15.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M15.2 18.8L19.6 14.4L21 15.8L16.6 20.2H15.2V18.8Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const SunIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.7" />
    <path d="M12 3V5.2M12 18.8V21M3 12H5.2M18.8 12H21M5.6 5.6L7.2 7.2M16.8 16.8L18.4 18.4M18.4 5.6L16.8 7.2M7.2 16.8L5.6 18.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const MoonIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M19.5 14.2C18.4 14.7 17.2 15 15.9 15C11.5 15 8 11.5 8 7.1C8 5.8 8.3 4.6 8.8 3.5C5.7 4.6 3.5 7.6 3.5 11.2C3.5 15.8 7.2 19.5 11.8 19.5C15.4 19.5 18.4 17.3 19.5 14.2Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

export const GlobeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.7" />
    <ellipse cx="12" cy="12" rx="4" ry="8.5" stroke="currentColor" strokeWidth="1.5" />
    <path d="M4 12H20" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const SignalIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4.5 17V14.2M9.5 17V11.2M14.5 17V8.2M19.5 17V5.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

export const SparkIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 3.2C12.8 6.4 13.8 8.4 14.4 9.6C15.6 10.2 17.6 11.2 20.8 12C17.6 12.8 15.6 13.8 14.4 14.4C13.8 15.6 12.8 17.6 12 20.8C11.2 17.6 10.2 15.6 9.6 14.4C8.4 13.8 6.4 12.8 3.2 12C6.4 11.2 8.4 10.2 9.6 9.6C10.2 8.4 11.2 6.4 12 3.2Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

export const CommandIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M9 9V6.5C9 5.1 7.9 4 6.5 4C5.1 4 4 5.1 4 6.5C4 7.9 5.1 9 6.5 9H17.5C18.9 9 20 7.9 20 6.5C20 5.1 18.9 4 17.5 4C16.1 4 15 5.1 15 6.5V17.5C15 18.9 16.1 20 17.5 20C18.9 20 20 18.9 20 17.5C20 16.1 18.9 15 17.5 15H6.5C5.1 15 4 16.1 4 17.5C4 18.9 5.1 20 6.5 20C7.9 20 9 18.9 9 17.5V9Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

export const RefreshIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M20 11A8 8 0 0 0 6.4 6.3L4 8.7M4 4V8.7H8.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4 13A8 8 0 0 0 17.6 17.7L20 15.3M20 20V15.3H15.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.7" />
    <path d="M12 7.5V12L15 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ArrowUpIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 18V6M12 6C10.3 7.7 8.7 9.3 7 11M12 6C13.7 7.7 15.3 9.3 17 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ArrowDownIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 6V18M12 18C10.3 16.3 8.7 14.7 7 13M12 18C13.7 16.3 15.3 14.7 17 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CameraIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4 8.5C4 7.4 4.9 6.5 6 6.5H8.4L9.8 4.8C10.1 4.4 10.5 4.2 11 4.2H13C13.5 4.2 13.9 4.4 14.2 4.8L15.6 6.5H18C19.1 6.5 20 7.4 20 8.5V17.5C20 18.6 19.1 19.5 18 19.5H6C4.9 19.5 4 18.6 4 17.5V8.5Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="12" cy="13" r="3.4" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const SlidersIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="9" cy="7" r="2.2" fill="currentColor" />
    <circle cx="15" cy="12" r="2.2" fill="currentColor" />
    <circle cx="10" cy="17" r="2.2" fill="currentColor" />
  </svg>
);

export const EyeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M2.8 12C4.6 8.3 8.1 6 12 6C15.9 6 19.4 8.3 21.2 12C19.4 15.7 15.9 18 12 18C8.1 18 4.6 15.7 2.8 12Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="2.8" fill="currentColor" />
  </svg>
);

export const ZapIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M13.2 3.2L5.5 13.4H11.6L10.8 20.8L18.5 10.6H12.4L13.2 3.2Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

export const RadioIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="2.4" fill="currentColor" />
    <path d="M8.1 15.9A5.5 5.5 0 0 1 8.1 8.1M15.9 8.1A5.5 5.5 0 0 1 15.9 15.9M5.3 18.7A9.5 9.5 0 0 1 5.3 5.3M18.7 5.3A9.5 9.5 0 0 1 18.7 18.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const FilmIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="14" rx="3" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" />
    <path d="M7.5 5V19M16.5 5V19M3.5 9.5H7.5M3.5 14.5H7.5M16.5 9.5H20.5M16.5 14.5H20.5" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const BanIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
    <path d="M6.2 6.2L17.8 17.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const PaletteIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <path d="M12 3.5C7 3.5 3.5 7 3.5 11.8C3.5 16.2 6.8 19.5 11.2 19.5H13.4C14.5 19.5 15.2 18.6 15.1 17.6C15 16.8 15.6 16.2 16.4 16.2H17.6C19.6 16.2 20.5 14.8 20.5 12.6C20.5 7.4 16.8 3.5 12 3.5Z" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="8" cy="11" r="1.2" fill="currentColor" />
    <circle cx="10.5" cy="7.8" r="1.2" fill="currentColor" />
    <circle cx="14.5" cy="8.2" r="1.2" fill="currentColor" />
  </svg>
);

export const DatabaseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <ellipse cx="12" cy="6.5" rx="7.5" ry="2.8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.7" />
    <path d="M4.5 6.5V17.5C4.5 19 7.9 20.3 12 20.3C16.1 20.3 19.5 19 19.5 17.5V6.5" stroke="currentColor" strokeWidth="1.7" />
    <path d="M4.5 12C4.5 13.5 7.9 14.8 12 14.8C16.1 14.8 19.5 13.5 19.5 12" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const CaptionsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} rf-icon-glow`} aria-hidden="true">
    <rect x="3" y="5.5" width="18" height="13" rx="3" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" />
    <path
      d="M10.5 10.2C10 9.6 9.3 9.3 8.5 9.3C7.1 9.3 6.2 10.4 6.2 12C6.2 13.6 7.1 14.7 8.5 14.7C9.3 14.7 10 14.4 10.5 13.8"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M17.5 10.2C17 9.6 16.3 9.3 15.5 9.3C14.1 9.3 13.2 10.4 13.2 12C13.2 13.6 14.1 14.7 15.5 14.7C16.3 14.7 17 14.4 17.5 13.8"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

