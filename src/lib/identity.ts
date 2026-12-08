import type { User } from '@supabase/supabase-js';

export const OWNER_EMAIL = 'xandercamarin@gmail.com';
export const DEVELOPER_EMAIL = 'camarin.xn839@s.msumain.edu.ph';
export const FACEBOOK_PAGE_URL = 'https://www.facebook.com/Onewallcommunity/';
export const DISCORD_SERVER_URL = 'https://discord.gg/ftY4z8RsHq';
export const ANDROID_APK_URL = 'https://github.com/XCDeveloper22/ONEWALL-apk/blob/main/onewall.apk';
export const ANDROID_APK_RAW_URL = 'https://raw.githubusercontent.com/XCDeveloper22/ONEWALL-apk/main/onewall.apk';

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_EMAIL;
}

export function isDeveloperEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === DEVELOPER_EMAIL;
}

export function getVisibleEmail(_email?: string | null, _isOwnerFlag?: boolean): string {
  return '';
}

export function getSafeDisplayName(user: User): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const fullName =
    typeof meta?.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : typeof meta?.name === 'string' && meta.name.trim()
        ? meta.name.trim()
        : '';

  if (isOwnerEmail(user.email)) {
    if (fullName && !isOwnerEmail(fullName)) {
      return fullName;
    }
    return 'ONEWALL Official';
  }

  if (fullName) return fullName;
  if (user.email) return user.email.split('@')[0];
  return 'ONEWALL Member';
}

export function isUserVerifiedInMetadata(user: User | null | undefined): boolean {
  if (!user) return false;
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  return Boolean(meta?.is_verified);
}

export function isGoogleOAuthAvatarUrl(
  url?: string | null,
  user?: User | null,
): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/(?:googleusercontent|ggpht)\.com/i.test(trimmed)) return true;
  const meta = user?.user_metadata as Record<string, unknown> | undefined;
  const googlePic = typeof meta?.picture === 'string' ? meta.picture.trim() : '';
  if (googlePic && trimmed === googlePic) return true;
  return false;
}

export function isExpiredSignedStorageUrl(url: string): boolean {
  if (!/\/storage\/v1\/object\/sign\//i.test(url)) return false;
  try {
    const parsed = new URL(url, 'https://placeholder.local');
    const token = parsed.searchParams.get('token');
    if (!token) return false;
    const parts = token.split('.');
    if (parts.length < 2) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: unknown };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      // Treat as expired if already past or within 5 seconds of expiry
      return payload.exp * 1000 <= Date.now() + 5000;
    }
    return false;
  } catch {
    // Truncated or corrupted signed JWT token
    return true;
  }
}

export function isUsableProfileMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  // Ephemeral local blob: URLs break across sessions/devices/users
  if (/^blob:/i.test(trimmed)) return false;
  if (/^data:image\//i.test(trimmed)) {
    // Reject obviously truncated data URLs
    return trimmed.includes(',') && trimmed.length >= 24;
  }
  const isHttpOrRelative = /^https?:\/\/[^/\s]+/i.test(trimmed) || trimmed.startsWith('/');
  if (!isHttpOrRelative) return false;
  if (isExpiredSignedStorageUrl(trimmed)) return false;
  return true;
}

export function sanitizeWebsiteAvatarUrl(
  url?: string | null,
  user?: User | null,
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed || isGoogleOAuthAvatarUrl(trimmed, user)) return '';
  if (!isUsableProfileMediaUrl(trimmed)) return '';
  return trimmed;
}

export function sanitizeWebsiteCoverUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!isUsableProfileMediaUrl(trimmed)) return '';
  return trimmed;
}

export function getWebsiteAvatarUrl(user: User | null | undefined): string | null {
  if (!user) return null;
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  if (typeof meta?.onewall_avatar_url === 'string') {
    const clean = sanitizeWebsiteAvatarUrl(meta.onewall_avatar_url, user);
    return clean || null;
  }
  if (typeof meta?.avatar_url === 'string') {
    const clean = sanitizeWebsiteAvatarUrl(meta.avatar_url, user);
    return clean || null;
  }
  return null;
}

export function getWebsiteCoverUrl(user: User | null | undefined): string {
  if (!user) return '';
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  if (typeof meta?.onewall_cover_url === 'string') {
    return sanitizeWebsiteCoverUrl(meta.onewall_cover_url);
  }
  if (typeof meta?.cover_url === 'string') {
    return sanitizeWebsiteCoverUrl(meta.cover_url);
  }
  return '';
}

export function getWebsiteBannerTone(
  user: User | null | undefined,
): 'maroon' | 'rosewood' | 'obsidian' | 'crimson' {
  if (!user) return 'maroon';
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const tone = meta?.onewall_banner_tone;
  if (tone === 'rosewood' || tone === 'obsidian' || tone === 'crimson') {
    return tone;
  }
  return 'maroon';
}

function triggerHiddenAnchorDownload(href: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
  }, 1500);
}

export async function downloadAndroidApk(
  onProgress?: (percent: number | null) => void,
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  onProgress?.(0);

  try {
    const response = await fetch(ANDROID_APK_RAW_URL, { mode: 'cors' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const totalHeader = response.headers.get('content-length');
    const totalBytes = totalHeader ? Number(totalHeader) : 0;

    let blob: Blob;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(new Uint8Array(value));
          receivedBytes += value.byteLength;
          if (totalBytes > 0) {
            onProgress?.(Math.min(99, Math.round((receivedBytes / totalBytes) * 100)));
          } else {
            onProgress?.(null);
          }
        }
      }
      blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
    } else {
      const buffer = await response.arrayBuffer();
      blob = new Blob([buffer], { type: 'application/vnd.android.package-archive' });
    }

    onProgress?.(100);
    const objectUrl = URL.createObjectURL(blob);
    triggerHiddenAnchorDownload(objectUrl, 'onewall.apk');
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 30_000);
  } catch {
    onProgress?.(null);
    triggerHiddenAnchorDownload(ANDROID_APK_RAW_URL, 'onewall.apk');
  }
}
