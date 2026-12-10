import React, { useMemo, useState } from 'react';
import { RESPECT_ROSTER } from '../../data/respectRoster';
import { TRANSLATIONS } from '../../i18n/translations';
import {
  ChannelRequest,
  FeaturedStreamer,
  KickStreamItem,
  Language,
  RespectStreamerEntry,
  SiteConfig,
} from '../../types';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  CheckIcon,
  CloseIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  UserAvatar,
} from '../icons/CustomIcons';
import { ConfirmActionButton, sanitizeTagList } from './adminShared';

interface AdminCatalogTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSaveConfig: (summary: string) => void;
  adminRoster: RespectStreamerEntry[];
  loadingRoster: boolean;
  rosterSlug: string;
  setRosterSlug: (v: string) => void;
  rosterName: string;
  setRosterName: (v: string) => void;
  rosterCharName: string;
  setRosterCharName: (v: string) => void;
  rosterCategory: string;
  setRosterCategory: (v: string) => void;
  addingRoster: boolean;
  onAddRosterStreamer: (e: React.FormEvent) => void;
  onDeleteRosterStreamer: (slug: string) => void;
  channelRequests: ChannelRequest[];
  loadingRequests: boolean;
  onReloadRosterAndRequests: () => void;
  onApproveRequest: (req: ChannelRequest) => void;
  onRejectRequest: (req: ChannelRequest) => void;
  onDeleteRequest: (reqId: string) => void;
  newHiddenCat: string;
  setNewHiddenCat: (v: string) => void;
  newBlockedChannel: string;
  setNewBlockedChannel: (v: string) => void;
  featSlug: string;
  setFeatSlug: (v: string) => void;
  featName: string;
  setFeatName: (v: string) => void;
  featCategory: string;
  setFeatCategory: (v: string) => void;
  onAddFeatured: (e: React.FormEvent) => void;
  onQuickPinLive: (ch: KickStreamItem) => void;
  onMoveFeatured: (idx: number, dir: -1 | 1) => void;
  onDeleteFeatured: (slug: string) => void;
  featured: FeaturedStreamer[];
  streams: KickStreamItem[];
  liveOnly: KickStreamItem[];
  liveMap: Map<string, KickStreamItem>;
  onWatchChannel: (ch: KickStreamItem) => void;
}

