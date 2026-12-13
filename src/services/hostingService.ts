import JSZip from 'jszip';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';
import type {
  AdminHostingOverviewBundle,
  AdminHostingSettingsSnapshot,
  ArchiveInspectionResult,
  DeploymentEnvironment,
  FrameworkRecommendation,
  HostedDeployment,
  HostedDeploymentLog,
  HostedDomain,
  HostedProject,
  HostedProjectFile,
  HostedUsage,
  HostingDashboardBundle,
  HostingFrameworkId,
  HostingProjectStatus,
  HostingProviderKind,
  ProjectEnvVarInput,
  PublicHostingConfig,
  QueuedUploadFile,
} from '../types/hosting';

export class HostingApiError extends Error {
  status: number;
  code?: string;
  provider?: string;
  missingFields?: string[];
  logs?: HostedDeploymentLog[];

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: string;
      provider?: string;
      missingFields?: string[];
      logs?: HostedDeploymentLog[];
    },
  ) {
    super(message);
    this.name = 'HostingApiError';
    this.status = opts?.status ?? 400;
    this.code = opts?.code;
    this.provider = opts?.provider;
    this.missingFields = opts?.missingFields;
    this.logs = opts?.logs;
  }
}

const CLEAN_SUPABASE_URL = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const HOSTING_EDGE_BASE = `${CLEAN_SUPABASE_URL}/functions/v1/hosting-api`;
const OWNER_EMAIL = 'xandercamarin@gmail.com';

// Tracks whether the current origin actually serves Node Express `/api/hosting/*` routes.
// Static hosts (e.g. Cloudflare Pages) return 404 or SPA HTML for `/api/*`, so after first detection
// we skip redundant `/api/*` probes and go straight to Supabase Edge / PostgREST.
let expressUnavailable = false;
let edgeConfirmedAvailable = false;

export function isExpressHostingGatewayAvailable(): boolean {
  return !expressUnavailable && !edgeConfirmedAvailable;
}

export function resolveInteractiveSiteUrl(
  project: Pick<HostedProject, 'slug' | 'is_published' | 'production_url' | 'preview_url'>,
  deployment?: Pick<HostedDeployment, 'id' | 'environment' | 'status' | 'deployment_url' | 'preview_url'> | null,
): string | null {
  const isPublished = project.is_published ?? Boolean(project.production_url);
  if (deployment) {
    if (deployment.status !== 'live') return null;
    if (isExpressHostingGatewayAvailable() && project.slug) {
      return deployment.environment === 'preview'
        ? `/sites/${encodeURIComponent(project.slug)}/__preview/${encodeURIComponent(deployment.id)}/`
        : `/sites/${encodeURIComponent(project.slug)}/`;
    }
    return deployment.deployment_url || deployment.preview_url || null;
  }

  if (isPublished && isExpressHostingGatewayAvailable() && project.slug) {
    return `/sites/${encodeURIComponent(project.slug)}/`;
  }
  return project.production_url || project.preview_url || null;
}

const FRAMEWORK_DEFAULTS: Record<
  HostingFrameworkId,
  {
    label: string;
    defaultBuildCommand: string;
    defaultOutputDir: string;
    description: string;
  }
> = {
  static: {
    label: 'Static HTML / CSS / JS',
    defaultBuildCommand: '',
    defaultOutputDir: '.',
    description: 'Pre-built static assets served directly with index.html.',
  },
  vite: {
    label: 'Vite (React / TS / SPA)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Vite bundler outputting production static assets to dist/.',
  },
  'react-cra': {
    label: 'React (Create React App)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'build',
    description: 'React scripts project outputting static build to build/.',
  },
  vue: {
    label: 'Vue (Vite / Vue CLI)',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Vue application outputting production bundle to dist/.',
  },
  svelte: {
    label: 'Svelte / SvelteKit Static',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'build',
    description: 'Svelte/SvelteKit project compiled with static adapter.',
  },
  astro: {
    label: 'Astro Static Site',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'dist',
    description: 'Astro project compiled to static HTML/CSS/JS in dist/.',
  },
  'nextjs-static': {
    label: 'Next.js Static Export',
    defaultBuildCommand: 'npm run build',
    defaultOutputDir: 'out',
    description: 'Next.js configured with output: "export" producing out/.',
  },
};

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'admin',
  'mail',
  'app',
  'auth',
  'cdn',
  'status',
  'support',
  'blog',
  'docs',
  'hosting',
  'onewall',
  'dashboard',
  'static',
  'assets',
  'ns1',
  'ns2',
]);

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
  '.bin',
  '.php',
  '.phtml',
  '.cgi',
  '.pl',
  '.rb',
  '.py',
  '.pyc',
  '.jar',
  '.war',
  '.sh',
]);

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

function getMissingProviderFields(
  provider: HostingProviderKind,
  hasCreds: boolean,
): string[] {
  if (provider === 'supabase-hosting' || hasCreds) return [];
  if (provider === 'netlify') return ['NETLIFY_ACCESS_TOKEN'];
  if (provider === 'vercel') return ['VERCEL_TOKEN'];
  return ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'];
}

function buildDefaultPublicConfig(row?: {
  active_provider?: string | null;
  base_domain?: string | null;
  max_upload_size_mb?: number | null;
  default_storage_quota_mb?: number | null;
  max_projects_per_user?: number | null;
  max_deployments_per_day?: number | null;
  auto_approve_websites?: boolean | null;
  allow_custom_domains?: boolean | null;
  build_timeout_seconds?: number | null;
  has_provider_credentials?: boolean | null;
  has_cloudflare_dns?: boolean | null;
} | null): PublicHostingConfig {
  const rawProvider = row?.active_provider;
  const rawHasCreds = Boolean(row?.has_provider_credentials);
  const activeProvider = (
    rawProvider === 'netlify' || rawProvider === 'vercel'
      ? rawProvider
      : rawProvider === 'cloudflare-pages' && rawHasCreds
        ? 'cloudflare-pages'
        : 'supabase-hosting'
  ) as HostingProviderKind;
  const hasCreds = activeProvider === 'supabase-hosting' ? true : rawHasCreds;
  const missingCredentialFields = getMissingProviderFields(activeProvider, hasCreds);

  return {
    baseDomain: row?.base_domain || 'onewall.online',
    activeProvider,
    providerConfigured: hasCreds,
    cloudflareDnsConfigured: Boolean(row?.has_cloudflare_dns),
    maxUploadSizeMb: Number(row?.max_upload_size_mb ?? 35),
    defaultStorageQuotaMb: Number(row?.default_storage_quota_mb ?? 250),
    maxProjectsPerUser: Number(row?.max_projects_per_user ?? 10),
    maxDeploymentsPerDay: Number(row?.max_deployments_per_day ?? 25),
    autoApproveWebsites: row?.auto_approve_websites ?? true,
    allowCustomDomains: row?.allow_custom_domains ?? true,
    buildTimeoutSeconds: Number(row?.build_timeout_seconds ?? 90),
    missingCredentialFields,
    supportedFrameworks: (Object.keys(FRAMEWORK_DEFAULTS) as HostingFrameworkId[]).map((id) => ({
      id,
      ...FRAMEWORK_DEFAULTS[id],
    })),
    runtimeAdapters: [
      {
        id: 'static-edge',
        label:
          activeProvider === 'supabase-hosting'
            ? 'Static Sites (Supabase Storage CDN)'
            : `Static & Jamstack Edge (${activeProvider})`,
        status: 'active',
        notes: 'HTML, CSS, JS, images, fonts, and pre-built SPA bundles served over HTTPS.',
      },
      {
        id: 'isolated-container',
        label: 'Isolated Backend Containers (Node.js / PHP / Python)',
        status: 'architecture-ready',
        notes: 'Dedicated container runner adapter for dynamic server-side apps.',
      },
    ],
  };
}

