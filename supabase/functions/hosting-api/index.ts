import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";

const OWNER_EMAIL = "xandercamarin@gmail.com";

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
  ".vbs", ".scr", ".com", ".bin", ".php", ".phtml", ".cgi", ".pl",
  ".rb", ".py", ".pyc", ".jar", ".war", ".sh",
]);

function sanitizePath(raw: string): { ok: true; path: string } | { ok: false; reason: string } {
  const norm = raw.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
  if (!norm || norm.endsWith("/")) return { ok: false, reason: "Empty or directory entry" };
  if (/^[a-zA-Z]:/.test(norm)) return { ok: false, reason: "Drive path blocked" };
  const segs = norm.split("/").filter(Boolean);
  for (const seg of segs) {
    if (seg === "." || seg === "..") return { ok: false, reason: 'Path traversal ".." blocked' };
    if (seg === ".git" || seg === "node_modules") return { ok: false, reason: `Restricted folder "${seg}"` };
    if (seg === ".env" || (seg.startsWith(".env.") && seg !== ".env.example")) {
      return { ok: false, reason: `Sensitive file "${seg}" blocked` };
    }
  }
  const fileName = segs[segs.length - 1];
  if (fileName === ".DS_Store" || fileName === "Thumbs.db" || fileName.startsWith("._")) {
    return { ok: false, reason: "metadata junk" };
  }
  const dot = fileName.lastIndexOf(".");
  const ext = dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
  if (BLOCKED_EXTS.has(ext)) {
    return { ok: false, reason: `Executable "${ext}" blocked on static hosting` };
  }
  return { ok: true, path: segs.join("/") };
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
}) {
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
    if (zipBytes.length > params.maxUploadBytes) {
      throw new Error(`ZIP archive exceeds limit (${Math.round(params.maxUploadBytes / (1024 * 1024))} MB).`);
    }
    const zip = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
    let expanded = 0;
    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir || name.startsWith("__MACOSX/")) continue;
      const check = sanitizePath(name);
      if (!check.ok) {
        if (check.reason !== "metadata junk") blockedFiles.push({ path: name, reason: check.reason });
        continue;
      }
      const bytes = await entry.async("uint8array");
      expanded += bytes.length;
      if (expanded > Math.max(params.maxUploadBytes * 4, 80 * 1024 * 1024)) {
        throw new Error("ZIP bomb safety limit exceeded.");
      }
      raw.push({ path: check.path, bytes });
    }
  } else if (Array.isArray(params.files)) {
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
    totalBytes += r.bytes.length;
    parsed.push({
      path: cleanPath,
      mimeType: r.mimeType || "application/octet-stream",
      size: r.bytes.length,
      sha256: await sha256Hex(r.bytes),
      bytes: r.bytes,
    });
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
  if (provider === "netlify") return creds.netlifyAccessToken ? [] : ["Netlify Personal Access Token"];
  if (provider === "vercel") return creds.vercelToken ? [] : ["Vercel API Token"];
  const miss: string[] = [];
  if (!creds.cloudflareAccountId) miss.push("Cloudflare Account ID");
  if (!creds.cloudflareApiToken) miss.push("Cloudflare API Token (Pages Edit)");
  return miss;
}

