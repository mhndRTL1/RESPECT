import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';
import { generateSafeId } from '../types/community';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
const ALLOWED_AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg'];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const FIRESTORE_MEDIA_MAX_BYTES = 600 * 1024;

let storageUnavailable = false;

export type MediaFolder = 'uploads' | 'avatars' | 'voice' | 'banners' | 'memes';

async function encodeSourceToWebp(
  source: ImageBitmap | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  quality: number
): Promise<Blob | null> {
  let width = srcWidth;
  let height = srcHeight;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
  });
}

async function compressImageFast(
  file: File,
  targetMaxBytes: number
): Promise<{ blob: Blob; contentType: string }> {
  if (file.type === 'image/gif') {
    return { blob: file, contentType: 'image/gif' };
  }
  // Fast skip if already compact WebP below threshold
  if (file.type === 'image/webp' && file.size <= targetMaxBytes) {
    return { blob: file, contentType: 'image/webp' };
  }

  // Non-blocking off-main-thread decode via createImageBitmap when supported
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const passes: Array<[number, number]> =
          file.size <= targetMaxBytes * 1.4
            ? [
                [1280, 0.8],
                [840, 0.68],
              ]
            : [
                [1280, 0.8],
                [920, 0.72],
                [640, 0.6],
              ];
        let bestBlob: Blob | null = null;
        for (const [maxDim, quality] of passes) {
          const candidate = await encodeSourceToWebp(
            bitmap,
            bitmap.width,
            bitmap.height,
            maxDim,
            quality
          );
          if (candidate) {
            bestBlob = candidate;
            if (candidate.size <= targetMaxBytes) break;
          }
        }
        if (bestBlob && (bestBlob.size < file.size || file.size > targetMaxBytes)) {
          return { blob: bestBlob, contentType: 'image/webp' };
        }
        return { blob: file, contentType: file.type || 'image/webp' };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      const passes: Array<[number, number]> = [
        [1280, 0.8],
        [900, 0.72],
        [640, 0.6],
      ];
      let bestBlob: Blob | null = null;
      for (const [maxDim, quality] of passes) {
        const candidate = await encodeSourceToWebp(img, img.width, img.height, maxDim, quality);
        if (candidate) {
          bestBlob = candidate;
          if (candidate.size <= targetMaxBytes) break;
        }
      }
      if (bestBlob && (bestBlob.size < file.size || file.size > targetMaxBytes)) {
        resolve({ blob: bestBlob, contentType: 'image/webp' });
      } else {
        resolve({ blob: file, contentType: file.type || 'image/webp' });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, contentType: file.type || 'image/jpeg' });
    };

    img.src = objectUrl;
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('تعذر تجهيز بيانات الملف.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المختار.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadToFirestoreMedia(
  blob: Blob,
  contentType: string,
  uid: string,
  folder: MediaFolder
): Promise<string> {
  if (blob.size > FIRESTORE_MEDIA_MAX_BYTES) {
    throw new Error('حجم الملف بعد الضغط ما زال كبيراً. اختر ملفاً أصغر تحت 600 كيلوبايت.');
  }
  const prefix =
    folder === 'avatars'
      ? 'avt'
      : folder === 'voice'
      ? 'voc'
      : folder === 'banners'
      ? 'bnr'
      : folder === 'memes'
      ? 'mem'
      : 'med';
  const mediaId = generateSafeId(prefix);
  const dataBase64 = await blobToBase64(blob);
  try {
    await setDoc(doc(db, 'media', mediaId), {
      id: mediaId,
      ownerId: uid,
      contentType,
      dataBase64,
      byteLength: Math.max(1, Math.round(blob.size)),
      folder,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission') || msg.includes('Missing or insufficient')) {
      throw new Error(
        'تعذر حفظ الصورة: تأكد من تأكيد بريدك الإلكتروني وأن حسابك غير مقيد ثم أعد المحاولة.'
      );
    }
    throw err;
  }
  return `/api/media/${mediaId}`;
}

function resolveMediaMime(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (raw && (ALLOWED_IMAGE_TYPES.includes(raw) || ALLOWED_VIDEO_TYPES.includes(raw))) {
    return raw;
  }
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.webm')) return 'video/webm';
  return raw;
}

export async function uploadCommunityMedia(
  file: File,
  uid: string,
  folder: Exclude<MediaFolder, 'voice'> = 'uploads'
): Promise<{ url: string; mediaType: 'image' | 'video' }> {
  const resolvedMime = resolveMediaMime(file);
  const isHeic =
    resolvedMime === 'image/heic' ||
    resolvedMime === 'image/heif' ||
    /\.(heic|heif)$/i.test(file.name || '');

  if (isHeic) {
    throw new Error(
      'صيغة HEIC غير مدعومة مباشرة. اختر الصورة بصيغة JPG أو PNG أو WebP أو التقطها من الإعدادات المتوافقة.'
    );
  }

  const isImage = ALLOWED_IMAGE_TYPES.includes(resolvedMime);
  const isVideo = ALLOWED_VIDEO_TYPES.includes(resolvedMime);

  if ((folder === 'avatars' || folder === 'banners') && (!isImage || resolvedMime === 'image/gif')) {
    throw new Error('الصورة يجب أن تكون بصيغة JPG أو PNG أو WebP.');
  }

  if (!isImage && !isVideo) {
    throw new Error(
      'نوع الملف غير مدعوم. يُسمح بالصور (JPG/PNG/WebP/GIF) والفيديو (MP4/WebM) فقط.'
    );
  }

  if (isImage && file.size > MAX_IMAGE_BYTES) {
    throw new Error('حجم الصورة يتجاوز الحد الأقصى المسموح (8 ميجابايت).');
  }

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error('حجم الفيديو يتجاوز الحد الأقصى المسموح (25 ميجابايت).');
  }

  const targetBytes = folder === 'avatars' ? 280 * 1024 : 500 * 1024;
  const prepared = isImage
    ? await compressImageFast(file, targetBytes)
    : { blob: file, contentType: resolvedMime };

  const ext = isVideo
    ? file.type === 'video/webm'
      ? 'webm'
      : 'mp4'
    : prepared.contentType === 'image/gif'
    ? 'gif'
    : 'webp';

  if (!storageUnavailable) {
    const fileId = `${generateSafeId(folder === 'avatars' ? 'avt' : 'med')}.${ext}`;
    const storageRef = ref(storage, `${folder}/${uid}/${fileId}`);
    try {
      await Promise.race([
        uploadBytes(storageRef, prepared.blob, { contentType: prepared.contentType }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('storage/timeout')), 4500)
        ),
      ]);
      const url = await getDownloadURL(storageRef);
      return { url, mediaType: isImage ? 'image' : 'video' };
    } catch {
      storageUnavailable = true;
    }
  }

  if (isVideo && prepared.blob.size > FIRESTORE_MEDIA_MAX_BYTES) {
    throw new Error(
      'رفع الفيديو الكبير يتطلب تفعيل خدمة Firebase Storage في Firebase Console، أو اختر مقطعاً أقل من 600 كيلوبايت.'
    );
  }

  const fallbackUrl = await uploadToFirestoreMedia(
    prepared.blob,
    prepared.contentType,
    uid,
    folder
  );
  return { url: fallbackUrl, mediaType: isImage ? 'image' : 'video' };
}

