import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type {
  AdminHostingSettingsSnapshot,
  HostedDeployment,
  HostedDeploymentLog,
  HostedDomain,
  HostedProject,
  HostedProjectFile,
  HostedUsage,
  HostingFrameworkId,
  HostingProviderKind,
  ProjectEnvVarInput,
  ProjectEnvVarMasked,
  PublicHostingConfig,
} from '../../src/types/hosting';
import {
  getEnvFallbackCredentials,
  getHostingAdapter,
  mergeCredentials,
  type ProviderCredentialsBundle,
} from './adapters';
import { FRAMEWORK_DEFAULTS } from './frameworkDetector';
import {
  decryptSecretJson,
  encryptSecretJson,
  maskSecretValue,
  type ValidatedArchiveFile,
} from './security';

const STATE_FILE_PATH = path.resolve(process.cwd(), '.onewall-hosting-state.json');
const ARTIFACT_CACHE_DIR = path.resolve(process.cwd(), '.onewall-hosting-artifacts');

const SUPABASE_BASE_URL =
  process.env.SUPABASE_URL?.trim() || 'https://qmgewvlufdezdtcmvudj.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_IUM8aHgeC1vEC2icBp5S0Q_oQMoErDH';

interface StoredSettingsRecord {
  active_provider: HostingProviderKind;
  base_domain: string;
  max_upload_size_mb: number;
  default_storage_quota_mb: number;
  max_projects_per_user: number;
  max_deployments_per_day: number;
  auto_approve_websites: boolean;
  allow_custom_domains: boolean;
  build_timeout_seconds: number;
  provider_credentials_encrypted: string | null;
  credentials_updated_at: string | null;
  updated_at: string;
}

interface StoredProjectInternal extends Omit<HostedProject, 'env_vars_masked'> {
  env_vars_encrypted: string | null;
  env_vars_updated_at: Record<string, string>;
}

interface PersistedHostingStore {
  settings: StoredSettingsRecord;
  projects: StoredProjectInternal[];
  deployments: HostedDeployment[];
  files: HostedProjectFile[];
  domains: HostedDomain[];
  usage: HostedUsage[];
  logs: HostedDeploymentLog[];
}

const DEFAULT_SETTINGS: StoredSettingsRecord = {
  active_provider: 'supabase-hosting',
  base_domain: 'onewall.online',
  max_upload_size_mb: 35,
  default_storage_quota_mb: 250,
  max_projects_per_user: 10,
  max_deployments_per_day: 25,
  auto_approve_websites: true,
  allow_custom_domains: true,
  build_timeout_seconds: 90,
  provider_credentials_encrypted: null,
  credentials_updated_at: null,
  updated_at: new Date().toISOString(),
};

function loadStore(): PersistedHostingStore {
  try {
    if (fs.existsSync(STATE_FILE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE_PATH, 'utf8')) as Partial<PersistedHostingStore>;
      const mergedSettings: StoredSettingsRecord = { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) };
      if (
        mergedSettings.active_provider === 'cloudflare-pages' &&
        !mergedSettings.provider_credentials_encrypted &&
        !process.env.CLOUDFLARE_API_TOKEN?.trim()
      ) {
        mergedSettings.active_provider = 'supabase-hosting';
      }
      return {
        settings: mergedSettings,
        projects: Array.isArray(raw.projects) ? raw.projects : [],
        deployments: Array.isArray(raw.deployments) ? raw.deployments : [],
        files: Array.isArray(raw.files) ? raw.files : [],
        domains: Array.isArray(raw.domains) ? raw.domains : [],
        usage: Array.isArray(raw.usage) ? raw.usage : [],
        logs: Array.isArray(raw.logs) ? raw.logs : [],
      };
    }
  } catch {
    // Fallback to clean state if unreadable
  }
  return {
    settings: { ...DEFAULT_SETTINGS },
    projects: [],
    deployments: [],
    files: [],
    domains: [],
    usage: [],
    logs: [],
  };
}

let store: PersistedHostingStore = loadStore();

