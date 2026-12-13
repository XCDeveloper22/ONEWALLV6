export type HostingProviderKind = 'supabase-hosting' | 'cloudflare-pages' | 'netlify' | 'vercel';

export type HostingFrameworkId =
  | 'static'
  | 'vite'
  | 'react-cra'
  | 'vue'
  | 'svelte'
  | 'astro'
  | 'nextjs-static';

export type HostingProjectStatus = 'active' | 'suspended' | 'pending_review' | 'archived';

export type DeploymentEnvironment = 'production' | 'preview';

export type DeploymentLifecycleStatus =
  | 'queued'
  | 'validating'
  | 'scanning'
  | 'building'
  | 'deploying'
  | 'live'
  | 'failed'
  | 'rolled_back'
  | 'deleted';

export type DomainType = 'subdomain' | 'custom';

export type DomainSslStatus = 'pending' | 'active' | 'error';

export type DeploymentLogLevel = 'info' | 'warn' | 'error' | 'success';

export interface ProjectEnvVarInput {
  key: string;
  value: string;
}

export interface ProjectEnvVarMasked {
  key: string;
  maskedValue: string;
  updatedAt: string;
}

export interface HostedProject {
  id: string;
  user_id: string;
  owner_email?: string;
  owner_name?: string;
  name: string;
  slug: string;
  subdomain: string;
  description: string;
  framework: HostingFrameworkId;
  build_command: string;
  output_directory: string;
  status: HostingProjectStatus;
  is_published?: boolean;
  production_url: string | null;
  preview_url: string | null;
  active_deployment_id: string | null;
  storage_bytes: number;
  env_vars_masked: ProjectEnvVarMasked[];
  moderation_reason: string | null;
  last_deployed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostedProjectFile {
  id: string;
  project_id: string;
  deployment_id: string | null;
  user_id: string;
  file_path: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  is_output: boolean;
  created_at: string;
}

export interface HostedDeployment {
  id: string;
  project_id: string;
  user_id: string;
  environment: DeploymentEnvironment;
  status: DeploymentLifecycleStatus;
  provider: HostingProviderKind;
  provider_deployment_id: string | null;
  deployment_url: string | null;
  preview_url: string | null;
  framework: HostingFrameworkId;
  build_command: string;
  output_directory: string;
  file_count: number;
  total_size_bytes: number;
  duration_ms: number | null;
  error_message: string | null;
  is_rollback: boolean;
  rollback_from_deployment_id: string | null;
  deployed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostedDomain {
  id: string;
  project_id: string;
  user_id: string;
  domain: string;
  domain_type: DomainType;
  verified: boolean;
  verification_token: string;
  dns_target: string;
  ssl_status: DomainSslStatus;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HostedUsage {
  id: string;
  project_id: string;
  user_id: string;
  storage_bytes: number;
  bandwidth_bytes: number;
  deployment_count: number;
  daily_deployments: number;
  last_deploy_date: string | null;
  requests_count: number;
  updated_at: string;
}

export interface HostedDeploymentLog {
  id: string;
  deployment_id: string;
  project_id: string;
  user_id: string;
  step_number: number;
  step_name: string;
  level: DeploymentLogLevel;
  message: string;
  created_at: string;
}

export interface PublicHostingConfig {
  baseDomain: string;
  activeProvider: HostingProviderKind;
  providerConfigured: boolean;
  cloudflareDnsConfigured: boolean;
  maxUploadSizeMb: number;
  defaultStorageQuotaMb: number;
  maxProjectsPerUser: number;
  maxDeploymentsPerDay: number;
  autoApproveWebsites: boolean;
  allowCustomDomains: boolean;
  buildTimeoutSeconds: number;
  missingCredentialFields: string[];
  supportedFrameworks: Array<{
    id: HostingFrameworkId;
    label: string;
    defaultBuildCommand: string;
    defaultOutputDir: string;
    description: string;
  }>;
  runtimeAdapters: Array<{
    id: string;
    label: string;
    status: 'active' | 'architecture-ready';
    notes: string;
  }>;
}

export interface AdminHostingSettingsSnapshot {
  active_provider: HostingProviderKind;
  base_domain: string;
  max_upload_size_mb: number;
  default_storage_quota_mb: number;
  max_projects_per_user: number;
  max_deployments_per_day: number;
  auto_approve_websites: boolean;
  allow_custom_domains: boolean;
  build_timeout_seconds: number;
  credentials_status: {
    providerConfigured: boolean;
    cloudflareDnsConfigured: boolean;
    cloudflareAccountIdMasked: string | null;
    cloudflareApiTokenMasked: string | null;
    cloudflareZoneIdMasked: string | null;
    netlifyAccessTokenMasked: string | null;
    vercelTokenMasked: string | null;
    vercelTeamIdMasked: string | null;
    updatedAt: string | null;
  };
  updated_at: string;
}

export interface QueuedUploadFile {
  path: string;
  size: number;
  mimeType: string;
  contentBase64: string;
}

export interface FrameworkRecommendation {
  framework: HostingFrameworkId;
  label: string;
  confidence: 'high' | 'medium' | 'fallback';
  buildCommand: string;
  outputDirectory: string;
  reason: string;
}

export interface ArchiveInspectionResult {
  fileCount: number;
  totalBytes: number;
  hasPackageJson: boolean;
  hasIndexHtml: boolean;
  recommendation: FrameworkRecommendation;
  warnings: string[];
  blockedFiles: Array<{ path: string; reason: string }>;
  files: Array<{ path: string; size: number; mimeType: string }>;
}

export interface HostingDashboardBundle {
  config: PublicHostingConfig;
  projects: HostedProject[];
  deployments: HostedDeployment[];
  domains: HostedDomain[];
  usage: HostedUsage[];
  filesByProject: Record<string, HostedProjectFile[]>;
  recentLogs: HostedDeploymentLog[];
}

export interface AdminHostingOverviewBundle {
  settings: AdminHostingSettingsSnapshot;
  projects: HostedProject[];
  deployments: HostedDeployment[];
  domains: HostedDomain[];
  usage: HostedUsage[];
  recentLogs: HostedDeploymentLog[];
  totals: {
    totalProjects: number;
    activeProjects: number;
    suspendedProjects: number;
    pendingProjects: number;
    totalDeployments: number;
    failedDeployments: number;
    totalStorageBytes: number;
    totalBandwidthBytes: number;
    verifiedCustomDomains: number;
  };
}