function normalizeVoiceContentType(rawMime: string): string {
  const baseMime = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (
    baseMime === 'audio/mp4' ||
    baseMime === 'audio/x-m4a' ||
    baseMime === 'audio/m4a' ||
    baseMime === 'audio/aac' ||
    baseMime === 'video/mp4'
  ) {
    return 'audio/mp4';
  }
  if (baseMime === 'audio/ogg' || baseMime === 'audio/opus') {
    return 'audio/ogg';
  }
  if (baseMime === 'audio/mpeg' || baseMime === 'audio/mp3') {
    return 'audio/mpeg';
  }
  if (baseMime === 'audio/webm' || baseMime === 'video/webm') {
    return 'audio/webm';
  }
  return ALLOWED_AUDIO_TYPES.includes(baseMime) ? baseMime : 'audio/webm';
}

export async function uploadVoiceNote(blob: Blob, uid: string): Promise<string> {
  const contentType = normalizeVoiceContentType(blob.type);
  if (blob.size <= 0) {
    throw new Error('لم يتم التقاط أي صوت. تأكد من الميكروفون وحاول مرة أخرى.');
  }
  if (blob.size > FIRESTORE_MEDIA_MAX_BYTES) {
    throw new Error('حجم البصمة الصوتية تجاوز الحد المسموح (600 كيلوبايت). سجّل مقطعاً أقصر.');
  }

  const normalizedBlob = blob.type === contentType ? blob : new Blob([blob], { type: contentType });

  if (!storageUnavailable) {
    const ext =
      contentType === 'audio/mp4'
        ? 'm4a'
        : contentType === 'audio/ogg'
        ? 'ogg'
        : contentType === 'audio/mpeg'
        ? 'mp3'
        : 'webm';
    const fileId = `${generateSafeId('voc')}.${ext}`;
    const storageRef = ref(storage, `voice/${uid}/${fileId}`);
    try {
      await Promise.race([
        uploadBytes(storageRef, normalizedBlob, { contentType }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('storage/timeout')), 4500)
        ),
      ]);
      return await getDownloadURL(storageRef);
    } catch {
      storageUnavailable = true;
    }
  }

  try {
    return await uploadToFirestoreMedia(normalizedBlob, contentType, uid, 'voice');
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message : '';
    if (msg.includes('كبيراً') || msg.includes('600')) {
      throw firstErr;
    }
    // Single quick retry on transient network glitch
    await new Promise((resolve) => setTimeout(resolve, 450));
    try {
      return await uploadToFirestoreMedia(normalizedBlob, contentType, uid, 'voice');
    } catch {
      throw new Error('تعذر رفع البصمة الصوتية الآن. تحقق من الاتصال وحاول مجدداً.');
    }
  }
}
