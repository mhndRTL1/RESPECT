import React, { useEffect, useMemo, useState } from 'react';
import { searchKickChannels } from '../lib/kickApi';
import { AppView, KickStreamItem, Language, ThemeMode } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CloseIcon,
  CommandIcon,
  GlobeIcon,
  HomeIcon,
  InfoIcon,
  MoonIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  StatsIcon,
  UserEditIcon,
} from './icons/CustomIcons';

interface CommandPaletteProps {
  open: boolean;
  lang: Language;
  theme: ThemeMode;
  streams: KickStreamItem[];
  isAdmin: boolean;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
  onWatchChannel: (channel: KickStreamItem) => void;
  onWatchSlug?: (slug: string) => void;
  onToggleLanguage: () => void;
  onCycleTheme: () => void;
  onOpenManualAdd: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
  isLive?: boolean;
  kind: 'channel' | 'nav' | 'action';
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  lang,
  theme,
  streams,
  isAdmin,
  onClose,
  onNavigate,
  onWatchChannel,
  onWatchSlug,
  onToggleLanguage,
  onCycleTheme,
  onOpenManualAdd,
}) => {
  const t = TRANSLATIONS[lang];
  const [query, setQuery] = useState('');
  const [kickResults, setKickResults] = useState<KickStreamItem[]>([]);
  const [searchingKick, setSearchingKick] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setKickResults([]);
      setSearchingKick(false);
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const clean = query.trim().replace(/^@/, '');
    if (clean.length < 2) {
      setKickResults([]);
      setSearchingKick(false);
      return;
    }
    const controller = new AbortController();
    setSearchingKick(true);
    const timer = setTimeout(async () => {
      const res = await searchKickChannels(clean, controller.signal);
      if (!controller.signal.aborted) {
        setKickResults(res.results);
        setSearchingKick(false);
      }
    }, 220);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, query]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();

    const navCommands: CommandItem[] = [
      { id: 'nav-home', label: t.navHome, kind: 'nav', action: () => onNavigate('home') },
      { id: 'nav-player', label: t.navPlayer, kind: 'nav', action: () => onNavigate('player') },
      { id: 'nav-favs', label: t.navFavorites, kind: 'nav', action: () => onNavigate('favorites') },
      { id: 'nav-stats', label: t.navStats, kind: 'nav', action: () => onNavigate('stats') },
      { id: 'nav-profile', label: t.navProfile, kind: 'nav', action: () => onNavigate('profile') },
      { id: 'nav-settings', label: t.navSettings, kind: 'nav', action: () => onNavigate('settings') },
      { id: 'nav-about', label: t.navAbout, kind: 'nav', action: () => onNavigate('about') },
      ...(isAdmin
        ? [{ id: 'nav-admin', label: t.navAdmin, kind: 'nav' as const, action: () => onNavigate('admin') }]
        : []),
    ];

    const quickActions: CommandItem[] = [
      {
        id: 'act-add',
        label: t.addManually,
        subtitle: lang === 'ar' ? 'التحقق من قناة Kick وإضافتها' : 'Verify & add Kick channel',
        kind: 'action',
        action: onOpenManualAdd,
      },
      {
        id: 'act-lang',
        label: lang === 'ar' ? 'تبديل اللغة إلى English' : 'Switch Language to العربية',
        kind: 'action',
        action: onToggleLanguage,
      },
      {
        id: 'act-theme',
        label: `${t.themeSetting}: ${theme.toUpperCase()}`,
        subtitle: lang === 'ar' ? 'تبديل (ليلي / نهاري / ذكي)' : 'Cycle Dark / Light / Auto',
        kind: 'action',
        action: onCycleTheme,
      },
    ];

    const mergedChannelsMap = new Map<string, KickStreamItem>();
    for (const kr of kickResults) {
      mergedChannelsMap.set(kr.slug.toLowerCase(), kr);
    }
    for (const s of streams) {
      const key = s.slug.toLowerCase();
      if (!mergedChannelsMap.has(key) || s.viewersCount > (mergedChannelsMap.get(key)?.viewersCount || 0)) {
        mergedChannelsMap.set(key, s);
      }
    }

    const channelCommands: CommandItem[] = Array.from(mergedChannelsMap.values()).map((s) => ({
      id: `ch-${s.slug}`,
      label: s.displayName,
      subtitle: `@${s.username} · ${s.category}`,
      badge: s.isLive
        ? s.viewersCount > 0
          ? `${s.viewersCount.toLocaleString()} ${t.viewers}`
          : t.liveBadge
        : t.offlineBadge,
      isLive: s.isLive,
      kind: 'channel',
      action: () => (onWatchSlug ? onWatchSlug(s.slug) : onWatchChannel(s)),
    }));

    if (!q) {
      return [...channelCommands.slice(0, 6), ...navCommands.slice(0, 4), ...quickActions].slice(0, 12);
    }

    const localNavAndAct = [...navCommands, ...quickActions].filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q))
    );

    const matchingChannels = channelCommands.filter(
      (item) =>
        kickResults.some((kr) => `ch-${kr.slug}` === item.id) ||
        item.label.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q))
    );

    return [...matchingChannels, ...localNavAndAct].slice(0, 14);
  }, [
    query,
    streams,
    kickResults,
    t,
    lang,
    theme,
    isAdmin,
    onNavigate,
    onWatchChannel,
    onWatchSlug,
    onToggleLanguage,
    onCycleTheme,
    onOpenManualAdd,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(Math.max(0, items.length - 1), i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && items[activeIdx]) {
        e.preventDefault();
        items[activeIdx].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIdx, onClose]);

  if (!open) return null;

  const renderIcon = (item: CommandItem) => {
    if (item.kind === 'channel') {
      return (
        <PlayIcon
          className={`w-4 h-4 ${item.isLive ? 'text-emerald-400' : 'text-purple-400/70'}`}
        />
      );
    }
    if (item.id === 'act-add') return <PlusIcon className="w-4 h-4 text-[#A78BFA]" />;
    if (item.id === 'act-lang') return <GlobeIcon className="w-4 h-4 text-sky-400" />;
    if (item.id === 'act-theme') return <MoonIcon className="w-4 h-4 text-amber-400" />;
    if (item.id === 'nav-profile') return <UserEditIcon className="w-4 h-4 text-[#A78BFA]" />;
    if (item.id === 'nav-stats') return <StatsIcon className="w-4 h-4 text-[#A78BFA]" />;
    if (item.id === 'nav-settings') return <SettingsIcon className="w-4 h-4 text-[#A78BFA]" />;
    if (item.id === 'nav-about') return <InfoIcon className="w-4 h-4 text-[#A78BFA]" />;
    return <HomeIcon className="w-4 h-4 text-[#A78BFA]" />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.commandPlaceholder}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-[#12042B]/75 rf-glass p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-3xl border border-purple-300/25 bg-white dark:bg-[#230E48] text-purple-950 dark:text-white shadow-2xl shadow-purple-950/60 overflow-hidden rf-enter"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-purple-200/70 dark:border-purple-300/15">
          <SearchIcon className="w-5 h-5 text-purple-700 dark:text-purple-300 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            placeholder={t.commandPlaceholder}
            className="w-full bg-transparent text-sm focus:outline-none"
          />
          {searchingKick && (
            <span className="text-[11px] font-bold text-purple-600 dark:text-purple-300 whitespace-nowrap shrink-0">
              {lang === 'ar' ? 'جاري البحث في Kick...' : 'Searching Kick...'}
            </span>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-purple-500/15"
            aria-label={t.close}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-purple-700/75 dark:text-purple-200/75">
              {searchingKick
                ? lang === 'ar'
                  ? 'جاري البحث في Kick.com...'
                  : 'Searching Kick.com...'
                : lang === 'ar'
                  ? 'لا توجد نتائج مطابقة.'
                  : 'No matching commands or channels.'}
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                onClick={() => {
                  item.action();
                  onClose();
                }}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl text-start transition-colors ${
                  idx === activeIdx
                    ? 'rf-btn-primary'
                    : 'hover:bg-purple-500/15'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="shrink-0">{renderIcon(item)}</div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{item.label}</div>
                    {item.subtitle && (
                      <div
                        className={`text-xs truncate ${
                          idx === activeIdx ? 'text-purple-100' : 'text-purple-700/70 dark:text-purple-200/70'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                {item.badge && (
                  <span className="text-xs font-tabular shrink-0 opacity-85">{item.badge}</span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-purple-200/70 dark:border-purple-300/15 flex items-center justify-between text-[11px] text-purple-700/70 dark:text-purple-200/70">
          <span className="flex items-center gap-1.5">
            <CommandIcon className="w-3.5 h-3.5" />
            <span>{t.commandPaletteHint}</span>
          </span>
          <span className="font-tabular">↑↓ · Enter · Esc</span>
        </div>
      </div>
    </div>
  );
};
