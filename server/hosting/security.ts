import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

const KEY_FILE_PATH = path.resolve(process.cwd(), '.onewall-hosting-key');

let cachedMasterKey: Buffer | null = null;

function getMasterEncryptionKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envKey = process.env.HOSTING_ENCRYPTION_KEY?.trim();
  if (envKey) {
    cachedMasterKey = crypto.createHash('sha256').update(envKey).digest();
    return cachedMasterKey;
  }

  try {
    if (fs.existsSync(KEY_FILE_PATH)) {
      const hex = fs.readFileSync(KEY_FILE_PATH, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE_PATH, generated.toString('hex'), { mode: 0o600 });
    cachedMasterKey = generated;
    return cachedMasterKey;
  } catch {
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

export function encryptSecretJson(payload: unknown): string {
  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecretJson<T>(ciphertext: string | null | undefined, fallback: T): T {
  if (!ciphertext || typeof ciphertext !== 'string') return fallback;
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return fallback;
  try {
    const key = getMasterEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const encrypted = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return fallback;
  }
}

export function maskSecretValue(value: string | undefined | null): string | null {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) return null;
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, clean.length - 4))}${clean.slice(-4)}`;
}

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.msi',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.scr',
  '.com',
  '.pif',
  '.bin',
  '.app',
  '.deb',
  '.rpm',
  '.dmg',
  '.iso',
  '.php',
  '.phtml',
  '.phar',
  '.cgi',
  '.pl',
  '.rb',
  '.py',
  '.pyc',
  '.jar',
  '.war',
  '.class',
  '.sh',
]);

const TEXT_SCAN_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.vue',
  '.svelte',
  '.astro',
  '.css',
  '.json',
  '.svg',
  '.txt',
  '.md',
]);

const MALWARE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i, reason: 'Embedded private cryptographic key detected' },
  { pattern: /\b(?:coinhive|cryptonight|webminerpool|minero\.cc)\b/i, reason: 'Browser cryptominer signature detected' },
  { pattern: /\bchild_process\b[\s\S]{0,60}\b(?:execSync|spawnSync|exec)\b/i, reason: 'Blocked OS shell execution call in frontend upload' },
  { pattern: /eval\s*\(\s*atob\s*\(/i, reason: 'Obfuscated eval(atob(...)) payload detected' },
  { pattern: /new\s+Function\s*\(\s*atob\s*\(/i, reason: 'Obfuscated dynamic Function(atob(...)) payload detected' },
];

export function sanitizeArchivePath(rawPath: string): { ok: true; path: string } | { ok: false; reason: string } {
  if (!rawPath || typeof rawPath !== 'string') {
    return { ok: false, reason: 'Empty file path' };
  }
  if (rawPath.includes('\0') || /[\x00-\x1f\x7f]/.test(rawPath)) {
    return { ok: false, reason: 'Illegal control or null characters in path' };
  }
  const normalizedSlashes = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
  if (!normalizedSlashes || normalizedSlashes.endsWith('/')) {
    return { ok: false, reason: 'Directory or empty path' };
  }
  if (/^[a-zA-Z]:/.test(normalizedSlashes)) {
    return { ok: false, reason: 'Drive-letter absolute paths are not allowed' };
  }

  const segments = normalizedSlashes.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { ok: false, reason: 'Empty path segments' };
  }

  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      return { ok: false, reason: 'Path traversal segment ("..") blocked' };
    }
    if (seg === '.git' || seg === 'node_modules') {
      return { ok: false, reason: `Restricted directory "${seg}" excluded from archive` };
    }
    if (seg === '.env' || (seg.startsWith('.env.') && seg !== '.env.example')) {
      return { ok: false, reason: `Sensitive secret file "${seg}" must not be uploaded; use Project Env Vars instead` };
    }
  }

  const joined = segments.join('/');
  if (joined.length > 360) {
    return { ok: false, reason: 'File path exceeds 360 characters' };
  }

  const fileName = segments[segments.length - 1];
  if (fileName === '.DS_Store' || fileName === 'Thumbs.db' || fileName.startsWith('._')) {
    return { ok: false, reason: 'OS metadata junk file skipped' };
  }

  const ext = path.extname(fileName).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `Executable or server script "${ext}" is blocked on static hosting` };
  }

  const ALLOWED_EXTENSIONS = new Set([
    '.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
    '.vue', '.svelte', '.astro', '.json', '.webmanifest', '.txt', '.md',
    '.xml', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif',
    '.ico', '.bmp', '.woff', '.woff2', '.ttf', '.otf', '.eot',
    '.mp4', '.webm', '.mp3', '.wav', '.ogg', '.pdf', '.map', '.wasm', '.csv',
  ]);
  const ALLOWED_EXTENSIONLESS = new Set([
    'license', 'readme', 'cname', '_redirects', '_headers', 'robots.txt',
    '.gitignore', '.prettierrc', '.eslintrc', '.nvmrc',
  ]);
  if (ext) {
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return { ok: false, reason: `Unsupported file extension "${ext}" blocked by static asset policy` };
    }
  } else if (!ALLOWED_EXTENSIONLESS.has(fileName.toLowerCase())) {
    return { ok: false, reason: `Extensionless file "${fileName}" is not permitted` };
  }

  return { ok: true, path: joined };
}

const DISALLOWED_MIME_PREFIXES = [
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
  'application/x-sharedlib',
  'application/x-sh',
  'application/x-csh',
  'application/x-httpd-php',
  'text/x-php',
  'text/x-python',
  'text/x-shellscript',
];

function hasDisguisedExecutableMagicBytes(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // PE/COFF (.exe/.dll) "MZ"
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  // ELF binary "\x7fELF"
  if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true;
  // Mach-O 32/64 or Java class 0xCAFEBABE
  const u32 = buf.readUInt32BE(0);
  if (u32 === 0xfeedface || u32 === 0xfeedfacf || u32 === 0xcafebabe || u32 === 0xcefaedfe || u32 === 0xcffaedfe) {
    return true;
  }
  return false;
}

export function inferMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
    case '.htm':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
    case '.mjs':
    case '.cjs':
      return 'application/javascript; charset=utf-8';
    case '.ts':
    case '.tsx':
    case '.jsx':
      return 'text/plain; charset=utf-8';
    case '.json':
    case '.webmanifest':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.ico':
      return 'image/x-icon';
    case '.woff':
      return 'font/woff';
    case '.woff2':
      return 'font/woff2';
    case '.ttf':
      return 'font/ttf';
    case '.otf':
      return 'font/otf';
    case '.txt':
    case '.md':
      return 'text/plain; charset=utf-8';
    case '.xml':
      return 'application/xml; charset=utf-8';
    case '.wasm':
      return 'application/wasm';
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    default:
      return 'application/octet-stream';
  }
}

export interface ValidatedArchiveFile {
  path: string;
  mimeType: string;
  size: number;
  sha256: string;
  buffer: Buffer;
}

export interface UnpackedArchiveOutput {
  files: ValidatedArchiveFile[];
  blockedFiles: Array<{ path: string; reason: string }>;
  warnings: string[];
  totalBytes: number;
  strippedWrapperDir: string | null;
}

export async function unpackAndScanUpload(params: {
  zipBase64?: string;
  files?: Array<{ path: string; contentBase64: string; mimeType?: string }>;
  maxUploadBytes: number;
  maxFiles?: number;
}): Promise<UnpackedArchiveOutput> {
  const maxFiles = params.maxFiles ?? 2500;
  const maxExpandedBytes = Math.min(Math.max(params.maxUploadBytes * 4, 25 * 1024 * 1024), 160 * 1024 * 1024);
  const blockedFiles: Array<{ path: string; reason: string }> = [];
  const warnings: string[] = [];
  const rawValidated: Array<{ path: string; buffer: Buffer; mimeType?: string }> = [];

  if (params.zipBase64 && typeof params.zipBase64 === 'string') {
    const cleanB64 = params.zipBase64.includes(',') ? params.zipBase64.split(',').pop() || '' : params.zipBase64;
    const zipBuffer = Buffer.from(cleanB64, 'base64');
    if (zipBuffer.length === 0) {
      throw new Error('Uploaded ZIP archive is empty.');
    }
    if (zipBuffer.length > params.maxUploadBytes) {
      throw new Error(
        `ZIP archive (${(zipBuffer.length / (1024 * 1024)).toFixed(1)} MB) exceeds max upload limit of ${(
          params.maxUploadBytes /
          (1024 * 1024)
        ).toFixed(0)} MB.`,
      );
    }

    const zip = await JSZip.loadAsync(zipBuffer, { checkCRC32: true });
    const entryNames = Object.keys(zip.files);
    if (entryNames.length > maxFiles * 2) {
      throw new Error(`Archive contains too many entries (${entryNames.length}). Limit is ${maxFiles} files.`);
    }

    let runningUncompressedBytes = 0;

    for (const name of entryNames) {
      const entry = zip.files[name];
      if (!entry || entry.dir) continue;
      if (name.startsWith('__MACOSX/')) continue;

      // Reject symlinks stored inside zip external attributes if present (Unix S_IFLNK = 0120000)
      const rawPerms =
        typeof entry.unixPermissions === 'number'
          ? entry.unixPermissions
          : typeof entry.unixPermissions === 'string'
            ? Number.parseInt(entry.unixPermissions, 8) || 0
            : 0;
      const unixMode = rawPerms & 0o170000;
      if (unixMode === 0o120000) {
        blockedFiles.push({ path: name, reason: 'Symbolic links are blocked for security' });
        continue;
      }

      const sanitized = sanitizeArchivePath(name);
      if (!sanitized.ok) {
        if (!sanitized.reason.includes('metadata junk')) {
          blockedFiles.push({ path: name, reason: sanitized.reason });
        }
        continue;
      }

      const fileBuffer = await entry.async('nodebuffer');
      runningUncompressedBytes += fileBuffer.length;
      if (runningUncompressedBytes > maxExpandedBytes) {
        throw new Error(
          `ZIP bomb protection triggered: extracted archive exceeds ${(maxExpandedBytes / (1024 * 1024)).toFixed(0)} MB safety limit.`,
        );
      }

      // Guard extreme compression ratio (e.g. >140:1 over 20MB)
      if (
        runningUncompressedBytes > 20 * 1024 * 1024 &&
        zipBuffer.length > 0 &&
        runningUncompressedBytes / zipBuffer.length > 140
      ) {
        throw new Error('ZIP bomb protection triggered: abnormal compression ratio detected.');
      }

      if (rawValidated.length >= maxFiles) {
        throw new Error(`Project exceeds maximum supported file count of ${maxFiles} files.`);
      }

      rawValidated.push({ path: sanitized.path, buffer: fileBuffer });
    }
  } else if (Array.isArray(params.files) && params.files.length > 0) {
    if (params.files.length > maxFiles) {
      throw new Error(`Project exceeds maximum supported file count of ${maxFiles} files.`);
    }
    let runningBytes = 0;
    for (const item of params.files) {
      const sanitized = sanitizeArchivePath(item.path);
      if (!sanitized.ok) {
        if (!sanitized.reason.includes('metadata junk')) {
          blockedFiles.push({ path: item.path, reason: sanitized.reason });
        }
        continue;
      }
      const cleanB64 = item.contentBase64.includes(',')
        ? item.contentBase64.split(',').pop() || ''
        : item.contentBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      runningBytes += buf.length;
      if (runningBytes > params.maxUploadBytes) {
        throw new Error(
          `Upload size exceeds limit of ${(params.maxUploadBytes / (1024 * 1024)).toFixed(0)} MB.`,
        );
      }
      rawValidated.push({ path: sanitized.path, buffer: buf, mimeType: item.mimeType });
    }
  } else {
    throw new Error('No ZIP archive or project files were provided.');
  }

  if (rawValidated.length === 0) {
    throw new Error(
      blockedFiles.length > 0
        ? `All uploaded files were rejected by security scan (${blockedFiles[0].reason}).`
        : 'No valid website files found in upload.',
    );
  }

  // Strip redundant single wrapper directory (common when zipping a folder from Finder/Explorer)
  let strippedWrapperDir: string | null = null;
  const topSegments = new Set(rawValidated.map((f) => f.path.split('/')[0]));
  const hasRootIndex = rawValidated.some((f) => f.path === 'index.html' || f.path === 'package.json');
  if (!hasRootIndex && topSegments.size === 1) {
    const onlyDir = Array.from(topSegments)[0];
    if (rawValidated.every((f) => f.path.startsWith(`${onlyDir}/`))) {
      strippedWrapperDir = onlyDir;
      warnings.push(`Normalized top-level wrapper folder "${onlyDir}/" to site root.`);
    }
  }

  const finalFiles: ValidatedArchiveFile[] = [];
  let totalBytes = 0;

  for (const item of rawValidated) {
    const normalizedPath = strippedWrapperDir
      ? item.path.slice(strippedWrapperDir.length + 1)
      : item.path;
    const ext = path.extname(normalizedPath).toLowerCase();

    if (hasDisguisedExecutableMagicBytes(item.buffer)) {
      blockedFiles.push({ path: normalizedPath, reason: 'Executable binary signature detected inside static asset' });
      continue;
    }

    if (item.mimeType) {
      const lowerMime = item.mimeType.split(';')[0].trim().toLowerCase();
      if (DISALLOWED_MIME_PREFIXES.some((prefix) => lowerMime.startsWith(prefix))) {
        blockedFiles.push({ path: normalizedPath, reason: `Disallowed MIME type "${lowerMime}"` });
        continue;
      }
    }

    if (TEXT_SCAN_EXTENSIONS.has(ext) && item.buffer.length <= 2 * 1024 * 1024) {
      const textSample = item.buffer.toString('utf8');
      const hit = MALWARE_PATTERNS.find((rule) => rule.pattern.test(textSample));
      if (hit) {
        blockedFiles.push({ path: normalizedPath, reason: hit.reason });
        continue;
      }
    }

    totalBytes += item.buffer.length;
    const sha256 = crypto.createHash('sha256').update(item.buffer).digest('hex');
    finalFiles.push({
      path: normalizedPath,
      mimeType: inferMimeType(normalizedPath),
      size: item.buffer.length,
      sha256,
      buffer: item.buffer,
    });
  }

  if (finalFiles.length === 0) {
    throw new Error(
      blockedFiles.length > 0
        ? `Security scan blocked archive: ${blockedFiles[0].path} (${blockedFiles[0].reason}).`
        : 'No publishable files remain after validation.',
    );
  }

  return {
    files: finalFiles,
    blockedFiles,
    warnings,
    totalBytes,
    strippedWrapperDir,
  };
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 48);
}

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'admin',
  'app',
  'auth',
  'blog',
  'cdn',
  'cloudflare',
  'dashboard',
  'db',
  'dev',
  'docs',
  'ftp',
  'help',
  'host',
  'hosting',
  'imap',
  'login',
  'mail',
  'mx',
  'ns1',
  'ns2',
  'onewall',
  'portal',
  'root',
  'shop',
  'smtp',
  'staging',
  'status',
  'support',
  'system',
  'test',
  'webmail',
]);

export function validateSubdomainSlug(rawSlug: string): { ok: true; slug: string } | { ok: false; error: string } {
  const slug = normalizeSlug(rawSlug);
  if (slug.length < 3) {
    return { ok: false, error: 'Subdomain slug must be at least 3 characters (letters, numbers, hyphens).' };
  }
  if (RESERVED_SUBDOMAINS.has(slug)) {
    return { ok: false, error: `"${slug}" is a reserved system subdomain.` };
  }
  return { ok: true, slug };
}

export function validateCustomDomain(rawDomain: string): { ok: true; domain: string } | { ok: false; error: string } {
  const cleaned = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  if (!cleaned || cleaned.length > 253) {
    return { ok: false, error: 'Invalid domain length.' };
  }
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(cleaned)) {
    return { ok: false, error: 'Enter a valid hostname such as example.com or app.example.com.' };
  }
  if (cleaned === 'onewall.online' || cleaned.endsWith('.onewall.online')) {
    return { ok: false, error: 'onewall.online subdomains are managed via your project subdomain setting.' };
  }
  return { ok: true, domain: cleaned };
}

export function createUserRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, number[]>();
  return (key: string): { allowed: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const prev = buckets.get(key) ?? [];
    const recent = prev.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      buckets.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  };
}
