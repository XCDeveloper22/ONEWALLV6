import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";

const OWNER_EMAIL = "xandercamarin@gmail.com";
const SUPABASE_HOSTING_BUCKET = "hosted-websites";
const MAX_BUCKET_FILE_SIZE_BYTES = 52428800; // 50 MB per object

const ALLOWED_STATIC_ORIGINS = new Set<string>([
  "https://onewall.online",
  "https://www.onewall.online",
  "https://supabase.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function resolveAllowedOrigin(origin: string | null): string | null {
  if (!origin) return "*";
  if (ALLOWED_STATIC_ORIGINS.has(origin)) return origin;
  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) ||
      (parsed.protocol === "https:" &&
        (parsed.hostname.endsWith(".onewall.online") ||
          parsed.hostname.endsWith(".pages.dev") ||
          parsed.hostname.endsWith(".vercel.app") ||
          parsed.hostname.endsWith(".run.app") ||
          parsed.hostname.endsWith(".supabase.co")))
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return origin;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = resolveAllowedOrigin(origin) || "https://onewall.online";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-requested-with",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function deriveAesKey(): Promise<CryptoKey> {
  const raw =
    Deno.env.get("HOSTING_ENCRYPTION_KEY")?.trim() ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ||
    "onewall-edge-fallback-key";
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(raw));
  return await crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptSecretJson(payload: unknown): Promise<string> {
  const key = await deriveAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = enc.encode(JSON.stringify(payload));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain),
  );
  const b64 = (arr: Uint8Array) => btoa(String.fromCharCode(...arr));
  return `edge-v1:${b64(iv)}:${b64(cipher)}`;
}

async function decryptSecretJson<T>(ciphertext: string | null | undefined, fallback: T): Promise<T> {
  if (!ciphertext || !ciphertext.startsWith("edge-v1:")) return fallback;
  const parts = ciphertext.split(":");
  if (parts.length !== 3) return fallback;
  try {
    const key = await deriveAesKey();
    const fromB64 = (s: string) =>
      Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const iv = fromB64(parts[1]);
    const cipher = fromB64(parts[2]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    return fallback;
  }
}

function maskSecret(val?: string | null): string | null {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s) return null;
  if (s.length <= 4) return "••••";
  return `${"•".repeat(Math.min(12, s.length - 4))}${s.slice(-4)}`;
}

const FRAMEWORK_DEFAULTS = {
  static: {
    label: "Static HTML / CSS / JS",
    defaultBuildCommand: "",
    defaultOutputDir: ".",
    description: "Pre-built static assets served directly with index.html.",
  },
  vite: {
    label: "Vite (React / TS / SPA)",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "dist",
    description: "Vite bundler outputting production static assets to dist/.",
  },
  "react-cra": {
    label: "React (Create React App)",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "build",
    description: "React scripts project outputting static build to build/.",
  },
  vue: {
    label: "Vue (Vite / Vue CLI)",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "dist",
    description: "Vue application outputting production bundle to dist/.",
  },
  svelte: {
    label: "Svelte / SvelteKit Static",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "build",
    description: "Svelte/SvelteKit project compiled with static adapter.",
  },
  astro: {
    label: "Astro Static Site",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "dist",
    description: "Astro project compiled to static HTML/CSS/JS in dist/.",
  },
  "nextjs-static": {
    label: "Next.js Static Export",
    defaultBuildCommand: "npm run build",
    defaultOutputDir: "out",
    description: 'Next.js configured with output: "export" producing out/.',
  },
} as const;

const BLOCKED_EXTS = new Set([
  ".exe", ".dll", ".so", ".dylib", ".msi", ".bat", ".cmd", ".ps1",
  ".vbs", ".scr", ".com", ".pif", ".bin", ".app", ".deb", ".rpm",
  ".dmg", ".iso", ".php", ".phtml", ".phar", ".cgi", ".pl", ".rb",
  ".py", ".pyc", ".jar", ".war", ".class", ".sh",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".html", ".htm", ".css", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".vue", ".svelte", ".astro", ".json", ".webmanifest", ".txt", ".md",
  ".xml", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif",
  ".ico", ".bmp", ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".mp4", ".webm", ".mp3", ".wav", ".ogg", ".pdf", ".map", ".wasm", ".csv",
]);

const ALLOWED_EXTENSIONLESS = new Set([
  "license", "readme", "cname", "_redirects", "_headers", "robots.txt",
  ".gitignore", ".prettierrc", ".eslintrc", ".nvmrc",
]);

const DISALLOWED_MIME_PREFIXES = [
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-executable",
  "application/x-sharedlib",
  "application/x-sh",
  "application/x-csh",
  "application/x-httpd-php",
  "text/x-php",
  "text/x-python",
  "text/x-shellscript",
];

const TEXT_SCAN_EXTENSIONS = new Set([
  ".html", ".htm", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".vue", ".svelte", ".astro", ".css", ".json", ".svg", ".txt", ".md",
]);

