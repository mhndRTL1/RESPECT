import React, { useEffect, useRef, useState } from 'react';
import { Download, Share2, Sparkles, X } from 'lucide-react';
import { FavoriteStreamer, Language } from '../types';

interface ViewerCardModalProps {
  open: boolean;
  lang: Language;
  displayName: string;
  watchMinutes: number;
  favorites: FavoriteStreamer[];
  onClose: () => void;
}

export const ViewerCardModal: React.FC<ViewerCardModalProps> = ({
  open,
  lang,
  displayName,
  watchMinutes,
  favorites,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const drawCard = (logoImg: HTMLImageElement | null) => {
      if (cancelled) return;
      const w = 960;
      const h = 540;
      canvas.width = w;
      canvas.height = h;

      // Keep canvas coordinate system strictly deterministic regardless of document dir
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      // Background gradient
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0C0818');
      bg.addColorStop(0.52, '#1C0E38');
      bg.addColorStop(1, '#08241F');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Ambient glow orbs
      const g1 = ctx.createRadialGradient(isAr ? 790 : 170, 120, 20, isAr ? 790 : 170, 120, 340);
      g1.addColorStop(0, 'rgba(138, 43, 255, 0.44)');
      g1.addColorStop(1, 'rgba(138, 43, 255, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const g2 = ctx.createRadialGradient(isAr ? 160 : 810, 420, 20, isAr ? 160 : 810, 420, 310);
      g2.addColorStop(0, 'rgba(46, 230, 166, 0.28)');
      g2.addColorStop(1, 'rgba(46, 230, 166, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);

      // Subtle inner border
      ctx.strokeStyle = 'rgba(201, 168, 255, 0.32)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(24, 24, w - 48, h - 48, 28);
      ctx.stroke();

      // Inner accent top line
      const lineGrad = ctx.createLinearGradient(64, 0, w - 64, 0);
      lineGrad.addColorStop(0, 'rgba(168, 85, 247, 0.0)');
      lineGrad.addColorStop(0.5, 'rgba(201, 168, 255, 0.65)');
      lineGrad.addColorStop(1, 'rgba(46, 230, 166, 0.0)');
      ctx.fillStyle = lineGrad;
      ctx.fillRect(64, 24, w - 128, 3);

      const safeDisplayName = (displayName || (isAr ? 'مشاهد ريسبكت' : 'Respect Viewer')).trim().slice(0, 24);
      const hours = (Math.max(0, watchMinutes) / 60).toFixed(1);
      const favCount = favorites.length;
      const topFavs = favorites.slice(0, 4);

      const fontStack = '"Cairo", "IBM Plex Sans Arabic", "Tajawal", system-ui, -apple-system, sans-serif';

      // Brand header row (never clips regardless of RTL/LTR)
      const logoSize = 44;
      if (isAr) {
        if (logoImg) {
          ctx.drawImage(logoImg, w - 64 - logoSize, 52, logoSize, logoSize);
        }
        ctx.direction = 'ltr';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#E5D4FF';
        ctx.font = `800 22px ${fontStack}`;
        ctx.fillText('RESPECT ZONE', w - 64 - (logoImg ? logoSize + 14 : 0), 75);
        ctx.direction = 'rtl';
        ctx.fillStyle = '#A9A3C2';
        ctx.font = `600 16px ${fontStack}`;
        ctx.fillText('بطاقة المشاهد الرسمية', w - 64 - (logoImg ? logoSize + 14 : 0), 96);

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(201, 168, 255, 0.65)';
        ctx.font = `700 16px ${fontStack}`;
        ctx.fillText('VIEWER CARD', 64, 80);
      } else {
        if (logoImg) {
          ctx.drawImage(logoImg, 64, 52, logoSize, logoSize);
        }
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#E5D4FF';
        ctx.font = `800 22px ${fontStack}`;
        ctx.fillText('RESPECT ZONE', 64 + (logoImg ? logoSize + 14 : 0), 75);
        ctx.fillStyle = '#A9A3C2';
        ctx.font = `600 16px ${fontStack}`;
        ctx.fillText('Official Viewer Card', 64 + (logoImg ? logoSize + 14 : 0), 96);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(201, 168, 255, 0.65)';
        ctx.font = `700 16px ${fontStack}`;
        ctx.fillText('RESPECT ZONE', w - 64, 80);
      }

      // Soft horizontal divider under header
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(64, 118, w - 128, 1.5);

      // Avatar circle
      const avatarR = 54;
      const avatarCx = isAr ? w - 64 - avatarR : 64 + avatarR;
      const avatarCy = 210;
      const avGrad = ctx.createLinearGradient(
        avatarCx - avatarR,
        avatarCy - avatarR,
        avatarCx + avatarR,
        avatarCy + avatarR
      );
      avGrad.addColorStop(0, '#9333EA');
      avGrad.addColorStop(1, '#581C87');
      ctx.fillStyle = avGrad;
      ctx.beginPath();
      ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(201, 168, 255, 0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 36px ${fontStack}`;
      const initials = safeDisplayName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 1)
        .map((p) => p.slice(0, 2))
        .join('')
        .toUpperCase() || 'R';
      ctx.fillText(initials, avatarCx, avatarCy + 12);

      // Display name
      const textAnchorX = isAr ? avatarCx - avatarR - 30 : avatarCx + avatarR + 30;
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 42px ${fontStack}`;
      ctx.fillText(safeDisplayName, textAnchorX, 198);

      // KPI stat pills (completely immune to RTL/LTR text jumbling!)
      const stats = isAr
        ? [
            { value: `${hours}`, label: 'ساعة مشاهدة', color: '#2EE6A6', bgColor: 'rgba(46, 230, 166, 0.14)', border: 'rgba(46, 230, 166, 0.36)' },
            { value: `${favCount}`, label: 'قناة مفضلة', color: '#D8B4FE', bgColor: 'rgba(168, 85, 247, 0.16)', border: 'rgba(192, 132, 252, 0.38)' },
          ]
        : [
            { value: `${hours} hrs`, label: 'Watched', color: '#2EE6A6', bgColor: 'rgba(46, 230, 166, 0.14)', border: 'rgba(46, 230, 166, 0.36)' },
            { value: `${favCount}`, label: 'Favorites', color: '#D8B4FE', bgColor: 'rgba(168, 85, 247, 0.16)', border: 'rgba(192, 132, 252, 0.38)' },
          ];

      const pillH = 44;
      const pillY = 222;
      let cursorX = textAnchorX;
      stats.forEach((st) => {
        ctx.font = `700 20px ${fontStack}`;
        const labelW = ctx.measureText(st.label).width;
        ctx.font = `800 22px ${fontStack}`;
        const valW = ctx.measureText(st.value).width;
        const pillW = Math.ceil(labelW + valW + 46);
        const px = isAr ? cursorX - pillW : cursorX;

        ctx.fillStyle = st.bgColor;
        ctx.beginPath();
        ctx.roundRect(px, pillY, pillW, pillH, 12);
        ctx.fill();
        ctx.strokeStyle = st.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (isAr) {
          ctx.direction = 'ltr';
          ctx.textAlign = 'right';
          ctx.fillStyle = st.color;
          ctx.font = `800 22px ${fontStack}`;
          ctx.fillText(st.value, px + pillW - 16, pillY + 30);

          ctx.direction = 'rtl';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#E9E4F5';
          ctx.font = `600 18px ${fontStack}`;
          ctx.fillText(st.label, px + 16, pillY + 29);
          cursorX = px - 14;
        } else {
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.fillStyle = st.color;
          ctx.font = `800 22px ${fontStack}`;
          ctx.fillText(st.value, px + 16, pillY + 30);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#E9E4F5';
          ctx.font = `600 18px ${fontStack}`;
          ctx.fillText(st.label, px + pillW - 16, pillY + 29);
          cursorX = px + pillW + 14;
        }
      });

      // Top channels section
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = isAr ? 'right' : 'left';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.font = `700 21px ${fontStack}`;
      ctx.fillText(isAr ? 'أبرز القنوات المفضلة' : 'Top Favorite Channels', isAr ? w - 64 : 64, 336);

      if (topFavs.length === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.beginPath();
        ctx.roundRect(64, 358, w - 128, 66, 16);
        ctx.fill();
        ctx.direction = isAr ? 'rtl' : 'ltr';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
        ctx.font = `600 21px ${fontStack}`;
        ctx.fillText(isAr ? 'عضو مميز في مجتمع RESPECT ZONE' : 'Active RESPECT ZONE Community Member', w / 2, 399);
      } else {
        const gap = 16;
        const totalAvail = w - 128;
        const chipW = Math.floor((totalAvail - gap * 3) / 4);
        const chipH = 66;
        const chipY = 358;

        topFavs.forEach((f, idx) => {
          const cx = isAr ? w - 64 - chipW - idx * (chipW + gap) : 64 + idx * (chipW + gap);
          const chipGrad = ctx.createLinearGradient(cx, chipY, cx + chipW, chipY + chipH);
          chipGrad.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
          chipGrad.addColorStop(1, 'rgba(46, 230, 166, 0.07)');
          ctx.fillStyle = chipGrad;
          ctx.beginPath();
          ctx.roundRect(cx, chipY, chipW, chipH, 16);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Small live-style emerald dot accent
          const dotX = isAr ? cx + chipW - 18 : cx + 18;
          ctx.fillStyle = '#9333EA';
          ctx.beginPath();
          ctx.arc(dotX, chipY + chipH / 2, 4.5, 0, Math.PI * 2);
          ctx.fill();

          const rawLabel = (f.displayName || f.username || '').trim().slice(0, 14);
          const hasArabic = /[\u0600-\u06FF]/.test(rawLabel);
          ctx.direction = hasArabic ? 'rtl' : 'ltr';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 21px ${fontStack}`;
          ctx.fillText(rawLabel, cx + chipW / 2, chipY + 41, chipW - 44);
        });
      }

      // Footer bar
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(64, 456, w - 128, 1);

      const hostLabel = (typeof window !== 'undefined' && window.location.host) ? window.location.host : 'respect-zone.vercel.app';
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = `600 17px ${fontStack}`;
      ctx.fillText(hostLabel, 64, 490);

      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(46, 230, 166, 0.85)';
      ctx.font = `700 16px ${fontStack}`;
      ctx.fillText(isAr ? 'مجتمع البث المباشر الرسمي' : 'OFFICIAL LIVE HUB', w - 64, 490);

      ctx.restore();
      setDataUrl(canvas.toDataURL('image/png'));
    };

    // Draw immediately with fallback, then upgrade seamlessly when emblem finishes loading
    drawCard(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => drawCard(img);
    img.onerror = () => {};
    img.src = '/respect-hex-logo.png';

    return () => {
      cancelled = true;
    };
  }, [open, displayName, watchMinutes, favorites, isAr]);

  if (!open) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `respect-zone-viewer-card-${Date.now()}.png`;
    a.click();
  };

  const handleShare = async () => {
    if (!canvasRef.current || !navigator.share) {
      handleDownload();
      return;
    }
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'respect-zone-viewer-card.png', { type: 'image/png' });
      try {
        await navigator.share({
          title: isAr ? 'بطاقة مشاهد RESPECT ZONE' : 'RESPECT ZONE Viewer Card',
          files: [file],
        });
      } catch {
        // user cancelled share
      }
    }, 'image/png');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl bg-[#151220] border border-[#C9A8FF]/35 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Sparkles className="w-4 h-4 text-[#2EE6A6]" />
            <span>{isAr ? 'بطاقة المشاهد القابلة للمشاركة' : 'Shareable Viewer Card'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[34px] min-h-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <canvas ref={canvasRef} className="w-full rounded-2xl border border-white/15 shadow-lg" />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[40px] px-4 rounded-xl rf-surface-soft text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#C9A8FF]" />
              <span>{isAr ? 'مشاركة البطاقة' : 'Share'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[40px] px-5 rounded-xl rf-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isAr ? 'تحميل PNG' : 'Download PNG'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
