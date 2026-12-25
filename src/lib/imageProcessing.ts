import {
  PHOTO_ALLOWED_EXTENSIONS,
  PHOTO_ALLOWED_MIME_TYPES,
  PHOTO_MAX_BYTES,
} from '../types/photos';

export function validatePhotoUploadFile(
  file: File,
  allowGif = false,
): { ok: true } | { error: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();

  const allowedExts = allowGif
    ? [...PHOTO_ALLOWED_EXTENSIONS, 'gif']
    : [...PHOTO_ALLOWED_EXTENSIONS];
  const allowedMimes = allowGif
    ? [...PHOTO_ALLOWED_MIME_TYPES, 'image/gif']
    : [...PHOTO_ALLOWED_MIME_TYPES];

  const validMime = mime ? allowedMimes.includes(mime) : false;
  const validExt = ext ? allowedExts.includes(ext) : false;

  if (!validMime && !validExt) {
    return {
      error: allowGif
        ? `"${file.name}" is not supported. Use JPG, JPEG, PNG, WEBP, or GIF.`
        : `"${file.name}" is not supported. Upload JPG, JPEG, PNG, or WEBP photos.`,
    };
  }

  if (file.size > PHOTO_MAX_BYTES) {
    return {
      error: `"${file.name}" exceeds the 15 MB photo size limit.`,
    };
  }

  return { ok: true };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for thumbnail generation.'));
    img.src = src;
  });
}

export async function generateThumbnailFile(
  file: File,
  maxDimension = 640,
): Promise<File | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
  if (file.type === 'image/gif') return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return null;

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const preferWebp = true;
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) {
            resolve(b);
            return;
          }
          canvas.toBlob((jpgBlob) => resolve(jpgBlob), 'image/jpeg', 0.82);
        },
        preferWebp ? 'image/webp' : 'image/jpeg',
        0.82,
      );
    });

    if (!blob) return null;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `${baseName}-thumb.${ext}`, { type: blob.type });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function optimizeFeedImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number; skipIfUnderBytes?: number },
): Promise<File> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return file;
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (mime === 'image/gif' || ext === 'gif' || mime === 'image/svg+xml' || ext === 'svg') {
    return file;
  }

  const maxDimension = options?.maxDimension ?? 1920;
  const quality = options?.quality ?? 0.85;
  const skipIfUnderBytes = options?.skipIfUnderBytes ?? 450 * 1024;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return file;

    const longestSide = Math.max(width, height);
    if (longestSide <= maxDimension && file.size <= skipIfUnderBytes) {
      return file;
    }

    const scale = Math.min(1, maxDimension / longestSide);
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) {
            resolve(b);
            return;
          }
          canvas.toBlob((jpgBlob) => resolve(jpgBlob), 'image/jpeg', quality);
        },
        'image/webp',
        quality,
      );
    });

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    const nextExt = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `${baseName}.${nextExt}`, {
      type: blob.type,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function renderCroppedAvatarFile(input: {
  sourceUrl: string;
  zoom: number;
  offsetXPercent: number;
  offsetYPercent: number;
  outputSize?: number;
}): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  const size = input.outputSize ?? 512;
  try {
    const img = await loadImageElement(input.sourceUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Cover-fit image into square canvas, then apply zoom and normalized offset (-50..50)
    const baseScale = Math.max(size / natW, size / natH);
    const effectiveScale = baseScale * Math.max(1, Math.min(3, input.zoom));
    const drawW = natW * effectiveScale;
    const drawH = natH * effectiveScale;

    const maxPanX = Math.max(0, (drawW - size) / 2);
    const maxPanY = Math.max(0, (drawH - size) / 2);

    const clampedOffsetX = Math.max(-1, Math.min(1, input.offsetXPercent / 50));
    const clampedOffsetY = Math.max(-1, Math.min(1, input.offsetYPercent / 50));

    const dx = (size - drawW) / 2 + clampedOffsetX * maxPanX;
    const dy = (size - drawH) / 2 + clampedOffsetY * maxPanY;

    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else canvas.toBlob((jpg) => resolve(jpg), 'image/jpeg', 0.9);
        },
        'image/webp',
        0.9,
      );
    });
    if (!blob) return null;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `avatar-${Date.now()}.${ext}`, { type: blob.type });
  } catch {
    return null;
  }
}

export function parseCoverPosition(raw?: string | null): { x: number; y: number } {
  if (!raw || typeof raw !== 'string') return { x: 50, y: 50 };
  const matches = raw.match(/(-?\d+(?:\.\d+)?)\s*%/g);
  if (!matches || matches.length === 0) return { x: 50, y: 50 };
  const x = Math.max(0, Math.min(100, Number.parseFloat(matches[0]) || 50));
  const y =
    matches.length > 1 ? Math.max(0, Math.min(100, Number.parseFloat(matches[1]) || 50)) : 50;
  return { x, y };
}

export function formatCoverPosition(x: number, y: number): string {
  const cx = Math.max(0, Math.min(100, Math.round(x)));
  const cy = Math.max(0, Math.min(100, Math.round(y)));
  return `${cx}% ${cy}%`;
}
