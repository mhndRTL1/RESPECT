import React, { useEffect, useRef, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';

interface PosterGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  categoryLabel?: string;
  authorName?: string;
  shareUrl?: string;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export const PosterGeneratorModal: React.FC<PosterGeneratorModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle = '',
  categoryLabel = 'RESPECT LIVE',
  authorName = 'RESPECT LIVE',
  shareUrl = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;

    // 1. Obsidian gradient background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#140928');
    bgGrad.addColorStop(0.5, '#0B0B10');
    bgGrad.addColorStop(1, '#07070A');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Purple radial aura
    const aura = ctx.createRadialGradient(W * 0.25, H * 0.2, 40, W * 0.25, H * 0.2, 620);
    aura.addColorStop(0, 'rgba(151, 48, 255, 0.34)');
    aura.addColorStop(1, 'rgba(151, 48, 255, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, W, H);

    // Outer metallic purple border
    ctx.strokeStyle = 'rgba(151, 48, 255, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    // 3. Respect geometric emblem (exact coordinates scaled from 100x100)
    const ox = 86;
    const oy = 86;
    const scale = 1.15;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#1E1136';
    ctx.strokeStyle = '#9730FF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, 100, 100, 22);
    ctx.fill();
    ctx.stroke();

    const rGrad = ctx.createLinearGradient(18, 16, 84, 84);
    rGrad.addColorStop(0, '#FFFFFF');
    rGrad.addColorStop(1, '#D6CEEF');
    ctx.fillStyle = rGrad;

    ctx.beginPath();
    ctx.moveTo(18, 16);
    ctx.lineTo(84, 16);
    ctx.lineTo(51, 49);
    ctx.lineTo(44, 42);
    ctx.lineTo(57, 29);
    ctx.lineTo(30, 29);
    ctx.lineTo(30, 56);
    ctx.lineTo(40, 46);
    ctx.lineTo(48, 54);
    ctx.lineTo(18, 84);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(53, 52);
    ctx.lineTo(84, 84);
    ctx.lineTo(68, 84);
    ctx.lineTo(46, 59);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Category chip (top right)
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.font = 'bold 28px Cairo, sans-serif';
    ctx.fillStyle = '#C084FC';
    ctx.fillText(categoryLabel, W - 92, 130);
    ctx.font = 'bold 22px Cairo, sans-serif';
    ctx.fillStyle = '#A1A1AA';
    ctx.fillText('RESPECT LIVE', W - 92, 174);

    // 5. Title
    ctx.fillStyle = '#F5F4F9';
    ctx.font = 'bold 54px Cairo, sans-serif';
    const titleLines = wrapLines(ctx, title, W - 184, 4);
    let cursorY = 330;
    for (const line of titleLines) {
      ctx.fillText(line, W - 92, cursorY);
      cursorY += 76;
    }

    // 6. Subtitle / Body excerpt
    if (subtitle.trim()) {
      cursorY += 28;
      ctx.fillStyle = '#D4D4D8';
      ctx.font = '500 32px Cairo, sans-serif';
      const subLines = wrapLines(ctx, subtitle, W - 184, 6);
      for (const line of subLines) {
        ctx.fillText(line, W - 92, cursorY);
        cursorY += 50;
      }
    }

    // 7. Footer bar
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(92, H - 150);
    ctx.lineTo(W - 92, H - 150);
    ctx.stroke();

    ctx.fillStyle = '#C084FC';
    ctx.font = 'bold 28px Cairo, sans-serif';
    ctx.fillText(`بواسطة: ${authorName}`, W - 92, H - 96);

    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 22px Cairo, sans-serif';
    ctx.fillText(shareUrl ? shareUrl.replace(/^https?:\/\//, '').slice(0, 44) : 'RESPECT LIVE • RESPECT', 92, H - 96);

    setRendered(true);
  }, [isOpen, title, subtitle, categoryLabel, authorName, shareUrl]);

  if (!isOpen) return null;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `respect-poster-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-[#110E1A] border border-white/10 overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#C084FC]" />
            <h3 className="text-sm font-bold text-white">تصدير ملصق RESPECT للمشاركة</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col items-center gap-4">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[340px] aspect-square rounded-2xl border border-[#9730FF]/30 shadow-xl"
          />

          <button
            type="button"
            disabled={!rendered}
            onClick={handleDownload}
            className="w-full py-3 rounded-2xl bg-[#9730FF] hover:bg-[#8218F5] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            تنزيل صورة الملصق (1080×1080 PNG)
          </button>
        </div>
      </div>
    </div>
  );
};
