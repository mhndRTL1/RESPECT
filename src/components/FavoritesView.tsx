import React, { useMemo, useState } from 'react';
import { FavoriteStreamer, KickStreamItem, Language, WatchHistoryEntry } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BellIcon,
  DownloadIcon,
  DragHandleIcon,
  MultiViewIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from './icons/CustomIcons';

interface FavoritesViewProps {
  favorites: FavoriteStreamer[];
  history: WatchHistoryEntry[];
  liveStreams: KickStreamItem[];
  lang: Language;
  onOpenManualAdd: () => void;
  onWatchSlug: (slug: string) => void;
  onAddToMulti?: (channel: KickStreamItem) => void;
  onLaunchMultiChannels?: (channels: KickStreamItem[]) => void;
  onRemoveFavorite: (streamerId: string) => void;
  onToggleNotify: (fav: FavoriteStreamer) => void;
  onReorderFavorites: (nextOrder: FavoriteStreamer[]) => void;
  onOpenFeedback?: () => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  favorites,
  history,
  liveStreams,
  lang,
  onOpenManualAdd,
  onWatchSlug,
  onAddToMulti,
  onLaunchMultiChannels,
  onRemoveFavorite,
  onToggleNotify,
  onReorderFavorites,
  onOpenFeedback,
}) => {
  const t = TRANSLATIONS[lang];
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [liveOnly, setLiveOnly] = useState(false);

  const liveMap = useMemo(
    () => new Map(liveStreams.map((s) => [s.slug, s])),
    [liveStreams]
  );

  const liveFavoritesChannels = useMemo(
    () =>
      favorites
        .map((f) => liveMap.get(f.id))
        .filter((s): s is KickStreamItem => Boolean(s && s.isLive)),
    [favorites, liveMap]
  );

  const liveCount = liveFavoritesChannels.length;

  const displayedFavorites = useMemo(
    () => (liveOnly ? favorites.filter((f) => liveMap.get(f.id)?.isLive) : favorites),
    [favorites, liveOnly, liveMap]
  );

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= favorites.length || from === to) return;
    const copy = [...favorites];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onReorderFavorites(copy);
  };

  const handleExportRoster = () => {
    const payload = favorites.map((f) => ({
      username: f.username,
      displayName: f.displayName,
      category: f.category,
      notifyOnLive: f.notifyOnLive,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respect-fans-roster-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-8 rf-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display-rf text-2xl font-extrabold text-[#170A2E] dark:text-white leading-snug">{t.favoritesTitle}</h1>
          <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] mt-1">{t.dragHint}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {favorites.length > 0 && (
            <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
              <button
                onClick={() => setLiveOnly(false)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  !liveOnly ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                }`}
              >
                {lang === 'ar' ? `الكل (${favorites.length})` : `All (${favorites.length})`}
              </button>
              <button
                onClick={() => setLiveOnly(true)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  liveOnly ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                }`}
              >
                {lang === 'ar' ? `مباشر (${liveCount})` : `Live (${liveCount})`}
              </button>
            </div>
          )}

          {liveFavoritesChannels.length >= 2 && onLaunchMultiChannels && (
            <button
              type="button"
              onClick={() => onLaunchMultiChannels(liveFavoritesChannels.slice(0, 4))}
              className="min-h-[42px] px-4 py-2 rounded-2xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold flex items-center gap-1.5"
            >
              <MultiViewIcon className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? `تشغيل ${Math.min(4, liveFavoritesChannels.length)} معاً`
                  : `Multi-View ${Math.min(4, liveFavoritesChannels.length)} Live`}
              </span>
            </button>
          )}

          {favorites.length > 0 && (
            <button
              type="button"
              onClick={handleExportRoster}
              className="min-h-[42px] px-3.5 py-2 rounded-2xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold flex items-center gap-1.5"
            >
              <DownloadIcon className="w-4 h-4" />
              <span>JSON</span>
            </button>
          )}

          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#2EE6A6]/15 hover:bg-[#2EE6A6]/25 border border-[#2EE6A6]/35 text-[#047857] dark:text-[#2EE6A6] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'ar' ? 'اقتراح أو بلاغ' : 'Feedback'}
            </button>
          )}

          <button
            onClick={onOpenManualAdd}
            className="min-h-[42px] px-5 py-2 rounded-2xl rf-btn-primary text-xs font-bold flex items-center gap-2"
          >
            <PlusIcon className="w-4 h-4" />
            <span>{t.addStreamer}</span>
          </button>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="rf-surface rf-glass rounded-3xl p-10 text-center space-y-4">
          <p className="text-sm text-[#3D226B] dark:text-[#E2D6FA]">{t.favoritesEmpty}</p>
          <button
            onClick={onOpenManualAdd}
            className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-semibold"
          >
            {t.addManually}
          </button>
        </div>
      ) : displayedFavorites.length === 0 ? (
        <div className="rf-surface rf-glass rounded-3xl p-8 text-center space-y-3">
          <p className="text-sm text-purple-800/80 dark:text-purple-200/80">
            {lang === 'ar'
              ? 'لا يوجد ستريمرز من قائمتك يبثون في هذه اللحظة.'
              : 'None of your favorite streamers are live right now.'}
          </p>
          <button
            onClick={() => setLiveOnly(false)}
            className="px-4 py-2 rounded-xl rf-btn-primary text-xs font-semibold"
          >
            {lang === 'ar' ? 'عرض جميع المفضلين' : 'Show All Favorites'}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedFavorites.map((fav) => {
            const idx = favorites.findIndex((f) => f.id === fav.id);
            const liveInfo = liveMap.get(fav.id);
            return (
              <div
                key={fav.id}
                draggable={!liveOnly}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null && !liveOnly) {
                    moveItem(dragIndex, idx);
                    setDragIndex(null);
                  }
                }}
                className="rf-surface rounded-2xl p-3.5 md:p-4 flex flex-wrap items-center justify-between gap-3 cursor-grab active:cursor-grabbing hover:border-purple-400/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {!liveOnly && (
                    <span className="text-purple-400 dark:text-purple-300/55 shrink-0">
                      <DragHandleIcon className="w-5 h-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display-rf font-bold text-base truncate">
                        {fav.displayName}
                      </span>
                      {liveInfo?.isLive && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300 font-tabular">
                          <span className="rs-eq-bars shrink-0" aria-hidden="true">
                            <span className="rs-eq-bar" />
                            <span className="rs-eq-bar" />
                            <span className="rs-eq-bar" />
                          </span>
                          {liveInfo.viewersCount.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-purple-700/75 dark:text-purple-200/75">
                      @{fav.username} · {fav.category}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!liveOnly && (
                    <>
                      <button
                        onClick={() => moveItem(idx, idx - 1)}
                        disabled={idx === 0}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl rf-surface-soft disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUpIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => moveItem(idx, idx + 1)}
                        disabled={idx === favorites.length - 1}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl rf-surface-soft disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDownIcon className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {liveInfo && onAddToMulti && (
                    <button
                      onClick={() => onAddToMulti(liveInfo)}
                      title={t.addToMultiView}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl rf-surface-soft hover:border-purple-400/50 transition-colors"
                    >
                      <MultiViewIcon className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => onToggleNotify(fav)}
                    title={t.notifyOnLive}
                    className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                      fav.notifyOnLive
                        ? 'bg-purple-600/25 border-purple-400/50 text-purple-700 dark:text-purple-200'
                        : 'border-purple-200/70 dark:border-purple-300/15 text-purple-400'
                    }`}
                  >
                    <BellIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onWatchSlug(fav.id)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-semibold flex items-center gap-1.5"
                  >
                    <PlayIcon className="w-4 h-4" />
                    <span>{t.watchNow}</span>
                  </button>
                  <button
                    onClick={() => onRemoveFavorite(fav.id)}
                    aria-label="Remove"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-rose-500 transition-colors"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <section className="space-y-3 pt-2">
        <h2 className="font-display-rf text-lg font-bold">{t.watchHistoryTitle}</h2>
        {history.length === 0 ? (
          <p className="text-sm text-purple-700/75 dark:text-purple-200/75">{t.historyEmpty}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {history.slice(0, 9).map((h) => (
              <button
                key={h.id}
                onClick={() => onWatchSlug(h.channelSlug)}
                className="rf-surface text-start rounded-2xl p-3.5 hover:border-purple-400/50 transition-colors flex items-center justify-between gap-2 min-h-[52px]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{h.channelName}</div>
                  <div className="text-xs text-purple-700/70 dark:text-purple-200/70 truncate">
                    {h.category} ·{' '}
                    {new Date(h.watchedAt).toLocaleTimeString(lang === 'ar' ? 'ar-SA' : 'en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <PlayIcon className="w-4 h-4 text-purple-700 dark:text-purple-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