function mapApiUrlToEdgePath(apiUrl: string): string | null {
  if (apiUrl.startsWith('/api/hosting/')) {
    return apiUrl.slice('/api/hosting'.length);
  }
  if (apiUrl === '/api/hosting') {
    return '/';
  }
  if (apiUrl.startsWith('/api/admin/hosting/')) {
    return `/admin${apiUrl.slice('/api/admin/hosting'.length)}`;
  }
  return null;
}

function isSchemaMissingPostgrestError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(e.code || '').toUpperCase();
  const text = `${e.message || ''} ${e.details || ''} ${e.hint || ''}`.toLowerCase();
  return (
    code === '42P01' ||
    code === '42501' ||
    code === 'PGRST205' ||
    code === '42883' ||
    text.includes('does not exist') ||
    text.includes('permission denied') ||
    text.includes('could not find the table') ||
    text.includes('could not find the function') ||
    text.includes('schema cache')
  );
}

function throwSchemaMissingError(): never {
  throw new HostingApiError(
    'Hosting database tables or permissions are not set up yet. Run the latest Hosting SQL in Supabase Dashboard → SQL Editor.',
    { status: 503, code: 'HOSTING_SCHEMA_MISSING' },
  );
}

function throwEdgeFunctionRequiredError(actionLabel: string): never {
  throw new HostingApiError(
    `${actionLabel} requires the OneWall hosting backend. Deploy the "hosting-api" Edge Function in Supabase Dashboard → Edge Functions (or run OneWall's Node server).`,
    { status: 503, code: 'EDGE_FUNCTION_NOT_DEPLOYED' },
  );
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new HostingApiError('Please sign in to access OneWall Web Hosting.', { status: 401 });
  }
  return token;
}

async function getCurrentUserAndSession() {
  const { data: sessionData } = await supabase.auth.getSession();
  const sessionUser = sessionData.session?.user;
  if (sessionUser) {
    return {
      user: sessionUser,
      email: (sessionUser.email || '').trim().toLowerCase(),
    };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    throw new HostingApiError('Please sign in to access OneWall Web Hosting.', { status: 401 });
  }
  return {
    user: userData.user,
    email: (userData.user.email || '').trim().toLowerCase(),
  };
}

function tryParseJsonRecord(rawText: string): { isJson: boolean; data: Record<string, unknown> } {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    return { isJson: false, data: {} };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { isJson: true, data: parsed as Record<string, unknown> };
    }
    return { isJson: true, data: {} };
  } catch {
    return { isJson: false, data: {} };
  }
}

function isRouteUnavailableResponse(
  status: number,
  contentType: string,
  rawText: string,
  parsed: Record<string, unknown>,
  isJson: boolean,
): boolean {
  // Static SPA hosts (Cloudflare Pages / Vercel) often rewrite unknown `/api/*` routes to 200 index.html
  if (!isJson && (contentType.includes('text/html') || rawText.trimStart().startsWith('<'))) {
    return true;
  }
  if (status === 404 || status === 405) {
    const code = String(parsed.code || '').toUpperCase();
    const errText = String(parsed.error || parsed.message || '').toLowerCase();
    // Genuine business-level 404s from our backend
    if (
      isJson &&
      (errText.includes('project not found') ||
        errText.includes('domain not found') ||
        errText.includes('deployment not found'))
    ) {
      return false;
    }
    if (
      !isJson ||
      code === 'NOT_FOUND' ||
      errText.includes('requested function was not found') ||
      errText.startsWith('route not found') ||
      errText.includes('cannot ') ||
      Object.keys(parsed).length === 0
    ) {
      return true;
    }
  }
  return false;
}

function buildHostingErrorFromResponse(
  status: number,
  data: Record<string, unknown>,
): HostingApiError {
  return new HostingApiError(
    typeof data.error === 'string' && data.error
      ? data.error
      : typeof data.message === 'string' && data.message
        ? data.message
        : `Request failed (${status})`,
    {
      status,
      code: typeof data.code === 'string' ? data.code : undefined,
      provider: typeof data.provider === 'string' ? data.provider : undefined,
      missingFields: Array.isArray(data.missingFields)
        ? (data.missingFields as string[])
        : undefined,
      logs: Array.isArray(data.logs) ? (data.logs as HostedDeploymentLog[]) : undefined,
    },
  );
}

type TransportOutcome<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'fallback'; reason: string };

async function tryJsonFetch<T>(
  url: string,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    headers: Record<string, string>;
  },
): Promise<TransportOutcome<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    return { kind: 'fallback', reason: 'network-error' };
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  const { isJson, data } = tryParseJsonRecord(rawText);

  if (isRouteUnavailableResponse(res.status, contentType, rawText, data, isJson)) {
    return { kind: 'fallback', reason: `unavailable-${res.status}` };
  }

  if (!res.ok) {
    throw buildHostingErrorFromResponse(res.status, data);
  }

  return { kind: 'ok', data: data as T };
}

async function apiJsonRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
  } = {},
): Promise<T | null> {
  const method = options.method ?? 'GET';
  let token = '';
  if (options.requireAuth !== false) {
    token = await getAccessToken();
  } else {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token || '';
  }

  // Tier 1: Node Express server (`/api/hosting/*`)
  if (!expressUnavailable && !edgeConfirmedAvailable) {
    const expressHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) expressHeaders.Authorization = `Bearer ${token}`;

    const outcome = await tryJsonFetch<T>(url, {
      method,
      body: options.body,
      headers: expressHeaders,
    });
    if (outcome.kind === 'ok') {
      return outcome.data;
    }
    expressUnavailable = true;
  }

  // Tier 2: Supabase Edge Function (`hosting-api`)
  const edgePath = mapApiUrlToEdgePath(url);
  if (edgePath !== null) {
    const edgeHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLIC_KEY,
      Authorization: `Bearer ${token || SUPABASE_PUBLIC_KEY}`,
    };
    const outcome = await tryJsonFetch<T>(`${HOSTING_EDGE_BASE}${edgePath}`, {
      method,
      body: options.body,
      headers: edgeHeaders,
    });
    if (outcome.kind === 'ok') {
      edgeConfirmedAvailable = true;
      return outcome.data;
    }
  }

  // Tier 3 handled by caller via direct authenticated Supabase PostgREST / client inspection
  return null;
}

