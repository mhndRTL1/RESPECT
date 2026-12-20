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

    const w = 960;
    const h = 540;
    canvas.width = w;
    canvas.height = h;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0D0919');
    bg.addColorStop(0.55, '#1D0F38');
    bg.addColorStop(1, '#092420');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Glow orbs
    const g1 = ctx.createRadialGradient(180, 120, 20, 180, 120, 320);
    g1.addColorStop(0, 'rgba(122,0,255,0.45)');
    g1.addColorStop(1, 'rgba(122,0,255,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(820, 420, 20, 820, 420, 280);
    g2.addColorStop(0, 'rgba(46,230,166,0.32)');
    g2.addColorStop(1, 'rgba(46,230,166,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Frame border
    ctx.strokeStyle = 'rgba(201,168,255,0.35)';
    ctx.lineWidth = 3;
    ctx.roundRect(24, 24, w - 48, h - 48, 28);
    ctx.stroke();

    // Brand header
    ctx.fillStyle = '#C9A8FF';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('RESPECT LIVE · VIEWER CARD', 64, 86);

    // Initials circle
    ctx.fillStyle = '#7A00FF';
    ctx.beginPath();
    ctx.arc(124, 215, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((displayName || 'R').slice(0, 2).toUpperCase(), 124, 230);

    // Name & Stats
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText((displayName || 'Respect Viewer').slice(0, 22), 210, 210);

    const hours = (Math.max(0, watchMinutes) / 60).toFixed(1);
    ctx.fillStyle = '#2EE6A6';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`${hours} hrs watched  ·  ${favorites.length} favorites`, 210, 256);

    // Favorite channels row
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Top Channels:', 64, 358);

    const topFavs = favorites.slice(0, 4);
    if (topFavs.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '22px sans-serif';
      ctx.fillText('Respect Community Member', 64, 405);
    } else {
      topFavs.forEach((f, idx) => {
        const bx = 64 + idx * 212;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(bx, 378, 196, 62, 16);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText((f.displayName || f.username).slice(0, 14), bx + 18, 417);
      });
    }

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '18px sans-serif';
    ctx.fillText(window.location.host || 'respect-live', 64, 488);

    setDataUrl(canvas.toDataURL('image/png'));
  }, [open, displayName, watchMinutes, favorites]);

  if (!open) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `respect-viewer-card-${Date.now()}.png`;
    a.click();
  };

  const handleShare = async () => {
    if (!canvasRef.current || !navigator.share) {
      handleDownload();
      return;
    }
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'respect-viewer-card.png', { type: 'image/png' });
      try {
        await navigator.share({
          title: isAr ? 'بطاقة مشاهد ريسبكت لايف' : 'Respect Live Viewer Card',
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