async function publishToProviderEdge(params: {
  provider: string;
  slug: string;
  subdomain: string;
  environment: string;
  files: ParsedFile[];
  creds: CredsBundle;
}) {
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

  // Cloudflare Pages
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

  const settings = settingsRow || {
    active_provider: "cloudflare-pages",
    base_domain: "onewall.online",
    max_upload_size_mb: 35,
    default_storage_quota_mb: 250,
    max_projects_per_user: 10,
    max_deployments_per_day: 25,
    auto_approve_websites: true,
    allow_custom_domains: true,
    build_timeout_seconds: 90,
    provider_credentials_encrypted: null,
    updated_at: new Date().toISOString(),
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
        label: `Static & Jamstack Edge (${settings.active_provider})`,
        status: "active",
        notes: "HTML, CSS, JS, React, Vite, Vue, Svelte, Astro static output over HTTPS.",
      },
      {
        id: "isolated-container",
        label: "Isolated Backend Containers (Node.js / PHP / Python)",
        status: "architecture-ready",
        notes: "Dedicated container runner adapter for dynamic apps.",
      },
    ],
  });

  if (subPath === "/config" && req.method === "GET") {
    return jsonResponse(buildPublicConfig(), 200, corsHeaders);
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

      const projList = projects || [];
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
      await adminClient.from("hosting_settings").upsert({
        id: "global",
        active_provider: body.active_provider ?? settings.active_provider,
        base_domain: body.base_domain ?? settings.base_domain,
        max_upload_size_mb: body.max_upload_size_mb ?? settings.max_upload_size_mb,
        default_storage_quota_mb: body.default_storage_quota_mb ?? settings.default_storage_quota_mb,
        max_projects_per_user: body.max_projects_per_user ?? settings.max_projects_per_user,
        max_deployments_per_day: body.max_deployments_per_day ?? settings.max_deployments_per_day,
        auto_approve_websites: body.auto_approve_websites ?? settings.auto_approve_websites,
        allow_custom_domains: body.allow_custom_domains ?? settings.allow_custom_domains,
        build_timeout_seconds: body.build_timeout_seconds ?? settings.build_timeout_seconds,
        updated_by: user.id,
      });
      return jsonResponse({ ok: true }, 200, corsHeaders);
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
      return jsonResponse({ project: updated }, 200, corsHeaders);
    }

    const delAdminMatch = subPath.match(/^\/admin\/projects\/([^/]+)$/);
    if (delAdminMatch && req.method === "DELETE") {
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

    return jsonResponse(
      {
        config: buildPublicConfig(),
        projects: (projects || []).map((p) => ({ ...p, env_vars_encrypted: undefined, env_vars_masked: [] })),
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
    if (slug.length < 3) {
      return jsonResponse({ available: false, slug, subdomain: "", reason: "Minimum 3 characters." }, 200, corsHeaders);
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
    if (slug.length < 3) return jsonResponse({ error: "Subdomain slug must be at least 3 characters." }, 400, corsHeaders);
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
        env_vars_encrypted: envEnc,
      })
      .select("*")
      .single();

    if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);

    await Promise.all([
      adminClient.from("hosted_domains").insert({
        project_id: created.id,
        user_id: user.id,
        domain: subdomain,
        domain_type: "subdomain",
        verified: true,
        verification_token: `onewall-sub-${crypto.randomUUID().slice(0, 12)}`,
        dns_target: `onewall-${slug}.pages.dev`,
        ssl_status: "active",
      }),
      adminClient.from("hosted_usage").insert({
        project_id: created.id,
        user_id: user.id,
      }),
    ]);

    return jsonResponse({ project: { ...created, env_vars_encrypted: undefined, env_vars_masked: [] } }, 201, corsHeaders);
  }

  const projMatch = subPath.match(/^\/projects\/([^/]+)$/);
  if (projMatch) {
    const pid = projMatch[1];
    if (req.method === "PATCH") {
      const body = await req.json();
      const { data: updated, error } = await adminClient
        .from("hosted_projects")
        .update({
          ...(body.name ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.framework ? { framework: body.framework } : {}),
          ...(body.build_command !== undefined ? { build_command: body.build_command } : {}),
          ...(body.output_directory ? { output_directory: body.output_directory } : {}),
        })
        .eq("id", pid)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (error) return jsonResponse({ error: error.message }, 400, corsHeaders);
      return jsonResponse({ project: { ...updated, env_vars_encrypted: undefined, env_vars_masked: [] } }, 200, corsHeaders);
    }
    if (req.method === "DELETE") {
      await adminClient.from("hosted_projects").delete().eq("id", pid).eq("user_id", user.id);
      return jsonResponse({ deleted: true }, 200, corsHeaders);
    }
  }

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

    const body = await req.json();
    try {
      const unpacked = await unpackUpload({
        zipBase64: body.zipBase64,
        files: body.files,
        maxUploadBytes: settings.max_upload_size_mb * 1024 * 1024,
      });
      const outDir = String(body.output_directory || project.output_directory || ".").replace(/^\/+|\/+$/g, "");
      const publishFiles =
        outDir && outDir !== "." && unpacked.files.some((f) => f.path.startsWith(`${outDir}/`))
          ? unpacked.files
              .filter((f) => f.path.startsWith(`${outDir}/`))
              .map((f) => ({ ...f, path: f.path.slice(outDir.length + 1) }))
          : unpacked.files;

      if (!publishFiles.some((f) => f.path.toLowerCase().endsWith(".html"))) {
        throw new Error(
          `No built HTML entry found in "${outDir}". For unbuilt React/Vite source projects, deploy through the OneWall Node build server or upload the compiled dist/ or build/ output.`,
        );
      }

      const pub = await publishToProviderEdge({
        provider: settings.active_provider,
        slug: project.slug,
        subdomain: project.subdomain,
        environment: body.environment === "preview" ? "preview" : "production",
        files: publishFiles,
        creds,
      });

      const { data: dep } = await adminClient
        .from("hosted_deployments")
        .insert({
          project_id: project.id,
          user_id: user.id,
          environment: body.environment === "preview" ? "preview" : "production",
          status: "live",
          provider: settings.active_provider,
          provider_deployment_id: pub.providerDeploymentId,
          deployment_url: pub.productionUrl || pub.previewUrl,
          preview_url: pub.previewUrl,
          framework: body.framework || project.framework,
          build_command: body.build_command || project.build_command,
          output_directory: outDir || ".",
          file_count: publishFiles.length,
          total_size_bytes: publishFiles.reduce((s, f) => s + f.size, 0),
          deployed_at: new Date().toISOString(),
        })
        .select("*")
        .single();

      await adminClient
        .from("hosted_projects")
        .update({
          production_url: pub.productionUrl || project.production_url,
          preview_url: pub.previewUrl,
          active_deployment_id: dep?.id || project.active_deployment_id,
          storage_bytes: publishFiles.reduce((s, f) => s + f.size, 0),
          last_deployed_at: new Date().toISOString(),
        })
        .eq("id", project.id);

      return jsonResponse({ deployment: dep, project, logs: [] }, 201, corsHeaders);
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : "Deployment failed." }, 400, corsHeaders);
    }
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
    await adminClient
      .from("hosted_deployments")
      .update({ status: "deleted" })
      .eq("id", depDelMatch[1])
      .eq("user_id", user.id);
    return jsonResponse({ deleted: true }, 200, corsHeaders);
  }

  const domCreateMatch = subPath.match(/^\/projects\/([^/]+)\/domains$/);
  if (domCreateMatch && req.method === "POST") {
    const body = await req.json();
    const clean = String(body.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const { data: proj } = await adminClient.from("hosted_projects").select("slug").eq("id", domCreateMatch[1]).eq("user_id", user.id).single();
    if (!proj) return jsonResponse({ error: "Project not found." }, 404, corsHeaders);
    const { data: dom, error } = await adminClient
      .from("hosted_domains")
      .insert({
        project_id: domCreateMatch[1],
        user_id: user.id,
        domain: clean,
        domain_type: "custom",
        verified: false,
        verification_token: `onewall-verify-${crypto.randomUUID().slice(0, 14)}`,
        dns_target: `onewall-${proj.slug}.pages.dev`,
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
