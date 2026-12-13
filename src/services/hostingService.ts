import { supabase } from '../supabaseClient';
import type {
  AdminHostingOverviewBundle,
  AdminHostingSettingsSnapshot,
  ArchiveInspectionResult,
  DeploymentEnvironment,
  HostedDeployment,
  HostedDeploymentLog,
  HostedDomain,
  HostedProject,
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

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new HostingApiError('Please sign in to access OneWall Web Hosting.', { status: 401 });
  }
  return token;
}

async function apiJsonRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.requireAuth !== false) {
    headers.Authorization = `Bearer ${await getAccessToken()}`;
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new HostingApiError(
      typeof data.error === 'string' && data.error ? data.error : `Request failed (${res.status})`,
      {
        status: res.status,
        code: typeof data.code === 'string' ? data.code : undefined,
        provider: typeof data.provider === 'string' ? data.provider : undefined,
        missingFields: Array.isArray(data.missingFields)
          ? (data.missingFields as string[])
          : undefined,
        logs: Array.isArray(data.logs) ? (data.logs as HostedDeploymentLog[]) : undefined,
      },
    );
  }
  return data as T;
}

function postJsonWithUploadProgress<T>(
  url: string,
  payload: unknown,
  opts?: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<T> {
  return new Promise(async (resolve, reject) => {
    let token = '';
    try {
      token = await getAccessToken();
    } catch (err) {
      reject(err);
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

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
      opts?.onProgress?.(100);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T);
      } else {
        reject(
          new HostingApiError(
            typeof parsed.error === 'string' && parsed.error
              ? parsed.error
              : `Request failed (${xhr.status})`,
            {
              status: xhr.status,
              code: typeof parsed.code === 'string' ? parsed.code : undefined,
              provider: typeof parsed.provider === 'string' ? parsed.provider : undefined,
              missingFields: Array.isArray(parsed.missingFields)
                ? (parsed.missingFields as string[])
                : undefined,
              logs: Array.isArray(parsed.logs)
                ? (parsed.logs as HostedDeploymentLog[])
                : undefined,
            },
          ),
        );
      }
    };

    xhr.onerror = () => {
      opts?.signal?.removeEventListener('abort', abortHandler);
      reject(new HostingApiError('Network error during upload. Check connection and try again.', { status: 0 }));
    };

    xhr.send(JSON.stringify(payload));
  });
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

export async function fetchPublicHostingConfig(): Promise<PublicHostingConfig> {
  return apiJsonRequest<PublicHostingConfig>('/api/hosting/config', { requireAuth: false });
}

export async function fetchHostingDashboard(): Promise<HostingDashboardBundle> {
  return apiJsonRequest<HostingDashboardBundle>('/api/hosting/dashboard');
}

export async function checkSubdomainAvailability(
  slug: string,
  excludeProjectId?: string,
): Promise<{ available: boolean; slug: string; subdomain: string; reason: string | null }> {
  const qs = new URLSearchParams({ slug });
  if (excludeProjectId) qs.set('excludeProjectId', excludeProjectId);
  return apiJsonRequest(`/api/hosting/subdomain-check?${qs.toString()}`);
}

export async function inspectArchiveUpload(
  payload: { zipBase64?: string; files?: QueuedUploadFile[] },
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<ArchiveInspectionResult> {
  return postJsonWithUploadProgress<ArchiveInspectionResult>('/api/hosting/inspect-archive', payload, opts);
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
  return apiJsonRequest('/api/hosting/projects', { method: 'POST', body: payload });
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
  return apiJsonRequest(`/api/hosting/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteHostedProject(projectId: string): Promise<{ deleted: boolean }> {
  return apiJsonRequest(`/api/hosting/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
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
  return postJsonWithUploadProgress(
    `/api/hosting/projects/${encodeURIComponent(projectId)}/deploy`,
    payload,
    opts,
  );
}

export async function rollbackDeployment(deploymentId: string): Promise<{
  deployment: HostedDeployment;
  logs: HostedDeploymentLog[];
}> {
  return apiJsonRequest(`/api/hosting/deployments/${encodeURIComponent(deploymentId)}/rollback`, {
    method: 'POST',
  });
}

export async function fetchDeploymentLogs(
  deploymentId: string,
): Promise<{ logs: HostedDeploymentLog[] }> {
  return apiJsonRequest(`/api/hosting/deployments/${encodeURIComponent(deploymentId)}/logs`);
}

export async function deleteHostedDeployment(deploymentId: string): Promise<{ deleted: boolean }> {
  return apiJsonRequest(`/api/hosting/deployments/${encodeURIComponent(deploymentId)}`, {
    method: 'DELETE',
  });
}

export async function addCustomDomain(
  projectId: string,
  domain: string,
): Promise<{ domain: HostedDomain }> {
  return apiJsonRequest(`/api/hosting/projects/${encodeURIComponent(projectId)}/domains`, {
    method: 'POST',
    body: { domain },
  });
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
  return apiJsonRequest(`/api/hosting/domains/${encodeURIComponent(domainId)}/verify`, {
    method: 'POST',
  });
}

export async function deleteHostedDomain(domainId: string): Promise<{ deleted: boolean }> {
  return apiJsonRequest(`/api/hosting/domains/${encodeURIComponent(domainId)}`, {
    method: 'DELETE',
  });
}

// Admin API helpers
export async function adminFetchHostingOverview(): Promise<AdminHostingOverviewBundle> {
  return apiJsonRequest<AdminHostingOverviewBundle>('/api/admin/hosting/dashboard');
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
  return apiJsonRequest('/api/admin/hosting/settings', { method: 'PATCH', body: payload });
}

export async function adminUpdateHostingCredentials(payload: {
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  cloudflareZoneId?: string;
  netlifyAccessToken?: string;
  vercelToken?: string;
  vercelTeamId?: string;
}): Promise<{ settings: AdminHostingSettingsSnapshot }> {
  return apiJsonRequest('/api/admin/hosting/credentials', { method: 'PUT', body: payload });
}

export async function adminModerateHostedProject(
  projectId: string,
  status: HostingProjectStatus,
  reason?: string,
): Promise<{ project: HostedProject }> {
  return apiJsonRequest(`/api/admin/hosting/projects/${encodeURIComponent(projectId)}/moderation`, {
    method: 'PATCH',
    body: { status, reason },
  });
}

export async function adminDeleteHostedProject(projectId: string): Promise<{ deleted: boolean }> {
  return apiJsonRequest(`/api/admin/hosting/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export async function adminForceVerifyDomain(
  domainId: string,
  verified: boolean,
): Promise<{ domain: HostedDomain }> {
  return apiJsonRequest(`/api/admin/hosting/domains/${encodeURIComponent(domainId)}/force-verify`, {
    method: 'POST',
    body: { verified },
  });
}
