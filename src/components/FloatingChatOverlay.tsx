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
  opacity: number; // 0 -> 0.90 (0 = completely transparent)
  blur: number; // 0 -> 28 px (0 = no backdrop blur)
  bubbles: boolean; // show subtle pill background per message
  fontSize: OverlayFontSize;
  preset: OverlayPreset;
  width: number;
  height: number;
  xPct: number; // 0 -> 100 within parent width
  yPct: number; // 0 -> 100 within parent height
}

const STORAGE_KEY = 'rf_overlay_chat_v3';
const LEGACY_STORAGE_KEY = 'rf_overlay_chat_v2';

const PRESET_DIMS: Record<OverlayPreset, { width: number; height: number }> = {
  sm: { width: 220, height: 185 },
  md: { width: 285, height: 255 },
  lg: { width: 355, height: 340 },
};

const STYLE_PRESETS: ReadonlyArray<{
  id: string;
  labelAr: string;
  labelEn: string;
  opacity: number;
  blur: number;
  bubbles: boolean;
}> = [
  { id: 'clear', labelAr: 'شفاف', labelEn: 'Clear', opacity: 0, blur: 0, bubbles: false },
  { id: 'soft', labelAr: 'خفيف', labelEn: 'Soft', opacity: 0.22, blur: 8, bubbles: false },
  { id: 'frosted', labelAr: 'مموه', labelEn: 'Blur', opacity: 0.42, blur: 18, bubbles: true },
  { id: 'solid', labelAr: 'داكن', labelEn: 'Dark', opacity: 0.78, blur: 0, bubbles: true },
];

const DEFAULT_PREFS: OverlayPrefs = {
  opacity: 0,
  blur: 0,
  bubbles: false,
  fontSize: 'sm',
  preset: 'md',
  width: 285,
  height: 255,
  xPct: 3,
  yPct: 8,
};