function saveStore(): void {
  try {
    const tmp = `${STATE_FILE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, STATE_FILE_PATH);
  } catch (err) {
    console.warn('Could not persist hosting store:', err instanceof Error ? err.message : String(err));
  }
}

export function getStoredSettings(): StoredSettingsRecord {
  return store.settings;
}

export function getResolvedCredentials(): ProviderCredentialsBundle {
  const stored = decryptSecretJson<ProviderCredentialsBundle>(
    store.settings.provider_credentials_encrypted,
    {},
  );
  return mergeCredentials(stored, getEnvFallbackCredentials());
}

export function updateHostingSettings(params: {
  active_provider?: HostingProviderKind;
  base_domain?: string;
  max_upload_size_mb?: number;
  default_storage_quota_mb?: number;
  max_projects_per_user?: number;
  max_deployments_per_day?: number;
  auto_approve_websites?: boolean;
  allow_custom_domains?: boolean;
  build_timeout_seconds?: number;
}): StoredSettingsRecord {
  const s = store.settings;
  if (
    params.active_provider === 'supabase-hosting' ||
    params.active_provider === 'cloudflare-pages' ||
    params.active_provider === 'netlify' ||
    params.active_provider === 'vercel'
  ) {
    s.active_provider = params.active_provider;
  }
  if (typeof params.base_domain === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(params.base_domain.trim())) {
    s.base_domain = params.base_domain.trim().toLowerCase();
  }
  if (typeof params.max_upload_size_mb === 'number' && Number.isFinite(params.max_upload_size_mb)) {
    s.max_upload_size_mb = Math.min(100, Math.max(1, Math.round(params.max_upload_size_mb)));
  }
  if (typeof params.default_storage_quota_mb === 'number' && Number.isFinite(params.default_storage_quota_mb)) {
    s.default_storage_quota_mb = Math.min(10240, Math.max(10, Math.round(params.default_storage_quota_mb)));
  }
  if (typeof params.max_projects_per_user === 'number' && Number.isFinite(params.max_projects_per_user)) {
    s.max_projects_per_user = Math.min(100, Math.max(1, Math.round(params.max_projects_per_user)));
  }
  if (typeof params.max_deployments_per_day === 'number' && Number.isFinite(params.max_deployments_per_day)) {
    s.max_deployments_per_day = Math.min(500, Math.max(1, Math.round(params.max_deployments_per_day)));
  }
  if (typeof params.auto_approve_websites === 'boolean') {
    s.auto_approve_websites = params.auto_approve_websites;
  }
  if (typeof params.allow_custom_domains === 'boolean') {
    s.allow_custom_domains = params.allow_custom_domains;
  }
  if (typeof params.build_timeout_seconds === 'number' && Number.isFinite(params.build_timeout_seconds)) {
    s.build_timeout_seconds = Math.min(180, Math.max(30, Math.round(params.build_timeout_seconds)));
  }
  s.updated_at = new Date().toISOString();
  saveStore();
  return s;
}

export function updateProviderCredentials(patch: Partial<ProviderCredentialsBundle>): void {
  const existing = decryptSecretJson<ProviderCredentialsBundle>(
    store.settings.provider_credentials_encrypted,
    {},
  );
  const next: ProviderCredentialsBundle = { ...existing };

  (Object.keys(patch) as Array<keyof ProviderCredentialsBundle>).forEach((key) => {
    const val = patch[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) {
        next[key] = trimmed;
      } else {
        delete next[key];
      }
    }
  });

  store.settings.provider_credentials_encrypted = encryptSecretJson(next);
  store.settings.credentials_updated_at = new Date().toISOString();
  store.settings.updated_at = store.settings.credentials_updated_at;
  saveStore();
}

export function getPublicHostingConfig(): PublicHostingConfig {
  const s = store.settings;
  const creds = getResolvedCredentials();
  const adapter = getHostingAdapter(s.active_provider);
  const missingFields = adapter.getMissingCredentialFields(creds);

  return {
    baseDomain: s.base_domain,
    activeProvider: s.active_provider,
    providerConfigured: missingFields.length === 0,
    cloudflareDnsConfigured: Boolean(creds.cloudflareZoneId?.trim() && creds.cloudflareApiToken?.trim()),
    maxUploadSizeMb: s.max_upload_size_mb,
    defaultStorageQuotaMb: s.default_storage_quota_mb,
    maxProjectsPerUser: s.max_projects_per_user,
    maxDeploymentsPerDay: s.max_deployments_per_day,
    autoApproveWebsites: s.auto_approve_websites,
    allowCustomDomains: s.allow_custom_domains,
    buildTimeoutSeconds: s.build_timeout_seconds,
    missingCredentialFields: missingFields,
    supportedFrameworks: (Object.keys(FRAMEWORK_DEFAULTS) as HostingFrameworkId[]).map((id) => ({
      id,
      ...FRAMEWORK_DEFAULTS[id],
    })),
    runtimeAdapters: [
      {
        id: 'static-edge',
        label: `Static & Jamstack Edge (${adapter.displayName})`,
        status: 'active',
        notes: 'HTML, CSS, JS, React, Vite, Vue, Svelte, Astro, Next.js static export over HTTPS.',
      },
      {
        id: 'isolated-container',
        label: 'Isolated Backend Containers (Node.js / PHP / Python)',
        status: 'architecture-ready',
        notes: 'Adapter contract ready for sandboxed Cloud Run / Docker workers outside the main OneWall server.',
      },
    ],
  };
}

export function getAdminSettingsSnapshot(): AdminHostingSettingsSnapshot {
  const s = store.settings;
  const creds = getResolvedCredentials();
  const adapter = getHostingAdapter(s.active_provider);
  const missingFields = adapter.getMissingCredentialFields(creds);

  return {
    active_provider: s.active_provider,
    base_domain: s.base_domain,
    max_upload_size_mb: s.max_upload_size_mb,
    default_storage_quota_mb: s.default_storage_quota_mb,
    max_projects_per_user: s.max_projects_per_user,
    max_deployments_per_day: s.max_deployments_per_day,
    auto_approve_websites: s.auto_approve_websites,
    allow_custom_domains: s.allow_custom_domains,
    build_timeout_seconds: s.build_timeout_seconds,
    credentials_status: {
      providerConfigured: missingFields.length === 0,
      cloudflareDnsConfigured: Boolean(creds.cloudflareZoneId?.trim() && creds.cloudflareApiToken?.trim()),
      cloudflareAccountIdMasked: maskSecretValue(creds.cloudflareAccountId),
      cloudflareApiTokenMasked: maskSecretValue(creds.cloudflareApiToken),
      cloudflareZoneIdMasked: maskSecretValue(creds.cloudflareZoneId),
      netlifyAccessTokenMasked: maskSecretValue(creds.netlifyAccessToken),
      vercelTokenMasked: maskSecretValue(creds.vercelToken),
      vercelTeamIdMasked: maskSecretValue(creds.vercelTeamId),
      updatedAt: s.credentials_updated_at,
    },
    updated_at: s.updated_at,
  };
}

export function toPublicProject(proj: StoredProjectInternal): HostedProject {
  const envRecord = decryptSecretJson<Record<string, string>>(proj.env_vars_encrypted, {});
  const env_vars_masked: ProjectEnvVarMasked[] = Object.entries(envRecord).map(([key, value]) => ({
    key,
    maskedValue: maskSecretValue(value) || '••••',
    updatedAt: proj.env_vars_updated_at?.[key] || proj.updated_at,
  }));

  const { env_vars_encrypted: _ignoredSecret, env_vars_updated_at: _ignoredTimes, ...safe } = proj;
  return {
    ...safe,
    env_vars_masked,
  };
}

export function getDecryptedProjectEnvVars(projectId: string): Record<string, string> {
  const proj = store.projects.find((p) => p.id === projectId);
  if (!proj) return {};
  return decryptSecretJson<Record<string, string>>(proj.env_vars_encrypted, {});
}

export function setEncryptedProjectEnvVars(projectId: string, vars: ProjectEnvVarInput[]): void {
  const proj = store.projects.find((p) => p.id === projectId);
  if (!proj) return;

  const existing = decryptSecretJson<Record<string, string>>(proj.env_vars_encrypted, {});
  const next: Record<string, string> = {};
  const nextTimes: Record<string, string> = {};
  const now = new Date().toISOString();

  for (const item of vars) {
    const k = item.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 64);
    if (!k) continue;
    // Allow keeping existing masked value unchanged if user submits '__KEEP_EXISTING__'
    if (item.value === '__KEEP_EXISTING__' && k in existing) {
      next[k] = existing[k];
      nextTimes[k] = proj.env_vars_updated_at?.[k] || now;
    } else if (item.value.trim()) {
      next[k] = item.value;
      nextTimes[k] = now;
    }
  }

  proj.env_vars_encrypted = encryptSecretJson(next);
  proj.env_vars_updated_at = nextTimes;
  proj.updated_at = now;
  saveStore();
}

export function isSubdomainSlugAvailable(slug: string, excludeProjectId?: string): boolean {
  const normalized = slug.trim().toLowerCase();
  return !store.projects.some((p) => p.slug === normalized && p.id !== excludeProjectId);
}

export function getUserDashboardData(userId: string) {
  const projects = store.projects
    .filter((p) => p.user_id === userId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(toPublicProject);
  const projectIds = new Set(projects.map((p) => p.id));
  const deployments = store.deployments
    .filter((d) => d.user_id === userId && d.status !== 'deleted')
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const domains = store.domains
    .filter((d) => d.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const usage = store.usage.filter((u) => projectIds.has(u.project_id));
  const filesByProject: Record<string, HostedProjectFile[]> = {};
  for (const f of store.files) {
    if (f.user_id !== userId) continue;
    if (!filesByProject[f.project_id]) filesByProject[f.project_id] = [];
    filesByProject[f.project_id].push(f);
  }
  const recentLogs = store.logs
    .filter((l) => l.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 300);

  return { projects, deployments, domains, usage, filesByProject, recentLogs };
}

export function getAdminDashboardData() {
  const projects = [...store.projects]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(toPublicProject);
  const deployments = [...store.deployments].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const domains = [...store.domains].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const usage = [...store.usage];
  const recentLogs = [...store.logs].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 400);

  return {
    settings: getAdminSettingsSnapshot(),
    projects,
    deployments: deployments.slice(0, 200),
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
      totalStorageBytes: projects.reduce((sum, p) => sum + (p.storage_bytes || 0), 0),
      totalBandwidthBytes: usage.reduce((sum, u) => sum + (u.bandwidth_bytes || 0), 0),
      verifiedCustomDomains: domains.filter((d) => d.domain_type === 'custom' && d.verified).length,
    },
  };
}

export function findProjectOwnedByUser(projectId: string, userId: string): StoredProjectInternal | null {
  return store.projects.find((p) => p.id === projectId && p.user_id === userId) ?? null;
}

export function findProjectById(projectId: string): StoredProjectInternal | null {
  return store.projects.find((p) => p.id === projectId) ?? null;
}

export function findProjectBySlug(slug: string): Omit<StoredProjectInternal, 'env_vars_encrypted'> | null {
  const normalized = slug.trim().toLowerCase();
  const proj = store.projects.find((p) => p.slug === normalized);
  if (!proj) return null;
  const { env_vars_encrypted: _omit, ...safe } = proj;
  return safe;
}

export function createProjectRecord(params: {
  userId: string;
  ownerEmail: string;
  ownerName: string;
  name: string;
  slug: string;
  description: string;
  framework: HostingFrameworkId;
  buildCommand: string;
  outputDirectory: string;
  envVars?: ProjectEnvVarInput[];
}): StoredProjectInternal {
  const now = new Date().toISOString();
  const baseDomain = store.settings.base_domain || 'onewall.online';
  const subdomain = `${params.slug}.${baseDomain}`;
  const project: StoredProjectInternal = {
    id: crypto.randomUUID(),
    user_id: params.userId,
    owner_email: params.ownerEmail,
    owner_name: params.ownerName,
    name: params.name.trim().slice(0, 80),
    slug: params.slug,
    subdomain,
    description: params.description.trim().slice(0, 320),
    framework: params.framework,
    build_command: params.buildCommand.trim().slice(0, 120),
    output_directory: params.outputDirectory.trim().slice(0, 80) || '.',
    status: store.settings.auto_approve_websites ? 'active' : 'pending_review',
    is_published: false,
    production_url: null,
    preview_url: null,
    active_deployment_id: null,
    storage_bytes: 0,
    env_vars_encrypted: null,
    env_vars_updated_at: {},
    moderation_reason: null,
    last_deployed_at: null,
    created_at: now,
    updated_at: now,
  };

  store.projects.unshift(project);

  if (params.envVars && params.envVars.length > 0) {
    setEncryptedProjectEnvVars(project.id, params.envVars);
  }

  // Create initial subdomain reservation record & usage record
  const subdomainEntry: HostedDomain = {
    id: crypto.randomUUID(),
    project_id: project.id,
    user_id: params.userId,
    domain: subdomain,
    domain_type: 'subdomain',
    verified: true,
    verification_token: `onewall-sub-${crypto.randomBytes(8).toString('hex')}`,
    dns_target: `onewall-${params.slug}.pages.dev`,
    ssl_status: 'active',
    last_checked_at: now,
    created_at: now,
    updated_at: now,
  };
  store.domains.unshift(subdomainEntry);

  const usageEntry: HostedUsage = {
    id: crypto.randomUUID(),
    project_id: project.id,
    user_id: params.userId,
    storage_bytes: 0,
    bandwidth_bytes: 0,
    deployment_count: 0,
    daily_deployments: 0,
    last_deploy_date: null,
    requests_count: 0,
    updated_at: now,
  };
  store.usage.unshift(usageEntry);

  saveStore();
  return project;
}

export function updateProjectRecord(
  projectId: string,
  patch: Partial<
    Pick<
      StoredProjectInternal,
      | 'name'
      | 'description'
      | 'framework'
      | 'build_command'
      | 'output_directory'
      | 'status'
      | 'moderation_reason'
      | 'is_published'
      | 'production_url'
      | 'active_deployment_id'
    >
  >,
): StoredProjectInternal | null {
  const proj = store.projects.find((p) => p.id === projectId);
  if (!proj) return null;
  if (typeof patch.name === 'string' && patch.name.trim()) proj.name = patch.name.trim().slice(0, 80);
  if (typeof patch.description === 'string') proj.description = patch.description.trim().slice(0, 320);
  if (patch.framework) proj.framework = patch.framework;
  if (typeof patch.build_command === 'string') proj.build_command = patch.build_command.trim().slice(0, 120);
  if (typeof patch.output_directory === 'string') proj.output_directory = patch.output_directory.trim().slice(0, 80) || '.';
  if (patch.status) proj.status = patch.status;
  if (patch.moderation_reason !== undefined) proj.moderation_reason = patch.moderation_reason;
  if (typeof patch.is_published === 'boolean') proj.is_published = patch.is_published;
  if (patch.production_url !== undefined) proj.production_url = patch.production_url;
  if (patch.active_deployment_id !== undefined) proj.active_deployment_id = patch.active_deployment_id;
  proj.updated_at = new Date().toISOString();
  saveStore();
  return proj;
}

export function deleteProjectRecord(projectId: string): void {
  store.projects = store.projects.filter((p) => p.id !== projectId);
  store.deployments = store.deployments.filter((d) => d.project_id !== projectId);
  store.files = store.files.filter((f) => f.project_id !== projectId);
  store.domains = store.domains.filter((d) => d.project_id !== projectId);
  store.usage = store.usage.filter((u) => u.project_id !== projectId);
  store.logs = store.logs.filter((l) => l.project_id !== projectId);

  const projectArtifactDir = path.resolve(ARTIFACT_CACHE_DIR, projectId.replace(/[^a-zA-Z0-9_-]/g, ''));
  try {
    fs.rmSync(projectArtifactDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
  saveStore();
}

export function appendDeploymentLog(params: {
  deploymentId: string;
  projectId: string;
  userId: string;
  stepNumber: number;
  stepName: string;
  level: HostedDeploymentLog['level'];
  message: string;
}): HostedDeploymentLog {
  const entry: HostedDeploymentLog = {
    id: crypto.randomUUID(),
    deployment_id: params.deploymentId,
    project_id: params.projectId,
    user_id: params.userId,
    step_number: params.stepNumber,
    step_name: params.stepName,
    level: params.level,
    message: params.message.slice(0, 1000),
    created_at: new Date().toISOString(),
  };
  store.logs.push(entry);
  if (store.logs.length > 5000) {
    store.logs = store.logs.slice(-4000);
  }
  saveStore();
  return entry;
}

export function createDeploymentRecord(dep: HostedDeployment): void {
  store.deployments.unshift(dep);
  saveStore();
}

export function updateDeploymentRecord(
  deploymentId: string,
  patch: Partial<HostedDeployment>,
): HostedDeployment | null {
  const dep = store.deployments.find((d) => d.id === deploymentId);
  if (!dep) return null;
  Object.assign(dep, patch, { updated_at: new Date().toISOString() });
  saveStore();
  return dep;
}

export function getDeploymentById(deploymentId: string): HostedDeployment | null {
  return store.deployments.find((d) => d.id === deploymentId) ?? null;
}

export function getDeploymentLogs(deploymentId: string): HostedDeploymentLog[] {
  return store.logs
    .filter((l) => l.deployment_id === deploymentId)
    .sort((a, b) => a.step_number - b.step_number || a.created_at.localeCompare(b.created_at));
}

export function replaceProjectFilesSnapshot(params: {
  projectId: string;
  deploymentId: string;
  userId: string;
  files: ValidatedArchiveFile[];
  isOutput: boolean;
}): void {
  const now = new Date().toISOString();
  store.files = store.files.filter((f) => !(f.project_id === params.projectId && f.is_output === params.isOutput));
  const records: HostedProjectFile[] = params.files.slice(0, 1500).map((file) => ({
    id: crypto.randomUUID(),
    project_id: params.projectId,
    deployment_id: params.deploymentId,
    user_id: params.userId,
    file_path: file.path,
    mime_type: file.mimeType,
    size_bytes: file.size,
    sha256: file.sha256,
    is_output: params.isOutput,
    created_at: now,
  }));
  store.files.push(...records);
  saveStore();
}

export function saveDeploymentArtifactBundle(
  projectId: string,
  deploymentId: string,
  files: ValidatedArchiveFile[],
): void {
  try {
    const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeDep = deploymentId.replace(/[^a-zA-Z0-9_-]/g, '');
    const dir = path.resolve(ARTIFACT_CACHE_DIR, safeProject);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const serialized = files.map((f) => ({
      path: f.path,
      mimeType: f.mimeType,
      size: f.size,
      sha256: f.sha256,
      b64: f.buffer.toString('base64'),
    }));
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(serialized), 'utf8'));
    fs.writeFileSync(path.resolve(dir, `${safeDep}.json.gz`), gz, { mode: 0o600 });
  } catch {
    // Non-fatal if cache cannot be written
  }
}

export function loadDeploymentArtifactBundle(
  projectId: string,
  deploymentId: string,
): ValidatedArchiveFile[] | null {
  try {
    const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeDep = deploymentId.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.resolve(ARTIFACT_CACHE_DIR, safeProject, `${safeDep}.json.gz`);
    if (!fs.existsSync(filePath)) return null;
    const raw = zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8');
    const items = JSON.parse(raw) as Array<{
      path: string;
      mimeType: string;
      size: number;
      sha256: string;
      b64: string;
    }>;
    return items.map((item) => ({
      path: item.path,
      mimeType: item.mimeType,
      size: item.size,
      sha256: item.sha256,
      buffer: Buffer.from(item.b64, 'base64'),
    }));
  } catch {
    return null;
  }
}

export function deleteDeploymentRecordAndArtifact(projectId: string, deploymentId: string): void {
  store.deployments = store.deployments.filter((d) => d.id !== deploymentId);
  store.logs = store.logs.filter((l) => l.deployment_id !== deploymentId);
  try {
    const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeDep = deploymentId.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.resolve(ARTIFACT_CACHE_DIR, safeProject, `${safeDep}.json.gz`);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
  saveStore();
}

export function recordUsageAfterDeployment(params: {
  projectId: string;
  userId: string;
  storageBytes: number;
  transferredBytes: number;
  productionUrl: string | null;
  previewUrl: string | null;
  activeDeploymentId: string;
  dnsTarget?: string;
}): void {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const proj = store.projects.find((p) => p.id === params.projectId);
  if (proj) {
    proj.storage_bytes = params.storageBytes;
    if (params.productionUrl) {
      proj.production_url = params.productionUrl;
      proj.is_published = true;
      proj.active_deployment_id = params.activeDeploymentId;
    }
    if (params.previewUrl) {
      proj.preview_url = params.previewUrl;
    }
    proj.last_deployed_at = now;
    proj.updated_at = now;
  }

  let usage = store.usage.find((u) => u.project_id === params.projectId);
  if (!usage) {
    usage = {
      id: crypto.randomUUID(),
      project_id: params.projectId,
      user_id: params.userId,
      storage_bytes: 0,
      bandwidth_bytes: 0,
      deployment_count: 0,
      daily_deployments: 0,
      last_deploy_date: today,
      requests_count: 0,
      updated_at: now,
    };
    store.usage.unshift(usage);
  }
  usage.storage_bytes = params.storageBytes;
  usage.bandwidth_bytes += params.transferredBytes;
  usage.deployment_count += 1;
  usage.daily_deployments = usage.last_deploy_date === today ? usage.daily_deployments + 1 : 1;
  usage.last_deploy_date = today;
  usage.updated_at = now;

  if (params.dnsTarget) {
    for (const dom of store.domains) {
      if (dom.project_id === params.projectId && dom.domain_type === 'subdomain') {
        dom.dns_target = params.dnsTarget;
        dom.updated_at = now;
      }
    }
  }

  saveStore();
}

let pendingHitFlush: ReturnType<typeof setTimeout> | null = null;
export function recordSiteRequestHit(projectId: string): void {
  const usage = store.usage.find((u) => u.project_id === projectId);
  if (!usage) return;
  usage.requests_count = (usage.requests_count || 0) + 1;
  usage.updated_at = new Date().toISOString();
  if (!pendingHitFlush) {
    pendingHitFlush = setTimeout(() => {
      pendingHitFlush = null;
      saveStore();
    }, 2000);
  }
}

export function getUserUsageTotals(userId: string): {
  projectCount: number;
  totalStorageBytes: number;
  deploymentsToday: number;
} {
  const today = new Date().toISOString().slice(0, 10);
  const userProjects = store.projects.filter((p) => p.user_id === userId);
  const totalStorageBytes = userProjects.reduce((sum, p) => sum + (p.storage_bytes || 0), 0);
  const deploymentsToday = store.usage
    .filter((u) => u.user_id === userId && u.last_deploy_date === today)
    .reduce((sum, u) => sum + (u.daily_deployments || 0), 0);

  return {
    projectCount: userProjects.length,
    totalStorageBytes,
    deploymentsToday,
  };
}

export function addCustomDomainRecord(params: {
  projectId: string;
  userId: string;
  domain: string;
  dnsTarget: string;
}): HostedDomain {
  const existing = store.domains.find((d) => d.domain === params.domain);
  if (existing) {
    throw new Error(`Domain "${params.domain}" is already assigned to a OneWall website.`);
  }
  const now = new Date().toISOString();
  const entry: HostedDomain = {
    id: crypto.randomUUID(),
    project_id: params.projectId,
    user_id: params.userId,
    domain: params.domain,
    domain_type: 'custom',
    verified: false,
    verification_token: `onewall-verify-${crypto.randomBytes(10).toString('hex')}`,
    dns_target: params.dnsTarget,
    ssl_status: 'pending',
    last_checked_at: null,
    created_at: now,
    updated_at: now,
  };
  store.domains.unshift(entry);
  saveStore();
  return entry;
}

export function getDomainById(domainId: string): HostedDomain | null {
  return store.domains.find((d) => d.id === domainId) ?? null;
}

export function updateDomainRecord(domainId: string, patch: Partial<HostedDomain>): HostedDomain | null {
  const dom = store.domains.find((d) => d.id === domainId);
  if (!dom) return null;
  Object.assign(dom, patch, { updated_at: new Date().toISOString() });
  saveStore();
  return dom;
}

export function deleteDomainRecord(domainId: string): void {
  store.domains = store.domains.filter((d) => d.id !== domainId);
  saveStore();
}

/**
 * Best-effort Supabase PostgREST table synchronization using the authenticated user's JWT
 * (or admin service role key if configured in server env).
 * Never exposes provider credentials to client code.
 */
export async function syncTableToSupabase(params: {
  table: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: string;
  userJwt?: string;
}): Promise<boolean> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bearer = serviceKey || params.userJwt?.trim();
  if (!bearer) return false;

  try {
    const url = `${SUPABASE_BASE_URL}/rest/v1/${params.table}${params.query ? `?${params.query}` : ''}`;
    const res = await fetch(url, {
      method: params.method,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
        Prefer: params.method === 'POST' ? 'resolution=merge-duplicates,return=minimal' : 'return=minimal',
      },
      body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    });
    return res.ok;
  } catch {
    return false;
  }
}