function sendXhrJson<T>(
  url: string,
  payload: unknown,
  headers: Record<string, string>,
  opts?: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<TransportOutcome<T>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    const abortHandler = () => {
      xhr.abort();
      reject(new HostingApiError('Upload cancelled by user.', { code: 'UPLOAD_ABORTED', status: 499 }));
    };

    if (opts?.signal) {
      if (opts.signal.aborted) {
        abortHandler();
        return;
      }
      opts.signal.addEventListener('abort', abortHandler, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        opts?.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      opts?.signal?.removeEventListener('abort', abortHandler);
      const rawText = xhr.responseText || '';
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      const { isJson, data } = tryParseJsonRecord(rawText);

      if (isRouteUnavailableResponse(xhr.status, contentType, rawText, data, isJson)) {
        resolve({ kind: 'fallback', reason: `unavailable-${xhr.status}` });
        return;
      }

      opts?.onProgress?.(100);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ kind: 'ok', data: data as T });
      } else {
        reject(buildHostingErrorFromResponse(xhr.status, data));
      }
    };

    xhr.onerror = () => {
      opts?.signal?.removeEventListener('abort', abortHandler);
      resolve({ kind: 'fallback', reason: 'xhr-network-error' });
    };

    xhr.send(JSON.stringify(payload));
  });
}

async function postJsonWithUploadProgress<T>(
  url: string,
  payload: unknown,
  opts?: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<T | null> {
  const token = await getAccessToken();

  if (!expressUnavailable && !edgeConfirmedAvailable) {
    const res = await sendXhrJson<T>(
      url,
      payload,
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      opts,
    );
    if (res.kind === 'ok') return res.data;
    expressUnavailable = true;
  }

  const edgePath = mapApiUrlToEdgePath(url);
  if (edgePath !== null) {
    const res = await sendXhrJson<T>(
      `${HOSTING_EDGE_BASE}${edgePath}`,
      payload,
      {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLIC_KEY,
        Authorization: `Bearer ${token}`,
      },
      opts,
    );
    if (res.kind === 'ok') {
      edgeConfirmedAvailable = true;
      return res.data;
    }
  }

  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function prepareDroppedItemsForUpload(
  fileList: File[],
  maxUploadMb: number,
): Promise<{
  mode: 'zip' | 'files';
  zipBase64?: string;
  zipName?: string;
  zipSize?: number;
  files?: QueuedUploadFile[];
}> {
  if (fileList.length === 0) {
    throw new Error('Select at least one file or ZIP archive.');
  }

  const maxBytes = maxUploadMb * 1024 * 1024;
  if (
    fileList.length === 1 &&
    (fileList[0].name.toLowerCase().endsWith('.zip') ||
      fileList[0].type === 'application/zip' ||
      fileList[0].type === 'application/x-zip-compressed')
  ) {
    const zipFile = fileList[0];
    if (zipFile.size > maxBytes) {
      throw new Error(`ZIP archive exceeds maximum allowed upload size of ${maxUploadMb} MB.`);
    }
    const buf = await zipFile.arrayBuffer();
    return {
      mode: 'zip',
      zipBase64: arrayBufferToBase64(buf),
      zipName: zipFile.name,
      zipSize: zipFile.size,
    };
  }

  let runningTotal = 0;
  const prepared: QueuedUploadFile[] = [];

  for (const file of fileList) {
    const relPath =
      ((file as File & { webkitRelativePath?: string; relativePath?: string }).webkitRelativePath ||
        (file as File & { relativePath?: string }).relativePath ||
        file.name).replace(/^\/+/, '');
    if (
      relPath.includes('node_modules/') ||
      relPath.includes('.git/') ||
      relPath.endsWith('.DS_Store')
    ) {
      continue;
    }
    runningTotal += file.size;
    if (runningTotal > maxBytes) {
      throw new Error(`Total upload size exceeds maximum limit of ${maxUploadMb} MB.`);
    }
    const buf = await file.arrayBuffer();
    prepared.push({
      path: relPath,
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      contentBase64: arrayBufferToBase64(buf),
    });
  }

  if (prepared.length === 0) {
    throw new Error('No publishable website files found in selection.');
  }

  return { mode: 'files', files: prepared };
}

export async function collectFilesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? []);
  const collected: File[] = [];

  const readEntry = async (entry: FileSystemEntry, prefix = ''): Promise<void> => {
    if (entry.isFile) {
      await new Promise<void>((resolve) => {
        (entry as FileSystemFileEntry).file(
          (f) => {
            Object.defineProperty(f, 'relativePath', {
              value: prefix ? `${prefix}/${f.name}` : f.name,
              configurable: true,
            });
            collected.push(f);
            resolve();
          },
          () => resolve(),
        );
      });
    } else if (entry.isDirectory) {
      if (entry.name === 'node_modules' || entry.name === '.git') return;
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const readAllBatches = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve) => {
            reader.readEntries(resolve, () => resolve([]));
          });
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };
      const children = await readAllBatches();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      for (const child of children) {
        await readEntry(child, nextPrefix);
      }
    }
  };

  let usedEntries = false;
  for (const item of items) {
    const webkitEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })
      .webkitGetAsEntry?.();
    if (webkitEntry) {
      usedEntries = true;
      await readEntry(webkitEntry, '');
    }
  }

  if (usedEntries && collected.length > 0) {
    return collected;
  }
  return Array.from(dt.files ?? []);
}

// ============================================================================
// Tier 3 Helpers (Client-side ZIP inspection + Direct Supabase PostgREST RLS)
// ============================================================================

function guessMimeFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'text/html';
    case 'css':
      return 'text/css';
    case 'js':
    case 'mjs':
      return 'application/javascript';
    case 'json':
      return 'application/json';
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'woff2':
      return 'font/woff2';
    case 'woff':
      return 'font/woff';
    default:
      return 'application/octet-stream';
  }
}

function sanitizeClientRelativePath(
  raw: string,
): { ok: true; path: string } | { ok: false; reason: string } {
  const norm = raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
  if (!norm || norm.endsWith('/')) return { ok: false, reason: 'Empty or directory entry' };
  if (/^[a-zA-Z]:/.test(norm)) return { ok: false, reason: 'Drive path blocked' };
  const segs = norm.split('/').filter(Boolean);
  for (const seg of segs) {
    if (seg === '.' || seg === '..') return { ok: false, reason: 'Path traversal ".." blocked' };
    if (seg === '.git' || seg === 'node_modules') {
      return { ok: false, reason: `Restricted folder "${seg}"` };
    }
    if (seg === '.env' || (seg.startsWith('.env.') && seg !== '.env.example')) {
      return { ok: false, reason: `Sensitive file "${seg}" blocked` };
    }
  }
  const fileName = segs[segs.length - 1];
  if (fileName === '.DS_Store' || fileName === 'Thumbs.db' || fileName.startsWith('._')) {
    return { ok: false, reason: 'metadata junk' };
  }
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `Executable "${ext}" blocked on static hosting` };
  }
  if (ext) {
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return { ok: false, reason: `Unsupported file extension "${ext}" blocked by static asset policy` };
    }
  } else if (!ALLOWED_EXTENSIONLESS.has(fileName.toLowerCase())) {
    return { ok: false, reason: `Extensionless file "${fileName}" is not permitted` };
  }
  return { ok: true, path: segs.join('/') };
}

