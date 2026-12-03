export const ANDROID_APK_PROXY_PATH = '/api/download/android-apk';
export const ANDROID_APK_DIRECT_URL =
  'https://raw.githubusercontent.com/XCDeveloper22/ONEWALL-apk/main/onewall.apk';
export const ANDROID_APK_REPO_URL = 'https://github.com/XCDeveloper22/ONEWALL-apk';
export const ANDROID_APK_FILENAME = 'ONEWALL.apk';
export const ANDROID_APK_SIZE_LABEL = '6.7 MB';

const APK_MIME_TYPE = 'application/vnd.android.package-archive';

function isZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function fetchVerifiedApkBlob(
  url: string,
  onProgress?: (percent: number | null) => void,
): Promise<Blob> {
  const response = await fetch(url, {
    method: 'GET',
    mode: url.startsWith('http') ? 'cors' : 'same-origin',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('Unexpected HTML response instead of APK binary');
  }

  const totalBytes = Number(response.headers.get('content-length') || '0');

  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        if (totalBytes > 0) {
          onProgress?.(Math.min(99, Math.round((loadedBytes / totalBytes) * 100)));
        } else {
          onProgress?.(null);
        }
      }
    }

    const merged = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    if (merged.byteLength < 100_000 || !isZipSignature(merged)) {
      throw new Error('Invalid APK payload');
    }

    onProgress?.(100);
    return new Blob([merged.buffer], { type: APK_MIME_TYPE });
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 100_000 || !isZipSignature(bytes)) {
    throw new Error('Invalid APK payload');
  }

  onProgress?.(100);
  return new Blob([buffer], { type: APK_MIME_TYPE });
}

function triggerBlobSave(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);
}

export async function downloadAndroidApk(
  onProgress?: (percent: number | null) => void,
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  onProgress?.(null);

  try {
    const blob = await fetchVerifiedApkBlob(ANDROID_APK_PROXY_PATH, onProgress);
    triggerBlobSave(blob, ANDROID_APK_FILENAME);
    return;
  } catch {
    // Fallback to direct raw GitHub APK (supports CORS) for static deployments
  }

  try {
    const blob = await fetchVerifiedApkBlob(ANDROID_APK_DIRECT_URL, onProgress);
    triggerBlobSave(blob, ANDROID_APK_FILENAME);
    return;
  } catch {
    // Last-resort direct binary link
    const link = document.createElement('a');
    link.href = ANDROID_APK_DIRECT_URL;
    link.download = ANDROID_APK_FILENAME;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}
