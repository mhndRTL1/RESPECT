import React, { useCallback, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, UploadCloud } from 'lucide-react';
import { MediaFolder, uploadCommunityMedia } from '../lib/communityMediaUpload';

export interface ImageDropUploadProps {
  uid: string | null | undefined;
  folder: Exclude<MediaFolder, 'voice'>;
  value?: string;
  onUploaded: (url: string) => void;
  onClear?: () => void;
  allowGif?: boolean;
  label?: string;
  hint?: string;
  previewShape?: 'square' | 'circle' | 'banner' | 'contain';
  compact?: boolean;
  disabled?: boolean;
  className?: string;
  isAr?: boolean;
  testId?: string;
}

export function extractDroppedImageFile(
  e: React.DragEvent<HTMLElement>
): File | null {
  const files = e.dataTransfer?.files;
  if (!files || files.length === 0) return null;
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    if (
      f.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif)$/i.test(f.name || '')
    ) {
      return f;
    }
  }
  return files[0] || null;
}

export function extractClipboardImageFile(
  e: React.ClipboardEvent<HTMLElement>
): File | null {
  const items = e.clipboardData?.items;
  if (!items) return null;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      return item.getAsFile();
    }
  }
  return null;
}

export const ImageDropUpload: React.FC<ImageDropUploadProps> = ({
  uid,
  folder,
  value,
  onUploaded,
  onClear,
  allowGif = false,
  label,
  hint,
  previewShape = 'banner',
  compact = false,
  disabled = false,
  className = '',
  isAr = true,
  testId,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const accept = allowGif
    ? 'image/jpeg,image/png,image/webp,image/gif'
    : 'image/jpeg,image/png,image/webp';

  const processFile = useCallback(
    async (file: File | null) => {
      if (!file || disabled || uploading) return;
      if (!uid) {
        setError(
          isAr ? 'سجّل الدخول أولاً لرفع الصور.' : 'Please sign in first to upload images.'
        );
        return;
      }
      setError('');
      setUploading(true);
      try {
        const res = await uploadCommunityMedia(file, uid, folder);
        onUploaded(res.url);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر رفع الصورة. حاول مرة أخرى.'
              : 'Failed to upload image. Please try again.'
        );
      } finally {
        setUploading(false);
      }
    },
    [disabled, folder, isAr, onUploaded, uid, uploading]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    void processFile(file);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDragging(false);
    if (disabled) return;
    const file = extractDroppedImageFile(e);
    void processFile(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const file = extractClipboardImageFile(e);
    if (file) {
      e.preventDefault();
      void processFile(file);
    }
  };

  const triggerPicker = () => {
    if (disabled || uploading) return;
    inputRef.current?.click();
  };

  const hasPreview = Boolean(value && value.trim() && value !== 'none');

  if (compact) {
    return (
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
        data-testid={testId}
        className={`relative rounded-xl border border-dashed transition-all ${
          dragging
            ? 'border-[#9730FF] bg-[#9730FF]/15 ring-2 ring-[#9730FF]/35'
            : 'border-purple-400/35 bg-purple-50/50 dark:bg-[#190836]/40 hover:border-purple-400/60'
        } ${className}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFileChange}
          className="hidden"
          disabled={disabled || uploading}
        />
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button
            type="button"
            onClick={triggerPicker}
            disabled={disabled || uploading}
            className="flex items-center gap-2 text-xs font-semibold text-purple-800 dark:text-purple-200 hover:text-[#9730FF] dark:hover:text-white transition-colors min-w-0 cursor-pointer disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#9730FF] shrink-0" />
            ) : (
              <ImagePlus className="w-4 h-4 text-[#9730FF] shrink-0" />
            )}
            <span className="truncate">
              {uploading
                ? isAr
                  ? 'جاري ضغط ورفع الصورة...'
                  : 'Uploading image...'
                : label ||
                  (isAr
                    ? 'اختر صورة من جهازك أو اسحبها وأفلتها هنا'
                    : 'Choose image or drag & drop here')}
            </span>
          </button>
          {hasPreview && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 transition-colors shrink-0 cursor-pointer"
              aria-label={isAr ? 'حذف الصورة' : 'Remove image'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {error && (
          <p className="px-3 pb-2 text-[11px] font-semibold text-rose-500 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    );
  }

  const previewClass =
    previewShape === 'circle'
      ? 'w-20 h-20 rounded-full object-cover'
      : previewShape === 'square'
        ? 'w-20 h-20 rounded-2xl object-cover'
        : previewShape === 'contain'
          ? 'w-full h-28 rounded-xl object-contain bg-[#0B0814]'
          : 'w-full h-28 rounded-xl object-cover';

  return (
    <div className={`space-y-1.5 ${className}`} data-testid={testId}>
      {label && (
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-purple-900/90 dark:text-purple-100">
          <span>{label}</span>
          {hasPreview && onClear && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setError('');
                onClear();
              }}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'إزالة' : 'Remove'}</span>
            </button>
          )}
        </div>
      )}

      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={triggerPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerPicker();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
        aria-label={label || (isAr ? 'رفع صورة' : 'Upload image')}
        className={`relative rounded-2xl border-2 border-dashed p-3.5 transition-all select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#9730FF]/50 ${
          disabled
            ? 'opacity-50 cursor-not-allowed border-purple-300/20'
            : dragging
              ? 'border-[#9730FF] bg-[#9730FF]/18 scale-[1.01] shadow-lg shadow-purple-700/25'
              : 'border-purple-400/35 bg-purple-50/60 dark:bg-[#140A26]/70 hover:border-[#9730FF]/70 hover:bg-purple-500/10'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFileChange}
          className="hidden"
          disabled={disabled || uploading}
        />

        {hasPreview && (previewShape === 'banner' || previewShape === 'contain') ? (
          <div className="relative">
            <img
              src={value}
              alt=""
              referrerPolicy="no-referrer"
              className={previewClass}
            />
            <div className="absolute inset-x-2 bottom-2 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-black/75 text-white text-[11px] font-bold backdrop-blur-sm">
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C9A8FF]" />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5 text-[#C9A8FF]" />
                )}
                <span>
                  {uploading
                    ? isAr
                      ? 'جاري الرفع...'
                      : 'Uploading...'
                    : isAr
                      ? 'انقر للتغيير أو اسحب صورة جديدة'
                      : 'Click to replace or drop new image'}
                </span>
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-start py-1">
            {hasPreview ? (
              <img
                src={value}
                alt=""
                referrerPolicy="no-referrer"
                className={`${previewClass} border-2 border-[#9730FF]/60 shrink-0`}
              />
            ) : (
              <div className="w-11 h-11 rounded-2xl bg-[#9730FF]/18 border border-[#9730FF]/35 flex items-center justify-center text-[#9730FF] dark:text-[#C9A8FF] shrink-0">
                {uploading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <UploadCloud className="w-5 h-5" />
                )}
              </div>
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-purple-950 dark:text-white">
                {uploading
                  ? isAr
                    ? 'جاري ضغط الصورة ورفعها...'
                    : 'Compressing & uploading...'
                  : dragging
                    ? isAr
                      ? 'أفلت الصورة هنا الآن!'
                      : 'Drop the image right here!'
                    : isAr
                      ? 'اضغط لاختيار صورة من جهازك أو اسحبها وأفلتها هنا'
                      : 'Tap to choose from device or drag & drop here'}
              </div>
              <div className="text-[11px] text-purple-700/75 dark:text-purple-200/70">
                {hint ||
                  (isAr
                    ? allowGif
                      ? 'يدعم JPG / PNG / WebP / GIF (حتى 8 ميجابايت، يُضغط تلقائياً)'
                      : 'يدعم JPG / PNG / WebP من الجوال أو الكمبيوتر (حتى 8 ميجابايت)'
                    : 'Supports JPG / PNG / WebP (up to 8MB, auto-compressed)')}
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="text-[11px] font-bold text-rose-500 dark:text-rose-300 px-1">
          {error}
        </div>
      )}
    </div>
  );
};