function detectFrameworkClient(
  files: Array<{ path: string; size: number; mimeType: string }>,
  packageJsonText: string | null,
): FrameworkRecommendation {
  const pathSet = new Set(files.map((f) => f.path));

  if (!packageJsonText) {
    if (pathSet.has('dist/index.html')) {
      return {
        framework: 'static',
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: 'high',
        buildCommand: '',
        outputDirectory: 'dist',
        reason: 'Detected pre-built static bundle inside dist/index.html.',
      };
    }
    if (pathSet.has('build/index.html')) {
      return {
        framework: 'static',
        label: FRAMEWORK_DEFAULTS.static.label,
        confidence: 'high',
        buildCommand: '',
        outputDirectory: 'build',
        reason: 'Detected pre-built static bundle inside build/index.html.',
      };
    }
    return {
      framework: 'static',
      label: FRAMEWORK_DEFAULTS.static.label,
      confidence: pathSet.has('index.html') ? 'high' : 'fallback',
      buildCommand: '',
      outputDirectory: '.',
      reason: pathSet.has('index.html')
        ? 'Detected root index.html without package.json build pipeline.'
        : 'Defaulted to static site root directory.',
    };
  }

  try {
    const pkg = JSON.parse(packageJsonText) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

    if (deps.astro || files.some((f) => /^astro\.config\.(?:mjs|js|ts)$/.test(f.path))) {
      return {
        framework: 'astro',
        label: FRAMEWORK_DEFAULTS.astro.label,
        confidence: 'high',
        buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx astro build',
        outputDirectory: 'dist',
        reason: 'Detected Astro dependency/configuration.',
      };
    }
    if (deps.next || files.some((f) => /^next\.config\.(?:mjs|js|ts)$/.test(f.path))) {
      return {
        framework: 'nextjs-static',
        label: FRAMEWORK_DEFAULTS['nextjs-static'].label,
        confidence: 'high',
        buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx next build',
        outputDirectory: 'out',
        reason: 'Detected Next.js project; expects static export output in out/.',
      };
    }
    if (deps['@sveltejs/kit'] || deps.svelte) {
      return {
        framework: 'svelte',
        label: FRAMEWORK_DEFAULTS.svelte.label,
        confidence: 'high',
        buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
        outputDirectory: deps['@sveltejs/kit'] ? 'build' : 'dist',
        reason: 'Detected Svelte/SvelteKit dependencies.',
      };
    }
    if (deps.vue || deps['@vue/cli-service']) {
      return {
        framework: 'vue',
        label: FRAMEWORK_DEFAULTS.vue.label,
        confidence: 'high',
        buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
        outputDirectory: 'dist',
        reason: 'Detected Vue dependencies in package.json.',
      };
    }
    if (deps['react-scripts']) {
      return {
        framework: 'react-cra',
        label: FRAMEWORK_DEFAULTS['react-cra'].label,
        confidence: 'high',
        buildCommand: 'npm run build',
        outputDirectory: 'build',
        reason: 'Detected Create React App (react-scripts).',
      };
    }
    if (deps.vite || files.some((f) => /^vite\.config\.(?:mjs|js|ts)$/.test(f.path))) {
      return {
        framework: 'vite',
        label: FRAMEWORK_DEFAULTS.vite.label,
        confidence: 'high',
        buildCommand: pkg.scripts?.build ? 'npm run build' : 'npx vite build',
        outputDirectory: 'dist',
        reason: 'Detected Vite bundler configuration.',
      };
    }
    if (deps.react && pkg.scripts?.build) {
      return {
        framework: 'vite',
        label: FRAMEWORK_DEFAULTS.vite.label,
        confidence: 'medium',
        buildCommand: 'npm run build',
        outputDirectory: 'dist',
        reason: 'Detected React project with build script.',
      };
    }
  } catch {
    // fallback below
  }

  return {
    framework: 'static',
    label: FRAMEWORK_DEFAULTS.static.label,
    confidence: 'fallback',
    buildCommand: '',
    outputDirectory: pathSet.has('dist/index.html') ? 'dist' : '.',
    reason: 'General static or pre-built frontend workspace.',
  };
}

async function inspectArchiveLocally(payload: {
  zipBase64?: string;
  files?: QueuedUploadFile[];
}): Promise<ArchiveInspectionResult> {
  const blockedFiles: Array<{ path: string; reason: string }> = [];
  const warnings: string[] = [];
  const raw: Array<{ path: string; size: number; mimeType: string; bytes?: Uint8Array }> = [];

  const decodeBase64 = (b64: string): Uint8Array => {
    const clean = b64.includes(',') ? b64.split(',').pop() || '' : b64;
    const bin = atob(clean);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
    return arr;
  };

  if (payload.zipBase64) {
    const zipBytes = decodeBase64(payload.zipBase64);
    const zip = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
    let expandedBytes = 0;
    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir || name.startsWith('__MACOSX/')) continue;
      const check = sanitizeClientRelativePath(name);
      if (!check.ok) {
        if (check.reason !== 'metadata junk') {
          blockedFiles.push({ path: name, reason: check.reason });
        }
        continue;
      }
      const bytes = await entry.async('uint8array');
      expandedBytes += bytes.length;
      if (expandedBytes > 120 * 1024 * 1024) {
        throw new HostingApiError('ZIP bomb safety limit exceeded (120 MB unpacked max).', {
          status: 400,
        });
      }
      raw.push({
        path: check.path,
        size: bytes.length,
        mimeType: guessMimeFromPath(check.path),
        bytes,
      });
    }
  } else if (Array.isArray(payload.files)) {
    for (const item of payload.files) {
      const check = sanitizeClientRelativePath(item.path);
      if (!check.ok) {
        if (check.reason !== 'metadata junk') {
          blockedFiles.push({ path: item.path, reason: check.reason });
        }
        continue;
      }
      const bytes = item.contentBase64 ? decodeBase64(item.contentBase64) : undefined;
      raw.push({
        path: check.path,
        size: bytes ? bytes.length : item.size,
        mimeType: item.mimeType || guessMimeFromPath(check.path),
        bytes,
      });
    }
  }

  // Strip shared wrapper folder if every file sits inside a single top-level directory
  let normalized = raw;
  if (raw.length > 0 && !raw.some((f) => !f.path.includes('/'))) {
    const firstRoot = raw[0].path.split('/')[0];
    if (firstRoot && raw.every((f) => f.path.startsWith(`${firstRoot}/`))) {
      normalized = raw.map((f) => ({
        ...f,
        path: f.path.slice(firstRoot.length + 1),
      }));
    }
  }

  if (blockedFiles.length > 0) {
    warnings.push(`${blockedFiles.length} blocked or restricted file(s) skipped by security scan.`);
  }

  let pkgJsonText: string | null = null;
  const pkgItem = normalized.find((f) => f.path === 'package.json');
  if (pkgItem?.bytes) {
    pkgJsonText = new TextDecoder().decode(pkgItem.bytes);
  }

  const fileList = normalized.map((f) => ({
    path: f.path,
    size: f.size,
    mimeType: f.mimeType,
  }));

  const recommendation = detectFrameworkClient(fileList, pkgJsonText);
  const totalBytes = fileList.reduce((sum, f) => sum + f.size, 0);

  return {
    fileCount: fileList.length,
    totalBytes,
    hasPackageJson: Boolean(pkgItem),
    hasIndexHtml: fileList.some((f) => f.path.toLowerCase().endsWith('index.html')),
    recommendation,
    warnings,
    blockedFiles,
    files: fileList.slice(0, 1200),
  };
}

