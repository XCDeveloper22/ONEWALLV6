import { validateFeedFile } from '../services/feedService';
import { SUPABASE_URL } from '../supabaseClient';
import { MAX_IMAGE_BYTES } from '../types/feed';

interface CopiedPictureRecord {
  url: string;
  name: string;
  copiedAt: number;
}

const COPIED_PICTURE_SESSION_KEY = 'onewall_last_copied_picture_v1';
const COPIED_PICTURE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const IMAGE_EXTENSIONS_REGEX = /\.(?:png|jpe?g|webp|gif|avif|bmp)(?:[?#].*)?$/i;

let memoryCopiedPicture: CopiedPictureRecord | null = null;

function setLastCopiedPicture(record: CopiedPictureRecord): void {
  memoryCopiedPicture = record;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(
        COPIED_PICTURE_SESSION_KEY,
        JSON.stringify(record),
      );
    } catch {
      // Ignore sessionStorage restriction
    }
  }
}

export function getLastCopiedPicture(): CopiedPictureRecord | null {
  const now = Date.now();
  if (
    memoryCopiedPicture &&
    now - memoryCopiedPicture.copiedAt < COPIED_PICTURE_TTL_MS
  ) {
    return memoryCopiedPicture;
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(COPIED_PICTURE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CopiedPictureRecord>;
        if (
          typeof parsed.url === 'string' &&
          typeof parsed.copiedAt === 'number' &&
          now - parsed.copiedAt < COPIED_PICTURE_TTL_MS
        ) {
          memoryCopiedPicture = {
            url: parsed.url,
            name: typeof parsed.name === 'string' ? parsed.name : 'picture.png',
            copiedAt: parsed.copiedAt,
          };
          return memoryCopiedPicture;
        }
      }
    } catch {
      // Ignore parse/storage errors
    }
  }
  return null;
}

function isAllowedRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    // Never fetch private/loopback endpoints except same origin when running locally
    const isSameOrigin =
      typeof window !== 'undefined' &&
      parsed.origin === window.location.origin;
    if (
      !isSameOrigin &&
      (host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isOneWallHostedImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (
      typeof window !== 'undefined' &&
      parsed.origin === window.location.origin
    ) {
      return true;
    }
    if (SUPABASE_URL) {
      const supaOrigin = new URL(SUPABASE_URL).origin;
      if (parsed.origin === supaOrigin) return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function blobToPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode image'));
      image.src = objectUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error('Image has empty dimensions');
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (out) => {
          if (out) resolve(out);
          else reject(new Error('PNG conversion failed'));
        },
        'image/png',
      );
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function loadImageBlobViaCanvas(imageUrl: string): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image load failed'));
    image.src = imageUrl;
  });

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error('Empty image');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, width, height);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => {
        if (out) resolve(out);
        else reject(new Error('PNG encode failed'));
      },
      'image/png',
    );
  });
}

function makeFilenameFromUrl(url: string, mimeType: string, fallbackName?: string): string {
  const extFromMime =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
        ? 'webp'
        : mimeType === 'image/gif'
          ? 'gif'
          : 'jpg';
  if (fallbackName && /\.[a-z0-9]{2,5}$/i.test(fallbackName.trim())) {
    return fallbackName.trim();
  }
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split('/').pop() || '';
    if (segment && IMAGE_EXTENSIONS_REGEX.test(segment)) {
      return segment.slice(0, 80);
    }
  } catch {
    // fallback below
  }
  return `pasted-picture-${Date.now()}.${extFromMime}`;
}

