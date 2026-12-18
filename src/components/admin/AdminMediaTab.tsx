import React, { useRef, useState } from 'react';
import { TRANSLATIONS } from '../../i18n/translations';
import { CustomImagePlacement, Language, SiteConfig } from '../../types';
import {
  compressImageFileToDataUrl,
  IMAGE_PLACEMENT_OPTIONS,
  sanitizeMediaUrl,
} from './adminShared';
import { AdminToggleRow } from './adminShared';

interface AdminMediaTabProps {
  isAr: boolean;
  lang: Language;
  cfgForm: SiteConfig;
  setCfgForm: React.Dispatch<React.SetStateAction<SiteConfig>>;
  savingConfig: boolean;
  onSave: (summary: string) => void;
}

const FocalPointPad: React.FC<{
  isAr: boolean;
  x: number;
  y: number;
  imageUrl?: string;
  onChange: (nextX: number, nextY: number) => void;
}> = ({ isAr, x, y, imageUrl, onChange }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / Math.max(1, rect.width)) * 100)));
    const py = Math.round(Math.min(100, Math.max(0, ((clientY - rect.top) / Math.max(1, rect.height)) * 100)));
    onChange(px, py);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-bold">
        <span>{isAr ? 'نقطة التمركز البصرية (اسحب أو انقر)' : 'Visual Focal Point (Click or Drag)'}</span>
        <span className="font-tabular text-purple-600 dark:text-purple-300" dir="ltr">
          {x}% × {y}%
        </span>
      </div>
      <div
        ref={boxRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="relative h-24 rounded-2xl overflow-hidden border border-purple-400/35 bg-[#1A191E] cursor-crosshair select-none touch-none"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="w-full h-full object-cover opacity-55 pointer-events-none"
            style={{ objectPosition: `${x}% ${y}%` }}
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.28),transparent_70%)] pointer-events-none" />
        )}
        <div
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)',
            backgroundSize: '25% 25%',
          }}
        />
        <span
          style={{ left: `${x}%`, top: `${y}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-amber-400 border-2 border-white shadow-lg pointer-events-none"
        />
      </div>
    </div>
  );
};

const ImageUploadControl: React.FC<{
  isAr: boolean;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  value: string;
  onChange: (nextUrl: string) => void;
  previewAspect?: string;
}> = ({ isAr, labelAr, labelEn, hintAr, hintEn, value, onChange, previewAspect = 'h-28' }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cleanPreview = sanitizeMediaUrl(value);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      onChange(compressed);
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-bold">{isAr ? labelAr : labelEn}</div>
          <div className="text-[11px] opacity-70">{isAr ? hintAr : hintEn}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="px-3 py-1.5 rounded-xl rf-btn-primary text-[11px] font-bold whitespace-nowrap"
          >
            {busy ? (isAr ? 'جاري الضغط...' : 'Compressing...') : isAr ? 'رفع صورة من جهازي' : 'Upload Image'}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                setErr(null);
                onChange('');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-500 text-[11px] font-bold"
            >
              {isAr ? 'حذف' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      <input
        type="url"
        dir="ltr"
        value={value}
        onChange={(e) => {
          setErr(null);
          onChange(e.target.value);
        }}
        placeholder="https://... or upload an image file above"
        className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 font-tabular text-[11px]"
      />

      {err && <div className="text-[11px] font-bold text-rose-400">{err}</div>}

      {cleanPreview && (
        <div className={`w-full ${previewAspect} rounded-2xl overflow-hidden border border-purple-300/25 bg-[#0D0D0F]`}>
          <img src={cleanPreview} alt="" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
        </div>
      )}
    </div>
  );
};