function normalizeHostedProject(row: Record<string, unknown>): HostedProject {
  const prodUrl = typeof row.production_url === 'string' ? row.production_url : null;
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    owner_email: typeof row.owner_email === 'string' ? row.owner_email : undefined,
    owner_name: typeof row.owner_name === 'string' ? row.owner_name : undefined,
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    subdomain: String(row.subdomain || ''),
    description: String(row.description || ''),
    framework: (row.framework as HostingFrameworkId) || 'static',
    build_command: String(row.build_command || ''),
    output_directory: String(row.output_directory || '.'),
    status: (row.status as HostingProjectStatus) || 'active',
    is_published: typeof row.is_published === 'boolean' ? row.is_published : Boolean(prodUrl),
    production_url: prodUrl,
    preview_url: typeof row.preview_url === 'string' ? row.preview_url : null,
    active_deployment_id:
      typeof row.active_deployment_id === 'string' ? row.active_deployment_id : null,
    storage_bytes: Number(row.storage_bytes || 0),
    env_vars_masked: Array.isArray(row.env_vars_masked)
      ? (row.env_vars_masked as HostedProject['env_vars_masked'])
      : [],
    moderation_reason: typeof row.moderation_reason === 'string' ? row.moderation_reason : null,
    last_deployed_at: typeof row.last_deployed_at === 'string' ? row.last_deployed_at : null,
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  };
}

async function fetchDirectPublicHostingConfig(): Promise<PublicHostingConfig> {
  const { data, error } = await supabase.rpc('onewall_public_hosting_config');
  if (error) {
    if (isSchemaMissingPostgrestError(error)) {
      throwSchemaMissingError();
    }
    return buildDefaultPublicConfig(null);
  }
  return buildDefaultPublicConfig((data as Record<string, unknown> | null) ?? null);
}

// ============================================================================
// Public & Authenticated User API
// ============================================================================

export async function fetchPublicHostingConfig(): Promise<PublicHostingConfig> {
  const remote = await apiJsonRequest<PublicHostingConfig>('/api/hosting/config', {
    requireAuth: false,
  });
  if (remote) return remote;
  return await fetchDirectPublicHostingConfig();
}