function loadPrefs(): OverlayPrefs {
  try {
    const rawV3 = localStorage.getItem(STORAGE_KEY);
    if (rawV3) {
      const p = JSON.parse(rawV3) as Partial<OverlayPrefs>;
      return {
        opacity:
          typeof p.opacity === 'number'
            ? Math.max(0, Math.min(0.9, p.opacity))
            : DEFAULT_PREFS.opacity,
        blur:
          typeof p.blur === 'number'
            ? Math.max(0, Math.min(28, p.blur))
            : DEFAULT_PREFS.blur,
        bubbles: typeof p.bubbles === 'boolean' ? p.bubbles : DEFAULT_PREFS.bubbles,
        fontSize:
          p.fontSize === 'sm' || p.fontSize === 'md' || p.fontSize === 'lg'
            ? p.fontSize
            : DEFAULT_PREFS.fontSize,
        preset:
          p.preset === 'sm' || p.preset === 'md' || p.preset === 'lg'
            ? p.preset
            : DEFAULT_PREFS.preset,
        width:
          typeof p.width === 'number'
            ? Math.max(185, Math.min(540, p.width))
            : DEFAULT_PREFS.width,
        height:
          typeof p.height === 'number'
            ? Math.max(125, Math.min(520, p.height))
            : DEFAULT_PREFS.height,
        xPct:
          typeof p.xPct === 'number'
            ? Math.max(0, Math.min(92, p.xPct))
            : DEFAULT_PREFS.xPct,
        yPct:
          typeof p.yPct === 'number'
            ? Math.max(0, Math.min(88, p.yPct))
            : DEFAULT_PREFS.yPct,
      };
    }

    // Migrate only layout/size from v2 so previously stuck frosted opacity/blur resets to clear.
    const rawV2 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV2) {
      const p = JSON.parse(rawV2) as Partial<OverlayPrefs>;
      return {
        ...DEFAULT_PREFS,
        fontSize:
          p.fontSize === 'sm' || p.fontSize === 'md' || p.fontSize === 'lg'
            ? p.fontSize
            : DEFAULT_PREFS.fontSize,
        preset:
          p.preset === 'sm' || p.preset === 'md' || p.preset === 'lg'
            ? p.preset
            : DEFAULT_PREFS.preset,
        width:
          typeof p.width === 'number'
            ? Math.max(185, Math.min(540, p.width))
            : DEFAULT_PREFS.width,
        height:
          typeof p.height === 'number'
            ? Math.max(125, Math.min(520, p.height))
            : DEFAULT_PREFS.height,
        xPct:
          typeof p.xPct === 'number'
            ? Math.max(0, Math.min(92, p.xPct))
            : DEFAULT_PREFS.xPct,
        yPct:
          typeof p.yPct === 'number'
            ? Math.max(0, Math.min(88, p.yPct))
            : DEFAULT_PREFS.yPct,
      };
    }

    return DEFAULT_PREFS;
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
        const maxW = Math.min(540, st.parentW - st.startLeft);
        const maxH = Math.min(520, st.parentH - st.startTop);
        const nextW = Math.max(185, Math.min(Math.max(185, maxW), st.startW + dx));
        const nextH = Math.max(125, Math.min(Math.max(125, maxH), st.startH + dy));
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

  const bgAlpha = Math.max(0, Math.min(0.9, prefs.opacity));
  const blurPx = Math.max(0, Math.min(28, prefs.blur));
  const isPureTransparent = bgAlpha === 0 && blurPx === 0;
  const hasVisibleFrame = !isPureTransparent || settingsOpen;
  const borderAlpha = settingsOpen
    ? 0.22
    : Math.min(0.24, bgAlpha * 0.35 + (blurPx > 0 ? 0.08 : 0));
  const headerAlpha = settingsOpen ? 0.72 : bgAlpha > 0 ? Math.min(0.55, bgAlpha * 0.65) : 0;

  return (
    <div
      ref={rootRef}
      data-overlay-chat="true"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{
        left: `${prefs.xPct}%`,
        top: `${prefs.yPct}%`,
        width: minimized ? 'auto' : `min(${prefs.width}px, 92%)`,
        height: minimized ? 'auto' : `min(${prefs.height}px, 84%)`,
        backgroundColor: bgAlpha > 0 ? `rgba(10, 6, 20, ${bgAlpha})` : 'transparent',
        borderColor: hasVisibleFrame ? `rgba(255, 255, 255, ${borderAlpha})` : 'transparent',
        backdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
        WebkitBackdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
        boxShadow:
          bgAlpha > 0.05 || blurPx > 0 || settingsOpen
            ? `0 14px 36px rgba(0, 0, 0, ${Math.min(0.45, bgAlpha * 0.5 + (settingsOpen ? 0.3 : 0.12))})`
            : 'none',
      }}
      className="absolute z-30 flex flex-col rounded-2xl border text-white select-none overflow-hidden transition-[background-color,border-color,box-shadow] duration-150"
    >
      {/* Header / Drag Handle */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          startPointerDrag(e, 'move');
        }}
        style={{
          backgroundColor: headerAlpha > 0 ? `rgba(10, 6, 20, ${headerAlpha})` : 'transparent',
          borderBottomColor: hasVisibleFrame
            ? `rgba(255, 255, 255, ${settingsOpen ? 0.15 : Math.min(0.14, bgAlpha * 0.25 + (blurPx > 0 ? 0.06 : 0))})`
            : 'transparent',
        }}
        className={`flex items-center justify-between gap-1.5 px-2 py-1 border-b cursor-grab active:cursor-grabbing touch-none shrink-0 ${
          isPureTransparent && !settingsOpen ? 'hover:bg-black/30 rounded-t-2xl' : ''
        }`}
      >
        <div
          className={`flex items-center gap-1.5 min-w-0 ${
            isPureTransparent && !settingsOpen
              ? 'px-1.5 py-0.5 rounded-full bg-black/30'
              : ''
          }`}
        >
          <GripHorizontal className="w-3.5 h-3.5 text-white/85 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connected ? 'bg-[#2EE6A6] shadow-[0_0_8px_#2EE6A6] animate-pulse' : 'bg-white/60'
            }`}
          />
          <MessageSquare className="w-3.5 h-3.5 text-[#E5D4FF] shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
          <span
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
            className="text-[11px] font-extrabold truncate"
          >
            {isAr ? 'شات البث' : 'Live Chat'}
          </span>
        </div>

        <div
          className={`flex items-center gap-0.5 shrink-0 ${
            isPureTransparent && !settingsOpen ? 'p-0.5 rounded-full bg-black/30' : ''
          }`}
        >
          {!minimized && (
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title={isAr ? 'تعديل الشفافية والتمويه والحجم' : 'Customize transparency & size'}
              className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                settingsOpen ? 'bg-[#8C00FF] text-white' : 'hover:bg-white/20 text-white'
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
            className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white/20 text-white cursor-pointer"
          >
            {minimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title={isAr ? 'إغلاق الشات العائم' : 'Close overlay chat'}
            className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-rose-500/45 text-white hover:text-rose-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Settings Drawer (readable dark panel while open) */}
      {!minimized && settingsOpen && (
        <div
          style={{
            backgroundColor: 'rgba(10, 6, 20, 0.88)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
          className="px-2.5 py-2 border-b border-white/15 space-y-2 text-[10px] shrink-0 max-h-[65%] overflow-y-auto overscroll-contain"
        >
          {/* One-tap style presets */}
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-white/90 font-bold whitespace-nowrap">
              {isAr ? 'النمط' : 'Style'}
            </span>
            <div className="flex items-center gap-1 flex-wrap justify-end">
              {STYLE_PRESETS.map((preset) => {
                const isActive =
                  Math.abs(prefs.opacity - preset.opacity) < 0.01 &&
                  prefs.blur === preset.blur &&
                  prefs.bubbles === preset.bubbles;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        opacity: preset.opacity,
                        blur: preset.blur,
                        bubbles: preset.bubbles,
                      }))
                    }
                    className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#2EE6A6] text-[#090412]'
                        : 'bg-white/15 text-white/90 hover:bg-white/25'
                    }`}
                  >
                    {isAr ? preset.labelAr : preset.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-white/90 font-bold whitespace-nowrap">
              {isAr ? 'التعتيم' : 'Opacity'} ({Math.round(prefs.opacity * 100)}%)
            </span>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={Math.round(prefs.opacity * 100)}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))
              }
              className="w-24 accent-[#C9A8FF] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-white/90 font-bold whitespace-nowrap">
              {isAr ? 'التمويه' : 'Blur'} ({Math.round(prefs.blur)}px)
            </span>
            <input
              type="range"
              min={0}
              max={28}
              step={2}
              value={Math.round(prefs.blur)}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, blur: Number(e.target.value) }))
              }
              className="w-24 accent-[#2EE6A6] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-white/90 font-bold whitespace-nowrap">
              {isAr ? 'فقاعات الرسائل' : 'Message Bubbles'}
            </span>
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, bubbles: !p.bubbles }))}
              className={`px-2.5 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                prefs.bubbles
                  ? 'bg-[#8C00FF] text-white'
                  : 'bg-white/15 text-white/85 hover:bg-white/25'
              }`}
            >
              {prefs.bubbles ? (isAr ? 'ظاهرة' : 'On') : isAr ? 'شفافة' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-white/90 font-bold whitespace-nowrap">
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
                      : 'bg-white/15 text-white/90 hover:bg-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-white/90 font-bold whitespace-nowrap">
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
                      : 'bg-white/15 text-white/90 hover:bg-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPrefs(DEFAULT_PREFS)}
                title={isAr ? 'إعادة تعيين للوضع الشفاف' : 'Reset to transparent'}
                className="p-1 rounded-md bg-white/15 hover:bg-white/25 text-white cursor-pointer"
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
            className={`flex-1 overflow-y-auto overscroll-contain px-2.5 py-1.5 select-text ${
              prefs.bubbles ? 'space-y-1.5' : 'space-y-1'
            } ${fontSizeClass}`}
          >
            {messages.length === 0 ? (
              <p
                style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.75)' }}
                className="text-center text-white/90 py-6 text-[11px] font-medium"
              >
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
                  style={
                    prefs.bubbles
                      ? {
                          backgroundColor: `rgba(0, 0, 0, ${Math.max(0.28, Math.min(0.55, bgAlpha * 0.55 + 0.25))})`,
                        }
                      : undefined
                  }
                  className={
                    prefs.bubbles
                      ? 'px-2 py-1 rounded-xl border border-white/10 break-words'
                      : 'px-0.5 py-0.5 break-words'
                  }
                >
                  <span
                    style={{
                      color: m.authorColor || '#E0C6FF',
                      textShadow:
                        '0 1px 3px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.85)',
                    }}
                    className="font-extrabold me-1"
                  >
                    {m.authorName}:
                  </span>
                  <span
                    style={{
                      textShadow:
                        '0 1px 3px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.8), 0 0 12px rgba(0,0,0,0.55)',
                    }}
                    className="text-white font-semibold"
                  >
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
              className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-[#8C00FF]/90 hover:bg-[#7A00FF] text-white text-[10px] font-bold flex items-center gap-1 shadow-lg border border-white/25 backdrop-blur-md cursor-pointer whitespace-nowrap"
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
            className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-0.5 text-white/75 hover:text-white"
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
