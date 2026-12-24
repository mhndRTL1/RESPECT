import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  GripHorizontal,
  MessageSquare,
  Minimize2,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { fetchKickChannelChat } from '../lib/kickApi';
import { ChatMessage, KickStreamItem, Language } from '../types';
import { renderChatTextWithEmotes } from './ChannelChat';

interface FloatingChatOverlayProps {
  channel: KickStreamItem;
  lang: Language;
  onClose: () => void;
}

type OverlayFontSize = 'sm' | 'md' | 'lg';
type OverlayPreset = 'sm' | 'md' | 'lg';

interface OverlayPrefs {
  opacity: number; // 0.2 -> 0.95
  fontSize: OverlayFontSize;
  preset: OverlayPreset;
  width: number;
  height: number;
  xPct: number; // 0 -> 100 within parent width
  yPct: number; // 0 -> 100 within parent height
}

const STORAGE_KEY = 'rf_overlay_chat_v1';

const PRESET_DIMS: Record<OverlayPreset, { width: number; height: number }> = {
  sm: { width: 225, height: 190 },
  md: { width: 285, height: 260 },
  lg: { width: 350, height: 340 },
};

const DEFAULT_PREFS: OverlayPrefs = {
  opacity: 0.62,
  fontSize: 'sm',
  preset: 'md',
  width: 285,
  height: 260,
  xPct: 3,
  yPct: 8,
};