export async function copyPictureToClipboard(
  imageUrl: string,
  suggestedName?: string,
): Promise<{ ok: boolean; mode: 'image' | 'link' | 'memory' }> {
  const cleanUrl = imageUrl.trim();
  const safeName = suggestedName?.trim() || 'onewall-picture.png';
  if (!cleanUrl || !isAllowedRemoteImageUrl(cleanUrl)) {
    return { ok: false, mode: 'memory' };
  }

  setLastCopiedPicture({
    url: cleanUrl,
    name: safeName,
    copiedAt: Date.now(),
  });

  const canWriteBinary =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined';

  if (canWriteBinary) {
    try {
      let pngBlob: Blob | null = null;
      try {
        const resp = await fetch(cleanUrl, {
          mode: 'cors',
          credentials: 'omit',
        });
        if (resp.ok) {
          const rawBlob = await resp.blob();
          if (rawBlob.type.startsWith('image/') && rawBlob.size <= MAX_IMAGE_BYTES) {
            pngBlob = await blobToPngBlob(rawBlob);
          }
        }
      } catch {
        // Fallback to CORS image -> canvas conversion
      }

      if (!pngBlob) {
        pngBlob = await loadImageBlobViaCanvas(cleanUrl);
      }

      if (pngBlob) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob }),
        ]);
        return { ok: true, mode: 'image' };
      }
    } catch {
      // Fall through to text clipboard fallback
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(cleanUrl);
      return { ok: true, mode: 'link' };
    } catch {
      // Fall through to in-app memory bridge
    }
  }

  return { ok: true, mode: 'memory' };
}

export function extractImmediateClipboardImageFile(
  clipboardData: DataTransfer | null | undefined,
): File | null {
  if (!clipboardData) return null;

  if (clipboardData.items) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (const file of Array.from(clipboardData.files)) {
      const checked = validateFeedFile(file);
      if ('type' in checked && checked.type === 'image') {
        return file;
      }
    }
  }

  return null;
}

function extractImageUrlFromHtml(html: string): string | null {
  if (!html) return null;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const img = doc.querySelector('img');
    const src = img?.getAttribute('src')?.trim() || '';
    return src || null;
  } catch {
    return null;
  }
}

export function detectClipboardCopiedPictureUrl(
  clipboardData: DataTransfer | null | undefined,
): { url: string; name?: string } | null {
  if (!clipboardData) return null;

  const plain = clipboardData.getData('text/plain')?.trim() || '';
  const html = clipboardData.getData('text/html') || '';
  const lastCopied = getLastCopiedPicture();

  if (plain && lastCopied && plain === lastCopied.url) {
    return { url: lastCopied.url, name: lastCopied.name };
  }

  if (plain && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(plain)) {
    return { url: plain, name: `pasted-picture-${Date.now()}.png` };
  }

  if (
    plain &&
    /^https?:\/\/\S+$/i.test(plain) &&
    isAllowedRemoteImageUrl(plain) &&
    (IMAGE_EXTENSIONS_REGEX.test(plain) || isOneWallHostedImageUrl(plain))
  ) {
    return { url: plain };
  }

  const htmlSrc = extractImageUrlFromHtml(html);
  if (
    htmlSrc &&
    (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(htmlSrc) ||
      isAllowedRemoteImageUrl(htmlSrc))
  ) {
    return {
      url: htmlSrc,
      name: lastCopied?.url === htmlSrc ? lastCopied.name : undefined,
    };
  }

  return null;
}

export async function fetchCopiedPictureAsFile(
  sourceUrl: string,
  suggestedName?: string,
): Promise<File> {
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(sourceUrl)) {
    const resp = await fetch(sourceUrl);
    const blob = await resp.blob();
    if (!blob.type.startsWith('image/') || blob.size > MAX_IMAGE_BYTES) {
      throw new Error('Pasted image is invalid or exceeds 15 MB.');
    }
    const name = makeFilenameFromUrl(sourceUrl, blob.type, suggestedName);
    return new File([blob], name, { type: blob.type });
  }

  if (!isAllowedRemoteImageUrl(sourceUrl)) {
    throw new Error('Only safe public HTTPS picture URLs can be pasted.');
  }

  let blob: Blob | null = null;
  try {
    const resp = await fetch(sourceUrl, {
      mode: 'cors',
      credentials: 'omit',
    });
    if (resp.ok) {
      const candidate = await resp.blob();
      if (candidate.type.startsWith('image/')) {
        blob = candidate;
      }
    }
  } catch {
    // Fallback to canvas load below
  }

  if (!blob) {
    blob = await loadImageBlobViaCanvas(sourceUrl);
  }

  if (!blob.type.startsWith('image/')) {
    throw new Error('The copied item is not a supported image.');
  }
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error('Copied image exceeds the 15 MB limit.');
  }

  const filename = makeFilenameFromUrl(sourceUrl, blob.type, suggestedName);
  return new File([blob], filename, { type: blob.type });
}