export async function fetchHostingDashboard(): Promise<HostingDashboardBundle> {
  const remote = await apiJsonRequest<HostingDashboardBundle>('/api/hosting/dashboard');
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const [config, projRes, depRes, domRes, usageRes, filesRes, logsRes] = await Promise.all([
    fetchDirectPublicHostingConfig(),
    supabase
      .from('hosted_projects')
      .select(
        'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
      )
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('hosted_deployments')
      .select('*')
      .eq('user_id', user.id)
      .neq('status', 'deleted')
      .order('created_at', { ascending: false }),
    supabase
      .from('hosted_domains')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase.from('hosted_usage').select('*').eq('user_id', user.id),
    supabase.from('hosted_project_files').select('*').eq('user_id', user.id),
    supabase
      .from('hosted_deployment_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  const firstError =
    projRes.error || depRes.error || domRes.error || usageRes.error || filesRes.error || logsRes.error;
  if (firstError) {
    if (isSchemaMissingPostgrestError(firstError)) {
      throwSchemaMissingError();
    }
    throw new HostingApiError(firstError.message, { status: 400 });
  }

  const filesByProject: Record<string, HostedProjectFile[]> = {};
  for (const row of (filesRes.data ?? []) as HostedProjectFile[]) {
    if (!filesByProject[row.project_id]) filesByProject[row.project_id] = [];
    filesByProject[row.project_id].push(row);
  }

  return {
    config,
    projects: ((projRes.data ?? []) as Array<Record<string, unknown>>).map(normalizeHostedProject),
    deployments: (depRes.data ?? []) as HostedDeployment[],
    domains: (domRes.data ?? []) as HostedDomain[],
    usage: (usageRes.data ?? []) as HostedUsage[],
    filesByProject,
    recentLogs: (logsRes.data ?? []) as HostedDeploymentLog[],
  };
}

export async function checkSubdomainAvailability(
  slug: string,
  excludeProjectId?: string,
): Promise<{ available: boolean; slug: string; subdomain: string; reason: string | null }> {
  const qs = new URLSearchParams({ slug });
  if (excludeProjectId) qs.set('excludeProjectId', excludeProjectId);
  const remote = await apiJsonRequest<{
    available: boolean;
    slug: string;
    subdomain: string;
    reason: string | null;
  }>(`/api/hosting/subdomain-check?${qs.toString()}`);
  if (remote) return remote;

  const clean = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const config = await fetchDirectPublicHostingConfig();
  const baseDomain = config.baseDomain || 'onewall.online';

  if (clean.length < 3 || clean.length > 48) {
    return {
      available: false,
      slug: clean,
      subdomain: clean ? `${clean}.${baseDomain}` : '',
      reason: 'Subdomain must be 3 to 48 lowercase alphanumeric characters or hyphens.',
    };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(clean) || clean.includes('--')) {
    return {
      available: false,
      slug: clean,
      subdomain: `${clean}.${baseDomain}`,
      reason: 'Use letters, numbers, and single hyphens only.',
    };
  }
  if (RESERVED_SUBDOMAINS.has(clean)) {
    return {
      available: false,
      slug: clean,
      subdomain: `${clean}.${baseDomain}`,
      reason: `"${clean}" is a reserved OneWall subdomain.`,
    };
  }

  const rpcRes = await supabase.rpc('onewall_check_subdomain_available', { p_slug: clean });
  if (!rpcRes.error && typeof rpcRes.data === 'boolean') {
    return {
      available: rpcRes.data,
      slug: clean,
      subdomain: `${clean}.${baseDomain}`,
      reason: rpcRes.data ? null : `Subdomain "${clean}.${baseDomain}" is already taken.`,
    };
  }

  const { data: existing } = await supabase
    .from('hosted_projects')
    .select('id')
    .eq('slug', clean)
    .maybeSingle();
  const taken = Boolean(existing && existing.id !== excludeProjectId);

  return {
    available: !taken,
    slug: clean,
    subdomain: `${clean}.${baseDomain}`,
    reason: taken ? `Subdomain "${clean}.${baseDomain}" is already taken.` : null,
  };
}

export async function inspectArchiveUpload(
  payload: { zipBase64?: string; files?: QueuedUploadFile[] },
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<ArchiveInspectionResult> {
  const remote = await postJsonWithUploadProgress<ArchiveInspectionResult>(
    '/api/hosting/inspect-archive',
    payload,
    opts,
  );
  if (remote) return remote;
  opts?.onProgress?.(60);
  const inspected = await inspectArchiveLocally(payload);
  opts?.onProgress?.(100);
  return inspected;
}

export async function createHostedProject(payload: {
  name: string;
  slug: string;
  description: string;
  framework: HostingFrameworkId;
  build_command: string;
  output_directory: string;
  env_vars?: ProjectEnvVarInput[];
}): Promise<{ project: HostedProject }> {
  const remote = await apiJsonRequest<{ project: HostedProject }>('/api/hosting/projects', {
    method: 'POST',
    body: payload,
  });
  if (remote) return remote;

  if (payload.env_vars && payload.env_vars.some((v) => v.key.trim() && v.value.trim())) {
    throwEdgeFunctionRequiredError('Saving encrypted environment variables');
  }

  const { user, email } = await getCurrentUserAndSession();
  const config = await fetchDirectPublicHostingConfig();
  const slugCheck = await checkSubdomainAvailability(payload.slug || payload.name);
  if (!slugCheck.available) {
    throw new HostingApiError(slugCheck.reason || 'Subdomain is unavailable.', { status: 409 });
  }

  const { data: created, error } = await supabase
    .from('hosted_projects')
    .insert({
      user_id: user.id,
      owner_email: email,
      owner_name:
        (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
        email.split('@')[0] ||
        'Member',
      name: payload.name.trim(),
      slug: slugCheck.slug,
      subdomain: slugCheck.subdomain,
      description: payload.description.trim(),
      framework: payload.framework,
      build_command: payload.build_command,
      output_directory: payload.output_directory || '.',
      status: config.autoApproveWebsites ? 'active' : 'pending_review',
    })
    .select(
      'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    if (error.code === '23505') {
      throw new HostingApiError(`Subdomain "${slugCheck.subdomain}" is already taken.`, {
        status: 409,
      });
    }
    throw new HostingApiError(error.message, { status: 400 });
  }

  const token = `onewall-sub-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const dnsTarget =
    config.activeProvider === 'supabase-hosting'
      ? 'cname.onewall.online'
      : `onewall-${slugCheck.slug}.pages.dev`;

  await Promise.all([
    supabase.from('hosted_domains').insert({
      project_id: created.id,
      user_id: user.id,
      domain: slugCheck.subdomain,
      domain_type: 'subdomain',
      verified: true,
      verification_token: token,
      dns_target: dnsTarget,
      ssl_status: 'active',
    }),
    supabase.from('hosted_usage').insert({
      project_id: created.id,
      user_id: user.id,
    }),
  ]);

  return { project: normalizeHostedProject(created as Record<string, unknown>) };
}

export async function updateHostedProject(
  projectId: string,
  payload: {
    name?: string;
    description?: string;
    framework?: HostingFrameworkId;
    build_command?: string;
    output_directory?: string;
    env_vars?: ProjectEnvVarInput[];
  },
): Promise<{ project: HostedProject }> {
  const remote = await apiJsonRequest<{ project: HostedProject }>(
    `/api/hosting/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
  if (remote) return remote;

  if (
    payload.env_vars &&
    payload.env_vars.some((v) => v.key.trim() && v.value.trim() && v.value !== '__KEEP_EXISTING__')
  ) {
    throwEdgeFunctionRequiredError('Updating encrypted environment variables');
  }

  const { user } = await getCurrentUserAndSession();
  const patch: Record<string, unknown> = {};
  if (payload.name !== undefined) patch.name = payload.name;
  if (payload.description !== undefined) patch.description = payload.description;
  if (payload.framework !== undefined) patch.framework = payload.framework;
  if (payload.build_command !== undefined) patch.build_command = payload.build_command;
  if (payload.output_directory !== undefined) patch.output_directory = payload.output_directory;

  const { data: updated, error } = await supabase
    .from('hosted_projects')
    .update(patch)
    .eq('id', projectId)
    .eq('user_id', user.id)
    .select(
      'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { project: normalizeHostedProject(updated as Record<string, unknown>) };
}

export async function deleteHostedProject(projectId: string): Promise<{ deleted: boolean }> {
  const remote = await apiJsonRequest<{ deleted: boolean }>(
    `/api/hosting/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
    },
  );
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const { error } = await supabase
    .from('hosted_projects')
    .delete()
    .eq('id', projectId)
    .eq('user_id', user.id);

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }
  return { deleted: true };
}

export async function deployHostedProject(
  projectId: string,
  payload: {
    environment: DeploymentEnvironment;
    framework?: HostingFrameworkId;
    build_command?: string;
    output_directory?: string;
    zipBase64?: string;
    files?: QueuedUploadFile[];
    useLastSource?: boolean;
  },
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<{
  deployment: HostedDeployment;
  project: HostedProject | null;
  logs: HostedDeploymentLog[];
}> {
  const remote = await postJsonWithUploadProgress<{
    deployment: HostedDeployment;
    project: HostedProject | null;
    logs: HostedDeploymentLog[];
  }>(`/api/hosting/projects/${encodeURIComponent(projectId)}/deploy`, payload, opts);
  if (remote) return remote;

  throwEdgeFunctionRequiredError('Publishing live deployments');
}

export async function rollbackDeployment(deploymentId: string): Promise<{
  deployment: HostedDeployment;
  logs: HostedDeploymentLog[];
}> {
  const remote = await apiJsonRequest<{
    deployment: HostedDeployment;
    logs: HostedDeploymentLog[];
  }>(`/api/hosting/deployments/${encodeURIComponent(deploymentId)}/rollback`, {
    method: 'POST',
  });
  if (remote) return remote;

  throwEdgeFunctionRequiredError('Deployment rollback');
}

export async function unpublishHostedProject(projectId: string): Promise<{ project: HostedProject | null }> {
  const remote = await apiJsonRequest<{ project: HostedProject | null }>(
    `/api/hosting/projects/${encodeURIComponent(projectId)}/unpublish`,
    {
      method: 'POST',
    },
  );
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const { data: proj } = await supabase
    .from('hosted_projects')
    .select('id, slug')
    .eq('id', projectId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (proj) {
    const prodPrefix = `${user.id}/${proj.slug}/production`;
    const { data: listed } = await supabase.storage.from('hosted-websites').list(prodPrefix, { limit: 1000 });
    if (listed && listed.length > 0) {
      const toRemove = listed.filter((item) => item.id).map((item) => `${prodPrefix}/${item.name}`);
      if (toRemove.length > 0) {
        await supabase.storage.from('hosted-websites').remove(toRemove);
      }
    }
  }

  const { data: updated, error } = await supabase
    .from('hosted_projects')
    .update({ is_published: false, production_url: null })
    .eq('id', projectId)
    .eq('user_id', user.id)
    .select(
      'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { project: normalizeHostedProject(updated as Record<string, unknown>) };
}

export async function publishHostedProject(projectId: string): Promise<{ project: HostedProject | null }> {
  const remote = await apiJsonRequest<{ project: HostedProject | null }>(
    `/api/hosting/projects/${encodeURIComponent(projectId)}/publish`,
    {
      method: 'POST',
    },
  );
  if (remote) return remote;

  throwEdgeFunctionRequiredError('Publishing website live');
}

export async function fetchDeploymentLogs(
  deploymentId: string,
): Promise<{ logs: HostedDeploymentLog[] }> {
  const remote = await apiJsonRequest<{ logs: HostedDeploymentLog[] }>(
    `/api/hosting/deployments/${encodeURIComponent(deploymentId)}/logs`,
  );
  if (remote) return remote;

  await getCurrentUserAndSession();
  const { data, error } = await supabase
    .from('hosted_deployment_logs')
    .select('*')
    .eq('deployment_id', deploymentId)
    .order('step_number', { ascending: true });

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { logs: (data ?? []) as HostedDeploymentLog[] };
}

export async function deleteHostedDeployment(deploymentId: string): Promise<{ deleted: boolean }> {
  const remote = await apiJsonRequest<{ deleted: boolean }>(
    `/api/hosting/deployments/${encodeURIComponent(deploymentId)}`,
    {
      method: 'DELETE',
    },
  );
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const { error } = await supabase
    .from('hosted_deployments')
    .update({ status: 'deleted' })
    .eq('id', deploymentId)
    .eq('user_id', user.id);

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }
  return { deleted: true };
}

export async function addCustomDomain(
  projectId: string,
  domain: string,
): Promise<{ domain: HostedDomain }> {
  const remote = await apiJsonRequest<{ domain: HostedDomain }>(
    `/api/hosting/projects/${encodeURIComponent(projectId)}/domains`,
    {
      method: 'POST',
      body: { domain },
    },
  );
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const cleanDomain = domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(cleanDomain)) {
    throw new HostingApiError('Enter a valid hostname (e.g. portfolio.example.com).', {
      status: 400,
    });
  }

  const { data: proj, error: projErr } = await supabase
    .from('hosted_projects')
    .select('slug')
    .eq('id', projectId)
    .eq('user_id', user.id)
    .single();
  if (projErr || !proj) {
    throw new HostingApiError('Project not found.', { status: 404 });
  }

  const config = await fetchDirectPublicHostingConfig();
  const dnsTarget =
    config.activeProvider === 'supabase-hosting'
      ? 'cname.onewall.online'
      : `onewall-${proj.slug}.pages.dev`;

  const { data: dom, error } = await supabase
    .from('hosted_domains')
    .insert({
      project_id: projectId,
      user_id: user.id,
      domain: cleanDomain,
      domain_type: 'custom',
      verified: false,
      verification_token: `onewall-verify-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      dns_target: dnsTarget,
      ssl_status: 'pending',
    })
    .select('*')
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    if (error.code === '23505') {
      throw new HostingApiError(`Domain "${cleanDomain}" is already registered.`, { status: 409 });
    }
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { domain: dom as HostedDomain };
}

export async function verifyHostedDomain(domainId: string): Promise<{
  verified: boolean;
  domain: HostedDomain;
  diagnostics?: {
    txtFound: boolean;
    cnameFound: boolean;
    expectedTxtHost: string;
    expectedTxtValue: string;
    expectedCnameTarget: string;
  };
}> {
  const remote = await apiJsonRequest<{
    verified: boolean;
    domain: HostedDomain;
    diagnostics?: {
      txtFound: boolean;
      cnameFound: boolean;
      expectedTxtHost: string;
      expectedTxtValue: string;
      expectedCnameTarget: string;
    };
  }>(`/api/hosting/domains/${encodeURIComponent(domainId)}/verify`, {
    method: 'POST',
  });
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const { data: dom, error: domErr } = await supabase
    .from('hosted_domains')
    .select('*')
    .eq('id', domainId)
    .eq('user_id', user.id)
    .single();
  if (domErr || !dom) {
    throw new HostingApiError('Domain not found.', { status: 404 });
  }

  const expectedTxtHost = `_onewall-verification.${dom.domain}`;
  let txtFound = false;
  let cnameFound = false;

  try {
    const [txtRes, cnameRes] = await Promise.all([
      fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(expectedTxtHost)}&type=TXT`,
        { headers: { Accept: 'application/dns-json' } },
      ),
      fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(dom.domain)}&type=CNAME`, {
        headers: { Accept: 'application/dns-json' },
      }),
    ]);
    const txtJson = (await txtRes.json().catch(() => ({}))) as { Answer?: Array<{ data?: string }> };
    const cnameJson = (await cnameRes.json().catch(() => ({}))) as {
      Answer?: Array<{ data?: string }>;
    };
    const txtAnswers = (txtJson.Answer || []).map((a) => String(a.data || ''));
    const cnameAnswers = (cnameJson.Answer || []).map((a) => String(a.data || ''));
    txtFound = txtAnswers.some((t) => t.includes(String(dom.verification_token)));
    cnameFound = cnameAnswers.some((c) =>
      c.toLowerCase().includes(String(dom.dns_target).toLowerCase()),
    );
  } catch {
    throw new HostingApiError('Could not reach DNS resolver. Try again in a moment.', {
      status: 503,
    });
  }

  const verified = txtFound && cnameFound;
  const { data: updated, error: updErr } = await supabase
    .from('hosted_domains')
    .update({
      verified,
      ssl_status: verified ? 'active' : 'pending',
      last_checked_at: new Date().toISOString(),
    })
    .eq('id', dom.id)
    .select('*')
    .single();

  if (updErr || !updated) {
    throw new HostingApiError(updErr?.message || 'Could not update domain verification state.', {
      status: 400,
    });
  }

  return {
    verified,
    domain: updated as HostedDomain,
    diagnostics: {
      txtFound,
      cnameFound,
      expectedTxtHost,
      expectedTxtValue: String(dom.verification_token),
      expectedCnameTarget: String(dom.dns_target),
    },
  };
}

export async function deleteHostedDomain(domainId: string): Promise<{ deleted: boolean }> {
  const remote = await apiJsonRequest<{ deleted: boolean }>(
    `/api/hosting/domains/${encodeURIComponent(domainId)}`,
    {
      method: 'DELETE',
    },
  );
  if (remote) return remote;

  const { user } = await getCurrentUserAndSession();
  const { error } = await supabase
    .from('hosted_domains')
    .delete()
    .eq('id', domainId)
    .eq('user_id', user.id)
    .eq('domain_type', 'custom');

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }
  return { deleted: true };
}

// ============================================================================
// Admin API Helpers
// ============================================================================

async function assertAdminEmail(): Promise<void> {
  const { email } = await getCurrentUserAndSession();
  if (email !== OWNER_EMAIL) {
    throw new HostingApiError('Administrator privileges required.', { status: 403 });
  }
}

function buildAdminSettingsSnapshot(row?: Record<string, unknown> | null): AdminHostingSettingsSnapshot {
  const rawProvider = row?.active_provider;
  const rawHasCreds = Boolean(row?.has_provider_credentials);
  const provider = (
    rawProvider === 'netlify' || rawProvider === 'vercel'
      ? rawProvider
      : rawProvider === 'cloudflare-pages' && rawHasCreds
        ? 'cloudflare-pages'
        : 'supabase-hosting'
  ) as HostingProviderKind;
  return {
    active_provider: provider,
    base_domain: typeof row?.base_domain === 'string' ? row.base_domain : 'onewall.online',
    max_upload_size_mb: Number(row?.max_upload_size_mb ?? 35),
    default_storage_quota_mb: Number(row?.default_storage_quota_mb ?? 250),
    max_projects_per_user: Number(row?.max_projects_per_user ?? 10),
    max_deployments_per_day: Number(row?.max_deployments_per_day ?? 25),
    auto_approve_websites:
      typeof row?.auto_approve_websites === 'boolean' ? row.auto_approve_websites : true,
    allow_custom_domains:
      typeof row?.allow_custom_domains === 'boolean' ? row.allow_custom_domains : true,
    build_timeout_seconds: Number(row?.build_timeout_seconds ?? 90),
    credentials_status: {
      providerConfigured: provider === 'supabase-hosting' || rawHasCreds,
      cloudflareDnsConfigured: Boolean(row?.has_cloudflare_dns),
      cloudflareAccountIdMasked: null,
      cloudflareApiTokenMasked: null,
      cloudflareZoneIdMasked: null,
      netlifyAccessTokenMasked: null,
      vercelTokenMasked: null,
      vercelTeamIdMasked: null,
      updatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null,
    },
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export async function adminFetchHostingOverview(): Promise<AdminHostingOverviewBundle> {
  const remote = await apiJsonRequest<AdminHostingOverviewBundle>('/api/admin/hosting/dashboard');
  if (remote) return remote;

  await assertAdminEmail();
  const [settingsRes, projRes, depRes, domRes, usageRes, logsRes] = await Promise.all([
    // NEVER select `provider_credentials_encrypted` in browser queries
    supabase
      .from('hosting_settings')
      .select(
        'id, active_provider, base_domain, max_upload_size_mb, default_storage_quota_mb, max_projects_per_user, max_deployments_per_day, auto_approve_websites, allow_custom_domains, build_timeout_seconds, has_provider_credentials, has_cloudflare_dns, updated_at',
      )
      .eq('id', 'global')
      .maybeSingle(),
    supabase
      .from('hosted_projects')
      .select(
        'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
      )
      .order('updated_at', { ascending: false }),
    supabase
      .from('hosted_deployments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('hosted_domains').select('*').order('created_at', { ascending: false }),
    supabase.from('hosted_usage').select('*'),
    supabase
      .from('hosted_deployment_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(400),
  ]);

  const firstError =
    settingsRes.error ||
    projRes.error ||
    depRes.error ||
    domRes.error ||
    usageRes.error ||
    logsRes.error;
  if (firstError) {
    if (isSchemaMissingPostgrestError(firstError)) throwSchemaMissingError();
    throw new HostingApiError(firstError.message, { status: 400 });
  }

  const projects = ((projRes.data ?? []) as Array<Record<string, unknown>>).map(
    normalizeHostedProject,
  );
  const deployments = (depRes.data ?? []) as HostedDeployment[];
  const domains = (domRes.data ?? []) as HostedDomain[];
  const usage = (usageRes.data ?? []) as HostedUsage[];
  const recentLogs = (logsRes.data ?? []) as HostedDeploymentLog[];

  return {
    settings: buildAdminSettingsSnapshot(settingsRes.data as Record<string, unknown> | null),
    projects,
    deployments,
    domains,
    usage,
    recentLogs,
    totals: {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'active').length,
      suspendedProjects: projects.filter((p) => p.status === 'suspended').length,
      pendingProjects: projects.filter((p) => p.status === 'pending_review').length,
      totalDeployments: deployments.length,
      failedDeployments: deployments.filter((d) => d.status === 'failed').length,
      totalStorageBytes: projects.reduce((s, p) => s + Number(p.storage_bytes || 0), 0),
      totalBandwidthBytes: usage.reduce((s, u) => s + Number(u.bandwidth_bytes || 0), 0),
      verifiedCustomDomains: domains.filter((d) => d.domain_type === 'custom' && d.verified).length,
    },
  };
}

export async function adminUpdateHostingSettings(payload: {
  active_provider?: HostingProviderKind;
  base_domain?: string;
  max_upload_size_mb?: number;
  default_storage_quota_mb?: number;
  max_projects_per_user?: number;
  max_deployments_per_day?: number;
  auto_approve_websites?: boolean;
  allow_custom_domains?: boolean;
  build_timeout_seconds?: number;
}): Promise<{ settings: AdminHostingSettingsSnapshot }> {
  const remote = await apiJsonRequest<{ settings: AdminHostingSettingsSnapshot }>(
    '/api/admin/hosting/settings',
    { method: 'PATCH', body: payload },
  );
  if (remote) return remote;

  await assertAdminEmail();
  const { user } = await getCurrentUserAndSession();
  const { data: updated, error } = await supabase
    .from('hosting_settings')
    .upsert({
      id: 'global',
      ...payload,
      ...(payload.active_provider === 'supabase-hosting'
        ? { has_provider_credentials: true }
        : {}),
      updated_by: user.id,
    })
    .select(
      'id, active_provider, base_domain, max_upload_size_mb, default_storage_quota_mb, max_projects_per_user, max_deployments_per_day, auto_approve_websites, allow_custom_domains, build_timeout_seconds, has_provider_credentials, has_cloudflare_dns, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return {
    settings: buildAdminSettingsSnapshot(updated as Record<string, unknown>),
  };
}

export async function adminUpdateHostingCredentials(payload: {
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  cloudflareZoneId?: string;
  netlifyAccessToken?: string;
  vercelToken?: string;
  vercelTeamId?: string;
}): Promise<{ settings: AdminHostingSettingsSnapshot }> {
  const remote = await apiJsonRequest<{ settings: AdminHostingSettingsSnapshot }>(
    '/api/admin/hosting/credentials',
    { method: 'PUT', body: payload },
  );
  if (remote) return remote;

  // Credentials MUST ONLY be encrypted & stored server-side (Express or Supabase Edge Function)
  throwEdgeFunctionRequiredError('Encrypting and saving hosting provider credentials');
}

export async function adminModerateHostedProject(
  projectId: string,
  status: HostingProjectStatus,
  reason?: string,
): Promise<{ project: HostedProject }> {
  const remote = await apiJsonRequest<{ project: HostedProject }>(
    `/api/admin/hosting/projects/${encodeURIComponent(projectId)}/moderation`,
    {
      method: 'PATCH',
      body: { status, reason },
    },
  );
  if (remote) return remote;

  await assertAdminEmail();
  const { data: updated, error } = await supabase
    .from('hosted_projects')
    .update({
      status,
      moderation_reason:
        status === 'suspended' ? reason || 'Suspended by administrator' : null,
    })
    .eq('id', projectId)
    .select(
      'id, user_id, owner_email, owner_name, name, slug, subdomain, description, framework, build_command, output_directory, status, is_published, production_url, preview_url, active_deployment_id, storage_bytes, moderation_reason, last_deployed_at, created_at, updated_at',
    )
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { project: normalizeHostedProject(updated as Record<string, unknown>) };
}

export async function adminDeleteHostedProject(projectId: string): Promise<{ deleted: boolean }> {
  const remote = await apiJsonRequest<{ deleted: boolean }>(
    `/api/admin/hosting/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
    },
  );
  if (remote) return remote;

  await assertAdminEmail();
  const { error } = await supabase.from('hosted_projects').delete().eq('id', projectId);
  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }
  return { deleted: true };
}

export async function adminForceVerifyDomain(
  domainId: string,
  verified: boolean,
): Promise<{ domain: HostedDomain }> {
  const remote = await apiJsonRequest<{ domain: HostedDomain }>(
    `/api/admin/hosting/domains/${encodeURIComponent(domainId)}/force-verify`,
    {
      method: 'POST',
      body: { verified },
    },
  );
  if (remote) return remote;

  await assertAdminEmail();
  const { data: dom, error } = await supabase
    .from('hosted_domains')
    .update({
      verified,
      ssl_status: verified ? 'active' : 'pending',
      last_checked_at: new Date().toISOString(),
    })
    .eq('id', domainId)
    .select('*')
    .single();

  if (error) {
    if (isSchemaMissingPostgrestError(error)) throwSchemaMissingError();
    throw new HostingApiError(error.message, { status: 400 });
  }

  return { domain: dom as HostedDomain };
}