function loadPrefs(): OverlayPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<OverlayPrefs>;
    return {
      opacity: typeof p.opacity === 'number' ? Math.max(0.2, Math.min(0.95, p.opacity)) : DEFAULT_PREFS.opacity,
      fontSize: p.fontSize === 'sm' || p.fontSize === 'md' || p.fontSize === 'lg' ? p.fontSize : DEFAULT_PREFS.fontSize,
      preset: p.preset === 'sm' || p.preset === 'md' || p.preset === 'lg' ? p.preset : DEFAULT_PREFS.preset,
      width: typeof p.width === 'number' ? Math.max(185, Math.min(520, p.width)) : DEFAULT_PREFS.width,
      height: typeof p.height === 'number' ? Math.max(130, Math.min(480, p.height)) : DEFAULT_PREFS.height,
      xPct: typeof p.xPct === 'number' ? Math.max(0, Math.min(92, p.xPct)) : DEFAULT_PREFS.xPct,
      yPct: typeof p.yPct === 'number' ? Math.max(0, Math.min(88, p.yPct)) : DEFAULT_PREFS.yPct,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export const FloatingChatOverlay: React.FC<FloatingChatOverlayProps> = ({
  channel,
  lang,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const [prefs, setPrefs] = useState<OverlayPrefs>(loadPrefs);
  const [minimized, setMinimized] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isScrolledUp, setIsScrolledUp] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastMsgIdRef = useRef<string>('');
  const kickChannelIdRef = useRef<number | null>(channel.kickChannelId ?? null);

  // Drag / Resize state refs
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    startW: number;
    startH: number;
    parentW: number;
    parentH: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  useEffect(() => {
    kickChannelIdRef.current = channel.kickChannelId ?? null;
    setMessages([]);
    lastMsgIdRef.current = '';
    setUnreadCount(0);
    setIsScrolledUp(false);
    isNearBottomRef.current = true;
  }, [channel.slug, channel.kickChannelId]);

  const syncChat = useCallback(async () => {
    try {
      const res = await fetchKickChannelChat(
        channel.username || channel.slug,
        kickChannelIdRef.current
      );
      if (res.channelId) kickChannelIdRef.current = res.channelId;
      if (!res.ok) {
        setConnected(false);
        return;
      }
      setConnected(true);
      const incoming: ChatMessage[] = res.messages.map((m) => ({
        id: `kick_${m.id}`,
        channelSlug: channel.slug,
        authorUid: 'kick',
        authorName: m.authorName,
        authorColor: m.authorColor,
        badgeLabel: m.badgeLabel,
        text: m.text,
        isAdminBadge: false,
        createdAt: m.createdAt,
        source: 'kick-ws',
      }));

      setMessages((prev) => {
        const map = new Map<string, ChatMessage>();
        for (const oldMsg of prev) map.set(oldMsg.id, oldMsg);
        for (const nextMsg of incoming) map.set(nextMsg.id, nextMsg);
        const merged = Array.from(map.values())
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
          .slice(-60);

        const prevLast = lastMsgIdRef.current;
        const nextLast = merged.length > 0 ? merged[merged.length - 1].id : '';
        if (nextLast && nextLast !== prevLast) {
          if (prevLast && !isNearBottomRef.current) {
            const prevIdx = merged.findIndex((x) => x.id === prevLast);
            const delta = prevIdx >= 0 ? merged.length - 1 - prevIdx : 1;
            if (delta > 0) {
              setUnreadCount((c) => Math.min(99, c + delta));
            }
          }
          lastMsgIdRef.current = nextLast;
        }
        return merged;
      });
    } catch {
      setConnected(false);
    }
  }, [channel.slug, channel.username]);

  useEffect(() => {
    let cancelled = false;
    void syncChat();
    const timer = window.setInterval(() => {
      if (cancelled || document.visibilityState === 'hidden') return;
      void syncChat();
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [syncChat]);

  // Internal container scroll only — never scrolls the page window
  useEffect(() => {
    if (minimized || !isNearBottomRef.current) return;
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, minimized]);

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = dist <= 65;
    isNearBottomRef.current = nearBottom;
    setIsScrolledUp(!nearBottom);
    if (nearBottom) setUnreadCount(0);
  };

  const scrollToLatest = () => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setIsScrolledUp(false);
    setUnreadCount(0);
  };

  const startPointerDrag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    const el = rootRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    e.preventDefault();
    e.stopPropagation();

    const pRect = parent.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left - pRect.left,
      startTop: rect.top - pRect.top,
      startW: rect.width,
      startH: rect.height,
      parentW: Math.max(1, pRect.width),
      parentH: Math.max(1, pRect.height),
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dx = ev.clientX - st.startX;
      const dy = ev.clientY - st.startY;
      if (st.mode === 'move') {
        const maxLeft = Math.max(0, st.parentW - st.startW);
        const maxTop = Math.max(0, st.parentH - st.startH);
        const nextLeft = Math.max(0, Math.min(maxLeft, st.startLeft + dx));
        const nextTop = Math.max(0, Math.min(maxTop, st.startTop + dy));
        setPrefs((p) => ({
          ...p,
          xPct: (nextLeft / st.parentW) * 100,
          yPct: (nextTop / st.parentH) * 100,
        }));
      } else {
        const maxW = Math.min(520, st.parentW - st.startLeft);
        const maxH = Math.min(480, st.parentH - st.startTop);
        const nextW = Math.max(185, Math.min(Math.max(185, maxW), st.startW + dx));
        const nextH = Math.max(130, Math.min(Math.max(130, maxH), st.startH + dy));
        setPrefs((p) => ({
          ...p,
          width: Math.round(nextW),
          height: Math.round(nextH),
        }));
      }
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const fontSizeClass =
    prefs.fontSize === 'sm'
      ? 'text-[11px] leading-snug'
      : prefs.fontSize === 'lg'
      ? 'text-[13.5px] leading-relaxed'
      : 'text-[12px] leading-snug';

  const bgAlpha = Math.max(0.2, Math.min(0.95, prefs.opacity));

  return (
    <div
      ref={rootRef}
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        left: `${prefs.xPct}%`,
        top: `${prefs.yPct}%`,
        width: minimized ? 'auto' : `min(${prefs.width}px, 92%)`,
        height: minimized ? 'auto' : `min(${prefs.height}px, 86%)`,
        backgroundColor: `rgba(12, 8, 22, ${bgAlpha})`,
      }}
      className="absolute z-30 flex flex-col rounded-2xl border border-purple-300/30 shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-md text-white select-none overflow-hidden"
    >
      {/* Header / Drag Handle */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          startPointerDrag(e, 'move');
        }}
        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-white/12 bg-black/25 cursor-grab active:cursor-grabbing touch-none shrink-0"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-purple-200/80 shrink-0" />
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-400'
            }`}
          />
          <MessageSquare className="w-3.5 h-3.5 text-[#C9A8FF] shrink-0" />
          <span className="text-[11px] font-bold truncate">
            {isAr ? 'شات البث' : 'Live Chat'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!minimized && (
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title={isAr ? 'تعديل الشفافية والحجم' : 'Customize overlay'}
              className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                settingsOpen ? 'bg-[#8C00FF] text-white' : 'hover:bg-white/15 text-purple-100'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMinimized((v) => !v);
              setSettingsOpen(false);
            }}
            title={minimized ? (isAr ? 'توسيع' : 'Expand') : isAr ? 'تصغير' : 'Minimize'}
            className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white/15 text-purple-100 cursor-pointer"
          >
            {minimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title={isAr ? 'إغلاق الشات العائم' : 'Close overlay chat'}
            className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-rose-500/30 text-purple-100 hover:text-rose-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Settings Bar */}
      {!minimized && settingsOpen && (
        <div className="px-2.5 py-2 border-b border-white/12 bg-black/45 space-y-2 text-[10px] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-purple-200 font-semibold whitespace-nowrap">
              {isAr ? 'الشفافية' : 'Opacity'} ({Math.round(prefs.opacity * 100)}%)
            </span>
            <input
              type="range"
              min={20}
              max={95}
              step={5}
              value={Math.round(prefs.opacity * 100)}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))
              }
              className="w-24 accent-[#8C00FF] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-purple-200 font-semibold whitespace-nowrap">
              {isAr ? 'الخط' : 'Text'}
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  ['sm', isAr ? 'صغير' : 'S'],
                  ['md', isAr ? 'وسط' : 'M'],
                  ['lg', isAr ? 'كبير' : 'L'],
                ] as const
              ).map(([sz, label]) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, fontSize: sz }))}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                    prefs.fontSize === sz
                      ? 'bg-[#8C00FF] text-white'
                      : 'bg-white/10 text-purple-100 hover:bg-white/20'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-purple-200 font-semibold whitespace-nowrap">
              {isAr ? 'الحجم' : 'Size'}
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  ['sm', isAr ? 'صغير' : 'S'],
                  ['md', isAr ? 'وسط' : 'M'],
                  ['lg', isAr ? 'كبير' : 'L'],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setPrefs((p) => ({
                      ...p,
                      preset,
                      width: PRESET_DIMS[preset].width,
                      height: PRESET_DIMS[preset].height,
                    }))
                  }
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                    prefs.preset === preset
                      ? 'bg-[#2EE6A6] text-[#090412]'
                      : 'bg-white/10 text-purple-100 hover:bg-white/20'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPrefs(DEFAULT_PREFS)}
                title={isAr ? 'إعادة تعيين المكان والحجم' : 'Reset position & size'}
                className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-purple-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Messages Body */}
      {!minimized && (
        <div className="relative flex-1 min-h-0 flex flex-col">
          <div
            ref={listRef}
            onScroll={handleListScroll}
            className={`flex-1 overflow-y-auto overscroll-contain px-2.5 py-2 space-y-1.5 select-text ${fontSizeClass}`}
          >
            {messages.length === 0 ? (
              <p className="text-center text-purple-200/70 py-6 text-[11px]">
                {connected
                  ? isAr
                    ? 'بانتظار رسائل جديدة في شات البث...'
                    : 'Waiting for new chat messages...'
                  : isAr
                  ? 'جاري الاتصال بشات Kick...'
                  : 'Connecting to Kick chat...'}
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className="px-2 py-1 rounded-lg bg-black/25 break-words"
                >
                  <span
                    style={m.authorColor ? { color: m.authorColor } : undefined}
                    className="font-bold text-[#C9A8FF] me-1"
                  >
                    {m.authorName}:
                  </span>
                  <span className="text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    {renderChatTextWithEmotes(m.text)}
                  </span>
                </div>
              ))
            )}
          </div>

          {isScrolledUp && (
            <button
              type="button"
              onClick={scrollToLatest}
              className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-[#8C00FF] hover:bg-[#7A00FF] text-white text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer whitespace-nowrap"
            >
              <ArrowDown className="w-3 h-3" />
              <span>
                {unreadCount > 0
                  ? isAr
                    ? `جديد (${unreadCount})`
                    : `New (${unreadCount})`
                  : isAr
                  ? 'الأسفل'
                  : 'Latest'}
              </span>
            </button>
          )}

          {/* Bottom corner drag-to-resize grip */}
          <div
            onPointerDown={(e) => startPointerDrag(e, 'resize')}
            title={isAr ? 'اسحب لتغيير الحجم' : 'Drag to resize'}
            className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-0.5 text-purple-200/70 hover:text-white"
          >
            <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M11 5L5 11M11 9L9 11" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};
