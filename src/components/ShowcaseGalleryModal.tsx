import React, { useState } from 'react';
import { Language } from '../types';
import { CheckIcon, CloseIcon, DownloadIcon, ShareIcon, SparkIcon } from './icons/CustomIcons';
import heroShowcaseImg from '../assets/images/respect_hero_showcase_1797003116269.webp';
import streamPlayerImg from '../assets/images/respect_stream_player_1797003117950.webp';
import clipsMultiviewImg from '../assets/images/respect_clips_multiview_1797003119193.webp';
import chatAlertsImg from '../assets/images/respect_chat_alerts_1797003120213.webp';
import quickControlImg from '../assets/images/respect_quick_control_1797003120801.webp';

interface ShowcaseGalleryModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

interface ShowcaseItem {
  id: string;
  fileName: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  src: string;
}

const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'hero',
    fileName: '01-respect-live-hero.jpg',
    titleAr: '1. الصورة الرئيسية — بثوث ريسبكت أسرع',
    titleEn: '1. Hero Banner — RESPECT LIVE',
    descAr: 'تلخص فكرة المنصة وسرعتها والواجهة الرئيسية والعدادات السداسية.',
    descEn: 'Highlights the main arena, hexagonal counters, and instant speed.',
    src: heroShowcaseImg,
  },
  {
    id: 'player',
    fileName: '02-respect-smart-player.jpg',
    titleAr: '2. إدارة البث والمشغّل الذكي',
    titleEn: '2. Live Stream & Smart Player',
    descAr: 'تحكم كامل بالجودة والصوت (حتى 200%) مع لوحة فحص الشبكة الضعيفة.',
    descEn: 'Adaptive quality, audio boost up to 200%, and live telemetry graph.',
    src: streamPlayerImg,
  },
  {
    id: 'clips',
    fileName: '03-respect-clips-multiview.jpg',
    titleAr: '3. المقاطع والإعادات وغرفة البثوث',
    titleEn: '3. Clips, Replays & Multi-View',
    descAr: 'تشغيل حتى 4 بثوث معاً مع تصفح المقاطع والبثوث المسجلة.',
    descEn: 'Watch up to 4 live streams together plus VODs and clips.',
    src: clipsMultiviewImg,
  },
  {
    id: 'chat',
    fileName: '04-respect-chat-alerts.jpg',
    titleAr: '4. الرسائل والإشعارات الفورية',
    titleEn: '4. Live Chat & Instant Alerts',
    descAr: 'تزامن شات Kick المباشر ودردشة المجتمع مع تنبيهات البث.',
    descEn: 'Live Kick chat sync, community chat, and real-time stream alerts.',
    src: chatAlertsImg,
  },
  {
    id: 'control',
    fileName: '05-respect-quick-control.jpg',
    titleAr: '5. التحكم السريع ولوحة المؤسس',
    titleEn: '5. Quick Control & Founder Studio',
    descAr: 'بحث الأوامر السريع Ctrl+K، المظهر، التصويتات، والتحكم الشامل.',
    descEn: 'Instant Ctrl+K command palette, theme switcher, polls, and admin studio.',
    src: quickControlImg,
  },
];

const X_POST_TEXT = `بثوث ريسبكت بحلّتها الأسطورية الجديدة — سرعة فائقة، ثبات على أضعف نت، وتجربة مشاهدة متكاملة في مكان واحد ⚡🟣

أطلقنا التحديث الشامل لمنصة RESPECT LIVE (بثوث ريسبكت) 🚀
🟣 تشغيل فوري بالصوت وتكيّف ذكي مع الشبكات الضعيفة بدون تقطيع
🎬 مشاهدة حتى 4 بثوث معاً + تشغيل المقاطع والإعادات داخل المنصة
💬 شات Kick المباشر ودردشة المجتمع مع تنبيهات البث الفورية
⚡ بحث وأوامر سريعة (Ctrl+K) ولوحة تحكم شاملة للمؤسس

جرّب المنصة الآن 👇
https://ais-pre-z7wx6vzplgmm4eswubjc2z-411228392632.europe-west2.run.app

#RESPECT_LIVE #بثوث_ريسبكت #Kick #بث_مباشر #RespectRP`;