export const AdminMediaTab: React.FC<AdminMediaTabProps> = ({
  isAr,
  lang,
  cfgForm,
  setCfgForm,
  savingConfig,
  onSave,
}) => {
  const t = TRANSLATIONS[lang];

  const renderCustomImageStudio = (slot: 1 | 2) => {
    const isOne = slot === 1;
    const url = (isOne ? cfgForm.customImg1Url : cfgForm.customImg2Url) || '';
    const placement = (isOne ? cfgForm.customImg1Placement : cfgForm.customImg2Placement) || 'hidden';
    const link = (isOne ? cfgForm.customImg1Link : cfgForm.customImg2Link) || '';
    const width = (isOne ? cfgForm.customImg1Width : cfgForm.customImg2Width) ?? 100;
    const height = (isOne ? cfgForm.customImg1Height : cfgForm.customImg2Height) ?? 130;
    const align = (isOne ? cfgForm.customImg1Align : cfgForm.customImg2Align) || 'center';
    const posX = (isOne ? cfgForm.customImg1PosX : cfgForm.customImg2PosX) ?? 50;
    const posY = (isOne ? cfgForm.customImg1PosY : cfgForm.customImg2PosY) ?? 50;
    const offsetX = (isOne ? cfgForm.customImg1OffsetX : cfgForm.customImg2OffsetX) ?? 0;
    const offsetY = (isOne ? cfgForm.customImg1OffsetY : cfgForm.customImg2OffsetY) ?? 0;
    const radius = (isOne ? cfgForm.customImg1Radius : cfgForm.customImg2Radius) ?? 20;
    const opacity = (isOne ? cfgForm.customImg1Opacity : cfgForm.customImg2Opacity) ?? 100;
    const fit = (isOne ? cfgForm.customImg1Fit : cfgForm.customImg2Fit) || 'cover';

    const updateSlot = (patch: Partial<SiteConfig>) => {
      setCfgForm((p) => ({ ...p, ...patch }));
    };

    const setField = (key: string, val: unknown) => {
      const fullKey = `${isOne ? 'customImg1' : 'customImg2'}${key}`;
      updateSlot({ [fullKey]: val } as Partial<SiteConfig>);
    };

    return (
      <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4 border border-purple-400/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display-rf text-base font-bold">
              {isAr
                ? `صورة مخصصة حرة #${slot} (بنر / ملصق / شعار راعي)`
                : `Free Custom Image Slot #${slot}`}
            </h3>
            <p className="text-[11px] opacity-75">
              {isAr
                ? 'ضع أي صورة في 9 مناطق مختلفة بالموقع وتحكم بأبعادها وموقعها الدقيق بالبكسل.'
                : 'Place any image across 9 layout zones with exact framing, dimensions, and offsets.'}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
              placement !== 'hidden' && url
                ? 'bg-emerald-500/20 text-emerald-500'
                : 'bg-purple-500/15 opacity-75'
            }`}
          >
            {placement !== 'hidden' && url
              ? isAr
                ? 'نشطة على الموقع'
                : 'Active'
              : isAr
                ? 'غير ظاهرة'
                : 'Hidden'}
          </span>
        </div>

        <ImageUploadControl
          isAr={isAr}
          labelAr={`صورة الخانة #${slot}`}
          labelEn={`Slot #${slot} Image`}
          hintAr="ارفع صورة من جهازك (تُضغط تلقائياً) أو الصق رابط https://"
          hintEn="Upload from device (auto-compressed) or paste https:// URL"
          value={url}
          onChange={(v) => setField('Url', v)}
          previewAspect="h-24"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'مكان الظهور في الموقع' : 'Placement Zone'}</span>
            <select
              value={placement}
              onChange={(e) => setField('Placement', e.target.value as CustomImagePlacement)}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              {IMAGE_PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isAr ? opt.labelAr : opt.labelEn}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'المحاذاة الأفقية' : 'Alignment'}</span>
            <select
              value={align}
              onChange={(e) => setField('Align', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="start">{isAr ? 'بداية السطر (يمين بالعربي)' : 'Start'}</option>
              <option value="center">{isAr ? 'منتصف الصفحة' : 'Center'}</option>
              <option value="end">{isAr ? 'نهاية السطر (يسار بالعربي)' : 'End'}</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'احتواء الصورة (Fit)' : 'Image Fit'}</span>
            <select
              value={fit}
              onChange={(e) => setField('Fit', e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="cover">{isAr ? 'ملء الإطار (Cover)' : 'Cover'}</option>
              <option value="contain">{isAr ? 'كاملة بدون قص (Contain)' : 'Contain'}</option>
            </select>
          </label>

          <label className="space-y-1 block sm:col-span-2 lg:col-span-3">
            <span className="font-bold">{isAr ? 'رابط عند الضغط على الصورة (اختياري)' : 'Click Link URL (Optional)'}</span>
            <input
              type="url"
              dir="ltr"
              value={link}
              onChange={(e) => setField('Link', e.target.value)}
              placeholder="https://kick.com/..."
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20"
            />
          </label>
        </div>

        <FocalPointPad
          isAr={isAr}
          x={posX}
          y={posY}
          imageUrl={sanitizeMediaUrl(url)}
          onChange={(nx, ny) => {
            updateSlot(
              isOne
                ? { customImg1PosX: nx, customImg1PosY: ny }
                : { customImg2PosX: nx, customImg2PosY: ny }
            );
          }}
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[11px]">
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'العرض' : 'Width'}</span>
              <span className="font-tabular">{width}%</span>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              value={width}
              onChange={(e) => setField('Width', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'الارتفاع' : 'Height'}</span>
              <span className="font-tabular">{height}px</span>
            </span>
            <input
              type="range"
              min={48}
              max={480}
              step={4}
              value={height}
              onChange={(e) => setField('Height', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'إزاحة X' : 'Offset X'}</span>
              <span className="font-tabular">{offsetX}px</span>
            </span>
            <input
              type="range"
              min={-120}
              max={120}
              value={offsetX}
              onChange={(e) => setField('OffsetX', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'إزاحة Y' : 'Offset Y'}</span>
              <span className="font-tabular">{offsetY}px</span>
            </span>
            <input
              type="range"
              min={-120}
              max={120}
              value={offsetY}
              onChange={(e) => setField('OffsetY', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'استدارة' : 'Radius'}</span>
              <span className="font-tabular">{radius}px</span>
            </span>
            <input
              type="range"
              min={0}
              max={48}
              value={radius}
              onChange={(e) => setField('Radius', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'الشفافية' : 'Opacity'}</span>
              <span className="font-tabular">{opacity}%</span>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              value={opacity}
              onChange={(e) => setField('Opacity', Number(e.target.value))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
      </div>
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave('Updated visual media studio & image placements');
      }}
      className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display-rf text-lg font-bold">
            {isAr ? 'استوديو الصور الشامل والتحكم بالمواقع' : 'Total Media, Images & Placement Studio'}
          </h2>
          <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
            {isAr
              ? 'تحكم في كل صورة بالموقع: الشعار، خلفية الهيرو، خلفية الموقع، المشغّل، البطاقات، أو أضف صوراً حرة بأي مكان.'
              : 'Customize every image across the site: logo, hero backdrop, wallpaper, player stage, cards, and free slots.'}
          </p>
        </div>
        <button type="submit" disabled={savingConfig} className="min-h-[40px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-bold">
          {savingConfig ? (isAr ? 'جاري الحفظ...' : 'Saving...') : t.save}
        </button>
      </div>

      {/* 1. الشعار الرسمي للموقع */}
      <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '1. شعار المنصة الرسمي (Navbar / Sidebar / Footer Logo)' : '1. Custom Brand Logo Override'}
        </h3>
        <ImageUploadControl
          isAr={isAr}
          labelAr="صورة الشعار المخصص"
          labelEn="Logo Image"
          hintAr="اتركه فارغاً لاستخدام شعار RESPECT السداسي الافتراضي"
          hintEn="Leave empty for default hexagonal RESPECT logo"
          value={cfgForm.logoImageUrl || ''}
          onChange={(v) => setCfgForm((p) => ({ ...p, logoImageUrl: v }))}
          previewAspect="h-20"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'احتواء الشعار' : 'Logo Fit'}</span>
            <select
              value={cfgForm.logoFit || 'contain'}
              onChange={(e) => setCfgForm((p) => ({ ...p, logoFit: e.target.value as 'contain' | 'cover' }))}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="contain">{isAr ? 'كامل (Contain)' : 'Contain'}</option>
              <option value="cover">{isAr ? 'ملء (Cover)' : 'Cover'}</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'حجم الشعار' : 'Scale'}</span>
              <span className="font-tabular">{cfgForm.logoScale ?? 100}%</span>
            </span>
            <input
              type="range"
              min={50}
              max={200}
              value={cfgForm.logoScale ?? 100}
              onChange={(e) => setCfgForm((p) => ({ ...p, logoScale: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'استدارة الشعار' : 'Radius'}</span>
              <span className="font-tabular">{cfgForm.logoRadius ?? 12}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={50}
              value={cfgForm.logoRadius ?? 12}
              onChange={(e) => setCfgForm((p) => ({ ...p, logoRadius: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
      </div>

      {/* 2. صورة البطاقة الرئيسية الهيرو */}
      <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '2. صورة الخلفية الرئيسية (Hero Spotlight Stage)' : '2. Hero Spotlight Backdrop'}
        </h3>
        <ImageUploadControl
          isAr={isAr}
          labelAr="صورة خلفية الهيرو"
          labelEn="Hero Backdrop Image"
          hintAr="استبدل صورة المسرح أو اجعلها احتياطية عند عدم توفر صورة بث"
          hintEn="Override hero stage or use as fallback when no thumbnail is live"
          value={cfgForm.heroBgUrl || ''}
          onChange={(v) => setCfgForm((p) => ({ ...p, heroBgUrl: v }))}
          previewAspect="h-28"
        />
        <FocalPointPad
          isAr={isAr}
          x={cfgForm.heroBgPosX ?? 50}
          y={cfgForm.heroBgPosY ?? 50}
          imageUrl={sanitizeMediaUrl(cfgForm.heroBgUrl)}
          onChange={(nx, ny) => setCfgForm((p) => ({ ...p, heroBgPosX: nx, heroBgPosY: ny }))}
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'وضع الظهور' : 'Mode'}</span>
            <select
              value={cfgForm.heroBgMode || 'fallback'}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgMode: e.target.value as 'fallback' | 'override' }))}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="fallback">{isAr ? 'احتياطية / أوفلاين' : 'Fallback'}</option>
              <option value="override">{isAr ? 'فرض دائماً' : 'Always Override'}</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-bold">{isAr ? 'الاحتواء' : 'Fit'}</span>
            <select
              value={cfgForm.heroBgFit || 'cover'}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgFit: e.target.value as 'cover' | 'contain' }))}
              className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
            >
              <option value="cover">Cover</option>
              <option value="contain">Contain</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'التكبير' : 'Zoom'}</span>
              <span className="font-tabular">{cfgForm.heroBgScale ?? 100}%</span>
            </span>
            <input
              type="range"
              min={100}
              max={200}
              value={cfgForm.heroBgScale ?? 100}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgScale: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'الشفافية' : 'Opacity'}</span>
              <span className="font-tabular">{cfgForm.heroBgOpacity ?? 55}%</span>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              value={cfgForm.heroBgOpacity ?? 55}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgOpacity: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'الضبابية' : 'Blur'}</span>
              <span className="font-tabular">{cfgForm.heroBgBlur ?? 0}px</span>
            </span>
            <input
              type="range"
              min={0}
              max={24}
              value={cfgForm.heroBgBlur ?? 0}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgBlur: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'السطوع' : 'Bright'}</span>
              <span className="font-tabular">{cfgForm.heroBgBrightness ?? 100}%</span>
            </span>
            <input
              type="range"
              min={40}
              max={160}
              value={cfgForm.heroBgBrightness ?? 100}
              onChange={(e) => setCfgForm((p) => ({ ...p, heroBgBrightness: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
        <AdminToggleRow
          isAr={isAr}
          value={cfgForm.heroKenBurns !== false}
          onToggle={() => setCfgForm((p) => ({ ...p, heroKenBurns: !(p.heroKenBurns !== false) }))}
          titleAr="حركة الكاميرا البطيئة (Ken Burns Effect)"
          titleEn="Ken Burns Slow Motion Zoom"
          descAr="تقريب سينمائي لطيف لخلفية الهيرو بالمعالج الرسومي"
          descEn="Subtle cinematic drift across the spotlight image"
        />
      </div>

      {/* 3. خلفية كامل الموقع + 4. خلفية المشغّل */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4">
          <h3 className="font-display-rf text-base font-bold">
            {isAr ? '3. خلفية الموقع بالكامل (Global Wallpaper)' : '3. Global Site Wallpaper'}
          </h3>
          <ImageUploadControl
            isAr={isAr}
            labelAr="صورة خلفية الصفحة"
            labelEn="Wallpaper Image"
            hintAr="تظهر كطبقة جمالية خلف كل صفحات الموقع"
            hintEn="Ambient background layer across all views"
            value={cfgForm.pageBgUrl || ''}
            onChange={(v) => setCfgForm((p) => ({ ...p, pageBgUrl: v }))}
            previewAspect="h-24"
          />
          <FocalPointPad
            isAr={isAr}
            x={cfgForm.pageBgPosX ?? 50}
            y={cfgForm.pageBgPosY ?? 50}
            imageUrl={sanitizeMediaUrl(cfgForm.pageBgUrl)}
            onChange={(nx, ny) => setCfgForm((p) => ({ ...p, pageBgPosX: nx, pageBgPosY: ny }))}
          />
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1 block">
              <span className="font-bold flex justify-between">
                <span>{isAr ? 'شدة الظهور' : 'Opacity'}</span>
                <span className="font-tabular">{cfgForm.pageBgOpacity ?? 22}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={80}
                value={cfgForm.pageBgOpacity ?? 22}
                onChange={(e) => setCfgForm((p) => ({ ...p, pageBgOpacity: Number(e.target.value) }))}
                className="w-full accent-[#7A00FF]"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-bold flex justify-between">
                <span>{isAr ? 'التمويه' : 'Blur'}</span>
                <span className="font-tabular">{cfgForm.pageBgBlur ?? 4}px</span>
              </span>
              <input
                type="range"
                min={0}
                max={32}
                value={cfgForm.pageBgBlur ?? 4}
                onChange={(e) => setCfgForm((p) => ({ ...p, pageBgBlur: Number(e.target.value) }))}
                className="w-full accent-[#7A00FF]"
              />
            </label>
          </div>
          <AdminToggleRow
            isAr={isAr}
            value={cfgForm.pageBgFixed !== false}
            onToggle={() => setCfgForm((p) => ({ ...p, pageBgFixed: !(p.pageBgFixed !== false) }))}
            titleAr="تثبيت الخلفية أثناء التمرير"
            titleEn="Fixed Background Position"
            descAr="تبقي الخلفية ثابتة كستوديو عند تمرير الصفحة"
            descEn="Keep wallpaper anchored while scrolling"
          />
        </div>

        <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4">
          <h3 className="font-display-rf text-base font-bold">
            {isAr ? '4. صورة انتظار المشغّل (Player Stage Offline)' : '4. Player Offline / Wait Stage Image'}
          </h3>
          <ImageUploadControl
            isAr={isAr}
            labelAr="صورة انتظار البث في المشغّل"
            labelEn="Player Wait Stage Backdrop"
            hintAr="تظهر داخل المشغّل عندما تكون القناة مغلقة أو أثناء التحميل"
            hintEn="Shown behind the player stage when channel is offline or buffering"
            value={cfgForm.playerStageBgUrl || ''}
            onChange={(v) => setCfgForm((p) => ({ ...p, playerStageBgUrl: v }))}
            previewAspect="h-24"
          />
          <FocalPointPad
            isAr={isAr}
            x={cfgForm.playerStagePosX ?? 50}
            y={cfgForm.playerStagePosY ?? 50}
            imageUrl={sanitizeMediaUrl(cfgForm.playerStageBgUrl)}
            onChange={(nx, ny) => setCfgForm((p) => ({ ...p, playerStagePosX: nx, playerStagePosY: ny }))}
          />
          <label className="space-y-1 block text-xs">
            <span className="font-bold flex justify-between">
              <span>{isAr ? 'شفافية صورة المشغّل' : 'Stage Opacity'}</span>
              <span className="font-tabular">{cfgForm.playerStageOpacity ?? 35}%</span>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              value={cfgForm.playerStageOpacity ?? 35}
              onChange={(e) => setCfgForm((p) => ({ ...p, playerStageOpacity: Number(e.target.value) }))}
              className="w-full accent-[#7A00FF]"
            />
          </label>
        </div>
      </div>

      {/* 5. تأطير صور البطاقات والعلامة المائية */}
      <div className="p-4 sm:p-5 rounded-3xl rf-surface-soft space-y-4">
        <h3 className="font-display-rf text-base font-bold">
          {isAr ? '5. تأطير صور البطاقات والعلامة المائية (Cards & Watermark)' : '5. Card Thumbnails & Watermark Overlay'}
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="font-bold">{isAr ? 'نسبة أبعاد البطاقة' : 'Card Aspect Ratio'}</span>
                <select
                  value={cfgForm.cardThumbAspect || '16/9'}
                  onChange={(e) => setCfgForm((p) => ({ ...p, cardThumbAspect: e.target.value as '16/9' | '4/3' | '21/9' }))}
                  className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
                >
                  <option value="16/9">16:9 Cinema (Standard)</option>
                  <option value="4/3">4:3 Classic Tall</option>
                  <option value="21/9">21:9 Ultra-Wide</option>
                </select>
              </label>
              <label className="space-y-1 block">
                <span className="font-bold">{isAr ? 'احتواء صورة البطاقة' : 'Thumbnail Fit'}</span>
                <select
                  value={cfgForm.cardThumbFit || 'cover'}
                  onChange={(e) => setCfgForm((p) => ({ ...p, cardThumbFit: e.target.value as 'cover' | 'contain' }))}
                  className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
                >
                  <option value="cover">Cover</option>
                  <option value="contain">Contain</option>
                </select>
              </label>
            </div>
            <label className="space-y-1 block">
              <span className="font-bold flex justify-between">
                <span>{isAr ? 'سطوع صور البث' : 'Card Brightness'}</span>
                <span className="font-tabular">{cfgForm.cardThumbBrightness ?? 100}%</span>
              </span>
              <input
                type="range"
                min={60}
                max={140}
                value={cfgForm.cardThumbBrightness ?? 100}
                onChange={(e) => setCfgForm((p) => ({ ...p, cardThumbBrightness: Number(e.target.value) }))}
                className="w-full accent-[#7A00FF]"
              />
            </label>
            <FocalPointPad
              isAr={isAr}
              x={cfgForm.cardThumbPosX ?? 50}
              y={cfgForm.cardThumbPosY ?? 50}
              onChange={(nx, ny) => setCfgForm((p) => ({ ...p, cardThumbPosX: nx, cardThumbPosY: ny }))}
            />
          </div>

          <div className="space-y-3 text-xs">
            <ImageUploadControl
              isAr={isAr}
              labelAr="علامة مائية فوق كل بطاقة بث (اختياري)"
              labelEn="Card Watermark Badge (Optional)"
              hintAr="شعار صغير يظهر تلقائياً على زاوية كل بث حي"
              hintEn="Small corner emblem overlaid on every live card"
              value={cfgForm.cardWatermarkUrl || ''}
              onChange={(v) => setCfgForm((p) => ({ ...p, cardWatermarkUrl: v }))}
              previewAspect="h-16"
            />
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="font-bold">{isAr ? 'زاوية العلامة' : 'Watermark Corner'}</span>
                <select
                  value={cfgForm.cardWatermarkCorner || 'bottom-start'}
                  onChange={(e) =>
                    setCfgForm((p) => ({
                      ...p,
                      cardWatermarkCorner: e.target.value as SiteConfig['cardWatermarkCorner'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-purple-50/90 dark:bg-[#26104C] border border-purple-200/80 dark:border-purple-300/20 font-semibold"
                >
                  <option value="bottom-start">{isAr ? 'أسفل البداية' : 'Bottom Start'}</option>
                  <option value="bottom-end">{isAr ? 'أسفل النهاية' : 'Bottom End'}</option>
                  <option value="top-start">{isAr ? 'أعلى البداية' : 'Top Start'}</option>
                  <option value="top-end">{isAr ? 'أعلى النهاية' : 'Top End'}</option>
                </select>
              </label>
              <label className="space-y-1 block">
                <span className="font-bold flex justify-between">
                  <span>{isAr ? 'حجم العلامة' : 'Size'}</span>
                  <span className="font-tabular">{cfgForm.cardWatermarkSize ?? 28}px</span>
                </span>
                <input
                  type="range"
                  min={16}
                  max={72}
                  value={cfgForm.cardWatermarkSize ?? 28}
                  onChange={(e) => setCfgForm((p) => ({ ...p, cardWatermarkSize: Number(e.target.value) }))}
                  className="w-full accent-[#7A00FF]"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 6. صور حرة بموضع مخصص */}
      <div className="space-y-4">
        {renderCustomImageStudio(1)}
        {renderCustomImageStudio(2)}
      </div>
    </form>
  );
};
