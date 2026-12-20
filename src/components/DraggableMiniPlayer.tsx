import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { CloseIcon, FullscreenIcon, MuteIcon, VolumeIcon } from './icons/CustomIcons';

const POS_STORAGE_KEY = 'rf_mini_pos_v1';

interface MiniPos {
  left: number;
  top: number;
}

interface DraggableMiniPlayerProps {
  title: string;
  isMuted: boolean;
  muteLabel: string;
  unmuteLabel: string;
  expandLabel: string;
  closeLabel: string;
  isAr: boolean;
  onToggleMute: () => void;
  onExpand: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

function clampPos(pos: MiniPos, width: number, height: number): MiniPos {
  const margin = 8;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  return {
    left: Math.min(maxLeft, Math.max(margin, Math.round(pos.left))),
    top: Math.min(maxTop, Math.max(margin, Math.round(pos.top))),
  };
}

function readStoredPos(): MiniPos | null {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MiniPos>;
    if (typeof parsed.left === 'number' && typeof parsed.top === 'number' && Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) {
      return { left: parsed.left, top: parsed.top };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export const DraggableMiniPlayer: React.FC<DraggableMiniPlayerProps> = ({
  title,
  isMuted,
  muteLabel,
  unmuteLabel,
  expandLabel,
  closeLabel,
  isAr,
  onToggleMute,
  onExpand,
  onClose,
  children,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
  } | null>(null);

  const [pos, setPos] = useState<MiniPos | null>(() => {
    if (typeof window === 'undefined') return null;
    return readStoredPos();
  });
  const [dragging, setDragging] = useState(false);

  const savePos = useCallback((next: MiniPos | null) => {
    try {
      if (next) {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(POS_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onResize = () => {
      const el = boxRef.current;
      if (!el) return;
      setPos((prev) => {
        if (!prev) return null;
        const rect = el.getBoundingClientRect();
        return clampPos(prev, rect.width || 300, rect.height || 200);
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Clamp initial stored position once mounted
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !pos) return;
    const rect = el.getBoundingClientRect();
    const clamped = clampPos(pos, rect.width || 300, rect.height || 200);
    if (clamped.left !== pos.left || clamped.top !== pos.top) {
      setPos(clamped);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture failure
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const el = boxRef.current;
    if (!d || d.pointerId !== e.pointerId || !el) return;
    const rect = el.getBoundingClientRect();
    const next = clampPos(
      {
        left: d.originLeft + (e.clientX - d.startX),
        top: d.originTop + (e.clientY - d.startY),
      },
      rect.width || 300,
      rect.height || 200
    );
    setPos(next);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setPos((curr) => {
      if (curr) savePos(curr);
      return curr;
    });
  };

  const handleResetPos = () => {
    setPos(null);
    savePos(null);
  };

  const stylePos: React.CSSProperties | undefined = pos
    ? { left: `${pos.left}px`, top: `${pos.top}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  return (
    <div
      ref={boxRef}
      style={stylePos}
      className={`fixed z-40 w-[min(18.5rem,calc(100vw-24px))] sm:w-80 rounded-2xl bg-[#15141B]/95 rf-glass overflow-hidden shadow-2xl shadow-black/75 border transition-shadow ${
        pos ? '' : 'bottom-[calc(82px+env(safe-area-inset-bottom))] lg:bottom-5 end-3 sm:end-4'
      } ${
        dragging
          ? 'border-[#9730FF] shadow-[0_18px_45px_rgba(122,0,255,0.45)] cursor-grabbing'
          : 'border-white/[0.12] rf-enter'
      }`}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={handleResetPos}
        title={isAr ? 'اسحب للتحريك · نقر مزدوج لإعادة الموضع' : 'Drag to move · Double-click to reset'}
        className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/[0.08] bg-black/45 text-xs text-white select-none touch-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="min-w-0 flex items-center gap-1.5">
          <GripHorizontal className="w-3.5 h-3.5 text-[#C9A8FF]/70 shrink-0" />
          <span className="rs-eq-bars shrink-0" aria-hidden="true">
            <span className="rs-eq-bar" />
            <span className="rs-eq-bar" />
            <span className="rs-eq-bar" />
          </span>
          <span className="font-bold truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            title={isMuted ? unmuteLabel : muteLabel}
            aria-label={isMuted ? unmuteLabel : muteLabel}
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-white/15 cursor-pointer"
          >
            {isMuted ? (
              <MuteIcon className="w-4 h-4 text-amber-300" />
            ) : (
              <VolumeIcon className="w-4 h-4 text-[#2EE6A6]" />
            )}
          </button>
          <button
            type="button"
            onClick={onExpand}
            title={expandLabel}
            aria-label={expandLabel}
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <FullscreenIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={closeLabel}
            aria-label={closeLabel}
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-rose-500/25 text-rose-400 cursor-pointer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
      {children}
    </div>
  );
};