export const ShowcaseGalleryModal: React.FC<ShowcaseGalleryModalProps> = ({
  open,
  lang,
  onClose,
}) => {
  const isAr = lang === 'ar';
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [copiedPost, setCopiedPost] = useState(false);

  if (!open) return null;

  const triggerDownload = async (item: ShowcaseItem) => {
    try {
      const resp = await fetch(item.src);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = item.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    } catch {
      const link = document.createElement('a');
      link.href = item.src;
      link.download = item.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    setDownloadedId(item.id);
    window.setTimeout(() => setDownloadedId((prev) => (prev === item.id ? null : prev)), 2500);
  };

  const handleCopyPost = async () => {
    try {
      await navigator.clipboard.writeText(X_POST_TEXT);
      setCopiedPost(true);
      window.setTimeout(() => setCopiedPost(false), 2500);
    } catch {
      // تجاهل إذا منع المتصفح الحافظة
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 rf-glass">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl rf-surface border border-[#C9A8FF]/30 overflow-hidden flex flex-col shadow-2xl rf-enter">
        <div className="px-4 sm:px-6 py-4 border-b border-purple-200/40 dark:border-[#C9A8FF]/18 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SparkIcon className="w-5 h-5 text-[#8C00FF] dark:text-[#C9A8FF] shrink-0" />
              <h2 className="font-display-rf text-base sm:text-lg font-extrabold text-[#170A2E] dark:text-white leading-snug truncate">
                {isAr ? 'صور العرض التوضيحية للنشر على X' : 'Showcase Cards Ready for X'}
              </h2>
            </div>
            <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] mt-0.5">
              {isAr
                ? 'اعرض أي صورة بالحجم الكامل أو اضغط زر التنزيل لحفظها على جهازك مباشرة.'
                : 'Preview any card in full resolution and tap Download to save directly.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[42px] min-h-[42px] rounded-2xl rf-surface-soft hover:border-purple-400/55 flex items-center justify-center shrink-0"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* بطاقة نسخ نص المنشور الجاهز */}
          <div className="rounded-2xl rf-surface-soft p-4 space-y-3 border border-[#C9A8FF]/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#170A2E] dark:text-white">
                {isAr ? 'نص منشور X الجاهز للنسخ' : 'Ready-to-Post X Copy'}
              </span>
              <button
                type="button"
                onClick={handleCopyPost}
                className="min-h-[38px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
              >
                {copiedPost ? <CheckIcon className="w-4 h-4 text-emerald-300" /> : <ShareIcon className="w-4 h-4" />}
                <span>
                  {copiedPost
                    ? isAr
                      ? 'تم نسخ المنشور'
                      : 'Copied Post'
                    : isAr
                      ? 'نسخ المنشور'
                      : 'Copy X Post'}
                </span>
              </button>
            </div>
            <p className="text-xs leading-relaxed whitespace-pre-line text-[#2E1654] dark:text-[#E2D6FA] select-all">
              {X_POST_TEXT}
            </p>
          </div>

          {/* قائمة الصور الخمس بأزرار تنزيل مباشرة للجوال */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {SHOWCASE_ITEMS.map((item) => {
              const isDone = downloadedId === item.id;
              return (
                <article
                  key={item.id}
                  className="rounded-2xl rf-surface-soft overflow-hidden border border-[#C9A8FF]/22 flex flex-col justify-between"
                >
                  <div className="relative aspect-video bg-[#0D0D0F]">
                    <img
                      src={item.src}
                      alt={isAr ? item.titleAr : item.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 space-y-3">
                    <div className="space-y-1">
                      <h3 className="font-display-rf text-sm font-extrabold text-[#170A2E] dark:text-white leading-snug">
                        {isAr ? item.titleAr : item.titleEn}
                      </h3>
                      <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] leading-relaxed">
                        {isAr ? item.descAr : item.descEn}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownload(item)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-extrabold flex items-center justify-center gap-2"
                    >
                      {isDone ? (
                        <CheckIcon className="w-4 h-4 text-emerald-300" />
                      ) : (
                        <DownloadIcon className="w-4 h-4" />
                      )}
                      <span>
                        {isDone
                          ? isAr
                            ? 'تم بدء التنزيل ✓'
                            : 'Download Started'
                          : isAr
                            ? 'تنزيل الصورة (JPG)'
                            : 'Download Image'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