const MALWARE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i, reason: "Embedded private cryptographic key detected" },
  { pattern: /\b(?:coinhive|cryptonight|webminerpool|minero\.cc)\b/i, reason: "Browser cryptominer signature detected" },
  { pattern: /\bchild_process\b[\s\S]{0,60}\b(?:execSync|spawnSync|exec)\b/i, reason: "Blocked OS shell execution call in frontend upload" },
  { pattern: /eval\s*\(\s*atob\s*\(/i, reason: "Obfuscated eval(atob(...)) payload detected" },
  { pattern: /new\s+Function\s*\(\s*atob\s*\(/i, reason: "Obfuscated dynamic Function(atob(...)) payload detected" },
];

const RESERVED_SUBDOMAINS = new Set([
  "www", "api", "admin", "app", "auth", "blog", "cdn", "cloudflare",
  "dashboard", "db", "dev", "docs", "ftp", "help", "host", "hosting",
  "imap", "login", "mail", "mx", "ns1", "ns2", "onewall", "portal",
  "root", "shop", "smtp", "staging", "status", "support", "system",
  "test", "webmail",
]);

function hasDisguisedExecutableMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // PE/COFF (.exe/.dll) "MZ"
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  // ELF binary "\x7fELF"
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true;
  // Mach-O 32/64 or Java class 0xCAFEBABE
  const view = new DataView(bytes.buffer, bytes.byteOffset, 4);
  const u32 = view.getUint32(0, false);
  if (
    u32 === 0xfeedface ||
    u32 === 0xfeedfacf ||
    u32 === 0xcafebabe ||
    u32 === 0xcefaedfe ||
    u32 === 0xcffaedfe
  ) {
    return true;
  }
  return false;
}

function getFileExt(filePath: string): string {
  const base = filePath.split("/").pop() || "";
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot).toLowerCase() : "";
}

function inferMimeType(filePath: string): string {
  const ext = getFileExt(filePath);
  switch (ext) {
    case ".html":
    case ".htm":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
    case ".mjs":
    case ".cjs":
      return "application/javascript; charset=utf-8";
    case ".ts":
    case ".tsx":
    case ".jsx":
      return "text/plain; charset=utf-8";
    case ".json":
    case ".webmanifest":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".avif":
      return "image/avif";
    case ".ico":
      return "image/x-icon";
    case ".bmp":
      return "image/bmp";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    case ".otf":
      return "font/otf";
    case ".eot":
      return "application/vnd.ms-fontobject";
    case ".txt":
    case ".md":
    case ".csv":
      return "text/plain; charset=utf-8";
    case ".xml":
      return "application/xml; charset=utf-8";
    case ".wasm":
      return "application/wasm";
    case ".mp4":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".ogg":
      return "audio/ogg";
    case ".pdf":
      return "application/pdf";
    case ".map":
      return "application/json; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

function sanitizePath(raw: string): { ok: true; path: string } | { ok: false; reason: string } {
  if (!raw || typeof raw !== "string") return { ok: false, reason: "Empty file path" };
  if (raw.includes("\0") || /[\x00-\x1f\x7f]/.test(raw)) {
    return { ok: false, reason: "Illegal control or null characters in path" };
  }
  const norm = raw.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
  if (!norm || norm.endsWith("/")) return { ok: false, reason: "Empty or directory entry" };
  if (/^[a-zA-Z]:/.test(norm)) return { ok: false, reason: "Drive path blocked" };
  const segs = norm.split("/").filter(Boolean);
  if (segs.length === 0) return { ok: false, reason: "Empty path segments" };

  for (const seg of segs) {
    if (seg === "." || seg === "..") return { ok: false, reason: 'Path traversal ".." blocked' };
    if (seg === ".git" || seg === "node_modules") return { ok: false, reason: `Restricted folder "${seg}"` };
    if (seg === ".env" || (seg.startsWith(".env.") && seg !== ".env.example")) {
      return { ok: false, reason: `Sensitive file "${seg}" blocked` };
    }
  }
  const joined = segs.join("/");
  if (joined.length > 360) return { ok: false, reason: "File path exceeds 360 characters" };

  const fileName = segs[segs.length - 1];
  if (fileName === ".DS_Store" || fileName === "Thumbs.db" || fileName.startsWith("._")) {
    return { ok: false, reason: "metadata junk" };
  }

  const ext = getFileExt(fileName);
  if (BLOCKED_EXTS.has(ext)) {
    return { ok: false, reason: `Executable "${ext}" blocked on static hosting` };
  }
  if (ext) {
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return { ok: false, reason: `Unsupported file extension "${ext}" blocked by static asset policy` };
    }
  } else if (!ALLOWED_EXTENSIONLESS.has(fileName.toLowerCase())) {
    return { ok: false, reason: `Extensionless file "${fileName}" is not permitted` };
  }

  return { ok: true, path: joined };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

interface ParsedFile {
  path: string;
  mimeType: string;
  size: number;
  sha256: string;
  bytes: Uint8Array;
}

async function unpackUpload(params: {
  zipBase64?: string;
  files?: Array<{ path: string; contentBase64: string; mimeType?: string }>;
  maxUploadBytes: number;
  maxFiles?: number;
}) {
  const maxFiles = params.maxFiles ?? 2500;
  const maxExpandedBytes = Math.min(Math.max(params.maxUploadBytes * 4, 25 * 1024 * 1024), 160 * 1024 * 1024);
  const blockedFiles: Array<{ path: string; reason: string }> = [];
  const warnings: string[] = [];
  const raw: Array<{ path: string; bytes: Uint8Array; mimeType?: string }> = [];

  const decodeB64 = (b64: string) => {
    const clean = b64.includes(",") ? b64.split(",").pop() || "" : b64;
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };

  if (params.zipBase64) {
    const zipBytes = decodeB64(params.zipBase64);
    if (zipBytes.length === 0) {
      throw new Error("Uploaded ZIP archive is empty.");
    }
    if (zipBytes.length > params.maxUploadBytes) {
      throw new Error(`ZIP archive exceeds limit (${Math.round(params.maxUploadBytes / (1024 * 1024))} MB).`);
    }
    const zip = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
    const entryNames = Object.keys(zip.files);
    if (entryNames.length > maxFiles * 2) {
      throw new Error(`Archive contains too many entries (${entryNames.length}). Limit is ${maxFiles} files.`);
    }

    let expanded = 0;
    for (const name of entryNames) {
      const entry = zip.files[name];
      if (!entry || entry.dir || name.startsWith("__MACOSX/")) continue;

      const rawPerms =
        typeof entry.unixPermissions === "number"
          ? entry.unixPermissions
          : typeof entry.unixPermissions === "string"
            ? Number.parseInt(entry.unixPermissions, 8) || 0
            : 0;
      if ((rawPerms & 0o170000) === 0o120000) {
        blockedFiles.push({ path: name, reason: "Symbolic links are blocked for security" });
        continue;
      }

      const check = sanitizePath(name);
      if (!check.ok) {
        if (check.reason !== "metadata junk") blockedFiles.push({ path: name, reason: check.reason });
        continue;
      }
      const bytes = await entry.async("uint8array");
      expanded += bytes.length;
      if (expanded > maxExpandedBytes) {
        throw new Error("ZIP bomb safety limit exceeded.");
      }
      if (expanded > 20 * 1024 * 1024 && zipBytes.length > 0 && expanded / zipBytes.length > 140) {
        throw new Error("ZIP bomb protection triggered: abnormal compression ratio detected.");
      }
      if (raw.length >= maxFiles) {
        throw new Error(`Project exceeds maximum supported file count of ${maxFiles} files.`);
      }
      raw.push({ path: check.path, bytes });
    }
  } else if (Array.isArray(params.files) && params.files.length > 0) {
    if (params.files.length > maxFiles) {
      throw new Error(`Project exceeds maximum supported file count of ${maxFiles} files.`);
    }
    let running = 0;
    for (const f of params.files) {
      const check = sanitizePath(f.path);
      if (!check.ok) {
        if (check.reason !== "metadata junk") blockedFiles.push({ path: f.path, reason: check.reason });
        continue;
      }
      const bytes = decodeB64(f.contentBase64);
      running += bytes.length;
      if (running > params.maxUploadBytes) {
        throw new Error("Upload exceeds configured size limit.");
      }
      raw.push({ path: check.path, bytes, mimeType: f.mimeType });
    }
  } else {
    throw new Error("No files or ZIP archive supplied.");
  }

  if (raw.length === 0) {
    throw new Error(
      blockedFiles.length > 0
        ? `All uploaded files were rejected by security scan (${blockedFiles[0].reason}).`
        : "No valid website files found in upload.",
    );
  }

  let wrapper: string | null = null;
  const tops = new Set(raw.map((r) => r.path.split("/")[0]));
  const hasRoot = raw.some((r) => r.path === "index.html" || r.path === "package.json");
  if (!hasRoot && tops.size === 1) {
    const only = Array.from(tops)[0];
    if (raw.every((r) => r.path.startsWith(`${only}/`))) {
      wrapper = only;
      warnings.push(`Normalized wrapper directory "${only}/" to site root.`);
    }
  }

  const parsed: ParsedFile[] = [];
  let totalBytes = 0;
  for (const r of raw) {
    const cleanPath = wrapper ? r.path.slice(wrapper.length + 1) : r.path;
    const ext = getFileExt(cleanPath);

    if (hasDisguisedExecutableMagicBytes(r.bytes)) {
      blockedFiles.push({ path: cleanPath, reason: "Executable binary signature detected inside static asset" });
      continue;
    }

    if (r.mimeType) {
      const lowerMime = r.mimeType.split(";")[0].trim().toLowerCase();
      if (DISALLOWED_MIME_PREFIXES.some((prefix) => lowerMime.startsWith(prefix))) {
        blockedFiles.push({ path: cleanPath, reason: `Disallowed MIME type "${lowerMime}"` });
        continue;
      }
    }

    if (TEXT_SCAN_EXTENSIONS.has(ext) && r.bytes.length <= 2 * 1024 * 1024) {
      const textSample = dec.decode(r.bytes);
      const hit = MALWARE_PATTERNS.find((rule) => rule.pattern.test(textSample));
      if (hit) {
        blockedFiles.push({ path: cleanPath, reason: hit.reason });
        continue;
      }
    }

    totalBytes += r.bytes.length;
    parsed.push({
      path: cleanPath,
      mimeType: inferMimeType(cleanPath),
      size: r.bytes.length,
      sha256: await sha256Hex(r.bytes),
      bytes: r.bytes,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      blockedFiles.length > 0
        ? `Security scan blocked archive: ${blockedFiles[0].path} (${blockedFiles[0].reason}).`
        : "No publishable files remain after validation.",
    );
  }

  return { files: parsed, blockedFiles, warnings, totalBytes };
}

function detectFramework(files: ParsedFile[]) {
  const paths = new Set(files.map((f) => f.path));
  const pkg = files.find((f) => f.path === "package.json");
  if (!pkg) {
    if (paths.has("dist/index.html")) {
      return {
        framework: "static",
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: "high",
        buildCommand: "",
        outputDirectory: "dist",
        reason: "Detected pre-built static bundle inside dist/index.html.",
      };
    }
    if (paths.has("build/index.html")) {
      return {
        framework: "static",
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: "high",
        buildCommand: "",
        outputDirectory: "build",
        reason: "Detected pre-built static bundle inside build/index.html.",
      };
    }
    return {
      framework: "static",
      label: FRAMEWORK_DEFAULTS.static.label,
      confidence: paths.has("index.html") ? "high" : "fallback",
      buildCommand: "",
      outputDirectory: ".",
      reason: "Static HTML/CSS/JS site root.",
    };
  }
  try {
    const parsed = JSON.parse(dec.decode(pkg.bytes)) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) };
    if (deps.astro) return { framework: "astro", label: FRAMEWORK_DEFAULTS.astro.label, confidence: "high", buildCommand: "npm run build", outputDirectory: "dist", reason: "Detected Astro project." };
    if (deps.next) return { framework: "nextjs-static", label: FRAMEWORK_DEFAULTS["nextjs-static"].label, confidence: "high", buildCommand: "npm run build", outputDirectory: "out", reason: "Detected Next.js project." };
    if (deps.svelte || deps["@sveltejs/kit"]) return { framework: "svelte", label: FRAMEWORK_DEFAULTS.svelte.label, confidence: "high", buildCommand: "npm run build", outputDirectory: deps["@sveltejs/kit"] ? "build" : "dist", reason: "Detected Svelte project." };
    if (deps.vue) return { framework: "vue", label: FRAMEWORK_DEFAULTS.vue.label, confidence: "high", buildCommand: "npm run build", outputDirectory: "dist", reason: "Detected Vue project." };
    if (deps["react-scripts"]) return { framework: "react-cra", label: FRAMEWORK_DEFAULTS["react-cra"].label, confidence: "high", buildCommand: "npm run build", outputDirectory: "build", reason: "Detected Create React App." };
    if (deps.vite) return { framework: "vite", label: FRAMEWORK_DEFAULTS.vite.label, confidence: "high", buildCommand: "npm run build", outputDirectory: "dist", reason: "Detected Vite project." };
  } catch {
    // ignore parse error
  }
  return { framework: "static", label: FRAMEWORK_DEFAULTS.static.label, confidence: "medium", buildCommand: "", outputDirectory: ".", reason: "Static workspace." };
}

type CredsBundle = {
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  cloudflareZoneId?: string;
  netlifyAccessToken?: string;
  vercelToken?: string;
  vercelTeamId?: string;
};

function getMissingCredFields(provider: string, creds: CredsBundle): string[] {
  if (provider === "supabase-hosting") return [];
  if (provider === "netlify") return creds.netlifyAccessToken ? [] : ["Netlify Personal Access Token"];
  if (provider === "vercel") return creds.vercelToken ? [] : ["Vercel API Token"];
  const miss: string[] = [];
  if (!creds.cloudflareAccountId) miss.push("Cloudflare Account ID");
  if (!creds.cloudflareApiToken) miss.push("Cloudflare API Token (Pages Edit)");
  return miss;
}

// ============================================================================
// Supabase Storage Static Hosting Helpers
// ============================================================================

async function ensureHostedWebsitesBucket(adminClient: SupabaseClient): Promise<void> {
  const { data: existing, error: getErr } = await adminClient.storage.getBucket(SUPABASE_HOSTING_BUCKET);
  if (existing) {
    if (!existing.public) {
      await adminClient.storage.updateBucket(SUPABASE_HOSTING_BUCKET, {
        public: true,
        fileSizeLimit: MAX_BUCKET_FILE_SIZE_BYTES,
      });
    }
    return;
  }
  if (getErr) {
    const { error: createErr } = await adminClient.storage.createBucket(SUPABASE_HOSTING_BUCKET, {
      public: true,
      fileSizeLimit: MAX_BUCKET_FILE_SIZE_BYTES,
    });
    if (createErr && !createErr.message?.toLowerCase().includes("already exists")) {
      throw new Error(`Could not initialize storage bucket "${SUPABASE_HOSTING_BUCKET}": ${createErr.message}`);
    }
  }
}

async function listStorageObjectsEdge(adminClient: SupabaseClient, prefix: string): Promise<string[]> {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  const collected: string[] = [];
  const walk = async (folder: string) => {
    const { data, error } = await adminClient.storage
      .from(SUPABASE_HOSTING_BUCKET)
      .list(folder, { limit: 1000, offset: 0 });
    if (error || !data) return;
    for (const item of data) {
      if (!item?.name) continue;
      const fullPath = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null || item.id === undefined) {
        await walk(fullPath);
      } else {
        collected.push(fullPath);
      }
    }
  };
  await walk(cleanPrefix);
  return collected;
}

async function removeStoragePrefixEdge(adminClient: SupabaseClient, prefix: string): Promise<number> {
  const paths = await listStorageObjectsEdge(adminClient, prefix);
  if (paths.length === 0) return 0;
  for (let i = 0; i < paths.length; i += 100) {
    await adminClient.storage.from(SUPABASE_HOSTING_BUCKET).remove(paths.slice(i, i + 100));
  }
  return paths.length;
}

async function copyStoragePrefixEdge(
  adminClient: SupabaseClient,
  fromPrefix: string,
  toPrefix: string,
): Promise<Array<{ relPath: string; destPath: string }>> {
  const cleanFrom = fromPrefix.replace(/^\/+|\/+$/g, "");
  const cleanTo = toPrefix.replace(/^\/+|\/+$/g, "");
  const objects = await listStorageObjectsEdge(adminClient, cleanFrom);
  const copied: Array<{ relPath: string; destPath: string }> = [];

  for (const srcPath of objects) {
    const relPath = srcPath.startsWith(`${cleanFrom}/`)
      ? srcPath.slice(cleanFrom.length + 1)
      : srcPath;
    const destPath = `${cleanTo}/${relPath}`;
    const { error: copyErr } = await adminClient.storage
      .from(SUPABASE_HOSTING_BUCKET)
      .copy(srcPath, destPath);
    if (copyErr) {
      // Fallback: download & re-upload with explicit Content-Type
      const { data: blob, error: dlErr } = await adminClient.storage
        .from(SUPABASE_HOSTING_BUCKET)
        .download(srcPath);
      if (dlErr || !blob) {
        throw new Error(`Could not restore snapshot asset "${relPath}": ${dlErr?.message || copyErr.message}`);
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const { error: upErr } = await adminClient.storage
        .from(SUPABASE_HOSTING_BUCKET)
        .upload(destPath, bytes, {
          contentType: inferMimeType(relPath),
          upsert: true,
          cacheControl: "60",
        });
      if (upErr) {
        throw new Error(`Could not publish snapshot asset "${relPath}": ${upErr.message}`);
      }
    }
    copied.push({ relPath, destPath });
  }
  return copied;
}

function buildSupabasePublicUrl(supabaseUrl: string, objectPath: string): string {
  const cleanBase = supabaseUrl.replace(/\/+$/, "");
  const encoded = objectPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${cleanBase}/storage/v1/object/public/${SUPABASE_HOSTING_BUCKET}/${encoded}`;
}

async function verifyPublicUrlAccessible(url: string): Promise<void> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const checkRes = await fetch(url, { method: "GET" });
      lastStatus = checkRes.status;
      if (checkRes.ok) return;
    } catch {
      lastStatus = 0;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(
    `Public website verification failed (HTTP ${lastStatus || "unreachable"}). Ensure the "${SUPABASE_HOSTING_BUCKET}" bucket is public.`,
  );
}

function pickEntryHtmlRelativePath(paths: string[]): string | null {
  return (
    paths.find((p) => p.toLowerCase() === "index.html") ||
    paths.find((p) => !p.includes("/") && p.toLowerCase().endsWith(".html")) ||
    paths.find((p) => p.toLowerCase().endsWith(".html")) ||
    null
  );
}

async function publishToSupabaseStorageEdge(params: {
  adminClient: SupabaseClient;
  supabaseUrl: string;
  userId: string;
  slug: string;
  environment: string;
  deploymentId: string;
  files: ParsedFile[];
}) {
  await ensureHostedWebsitesBucket(params.adminClient);

  const entryPath = pickEntryHtmlRelativePath(params.files.map((f) => f.path));
  if (!entryPath) {
    throw new Error("Static website must contain at least one HTML entry file (e.g. index.html).");
  }

  const ownerFolder = params.userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const envPrefix =
    params.environment === "preview"
      ? `${ownerFolder}/${params.slug}/previews/${params.deploymentId}`
      : `${ownerFolder}/${params.slug}/production`;
  const snapshotPrefix = `${ownerFolder}/${params.slug}/snapshots/${params.deploymentId}`;

  if (params.environment === "production") {
    await removeStoragePrefixEdge(params.adminClient, envPrefix).catch(() => {});
  }

  for (const file of params.files) {
    const cleanRel = file.path.replace(/^\/+/, "");
    const objectPath = `${envPrefix}/${cleanRel}`;
    const snapPath = `${snapshotPrefix}/${cleanRel}`;
    const contentType = file.mimeType.split(";")[0] || inferMimeType(cleanRel);

    const { error: upErr } = await params.adminClient.storage
      .from(SUPABASE_HOSTING_BUCKET)
      .upload(objectPath, file.bytes, {
        contentType,
        upsert: true,
        cacheControl: "60",
      });

    if (upErr) {
      throw new Error(`Supabase Storage upload failed for "${cleanRel}": ${upErr.message}`);
    }

    // Store immutable deployment snapshot for future Publish / Redeploy / Rollback
    await params.adminClient.storage
      .from(SUPABASE_HOSTING_BUCKET)
      .upload(snapPath, file.bytes, {
        contentType,
        upsert: true,
        cacheControl: "3600",
      });
  }

  const publicUrl = buildSupabasePublicUrl(params.supabaseUrl, `${envPrefix}/${entryPath}`);
  await verifyPublicUrlAccessible(publicUrl);

  return {
    providerDeploymentId: envPrefix,
    productionUrl: params.environment === "production" ? publicUrl : null,
    previewUrl: publicUrl,
    dnsTarget: new URL(params.supabaseUrl).hostname,
  };
}

async function publishToProviderEdge(params: {
  provider: string;
  adminClient: SupabaseClient;
  supabaseUrl: string;
  userId: string;
  deploymentId: string;
  slug: string;
  subdomain: string;
  environment: string;
  files: ParsedFile[];
  creds: CredsBundle;
}) {
  if (params.provider === "supabase-hosting") {
    return await publishToSupabaseStorageEdge({
      adminClient: params.adminClient,
      supabaseUrl: params.supabaseUrl,
      userId: params.userId,
      slug: params.slug,
      environment: params.environment,
      deploymentId: params.deploymentId,
      files: params.files,
    });
  }

  if (params.provider === "netlify") {
    const token = params.creds.netlifyAccessToken!;
    const siteName = `onewall-${params.slug}`.slice(0, 58);
    let siteId = "";
    let siteUrl = `https://${siteName}.netlify.app`;
    const check = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(`${siteName}.netlify.app`)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (check.ok) {
      const sj = await check.json();
      siteId = sj.id;
      siteUrl = sj.ssl_url || sj.url || siteUrl;
    } else {
      const cr = await fetch("https://api.netlify.com/api/v1/sites", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: siteName }),
      });
      if (!cr.ok) throw new Error(`Netlify site creation failed (${cr.status})`);
      const sj = await cr.json();
      siteId = sj.id;
      siteUrl = sj.ssl_url || sj.url || siteUrl;
    }
    const digests: Record<string, string> = {};
    const map = new Map<string, ParsedFile>();
    for (const f of params.files) {
      const h = await sha1Hex(f.bytes);
      const p = f.path.startsWith("/") ? f.path : `/${f.path}`;
      digests[p] = h;
      map.set(h, f);
    }
    const depRes = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ files: digests, draft: params.environment === "preview" }),
    });
    if (!depRes.ok) throw new Error(`Netlify deploy failed (${depRes.status})`);
    const dj = await depRes.json();
    for (const reqHash of dj.required || []) {
      const file = map.get(reqHash);
      if (!file) continue;
      const p = file.path.startsWith("/") ? file.path : `/${file.path}`;
      await fetch(`https://api.netlify.com/api/v1/deploys/${encodeURIComponent(dj.id)}/files${p}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
        body: file.bytes,
      });
    }
    return {
      providerDeploymentId: dj.id as string,
      productionUrl: params.environment === "production" ? siteUrl : null,
      previewUrl: (dj.deploy_ssl_url || siteUrl) as string,
      dnsTarget: `${siteName}.netlify.app`,
    };
  }

  if (params.provider === "vercel") {
    const token = params.creds.vercelToken!;
    const tq = params.creds.vercelTeamId ? `?teamId=${encodeURIComponent(params.creds.vercelTeamId)}` : "";
    const fileEntries: Array<{ file: string; sha: string; size: number }> = [];
    for (const f of params.files) {
      const sha = await sha1Hex(f.bytes);
      await fetch(`https://api.vercel.com/v2/files${tq}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream", "x-vercel-digest": sha },
        body: f.bytes,
      });
      fileEntries.push({ file: f.path, sha, size: f.size });
    }
    const res = await fetch(`https://api.vercel.com/v13/deployments${tq}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `onewall-${params.slug}`.slice(0, 58),
        files: fileEntries,
        projectSettings: { framework: null },
        ...(params.environment === "production" ? { target: "production" } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Vercel deploy failed (${res.status})`);
    const dj = await res.json();
    const url = `https://${String(dj.url || `onewall-${params.slug}.vercel.app`).replace(/^https?:\/\//, "")}`;
    return {
      providerDeploymentId: dj.id as string,
      productionUrl: params.environment === "production" ? url : null,
      previewUrl: url,
      dnsTarget: "cname.vercel-dns.com",
    };
  }

  // Cloudflare Pages (Optional)
  const accountId = params.creds.cloudflareAccountId!;
  const apiToken = params.creds.cloudflareApiToken!;
  const cfProjectName = `onewall-${params.slug}`.slice(0, 58);

  const checkRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}`,
    { headers: { Authorization: `Bearer ${apiToken}` } },
  );
  if (checkRes.status === 404) {
    const cr = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: cfProjectName, production_branch: "main" }),
      },
    );
    if (!cr.ok) throw new Error(`Cloudflare Pages project creation failed (${cr.status})`);
  }

  const tokRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/upload-token`,
    { headers: { Authorization: `Bearer ${apiToken}` } },
  );
  if (!tokRes.ok) throw new Error(`Cloudflare Pages upload token error (${tokRes.status})`);
  const uploadJwt = (await tokRes.json())?.result?.jwt as string;

  const manifest: Record<string, string> = {};
  const uploadItems: Array<{ key: string; value: string; metadata: { contentType: string }; base64: true }> = [];
  for (const f of params.files) {
    const key = (await sha256Hex(enc.encode(`${f.path}:${f.sha256}`))).slice(0, 32);
    const p = f.path.startsWith("/") ? f.path : `/${f.path}`;
    manifest[p] = key;
    let bin = "";
    const ch = 0x8000;
    for (let i = 0; i < f.bytes.length; i += ch) {
      bin += String.fromCharCode(...f.bytes.subarray(i, i + ch));
    }
    uploadItems.push({
      key,
      value: btoa(bin),
      metadata: { contentType: f.mimeType.split(";")[0] || "application/octet-stream" },
      base64: true,
    });
  }

  for (let i = 0; i < uploadItems.length; i += 25) {
    const up = await fetch("https://api.cloudflare.com/client/v4/pages/assets/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${uploadJwt}`, "Content-Type": "application/json" },
      body: JSON.stringify(uploadItems.slice(i, i + 25)),
    });
    if (!up.ok) throw new Error(`Cloudflare asset upload failed (${up.status})`);
  }

  await fetch("https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes", {
    method: "POST",
    headers: { Authorization: `Bearer ${uploadJwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ hashes: uploadItems.map((i) => i.key) }),
  });

  const form = new FormData();
  form.append("manifest", JSON.stringify(manifest));
  form.append("branch", params.environment === "preview" ? `preview-${Date.now().toString(36)}` : "main");

  const depRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/deployments`,
    { method: "POST", headers: { Authorization: `Bearer ${apiToken}` }, body: form },
  );
  if (!depRes.ok) throw new Error(`Cloudflare deployment failed (${depRes.status})`);
  const dj = await depRes.json();
  const pagesHost = `${cfProjectName}.pages.dev`;

  return {
    providerDeploymentId: dj?.result?.id as string,
    productionUrl: params.environment === "production" ? `https://${pagesHost}` : null,
    previewUrl: (dj?.result?.url || `https://${pagesHost}`) as string,
    dnsTarget: pagesHost,
  };
}

async function appendLogs(
  adminClient: SupabaseClient,
  rows: Array<{
    deployment_id: string;
    project_id: string;
    user_id: string;
    step_number: number;
    step_name: string;
    level: "info" | "warn" | "error" | "success";
    message: string;
  }>,
) {
  if (rows.length === 0) return [];
  const { data } = await adminClient
    .from("hosted_deployment_logs")
    .insert(rows)
    .select("*")
    .order("step_number", { ascending: true });
  return data || [];
}

async function sanitizeProjectForClient(row: Record<string, unknown>) {
  let masked: Array<{ key: string; maskedValue: string; updatedAt: string }> = [];
  if (typeof row.env_vars_encrypted === "string" && row.env_vars_encrypted) {
    const vars = await decryptSecretJson<Array<{ key: string; value: string }>>(
      row.env_vars_encrypted,
      [],
    );
    masked = vars.map((v) => ({
      key: v.key,
      maskedValue: maskSecret(v.value) || "••••",
      updatedAt: String(row.updated_at || new Date().toISOString()),
    }));
  }
  return {
    ...row,
    is_published: typeof row.is_published === "boolean" ? row.is_published : Boolean(row.production_url),
    env_vars_encrypted: undefined,
    env_vars_masked: masked,
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: "Supabase service environment missing." }, 500, corsHeaders);
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const url = new URL(req.url);
  const fullPath = url.pathname;
  const fnPrefix = "/functions/v1/hosting-api";
  const idx = fullPath.indexOf(fnPrefix);
  const subPath = (idx >= 0 ? fullPath.slice(idx + fnPrefix.length) : fullPath).replace(/\/+$/, "") || "/";

  const { data: settingsRow, error: settingsErr } = await adminClient
    .from("hosting_settings")
    .select("*")
    .eq("id", "global")
    .maybeSingle();

  if (settingsErr && settingsErr.message?.includes("does not exist")) {
    return jsonResponse(
      {
        code: "HOSTING_SCHEMA_MISSING",
        error: "Hosting database tables are not created yet. Run the SQL in Admin Control -> Audit & SQL.",
      },
      503,
      corsHeaders,
    );
  }

  const rawSettings = settingsRow || {
    active_provider: "supabase-hosting",
    base_domain: "onewall.online",
    max_upload_size_mb: 35,
    default_storage_quota_mb: 250,
    max_projects_per_user: 10,
    max_deployments_per_day: 25,
    auto_approve_websites: true,
    allow_custom_domains: true,
    build_timeout_seconds: 90,
    provider_credentials_encrypted: null,
    has_provider_credentials: true,
    has_cloudflare_dns: false,
    updated_at: new Date().toISOString(),
  };

  // Auto-migrate legacy unconfigured Cloudflare Pages default to Supabase Storage Hosting
  let activeProvider = rawSettings.active_provider || "supabase-hosting";
  if (activeProvider === "cloudflare-pages" && !rawSettings.has_provider_credentials) {
    activeProvider = "supabase-hosting";
    if (settingsRow) {
      await adminClient
        .from("hosting_settings")
        .update({ active_provider: "supabase-hosting", has_provider_credentials: true })
        .eq("id", "global");
    }
  }

  const settings = {
    ...rawSettings,
    active_provider: activeProvider,
  };

  const creds = await decryptSecretJson<CredsBundle>(settings.provider_credentials_encrypted, {});
  const missingFields = getMissingCredFields(settings.active_provider, creds);

  const buildPublicConfig = () => ({
    baseDomain: settings.base_domain,
    activeProvider: settings.active_provider,
    providerConfigured: missingFields.length === 0,
    cloudflareDnsConfigured: Boolean(creds.cloudflareZoneId && creds.cloudflareApiToken),
    maxUploadSizeMb: settings.max_upload_size_mb,
    defaultStorageQuotaMb: settings.default_storage_quota_mb,
    maxProjectsPerUser: settings.max_projects_per_user,
    maxDeploymentsPerDay: settings.max_deployments_per_day,
    autoApproveWebsites: settings.auto_approve_websites,
    allowCustomDomains: settings.allow_custom_domains,
    buildTimeoutSeconds: settings.build_timeout_seconds,
    missingCredentialFields: missingFields,
    supportedFrameworks: Object.entries(FRAMEWORK_DEFAULTS).map(([id, def]) => ({ id, ...def })),
    runtimeAdapters: [
      {
        id: "static-edge",
        label:
          settings.active_provider === "supabase-hosting"
            ? "Static Sites (Supabase Storage CDN)"
            : `Static & Jamstack Edge (${settings.active_provider})`,
        status: "active",
        notes: "HTML, CSS, JS, images, fonts, and pre-built SPA bundles served over HTTPS.",
      },
      {
        id: "isolated-container",
        label: "Isolated Backend Containers (Node.js / PHP / Python)",
        status: "architecture-ready",
        notes: "Dedicated container runner adapter for dynamic server-side apps.",
      },
    ],
  });

  if (subPath === "/config" && req.method === "GET") {
    return jsonResponse(buildPublicConfig(), 200, corsHeaders);
  }

  // Public App Gateway for hosted static sites: GET /functions/v1/hosting-api/site/:slug/*
  if (req.method === "GET" && (subPath === "/site" || subPath.startsWith("/site/"))) {
    const rest = subPath.slice("/site/".length);
    const parts = rest.split("/").filter(Boolean);
    const rawSlug = (parts[0] || "").toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/.test(rawSlug)) {
      return new Response("Invalid site slug.", { status: 404, headers: corsHeaders });
    }

    let isPreview = false;
    let previewDepId = "";
    let relSegments = parts.slice(1);
    if (relSegments[0] === "__preview" && relSegments[1]) {
      isPreview = true;
      previewDepId = relSegments[1];
      relSegments = relSegments.slice(2);
    }

    for (const seg of relSegments) {
      if (seg === "." || seg === ".." || seg.includes("\\") || seg.includes("\0")) {
        return new Response("Invalid path.", { status: 400, headers: corsHeaders });
      }
    }

    const { data: siteRow } = await adminClient
      .from("hosted_projects")
      .select("id, user_id, slug, name, status, is_published, production_url, active_deployment_id, moderation_reason")
      .eq("slug", rawSlug)
      .maybeSingle();

    if (!siteRow) {
      return new Response("Website not found.", { status: 404, headers: corsHeaders });
    }
    if (siteRow.status === "suspended") {
      return new Response(
        `Website suspended${siteRow.moderation_reason ? `: ${siteRow.moderation_reason}` : "."}`,
        { status: 403, headers: corsHeaders },
      );
    }
    const published =
      typeof siteRow.is_published === "boolean"
        ? siteRow.is_published
        : Boolean(siteRow.production_url);
    if (!isPreview && !published) {
      return new Response("Website unpublished.", { status: 404, headers: corsHeaders });
    }

    const ownerFolder = String(siteRow.user_id || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const targetDepId = isPreview ? previewDepId : String(siteRow.active_deployment_id || "");
    const prefixes = isPreview
      ? [
          `${ownerFolder}/${rawSlug}/snapshots/${previewDepId}`,
          `${ownerFolder}/${rawSlug}/previews/${previewDepId}`,
        ]
      : [
          `${ownerFolder}/${rawSlug}/production`,
          ...(targetDepId ? [`${ownerFolder}/${rawSlug}/snapshots/${targetDepId}`] : []),
        ];

    const relPath = relSegments.join("/");
    const lastSeg = relSegments[relSegments.length - 1] || "";
    const hasExt = lastSeg.includes(".") && !lastSeg.startsWith(".");
    const candidates = !relPath
      ? ["index.html", "index.htm"]
      : hasExt
        ? [relPath]
        : [relPath, `${relPath}/index.html`, `${relPath}.html`, "index.html"];

    for (const prefix of prefixes) {
      for (const candidate of candidates) {
        const objectPath = `${prefix}/${candidate}`;
        const { data: blob, error: dlErr } = await adminClient.storage
          .from(SUPABASE_HOSTING_BUCKET)
          .download(objectPath);
        if (!dlErr && blob) {
          const contentType = inferMimeType(candidate);
          return new Response(blob, {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": contentType,
              "Cache-Control": "public, max-age=60",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
      }
    }

    return new Response("File not found.", { status: 404, headers: corsHeaders });
  }

  // Authenticate caller
  const authHeader = req.headers.get("authorization") || "";
  const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!jwt) {
    return jsonResponse({ error: "Authentication required." }, 401, corsHeaders);
  }
  const { data: userData, error: userErr } = await adminClient.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    return jsonResponse({ error: "Invalid or expired session." }, 401, corsHeaders);
  }
  const user = userData.user;
  const userEmail = (user.email || "").trim().toLowerCase();
  const isAdmin = userEmail === OWNER_EMAIL;

  // Admin endpoints
  if (subPath.startsWith("/admin/")) {
    if (!isAdmin) return jsonResponse({ error: "Administrator privileges required." }, 403, corsHeaders);

    if (subPath === "/admin/dashboard" && req.method === "GET") {
      const [{ data: projects }, { data: deployments }, { data: domains }, { data: usage }, { data: recentLogs }] =
        await Promise.all([
          adminClient.from("hosted_projects").select("*").order("updated_at", { ascending: false }),
          adminClient.from("hosted_deployments").select("*").order("created_at", { ascending: false }).limit(200),
          adminClient.from("hosted_domains").select("*").order("created_at", { ascending: false }),
          adminClient.from("hosted_usage").select("*"),
          adminClient.from("hosted_deployment_logs").select("*").order("created_at", { ascending: false }).limit(400),
        ]);

      const projList = await Promise.all(
        (projects || []).map((p) => sanitizeProjectForClient(p as Record<string, unknown>)),
      );
      const depList = deployments || [];
      const domList = domains || [];
      const usageList = usage || [];

      return jsonResponse(
        {
          settings: {
            ...settings,
            provider_credentials_encrypted: undefined,
            credentials_status: {
              providerConfigured: missingFields.length === 0,
              cloudflareDnsConfigured: Boolean(creds.cloudflareZoneId && creds.cloudflareApiToken),
              cloudflareAccountIdMasked: maskSecret(creds.cloudflareAccountId),
              cloudflareApiTokenMasked: maskSecret(creds.cloudflareApiToken),
              cloudflareZoneIdMasked: maskSecret(creds.cloudflareZoneId),
              netlifyAccessTokenMasked: maskSecret(creds.netlifyAccessToken),
              vercelTokenMasked: maskSecret(creds.vercelToken),
              vercelTeamIdMasked: maskSecret(creds.vercelTeamId),
              updatedAt: settings.updated_at,
            },
          },
          projects: projList,
          deployments: depList,
          domains: domList,
          usage: usageList,
          recentLogs: recentLogs || [],
          totals: {
            totalProjects: projList.length,
            activeProjects: projList.filter((p) => p.status === "active").length,
            suspendedProjects: projList.filter((p) => p.status === "suspended").length,
            pendingProjects: projList.filter((p) => p.status === "pending_review").length,
            totalDeployments: depList.length,
            failedDeployments: depList.filter((d) => d.status === "failed").length,
            totalStorageBytes: projList.reduce((s, p) => s + Number(p.storage_bytes || 0), 0),
            totalBandwidthBytes: usageList.reduce((s, u) => s + Number(u.bandwidth_bytes || 0), 0),
            verifiedCustomDomains: domList.filter((d) => d.domain_type === "custom" && d.verified).length,
          },
        },
        200,
        corsHeaders,
      );
    }

    if (subPath === "/admin/settings" && req.method === "PATCH") {
      const body = await req.json();
      const nextProvider = body.active_provider ?? settings.active_provider;
      const nextMissing = getMissingCredFields(nextProvider, creds);
      const { data: updatedSettings } = await adminClient
        .from("hosting_settings")
        .upsert({
          id: "global",
          active_provider: nextProvider,
          base_domain: body.base_domain ?? settings.base_domain,
          max_upload_size_mb: body.max_upload_size_mb ?? settings.max_upload_size_mb,
          default_storage_quota_mb: body.default_storage_quota_mb ?? settings.default_storage_quota_mb,
          max_projects_per_user: body.max_projects_per_user ?? settings.max_projects_per_user,
          max_deployments_per_day: body.max_deployments_per_day ?? settings.max_deployments_per_day,
          auto_approve_websites: body.auto_approve_websites ?? settings.auto_approve_websites,
          allow_custom_domains: body.allow_custom_domains ?? settings.allow_custom_domains,
          build_timeout_seconds: body.build_timeout_seconds ?? settings.build_timeout_seconds,
          has_provider_credentials: nextMissing.length === 0,
          updated_by: user.id,
        })
        .select("*")
        .single();

      return jsonResponse(
        {
          ok: true,
          settings: {
            ...(updatedSettings || settings),
            provider_credentials_encrypted: undefined,
            credentials_status: {
              providerConfigured: nextMissing.length === 0,
              cloudflareDnsConfigured: Boolean(creds.cloudflareZoneId && creds.cloudflareApiToken),
              cloudflareAccountIdMasked: maskSecret(creds.cloudflareAccountId),
              cloudflareApiTokenMasked: maskSecret(creds.cloudflareApiToken),
              cloudflareZoneIdMasked: maskSecret(creds.cloudflareZoneId),
              netlifyAccessTokenMasked: maskSecret(creds.netlifyAccessToken),
              vercelTokenMasked: maskSecret(creds.vercelToken),
              vercelTeamIdMasked: maskSecret(creds.vercelTeamId),
              updatedAt: updatedSettings?.updated_at || new Date().toISOString(),
            },
          },
        },
        200,
        corsHeaders,
      );
    }

    if (subPath === "/admin/credentials" && req.method === "PUT") {
      const patch = (await req.json()) as CredsBundle;
      const merged: CredsBundle = { ...creds };
      for (const k of [
        "cloudflareAccountId",
        "cloudflareApiToken",
        "cloudflareZoneId",
        "netlifyAccessToken",
        "vercelToken",
        "vercelTeamId",
      ] as const) {
        if (typeof patch[k] === "string" && patch[k]!.trim()) {
          merged[k] = patch[k]!.trim();
        }
      }
      const encCreds = await encryptSecretJson(merged);
      const nextMissing = getMissingCredFields(settings.active_provider, merged);
      await adminClient.from("hosting_settings").upsert({
        id: "global",
        provider_credentials_encrypted: encCreds,
        has_provider_credentials: nextMissing.length === 0,
        has_cloudflare_dns: Boolean(merged.cloudflareZoneId && merged.cloudflareApiToken),
        updated_by: user.id,
      });
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    const modMatch = subPath.match(/^\/admin\/projects\/([^/]+)\/moderation$/);
    if (modMatch && req.method === "PATCH") {
      const body = await req.json();
      const { data: updated, error } = await adminClient
        .from("hosted_projects")
        .update({
          status: body.status,
          moderation_reason: body.status === "suspended" ? body.reason || "Suspended by administrator" : null,
        })
        .eq("id", modMatch[1])
        .select("*")
        .single();
      if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);
      return jsonResponse({ project: await sanitizeProjectForClient(updated as Record<string, unknown>) }, 200, corsHeaders);
    }

    const delAdminMatch = subPath.match(/^\/admin\/projects\/([^/]+)$/);
    if (delAdminMatch && req.method === "DELETE") {
      const { data: targetProj } = await adminClient
        .from("hosted_projects")
        .select("id, user_id, slug")
        .eq("id", delAdminMatch[1])
        .maybeSingle();
      if (targetProj) {
        await removeStoragePrefixEdge(adminClient, `${targetProj.user_id}/${targetProj.slug}`).catch(() => {});
      }
      await adminClient.from("hosted_projects").delete().eq("id", delAdminMatch[1]);
      return jsonResponse({ deleted: true }, 200, corsHeaders);
    }

    const verifyAdminDom = subPath.match(/^\/admin\/domains\/([^/]+)\/force-verify$/);
    if (verifyAdminDom && req.method === "POST") {
      const body = await req.json();
      const verified = Boolean(body.verified);
      const { data: dom, error } = await adminClient
        .from("hosted_domains")
        .update({ verified, ssl_status: verified ? "active" : "pending", last_checked_at: new Date().toISOString() })
        .eq("id", verifyAdminDom[1])
        .select("*")
        .single();
      if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);
      return jsonResponse({ domain: dom }, 200, corsHeaders);
    }
  }

  // User Dashboard
  if (subPath === "/dashboard" && req.method === "GET") {
    const [{ data: projects }, { data: deployments }, { data: domains }, { data: usage }, { data: files }, { data: logs }] =
      await Promise.all([
        adminClient.from("hosted_projects").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }),
        adminClient.from("hosted_deployments").select("*").eq("user_id", user.id).neq("status", "deleted").order("created_at", { ascending: false }),
        adminClient.from("hosted_domains").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        adminClient.from("hosted_usage").select("*").eq("user_id", user.id),
        adminClient.from("hosted_project_files").select("*").eq("user_id", user.id),
        adminClient.from("hosted_deployment_logs").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(200),
      ]);

    const filesByProject: Record<string, unknown[]> = {};
    for (const f of files || []) {
      const pid = String(f.project_id);
      if (!filesByProject[pid]) filesByProject[pid] = [];
      filesByProject[pid].push(f);
    }

    const safeProjects = await Promise.all(
      (projects || []).map((p) => sanitizeProjectForClient(p as Record<string, unknown>)),
    );

    return jsonResponse(
      {
        config: buildPublicConfig(),
        projects: safeProjects,
        deployments: deployments || [],
        domains: domains || [],
        usage: usage || [],
        filesByProject,
        recentLogs: logs || [],
      },
      200,
      corsHeaders,
    );
  }

  if (subPath === "/subdomain-check" && req.method === "GET") {
    const rawSlug = url.searchParams.get("slug") || "";
    const slug = rawSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (slug.length < 3 || slug.length > 48) {
      return jsonResponse({ available: false, slug, subdomain: "", reason: "Minimum 3 characters (max 48)." }, 200, corsHeaders);
    }
    if (RESERVED_SUBDOMAINS.has(slug)) {
      return jsonResponse({ available: false, slug, subdomain: `${slug}.${settings.base_domain}`, reason: `"${slug}" is a reserved OneWall subdomain.` }, 200, corsHeaders);
    }
    const { data: existing } = await adminClient.from("hosted_projects").select("id").eq("slug", slug).maybeSingle();
    return jsonResponse(
      {
        available: !existing,
        slug,
        subdomain: `${slug}.${settings.base_domain}`,
        reason: existing ? `Subdomain "${slug}.${settings.base_domain}" is already taken.` : null,
      },
      200,
      corsHeaders,
    );
  }

  if (subPath === "/inspect-archive" && req.method === "POST") {
    try {
      const body = await req.json();
      const unpacked = await unpackUpload({
        zipBase64: body.zipBase64,
        files: body.files,
        maxUploadBytes: settings.max_upload_size_mb * 1024 * 1024,
      });
      const rec = detectFramework(unpacked.files);
      return jsonResponse(
        {
          fileCount: unpacked.files.length,
          totalBytes: unpacked.totalBytes,
          hasPackageJson: unpacked.files.some((f) => f.path === "package.json"),
          hasIndexHtml: unpacked.files.some((f) => f.path.toLowerCase().endsWith("index.html")),
          recommendation: rec,
          warnings: unpacked.warnings,
          blockedFiles: unpacked.blockedFiles,
          files: unpacked.files.slice(0, 1200).map((f) => ({ path: f.path, size: f.size, mimeType: f.mimeType })),
        },
        200,
        corsHeaders,
      );
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : "Inspection failed." }, 400, corsHeaders);
    }
  }

  if (subPath === "/projects" && req.method === "POST") {
    const body = await req.json();
    const slug = String(body.slug || body.name || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (slug.length < 3 || slug.length > 48) return jsonResponse({ error: "Subdomain slug must be 3 to 48 characters." }, 400, corsHeaders);
    if (RESERVED_SUBDOMAINS.has(slug)) return jsonResponse({ error: `"${slug}" is a reserved subdomain.` }, 400, corsHeaders);

    const { count: existingCount } = await adminClient
      .from("hosted_projects")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if ((existingCount || 0) >= settings.max_projects_per_user && !isAdmin) {
      return jsonResponse(
        { error: `Maximum of ${settings.max_projects_per_user} websites per user reached.` },
        403,
        corsHeaders,
      );
    }

    const subdomain = `${slug}.${settings.base_domain}`;
    const envEnc = Array.isArray(body.env_vars) && body.env_vars.length > 0 ? await encryptSecretJson(body.env_vars) : null;

    const { data: created, error } = await adminClient
      .from("hosted_projects")
      .insert({
        user_id: user.id,
        owner_email: userEmail,
        owner_name: userEmail.split("@")[0] || "Member",
        name: String(body.name || slug).trim(),
        slug,
        subdomain,
        description: String(body.description || "").trim(),
        framework: body.framework || "static",
        build_command: String(body.build_command || ""),
        output_directory: String(body.output_directory || "."),
        status: settings.auto_approve_websites ? "active" : "pending_review",
        is_published: false,
        env_vars_encrypted: envEnc,
      })
      .select("*")
      .single();

    if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);

    const dnsTarget =
      settings.active_provider === "supabase-hosting"
        ? "cname.onewall.online"
        : `onewall-${slug}.pages.dev`;

    await Promise.all([
      adminClient.from("hosted_domains").insert({
        project_id: created.id,
        user_id: user.id,
        domain: subdomain,
        domain_type: "subdomain",
        verified: true,
        verification_token: `onewall-sub-${crypto.randomUUID().slice(0, 12)}`,
        dns_target: dnsTarget,
        ssl_status: "active",
      }),
      adminClient.from("hosted_usage").insert({
        project_id: created.id,
        user_id: user.id,
      }),
    ]);

    return jsonResponse({ project: await sanitizeProjectForClient(created as Record<string, unknown>) }, 201, corsHeaders);
  }

  const projMatch = subPath.match(/^\/projects\/([^/]+)$/);
  if (projMatch) {
    const pid = projMatch[1];
    if (req.method === "PATCH") {
      const body = await req.json();
      const { data: existingProj } = await adminClient
        .from("hosted_projects")
        .select("*")
        .eq("id", pid)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!existingProj) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);

      let nextEnvEnc = existingProj.env_vars_encrypted;
      if (Array.isArray(body.env_vars)) {
        const existingVars = await decryptSecretJson<Array<{ key: string; value: string }>>(
          existingProj.env_vars_encrypted,
          [],
        );
        const existingMap = new Map(existingVars.map((v) => [v.key, v.value]));
        const mergedVars: Array<{ key: string; value: string }> = [];
        for (const item of body.env_vars as Array<{ key?: string; value?: string }>) {
          const cleanKey = String(item.key || "").trim();
          if (!cleanKey) continue;
          const val = String(item.value || "");
          if (val === "__KEEP_EXISTING__") {
            const old = existingMap.get(cleanKey);
            if (old !== undefined) mergedVars.push({ key: cleanKey, value: old });
          } else {
            mergedVars.push({ key: cleanKey, value: val });
          }
        }
        nextEnvEnc = mergedVars.length > 0 ? await encryptSecretJson(mergedVars) : null;
      }

      const { data: updated, error } = await adminClient
        .from("hosted_projects")
        .update({
          ...(body.name ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.framework ? { framework: body.framework } : {}),
          ...(body.build_command !== undefined ? { build_command: body.build_command } : {}),
          ...(body.output_directory ? { output_directory: body.output_directory } : {}),
          env_vars_encrypted: nextEnvEnc,
        })
        .eq("id", pid)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);
      return jsonResponse({ project: await sanitizeProjectForClient(updated as Record<string, unknown>) }, 200, corsHeaders);
    }
    if (req.method === "DELETE") {
      const { data: targetProj } = await adminClient
        .from("hosted_projects")
        .select("id, user_id, slug")
        .eq("id", pid)
        .eq("user_id", user.id)
        .maybeSingle();
      if (targetProj) {
        await removeStoragePrefixEdge(adminClient, `${targetProj.user_id}/${targetProj.slug}`).catch(() => {});
      }
      await adminClient.from("hosted_projects").delete().eq("id", pid).eq("user_id", user.id);
      return jsonResponse({ deleted: true }, 200, corsHeaders);
    }
  }

  // Deploy / Redeploy Website
  const deployMatch = subPath.match(/^\/projects\/([^/]+)\/deploy$/);
  if (deployMatch && req.method === "POST") {
    if (missingFields.length > 0) {
      return jsonResponse(
        {
          code: "HOSTING_PROVIDER_NOT_CONFIGURED",
          provider: settings.active_provider,
          missingFields,
          error: `Hosting provider (${settings.active_provider}) is not configured. Missing: ${missingFields.join(", ")}.`,
        },
        412,
        corsHeaders,
      );
    }

    const { data: project } = await adminClient
      .from("hosted_projects")
      .select("*")
      .eq("id", deployMatch[1])
      .eq("user_id", user.id)
      .maybeSingle();
    if (!project) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);
    if (project.status === "suspended") return jsonResponse({ error: "Website is suspended." }, 403, corsHeaders);
    if (project.status === "pending_review") {
      return jsonResponse({ error: "Website is awaiting administrator approval." }, 403, corsHeaders);
    }

    // Check daily deploy limit
    const todayStr = new Date().toISOString().slice(0, 10);
    const { data: userUsages } = await adminClient.from("hosted_usage").select("*").eq("user_id", user.id);
    const deploysToday = (userUsages || [])
      .filter((u) => u.last_deploy_date === todayStr)
      .reduce((sum, u) => sum + Number(u.daily_deployments || 0), 0);
    if (deploysToday >= settings.max_deployments_per_day && !isAdmin) {
      return jsonResponse(
        { error: `Daily deployment limit of ${settings.max_deployments_per_day} reached. Try again tomorrow.` },
        429,
        corsHeaders,
      );
    }

    const body = await req.json();
    const environment = body.environment === "preview" ? "preview" : "production";
    const deploymentId = crypto.randomUUID();
    const startedAt = Date.now();
    const pendingLogs: Array<{
      deployment_id: string;
      project_id: string;
      user_id: string;
      step_number: number;
      step_name: string;
      level: "info" | "warn" | "error" | "success";
      message: string;
    }> = [];

    const logStep = (
      step_number: number,
      step_name: string,
      level: "info" | "warn" | "error" | "success",
      message: string,
    ) => {
      pendingLogs.push({
        deployment_id: deploymentId,
        project_id: project.id,
        user_id: user.id,
        step_number,
        step_name,
        level,
        message,
      });
    };

    const { data: queuedDep } = await adminClient
      .from("hosted_deployments")
      .insert({
        id: deploymentId,
        project_id: project.id,
        user_id: user.id,
        environment,
        status: "validating",
        provider: settings.active_provider,
        framework: body.framework || project.framework,
        build_command: body.build_command ?? project.build_command,
        output_directory: body.output_directory || project.output_directory || ".",
      })
      .select("*")
      .single();

    try {
      logStep(1, "Upload project", "info", `Initialized ${environment} deployment for ${project.subdomain}.`);

      let publishFiles: ParsedFile[] = [];
      let totalOutputBytes = 0;

      if (body.useLastSource) {
        // Redeploy from last snapshot stored in Supabase Storage
        if (!project.active_deployment_id) {
          throw new Error("No previous deployment snapshot exists. Upload your project ZIP or files first.");
        }
        const ownerFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, "");
        const prevSnapPrefix = `${ownerFolder}/${project.slug}/snapshots/${project.active_deployment_id}`;
        const prevObjects = await listStorageObjectsEdge(adminClient, prevSnapPrefix);
        if (prevObjects.length === 0) {
          throw new Error("Previous deployment snapshot could not be found in storage. Re-upload your files.");
        }
        logStep(2, "Load snapshot", "info", `Restoring ${prevObjects.length} file(s) from snapshot #${String(project.active_deployment_id).slice(0, 8)}...`);
        for (const objPath of prevObjects) {
          const relPath = objPath.slice(prevSnapPrefix.length + 1);
          const { data: blob, error: dlErr } = await adminClient.storage
            .from(SUPABASE_HOSTING_BUCKET)
            .download(objPath);
          if (dlErr || !blob) throw new Error(`Failed reading "${relPath}" from snapshot.`);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          totalOutputBytes += bytes.length;
          publishFiles.push({
            path: relPath,
            mimeType: inferMimeType(relPath),
            size: bytes.length,
            sha256: await sha256Hex(bytes),
            bytes,
          });
        }
      } else {
        const unpacked = await unpackUpload({
          zipBase64: body.zipBase64,
          files: body.files,
          maxUploadBytes: settings.max_upload_size_mb * 1024 * 1024,
        });
        logStep(2, "Validate files", "success", `Validated ${unpacked.files.length} uploaded file(s) (${Math.round(unpacked.totalBytes / 1024)} KB).`);
        if (unpacked.blockedFiles.length > 0) {
          logStep(3, "Security scan", "warn", `Filtered ${unpacked.blockedFiles.length} disallowed file(s): ${unpacked.blockedFiles[0].path}`);
        } else {
          logStep(3, "Security scan", "success", "Passed path traversal, MIME type, executable magic-byte, and malware checks.");
        }

        const outDir = String(body.output_directory || project.output_directory || ".").replace(/^\/+|\/+$/g, "");
        publishFiles =
          outDir && outDir !== "." && unpacked.files.some((f) => f.path.startsWith(`${outDir}/`))
            ? unpacked.files
                .filter((f) => f.path.startsWith(`${outDir}/`))
                .map((f) => ({ ...f, path: f.path.slice(outDir.length + 1) }))
            : unpacked.files;

        totalOutputBytes = publishFiles.reduce((s, f) => s + f.size, 0);

        if (!publishFiles.some((f) => f.path.toLowerCase().endsWith(".html"))) {
          throw new Error(
            `No built HTML entry found in "${outDir}". Upload static HTML/CSS/JS files or a pre-built dist/ or build/ folder.`,
          );
        }
      }

      // Check per-user storage quota
      const { data: userProjects } = await adminClient
        .from("hosted_projects")
        .select("id, storage_bytes")
        .eq("user_id", user.id);
      const otherBytes = (userProjects || [])
        .filter((p) => p.id !== project.id)
        .reduce((s, p) => s + Number(p.storage_bytes || 0), 0);
      const maxQuotaBytes = settings.default_storage_quota_mb * 1024 * 1024;
      if (otherBytes + totalOutputBytes > maxQuotaBytes && !isAdmin) {
        throw new Error(`Storage quota exceeded (${settings.default_storage_quota_mb} MB max across your websites).`);
      }

      logStep(8, "Validate build output", "success", `Verified ${publishFiles.length} publishable static asset(s) (${Math.round(totalOutputBytes / 1024)} KB).`);

      await adminClient
        .from("hosted_deployments")
        .update({
          status: "deploying",
          file_count: publishFiles.length,
          total_size_bytes: totalOutputBytes,
        })
        .eq("id", deploymentId);

      logStep(9, "Publish files", "info", `Uploading website assets to ${settings.active_provider}...`);

      const pub = await publishToProviderEdge({
        provider: settings.active_provider,
        adminClient,
        supabaseUrl,
        userId: user.id,
        deploymentId,
        slug: project.slug,
        subdomain: project.subdomain,
        environment,
        files: publishFiles,
        creds,
      });

      const finalLiveUrl = pub.productionUrl || pub.previewUrl;
      logStep(10, "Configure routing", "success", `Configured public HTTPS hosting endpoint (${pub.dnsTarget}).`);
      logStep(11, "Assign URL", "success", `Verified public URL (HTTP 200 OK): ${finalLiveUrl}`);

      const durationMs = Date.now() - startedAt;
      const deployedAt = new Date().toISOString();

      const { data: dep } = await adminClient
        .from("hosted_deployments")
        .update({
          status: "live",
          provider_deployment_id: pub.providerDeploymentId,
          deployment_url: finalLiveUrl,
          preview_url: pub.previewUrl,
          duration_ms: durationMs,
          deployed_at: deployedAt,
        })
        .eq("id", deploymentId)
        .select("*")
        .single();

      // Update file manifest snapshot
      await adminClient.from("hosted_project_files").delete().eq("project_id", project.id);
      if (publishFiles.length > 0) {
        const fileRows = publishFiles.slice(0, 500).map((f) => ({
          project_id: project.id,
          deployment_id: deploymentId,
          user_id: user.id,
          file_path: f.path,
          mime_type: f.mimeType,
          size_bytes: f.size,
          sha256: f.sha256,
          is_output: true,
        }));
        await adminClient.from("hosted_project_files").insert(fileRows);
      }

      const nextIsPublished = environment === "production" ? true : Boolean(project.is_published ?? project.production_url);
      const { data: updatedProj } = await adminClient
        .from("hosted_projects")
        .update({
          is_published: nextIsPublished,
          production_url: pub.productionUrl || project.production_url,
          preview_url: pub.previewUrl,
          active_deployment_id: environment === "production" || !project.active_deployment_id ? deploymentId : project.active_deployment_id,
          storage_bytes: totalOutputBytes,
          framework: body.framework || project.framework,
          build_command: body.build_command ?? project.build_command,
          output_directory: body.output_directory || project.output_directory,
          last_deployed_at: deployedAt,
        })
        .eq("id", project.id)
        .select("*")
        .single();

      // Update usage metrics
      const existingProjUsage = (userUsages || []).find((u) => u.project_id === project.id);
      const dailyCount =
        existingProjUsage?.last_deploy_date === todayStr
          ? Number(existingProjUsage.daily_deployments || 0) + 1
          : 1;
      await adminClient.from("hosted_usage").upsert(
        {
          project_id: project.id,
          user_id: user.id,
          storage_bytes: totalOutputBytes,
          bandwidth_bytes: Number(existingProjUsage?.bandwidth_bytes || 0) + totalOutputBytes,
          deployment_count: Number(existingProjUsage?.deployment_count || 0) + 1,
          daily_deployments: dailyCount,
          last_deploy_date: todayStr,
        },
        { onConflict: "project_id" },
      );

      logStep(12, "Report result", "success", `Deployment live in ${(durationMs / 1000).toFixed(1)}s on ${settings.active_provider}.`);
      const insertedLogs = await appendLogs(adminClient, pendingLogs);

      return jsonResponse(
        {
          deployment: dep || queuedDep,
          project: updatedProj ? await sanitizeProjectForClient(updatedProj as Record<string, unknown>) : null,
          logs: insertedLogs,
        },
        201,
        corsHeaders,
      );
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Deployment failed.";
      await adminClient
        .from("hosted_deployments")
        .update({
          status: "failed",
          duration_ms: Date.now() - startedAt,
          error_message: errorMessage,
        })
        .eq("id", deploymentId);
      logStep(12, "Report result", "error", errorMessage);
      const insertedLogs = await appendLogs(adminClient, pendingLogs);
      return jsonResponse(
        {
          error: errorMessage,
          logs: insertedLogs,
        },
        400,
        corsHeaders,
      );
    }
  }

  // Unpublish website (removes public production files while retaining snapshot history)
  const unpublishMatch = subPath.match(/^\/projects\/([^/]+)\/unpublish$/);
  if (unpublishMatch && req.method === "POST") {
    const { data: project } = await adminClient
      .from("hosted_projects")
      .select("*")
      .eq("id", unpublishMatch[1])
      .eq("user_id", user.id)
      .maybeSingle();
    if (!project) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);

    const ownerFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, "");
    await removeStoragePrefixEdge(adminClient, `${ownerFolder}/${project.slug}/production`).catch(() => {});

    const { data: updatedProj, error } = await adminClient
      .from("hosted_projects")
      .update({
        is_published: false,
        production_url: null,
      })
      .eq("id", project.id)
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);

    if (project.active_deployment_id) {
      await appendLogs(adminClient, [
        {
          deployment_id: project.active_deployment_id,
          project_id: project.id,
          user_id: user.id,
          step_number: 13,
          step_name: "Unpublish website",
          level: "warn",
          message: "Website unpublished by owner; public production files removed from Supabase Storage.",
        },
      ]);
    }

    return jsonResponse(
      { project: updatedProj ? await sanitizeProjectForClient(updatedProj as Record<string, unknown>) : null },
      200,
      corsHeaders,
    );
  }

  // Republish saved deployment snapshot live
  const publishMatch = subPath.match(/^\/projects\/([^/]+)\/publish$/);
  if (publishMatch && req.method === "POST") {
    const { data: project } = await adminClient
      .from("hosted_projects")
      .select("*")
      .eq("id", publishMatch[1])
      .eq("user_id", user.id)
      .maybeSingle();
    if (!project) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);
    if (project.status === "suspended") return jsonResponse({ error: "Website is suspended." }, 403, corsHeaders);
    if (project.status === "pending_review") return jsonResponse({ error: "Website is pending admin review." }, 403, corsHeaders);

    let targetDepId = project.active_deployment_id as string | null;
    if (!targetDepId) {
      const { data: latestDep } = await adminClient
        .from("hosted_deployments")
        .select("id")
        .eq("project_id", project.id)
        .eq("status", "live")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      targetDepId = latestDep?.id || null;
    }
    if (!targetDepId) {
      return jsonResponse({ error: "No saved deployment snapshot found. Upload your website ZIP or files to publish." }, 400, corsHeaders);
    }

    const ownerFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, "");
    const snapPrefix = `${ownerFolder}/${project.slug}/snapshots/${targetDepId}`;
    const prodPrefix = `${ownerFolder}/${project.slug}/production`;

    await ensureHostedWebsitesBucket(adminClient);
    await removeStoragePrefixEdge(adminClient, prodPrefix).catch(() => {});
    const copied = await copyStoragePrefixEdge(adminClient, snapPrefix, prodPrefix);
    if (copied.length === 0) {
      return jsonResponse({ error: "Saved deployment files not found in storage. Re-upload your website files to publish." }, 400, corsHeaders);
    }

    const entryPath = pickEntryHtmlRelativePath(copied.map((c) => c.relPath));
    if (!entryPath) {
      return jsonResponse({ error: "No HTML entry file found in saved deployment." }, 400, corsHeaders);
    }

    const publicUrl = buildSupabasePublicUrl(supabaseUrl, `${prodPrefix}/${entryPath}`);
    try {
      await verifyPublicUrlAccessible(publicUrl);
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : "Could not verify published website URL." }, 400, corsHeaders);
    }

    const { data: updatedProj, error } = await adminClient
      .from("hosted_projects")
      .update({
        is_published: true,
        production_url: publicUrl,
        active_deployment_id: targetDepId,
      })
      .eq("id", project.id)
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);

    await appendLogs(adminClient, [
      {
        deployment_id: targetDepId,
        project_id: project.id,
        user_id: user.id,
        step_number: 14,
        step_name: "Publish live",
        level: "success",
        message: `Published snapshot #${targetDepId.slice(0, 8)} live and verified HTTP 200 OK -> ${publicUrl}`,
      },
    ]);

    return jsonResponse(
      { project: updatedProj ? await sanitizeProjectForClient(updatedProj as Record<string, unknown>) : null },
      200,
      corsHeaders,
    );
  }

  // Rollback to prior deployment snapshot
  const rollbackMatch = subPath.match(/^\/deployments\/([^/]+)\/rollback$/);
  if (rollbackMatch && req.method === "POST") {
    const { data: target } = await adminClient
      .from("hosted_deployments")
      .select("*")
      .eq("id", rollbackMatch[1])
      .eq("user_id", user.id)
      .maybeSingle();
    if (!target) return jsonResponse({ error: "Deployment not found." }, 404, corsHeaders);

    const { data: project } = await adminClient
      .from("hosted_projects")
      .select("*")
      .eq("id", target.project_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!project) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);
    if (project.status === "suspended") return jsonResponse({ error: "Cannot rollback a suspended website." }, 403, corsHeaders);

    const ownerFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, "");
    const srcSnap = `${ownerFolder}/${project.slug}/snapshots/${target.id}`;
    const newDeployId = crypto.randomUUID();
    const prodPrefix = `${ownerFolder}/${project.slug}/production`;
    const newSnap = `${ownerFolder}/${project.slug}/snapshots/${newDeployId}`;
    const startedAt = Date.now();

    await ensureHostedWebsitesBucket(adminClient);
    await removeStoragePrefixEdge(adminClient, prodPrefix).catch(() => {});
    const copied = await copyStoragePrefixEdge(adminClient, srcSnap, prodPrefix);
    if (copied.length === 0) {
      return jsonResponse({ error: "Stored snapshot for this deployment is unavailable. Upload your project to redeploy." }, 400, corsHeaders);
    }
    await copyStoragePrefixEdge(adminClient, prodPrefix, newSnap);

    const entryPath = pickEntryHtmlRelativePath(copied.map((c) => c.relPath));
    if (!entryPath) {
      return jsonResponse({ error: "No HTML entry found in rollback snapshot." }, 400, corsHeaders);
    }

    const publicUrl = buildSupabasePublicUrl(supabaseUrl, `${prodPrefix}/${entryPath}`);
    try {
      await verifyPublicUrlAccessible(publicUrl);
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : "Rollback verification failed." }, 400, corsHeaders);
    }

    const deployedAt = new Date().toISOString();
    const { data: rollbackDep } = await adminClient
      .from("hosted_deployments")
      .insert({
        id: newDeployId,
        project_id: project.id,
        user_id: user.id,
        environment: "production",
        status: "live",
        provider: settings.active_provider,
        provider_deployment_id: prodPrefix,
        deployment_url: publicUrl,
        preview_url: publicUrl,
        framework: target.framework,
        build_command: target.build_command,
        output_directory: target.output_directory,
        file_count: target.file_count || copied.length,
        total_size_bytes: target.total_size_bytes,
        duration_ms: Date.now() - startedAt,
        is_rollback: true,
        rollback_from_deployment_id: target.id,
        deployed_at: deployedAt,
      })
      .select("*")
      .single();

    await adminClient
      .from("hosted_projects")
      .update({
        is_published: true,
        production_url: publicUrl,
        preview_url: publicUrl,
        active_deployment_id: newDeployId,
        last_deployed_at: deployedAt,
      })
      .eq("id", project.id);

    const logs = await appendLogs(adminClient, [
      {
        deployment_id: newDeployId,
        project_id: project.id,
        user_id: user.id,
        step_number: 1,
        step_name: "Rollback snapshot",
        level: "info",
        message: `Rolled back ${project.subdomain} to deployment #${String(target.id).slice(0, 8)}.`,
      },
      {
        deployment_id: newDeployId,
        project_id: project.id,
        user_id: user.id,
        step_number: 12,
        step_name: "Report result",
        level: "success",
        message: `Verified rollback live URL (HTTP 200 OK) -> ${publicUrl}`,
      },
    ]);

    return jsonResponse({ deployment: rollbackDep, logs }, 201, corsHeaders);
  }

  const logsMatch = subPath.match(/^\/deployments\/([^/]+)\/logs$/);
  if (logsMatch && req.method === "GET") {
    const query = adminClient.from("hosted_deployment_logs").select("*").eq("deployment_id", logsMatch[1]).order("step_number", { ascending: true });
    if (!isAdmin) query.eq("user_id", user.id);
    const { data: logs } = await query;
    return jsonResponse({ logs: logs || [] }, 200, corsHeaders);
  }

  const depDelMatch = subPath.match(/^\/deployments\/([^/]+)$/);
  if (depDelMatch && req.method === "DELETE") {
    const { data: dep } = await adminClient
      .from("hosted_deployments")
      .select("id, project_id, user_id, environment")
      .eq("id", depDelMatch[1])
      .eq("user_id", user.id)
      .maybeSingle();

    if (dep) {
      const { data: proj } = await adminClient
        .from("hosted_projects")
        .select("slug")
        .eq("id", dep.project_id)
        .maybeSingle();
      if (proj) {
        const ownerFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, "");
        await removeStoragePrefixEdge(adminClient, `${ownerFolder}/${proj.slug}/snapshots/${dep.id}`).catch(() => {});
        if (dep.environment === "preview") {
          await removeStoragePrefixEdge(adminClient, `${ownerFolder}/${proj.slug}/previews/${dep.id}`).catch(() => {});
        }
      }
      await adminClient
        .from("hosted_deployments")
        .update({ status: "deleted" })
        .eq("id", dep.id)
        .eq("user_id", user.id);
    }
    return jsonResponse({ deleted: true }, 200, corsHeaders);
  }

  const domCreateMatch = subPath.match(/^\/projects\/([^/]+)\/domains$/);
  if (domCreateMatch && req.method === "POST") {
    const body = await req.json();
    const clean = String(body.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(clean)) {
      return jsonResponse({ error: "Enter a valid hostname such as example.com or app.example.com." }, 400, corsHeaders);
    }
    const { data: proj } = await adminClient.from("hosted_projects").select("slug").eq("id", domCreateMatch[1]).eq("user_id", user.id).single();
    if (!proj) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);

    const dnsTarget =
      settings.active_provider === "supabase-hosting"
        ? "cname.onewall.online"
        : `onewall-${proj.slug}.pages.dev`;

    const { data: dom, error } = await adminClient
      .from("hosted_domains")
      .insert({
        project_id: domCreateMatch[1],
        user_id: user.id,
        domain: clean,
        domain_type: "custom",
        verified: false,
        verification_token: `onewall-verify-${crypto.randomUUID().slice(0, 14)}`,
        dns_target: dnsTarget,
      })
      .select("*")
      .single();
    if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);
    return jsonResponse({ domain: dom }, 201, corsHeaders);
  }

  const domVerifyMatch = subPath.match(/^\/domains\/([^/]+)\/verify$/);
  if (domVerifyMatch && req.method === "POST") {
    const { data: dom } = await adminClient.from("hosted_domains").select("*").eq("id", domVerifyMatch[1]).eq("user_id", user.id).single();
    if (!dom) return jsonResponse({ error: "Domain not found." }, 404, corsHeaders);
    const expectedTxtHost = `_onewall-verification.${dom.domain}`;
    const [txtRes, cnameRes] = await Promise.all([
      fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(expectedTxtHost)}&type=TXT`, { headers: { Accept: "application/dns-json" } }),
      fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(dom.domain)}&type=CNAME`, { headers: { Accept: "application/dns-json" } }),
    ]);
    const txtAnswers = ((await txtRes.json()).Answer || []).map((a: { data?: string }) => String(a.data || ""));
    const cnameAnswers = ((await cnameRes.json()).Answer || []).map((a: { data?: string }) => String(a.data || ""));
    const hasTxt = txtAnswers.some((t: string) => t.includes(dom.verification_token));
    const hasCname = cnameAnswers.some((c: string) => c.toLowerCase().includes(String(dom.dns_target).toLowerCase()));
    const verified = hasTxt && hasCname;
    const { data: updated } = await adminClient
      .from("hosted_domains")
      .update({ verified, ssl_status: verified ? "active" : "pending", last_checked_at: new Date().toISOString() })
      .eq("id", dom.id)
      .select("*")
      .single();
    return jsonResponse(
      {
        verified,
        domain: updated,
        diagnostics: {
          txtFound: hasTxt,
          cnameFound: hasCname,
          expectedTxtHost,
          expectedTxtValue: dom.verification_token,
          expectedCnameTarget: dom.dns_target,
        },
      },
      200,
      corsHeaders,
    );
  }

  const domDelMatch = subPath.match(/^\/domains\/([^/]+)$/);
  if (domDelMatch && req.method === "DELETE") {
    await adminClient.from("hosted_domains").delete().eq("id", domDelMatch[1]).eq("user_id", user.id).eq("domain_type", "custom");
    return jsonResponse({ deleted: true }, 200, corsHeaders);
  }

  return jsonResponse({ error: `Route not found: ${subPath}` }, 404, corsHeaders);
});
