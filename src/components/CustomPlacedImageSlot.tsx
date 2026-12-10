import React from 'react';
import { CustomImagePlacement, SiteConfig } from '../types';
import { sanitizeExternalUrl, sanitizeMediaUrl } from './admin/adminShared';

interface CustomImageConfig {
  url: string;
  placement: CustomImagePlacement;
  link: string;
  width: number;
  height: number;
  align: 'start' | 'center' | 'end';
  posX: number;
  posY: number;
  offsetX: number;
  offsetY: number;
  radius: number;
  opacity: number;
  fit: 'cover' | 'contain';
}

function readSlotConfig(cfg: SiteConfig | undefined, slot: 1 | 2): CustomImageConfig | null {
  if (!cfg) return null;
  if (slot === 1) {
    const url = sanitizeMediaUrl(cfg.customImg1Url);
    const placement = cfg.customImg1Placement || 'hidden';
    if (!url || placement === 'hidden') return null;
    return {
      url,
      placement,
      link: sanitizeExternalUrl(cfg.customImg1Link),
      width: Math.min(100, Math.max(10, Number(cfg.customImg1Width ?? 100))),
      height: Math.min(480, Math.max(48, Number(cfg.customImg1Height ?? 130))),
      align: cfg.customImg1Align === 'start' || cfg.customImg1Align === 'end' ? cfg.customImg1Align : 'center',
      posX: Math.min(100, Math.max(0, Number(cfg.customImg1PosX ?? 50))),
      posY: Math.min(100, Math.max(0, Number(cfg.customImg1PosY ?? 50))),
      offsetX: Math.min(120, Math.max(-120, Number(cfg.customImg1OffsetX ?? 0))),
      offsetY: Math.min(120, Math.max(-120, Number(cfg.customImg1OffsetY ?? 0))),
      radius: Math.min(48, Math.max(0, Number(cfg.customImg1Radius ?? 20))),
      opacity: Math.min(100, Math.max(10, Number(cfg.customImg1Opacity ?? 100))),
      fit: cfg.customImg1Fit === 'contain' ? 'contain' : 'cover',
    };
  }

  const url = sanitizeMediaUrl(cfg.customImg2Url);
  const placement = cfg.customImg2Placement || 'hidden';
  if (!url || placement === 'hidden') return null;
  return {
    url,
    placement,
    link: sanitizeExternalUrl(cfg.customImg2Link),
    width: Math.min(100, Math.max(10, Number(cfg.customImg2Width ?? 100))),
    height: Math.min(480, Math.max(48, Number(cfg.customImg2Height ?? 130))),
    align: cfg.customImg2Align === 'start' || cfg.customImg2Align === 'end' ? cfg.customImg2Align : 'center',
    posX: Math.min(100, Math.max(0, Number(cfg.customImg2PosX ?? 50))),
    posY: Math.min(100, Math.max(0, Number(cfg.customImg2PosY ?? 50))),
    offsetX: Math.min(120, Math.max(-120, Number(cfg.customImg2OffsetX ?? 0))),
    offsetY: Math.min(120, Math.max(-120, Number(cfg.customImg2OffsetY ?? 0))),
    radius: Math.min(48, Math.max(0, Number(cfg.customImg2Radius ?? 20))),
    opacity: Math.min(100, Math.max(10, Number(cfg.customImg2Opacity ?? 100))),
    fit: cfg.customImg2Fit === 'contain' ? 'contain' : 'cover',
  };
}

const SinglePlacedImage: React.FC<{ item: CustomImageConfig; isFloating?: boolean }> = ({
  item,
  isFloating = false,
}) => {
  const alignClass =
    item.align === 'start' ? 'justify-start' : item.align === 'end' ? 'justify-end' : 'justify-center';

  const imgStyle: React.CSSProperties = {
    height: `${item.height}px`,
    objectFit: item.fit,
    objectPosition: `${item.posX}% ${item.posY}%`,
    borderRadius: `${item.radius}px`,
    opacity: item.opacity / 100,
  };

  const wrapperStyle: React.CSSProperties = isFloating
    ? {
        width: `${Math.min(340, Math.max(96, Math.round(item.width * 3.2)))}px`,
        transform: `translate3d(${item.offsetX}px, ${item.offsetY}px, 0)`,
      }
    : {
        width: `${item.width}%`,
        transform:
          item.offsetX !== 0 || item.offsetY !== 0
            ? `translate3d(${item.offsetX}px, ${item.offsetY}px, 0)`
            : undefined,
      };

  const content = (
    <div
      style={wrapperStyle}
      className="overflow-hidden border border-purple-300/20 bg-black/15 shadow-lg transition-transform duration-200 hover:brightness-105"
    >
      <img
        src={item.url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        style={imgStyle}
        className="w-full block select-none"
      />
    </div>
  );

  const wrapped = item.link ? (
    <a
      href={item.link}
      target="_blank"
      rel="noopener noreferrer"
      className="block max-w-full"
    >
      {content}
    </a>
  ) : (
    content
  );

  if (isFloating) {
    return (
      <div
        className={`fixed bottom-20 lg:bottom-6 z-30 pointer-events-auto ${
          item.align === 'start' ? 'start-4' : item.align === 'center' ? 'start-1/2 -translate-x-1/2' : 'end-4'
        }`}
      >
        {wrapped}
      </div>
    );
  }

  return <div className={`w-full flex ${alignClass}`}>{wrapped}</div>;
};

export const CustomPlacedImageSlot: React.FC<{
  placement: CustomImagePlacement;
  siteConfig?: SiteConfig;
  className?: string;
}> = ({ placement, siteConfig, className = '' }) => {
  const slot1 = readSlotConfig(siteConfig, 1);
  const slot2 = readSlotConfig(siteConfig, 2);

  const matched: CustomImageConfig[] = [];
  if (slot1 && slot1.placement === placement) matched.push(slot1);
  if (slot2 && slot2.placement === placement) matched.push(slot2);

  if (matched.length === 0) return null;

  if (placement === 'floating_corner') {
    return (
      <>
        {matched.map((item, idx) => (
          <SinglePlacedImage key={`float_${idx}`} item={item} isFloating />
        ))}
      </>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {matched.map((item, idx) => (
        <SinglePlacedImage key={`${placement}_${idx}`} item={item} />
      ))}
    </div>
  );
};
