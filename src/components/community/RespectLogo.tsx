import React from 'react';
import { Crown, ShieldCheck } from 'lucide-react';
import { RespectHexBadge } from '../icons/CustomIcons';

export const RespectLogo: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}> = ({ size = 'md', showText = true, className = '' }) => {
  const px =
    size === 'xs' ? 24 : size === 'sm' ? 32 : size === 'md' ? 40 : size === 'lg' ? 52 : 68;
  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <RespectHexBadge sizePx={px} />
      {showText && (
        <div className="flex flex-col leading-tight min-w-0">
          <span className="font-display-rf font-extrabold text-sm text-[#170A2E] dark:text-white truncate">
            مجتمع ريسبكت
          </span>
          <span className="font-display-en text-[10px] font-bold tracking-[0.16em] text-[#7A00FF] dark:text-[#C9A8FF]" dir="ltr">
            RESPECT LIVE
          </span>
        </div>
      )}
    </div>
  );
};

export const RespectEmblem: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <RespectHexBadge className={className} />
);

export const AdminCrownSvg: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5 text-amber-400',
}) => <Crown className={`${className} shrink-0`} aria-hidden="true" />;

export const ModShieldSvg: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5 text-[#2EE6A6]',
}) => <ShieldCheck className={`${className} shrink-0`} aria-hidden="true" />;