export const AdminCatalogTab: React.FC<AdminCatalogTabProps> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSaveConfig,
  adminRoster,
  loadingRoster,
  rosterSlug,
  setRosterSlug,
  rosterName,
  setRosterName,
  rosterCharName,
  setRosterCharName,
  rosterCategory,
  setRosterCategory,
  addingRoster,
  onAddRosterStreamer,
  onDeleteRosterStreamer,
  channelRequests,
  loadingRequests,
  onReloadRosterAndRequests,
  onApproveRequest,
  onRejectRequest,
  onDeleteRequest,
  newHiddenCat,
  setNewHiddenCat,
  newBlockedChannel,
  setNewBlockedChannel,
  featSlug,
  setFeatSlug,
  featName,
  setFeatName,
  featCategory,
  setFeatCategory,
  onAddFeatured,
  onQuickPinLive,
  onMoveFeatured,
  onDeleteFeatured,
  featured,
  streams,
  liveOnly,
  liveMap,
  onWatchChannel,
}) => {
  const t = TRANSLATIONS[lang];
  const [rosterSearch, setRosterSearch] = useState('');

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return adminRoster;
    return adminRoster.filter(
      (r) =>
        r.slug.toLowerCase().includes(q) ||
        r.displayName.toLowerCase().includes(q) ||
        r.characterName.toLowerCase().includes(q)
    );
  }, [adminRoster, rosterSearch]);

  return (
    <div className="space-y-5">
      {/* 1) إدارة قائمة ستريمرز ريسبكت + 2) طلبات إضافة القنوات */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? 'إدارة قائمة ستريمرز ريسبكت (حصرية للمسؤولين)' : 'Respect Roster Management (Admin Only)'}
              </h2>
              <p className="text-[11px] text-purple-700/75 dark:text-purple-200/75 mt-0.5">
                {isAr
                  ? 'القنوات المضافة هنا تظهر للجميع داخل دليل ستريمرز ريسبكت وتُرتّب حسب الأعلى مشاهدة.'
                  : 'Channels added here appear publicly in the Respect directory, sorted by live viewers.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onReloadRosterAndRequests}
              disabled={loadingRoster}
              className="px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshIcon className={`w-3.5 h-3.5 ${loadingRoster ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>

          <form onSubmit={onAddRosterStreamer} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={rosterSlug}
                onChange={(e) => setRosterSlug(e.target.value)}
                placeholder="Kick username (e.g. drb7h)"
                dir="ltr"
                required
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
              <input
                type="text"
                value={rosterName}
                onChange={(e) => setRosterName(e.target.value)}
                placeholder={isAr ? 'اسم القناة الظاهر (اختياري)' : 'Display Name (optional)'}
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={rosterCharName}
                onChange={(e) => setRosterCharName(e.target.value)}
                placeholder={isAr ? 'اسم الشخصية في RP' : 'RP Character Name'}
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
              <input
                type="text"
                value={rosterCategory}
                onChange={(e) => setRosterCategory(e.target.value)}
                placeholder="Category (e.g. GTA V)"
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </div>
            <button
              type="submit"
              disabled={addingRoster}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <PlusIcon className="w-4 h-4" />
              <span>{addingRoster ? '...' : isAr ? 'إضافة لقائمة ريسبكت' : 'Add to Respect Roster'}</span>
            </button>
          </form>

          {adminRoster.length > 5 && (
            <input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder={isAr ? 'تصفية القنوات المضافة...' : 'Filter added channels...'}
              className="w-full px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
            />
          )}

          <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
            {filteredRoster.length === 0 ? (
              <p className="text-xs opacity-70">
                {adminRoster.length === 0
                  ? isAr
                    ? `لا توجد قنوات إضافية من الإدارة بعد (القائمة الأساسية ${RESPECT_ROSTER.length} ستريمر فعالة).`
                    : `No extra admin-added channels yet (base ${RESPECT_ROSTER.length} Respect roster active).`
                  : isAr
                    ? 'لا توجد نتائج مطابقة.'
                    : 'No matching channels.'}
              </p>
            ) : (
              filteredRoster.map((item) => {
                const live = liveMap.get(item.slug);
                return (
                  <div key={item.slug} className="p-2.5 rounded-2xl rf-surface-soft flex items-center justify-between gap-2.5 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        alt={item.displayName}
                        photoURL={live?.avatarUrl || item.avatarUrl}
                        className="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold truncate">{item.displayName}</span>
                          {live?.isLive && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                              LIVE
                            </span>
                          )}
                        </div>
                        <div className="opacity-75 truncate">
                          {item.characterName} · <span dir="ltr">@{item.slug}</span>
                        </div>
                      </div>
                    </div>
                    <ConfirmActionButton
                      onConfirm={() => onDeleteRosterStreamer(item.slug)}
                      confirmLabel={isAr ? 'تأكيد الإزالة' : 'Confirm'}
                      ariaLabel={isAr ? `إزالة ${item.displayName}` : `Remove ${item.displayName}`}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500 shrink-0"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </ConfirmActionButton>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display-rf text-base font-bold">
                {isAr ? `طلبات إضافة القنوات (${channelRequests.length})` : `Channel Requests (${channelRequests.length})`}
              </h2>
              <p className="text-[11px] text-purple-700/75 dark:text-purple-200/75 mt-0.5">
                {isAr
                  ? 'طلبات الأعضاء لإضافة ستريمرز جدد — الموافقة تنشر القناة مباشرة في قائمة ريسبكت.'
                  : 'Community submissions — approving publishes the channel straight into the Respect directory.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onReloadRosterAndRequests}
              disabled={loadingRequests}
              className="px-3 py-1.5 rounded-xl rf-surface-soft text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshIcon className={`w-3.5 h-3.5 ${loadingRequests ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>

          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {channelRequests.length === 0 ? (
              <p className="text-xs opacity-70">{isAr ? 'لا توجد طلبات حالياً.' : 'No channel requests yet.'}</p>
            ) : (
              channelRequests.map((req) => (
                <div key={req.id} className="p-3 rounded-2xl rf-surface-soft space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold">{req.displayName || req.channelSlug}</span>
                        <span className="opacity-75 font-tabular" dir="ltr">@{req.channelSlug}</span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : req.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-400'
                              : 'bg-amber-500/20 text-amber-400'
                          }`}
                        >
                          {req.status === 'approved'
                            ? isAr ? 'تمت الموافقة' : 'Approved'
                            : req.status === 'rejected'
                            ? isAr ? 'مرفوض' : 'Rejected'
                            : isAr ? 'قيد المراجعة' : 'Pending'}
                        </span>
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {req.characterName && <span>{req.characterName}</span>}
                        {req.requesterName && (
                          <span>
                            {req.characterName ? ' · ' : ''}
                            {isAr ? 'مقدم الطلب:' : 'By:'} {req.requesterName}
                          </span>
                        )}
                      </div>
                      {req.notes && (
                        <p className="text-[11px] text-purple-700/80 dark:text-purple-200/80 mt-1 line-clamp-2">
                          {req.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {req.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => onApproveRequest(req)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                        <span>{isAr ? 'موافقة ونشر' : 'Approve & Publish'}</span>
                      </button>
                    )}
                    {req.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => onRejectRequest(req)}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold"
                      >
                        {isAr ? 'رفض' : 'Reject'}
                      </button>
                    )}
                    <div className="ms-auto">
                      <ConfirmActionButton
                        onConfirm={() => onDeleteRequest(req.id)}
                        confirmLabel={isAr ? 'تأكيد الحذف' : 'Confirm'}
                        ariaLabel={isAr ? 'حذف الطلب' : 'Delete request'}
                      >
                        <TrashIcon className="w-4 h-4" />
                      </ConfirmActionButton>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* فلاتر إخفاء الفئات والقنوات المحظورة */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display-rf text-base font-bold">
              {isAr ? 'الفئات المخفية من الصفحة الرئيسية' : 'Hidden Categories'}
            </h2>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => onSaveConfig('Updated hidden categories')}
              className="px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold"
            >
              {t.save}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newHiddenCat}
              onChange={(e) => setNewHiddenCat(e.target.value)}
              maxLength={60}
              placeholder={isAr ? 'مثال: Slots أو Gambling...' : 'e.g. Slots or Gambling...'}
              className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const clean = newHiddenCat.trim().slice(0, 60);
                if (!clean) return;
                setCfgForm((p) => ({
                  ...p,
                  hiddenCategories: sanitizeTagList([...(p.hiddenCategories || []), clean], 40, 60),
                }));
                setNewHiddenCat('');
              }}
              className="px-3.5 py-2 rounded-xl rf-btn-primary text-xs font-bold"
            >
              {isAr ? 'إخفاء' : 'Hide'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(cfgForm.hiddenCategories || []).length === 0 ? (
              <span className="text-xs opacity-70">{isAr ? 'لا توجد فئات مخفية.' : 'No hidden categories.'}</span>
            ) : (
              (cfgForm.hiddenCategories || []).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() =>
                    setCfgForm((p) => ({
                      ...p,
                      hiddenCategories: (p.hiddenCategories || []).filter((c) => c !== cat),
                    }))
                  }
                  className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1"
                >
                  <span>{cat}</span>
                  <CloseIcon className="w-3 h-3" />
                </button>
              ))
            )}
          </div>
        </section>

        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display-rf text-base font-bold">
              {isAr ? 'القنوات المحجوبة على مستوى المنصة' : 'Globally Blocked Channels'}
            </h2>
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => onSaveConfig('Updated blocked channels')}
              className="px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold"
            >
              {t.save}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newBlockedChannel}
              onChange={(e) => setNewBlockedChannel(e.target.value)}
              maxLength={64}
              dir="ltr"
              placeholder="channel_slug..."
              className="flex-1 px-3 py-2 rounded-xl rf-surface-soft text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const clean = newBlockedChannel.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
                if (!clean) return;
                setCfgForm((p) => ({
                  ...p,
                  blockedChannels: sanitizeTagList([...(p.blockedChannels || []), clean], 80, 64),
                }));
                setNewBlockedChannel('');
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1"
            >
              <BanIcon className="w-3.5 h-3.5" />
              <span>{isAr ? 'حجب' : 'Block'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(cfgForm.blockedChannels || []).length === 0 ? (
              <span className="text-xs opacity-70">{isAr ? 'لا توجد قنوات محجوبة.' : 'No blocked channels.'}</span>
            ) : (
              (cfgForm.blockedChannels || []).map((slug) => (
                <button
                  key={slug}
                  type="button"
                  onClick={() =>
                    setCfgForm((p) => ({
                      ...p,
                      blockedChannels: (p.blockedChannels || []).filter((s) => s !== slug),
                    }))
                  }
                  className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1"
                  dir="ltr"
                >
                  <span>@{slug}</span>
                  <CloseIcon className="w-3 h-3" />
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* إدارة الستريمرز المميزين */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-4">
          <h2 className="font-display-rf text-base font-bold">
            {isAr ? 'تثبيت ستريمر مميز بالرئيسية' : 'Pin Featured Streamer'}
          </h2>
          <form onSubmit={onAddFeatured} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={featSlug}
                onChange={(e) => setFeatSlug(e.target.value)}
                placeholder="Kick slug (e.g. drb7h)"
                dir="ltr"
                required
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
              <input
                type="text"
                value={featName}
                onChange={(e) => setFeatName(e.target.value)}
                placeholder={isAr ? 'الاسم الظاهر' : 'Display Name'}
                required
                className="px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
              />
            </div>
            <input
              type="text"
              value={featCategory}
              onChange={(e) => setFeatCategory(e.target.value)}
              placeholder="Category"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
            >
              <PlusIcon className="w-4 h-4" />
              <span>{isAr ? 'تثبيت بالرئيسية' : 'Pin Streamer'}</span>
            </button>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto pt-2">
            {(liveOnly.length > 0 ? liveOnly : streams).slice(0, 12).map((ch) => {
              const alreadyPinned = featured.some((f) => f.slug === ch.slug);
              return (
                <div key={ch.slug} className="p-2.5 rounded-xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold truncate">{ch.displayName}</div>
                    <div className="opacity-70 font-tabular">@{ch.slug} · {ch.viewersCount.toLocaleString()}</div>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyPinned}
                    onClick={() => onQuickPinLive(ch)}
                    className={`px-3 py-1 rounded-xl font-bold whitespace-nowrap shrink-0 ${
                      alreadyPinned ? 'opacity-50' : 'rf-btn-primary'
                    }`}
                  >
                    {alreadyPinned ? (isAr ? 'مثبت' : 'Pinned') : isAr ? 'تثبيت' : 'Pin'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rf-surface rf-glass rounded-3xl p-5 space-y-3">
          <h2 className="font-display-rf text-base font-bold">
            {isAr ? `الستريمرز المثبتون (${featured.length})` : `Pinned Streamers (${featured.length})`}
          </h2>
          {featured.length === 0 ? (
            <p className="text-xs opacity-75">{isAr ? 'القائمة فارغة.' : 'Empty list.'}</p>
          ) : (
            <div className="space-y-2">
              {featured.map((item, idx) => {
                const live = liveMap.get(item.slug);
                return (
                  <div key={item.slug} className="p-3 rounded-2xl rf-surface-soft flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold truncate">{item.displayName}</span>
                        {live?.isLive && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-bold">
                            LIVE
                          </span>
                        )}
                      </div>
                      <div className="opacity-70">@{item.slug} · #{idx + 1}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {live && (
                        <button
                          type="button"
                          onClick={() => onWatchChannel(live)}
                          className="p-1.5 rounded-lg hover:bg-purple-500/20 text-purple-400"
                          aria-label="Watch"
                        >
                          <PlayIcon className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveFeatured(idx, -1)}
                        className="p-1.5 rounded-lg hover:bg-purple-500/20 disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUpIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === featured.length - 1}
                        onClick={() => onMoveFeatured(idx, 1)}
                        className="p-1.5 rounded-lg hover:bg-purple-500/20 disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDownIcon className="w-4 h-4" />
                      </button>
                      <ConfirmActionButton
                        onConfirm={() => onDeleteFeatured(item.slug)}
                        confirmLabel={isAr ? 'تأكيد' : 'Remove'}
                        ariaLabel={isAr ? `إزالة ${item.displayName}` : `Unpin ${item.displayName}`}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-500"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </ConfirmActionButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
