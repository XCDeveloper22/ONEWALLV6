import crypto from 'crypto';
import type {
  DeploymentEnvironment,
  HostingProviderKind,
} from '../../src/types/hosting';
import type { ValidatedArchiveFile } from './security';

export interface ProviderCredentialsBundle {
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  cloudflareZoneId?: string;
  netlifyAccessToken?: string;
  vercelToken?: string;
  vercelTeamId?: string;
}

export interface AdapterPublishInput {
  slug: string;
  subdomain: string;
  environment: DeploymentEnvironment;
  files: ValidatedArchiveFile[];
  credentials: ProviderCredentialsBundle;
  customDomains?: string[];
  userId?: string;
  deploymentId?: string;
  userJwt?: string;
}

export interface AdapterPublishResult {
  ok: true;
  provider: HostingProviderKind;
  providerDeploymentId: string;
  productionUrl: string | null;
  previewUrl: string | null;
  dnsTarget: string;
  subdomainRecordCreated: boolean;
  notes: string[];
}

export interface AdapterNotConfiguredResult {
  ok: false;
  code: 'HOSTING_PROVIDER_NOT_CONFIGURED';
  provider: HostingProviderKind;
  missingFields: string[];
  error: string;
}

export type AdapterPublishResponse = AdapterPublishResult | AdapterNotConfiguredResult;

export interface StaticHostingAdapter {
  readonly id: HostingProviderKind;
  readonly displayName: string;
  getMissingCredentialFields(creds: ProviderCredentialsBundle): string[];
  publish(input: AdapterPublishInput): Promise<AdapterPublishResponse>;
  deleteProjectOrDeployment(params: {
    slug: string;
    providerDeploymentId?: string | null;
    credentials: ProviderCredentialsBundle;
    userId?: string;
    userJwt?: string;
  }): Promise<void>;
}

/**
 * Extensible backend runtime adapter contract for future dynamic app workloads
 * (Node.js APIs, PHP, Python containers via Cloud Run / Docker / Workers).
 * Kept strictly separated from the primary OneWall Express runtime.
 */
export interface BackendRuntimeAdapter {
  readonly id: string;
  readonly runtimes: Array<'nodejs' | 'php' | 'python' | 'docker'>;
  deployContainerizedApp(params: {
    projectId: string;
    slug: string;
    runtime: 'nodejs' | 'php' | 'python' | 'docker';
    sourceFiles: ValidatedArchiveFile[];
    envVars: Record<string, string>;
  }): Promise<{ deploymentId: string; url: string }>;
}

export function getEnvFallbackCredentials(): ProviderCredentialsBundle {
  return {
    cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || undefined,
    cloudflareApiToken: process.env.CLOUDFLARE_API_TOKEN?.trim() || undefined,
    cloudflareZoneId: process.env.CLOUDFLARE_ZONE_ID?.trim() || undefined,
    netlifyAccessToken: process.env.NETLIFY_ACCESS_TOKEN?.trim() || undefined,
    vercelToken: process.env.VERCEL_TOKEN?.trim() || undefined,
    vercelTeamId: process.env.VERCEL_TEAM_ID?.trim() || undefined,
  };
}

export function mergeCredentials(
  stored: ProviderCredentialsBundle,
  envCreds: ProviderCredentialsBundle,
): ProviderCredentialsBundle {
  return {
    cloudflareAccountId: stored.cloudflareAccountId || envCreds.cloudflareAccountId,
    cloudflareApiToken: stored.cloudflareApiToken || envCreds.cloudflareApiToken,
    cloudflareZoneId: stored.cloudflareZoneId || envCreds.cloudflareZoneId,
    netlifyAccessToken: stored.netlifyAccessToken || envCreds.netlifyAccessToken,
    vercelToken: stored.vercelToken || envCreds.vercelToken,
    vercelTeamId: stored.vercelTeamId || envCreds.vercelTeamId,
  };
}

async function upsertCloudflareSubdomainCname(params: {
  zoneId: string;
  apiToken: string;
  fqdn: string;
  targetHost: string;
}): Promise<boolean> {
  try {
    const searchRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(params.zoneId)}/dns_records?type=CNAME&name=${encodeURIComponent(params.fqdn)}`,
      {
        headers: {
          Authorization: `Bearer ${params.apiToken}`,
          'Content-Type': 'application/json',
        },
      },
    );
    const searchJson = (await searchRes.json()) as { success?: boolean; result?: Array<{ id: string }> };
    const payload = {
      type: 'CNAME',
      name: params.fqdn,
      content: params.targetHost,
      ttl: 1,
      proxied: true,
    };

    if (searchJson.success && Array.isArray(searchJson.result) && searchJson.result.length > 0) {
      const recordId = searchJson.result[0].id;
      const updateRes = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(params.zoneId)}/dns_records/${encodeURIComponent(recordId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${params.apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );
      return updateRes.ok;
    }

    const createRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(params.zoneId)}/dns_records`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    return createRes.ok;
  } catch {
    return false;
  }
}

const SUPABASE_HOSTING_URL = (
  process.env.SUPABASE_URL?.trim() || 'https://qmgewvlufdezdtcmvudj.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_HOSTING_ANON_KEY =
  process.env.SUPABASE_ANON_KEY?.trim() || 'sb_publishable_IUM8aHgeC1vEC2icBp5S0Q_oQMoErDH';
export const SUPABASE_HOSTING_BUCKET = 'hosted-websites';

function getSupabaseStorageAuthToken(userJwt?: string): string {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) return serviceKey;
  if (userJwt?.trim()) return userJwt.trim();
  throw new Error('Authentication session required to upload files to Supabase Storage.');
}

async function listSupabaseStorageObjects(
  prefix: string,
  authBearer: string,
): Promise<string[]> {
  const collected: string[] = [];
  const walk = async (folder: string) => {
    const res = await fetch(
      `${SUPABASE_HOSTING_URL}/storage/v1/object/list/${SUPABASE_HOSTING_BUCKET}`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_HOSTING_ANON_KEY,
          Authorization: `Bearer ${authBearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefix: folder, limit: 1000, offset: 0 }),
      },
    );
    if (!res.ok) return;
    const entries = (await res.json()) as Array<{ name?: string; id?: string | null }>;
    for (const item of entries || []) {
      if (!item?.name) continue;
      const fullPath = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null || item.id === undefined) {
        await walk(fullPath);
      } else {
        collected.push(fullPath);
      }
    }
  };
  await walk(prefix.replace(/^\/+|\/+$/g, ''));
  return collected;
}

export async function removeSupabaseStoragePrefix(
  prefix: string,
  userJwt?: string,
): Promise<number> {
  const authBearer = getSupabaseStorageAuthToken(userJwt);
  const paths = await listSupabaseStorageObjects(prefix, authBearer);
  if (paths.length === 0) return 0;

  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    await fetch(
      `${SUPABASE_HOSTING_URL}/storage/v1/object/${SUPABASE_HOSTING_BUCKET}`,
      {
        method: 'DELETE',
        headers: {
          apikey: SUPABASE_HOSTING_ANON_KEY,
          Authorization: `Bearer ${authBearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: batch }),
      },
    ).catch(() => {});
  }
  return paths.length;
}

export function buildSupabaseStoragePublicUrl(objectPath: string): string {
  const encodedPath = objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${SUPABASE_HOSTING_URL}/storage/v1/object/public/${SUPABASE_HOSTING_BUCKET}/${encodedPath}`;
}

export async function verifyPublicUrlAccessible(url: string): Promise<void> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const checkRes = await fetch(url, { method: 'GET' });
      lastStatus = checkRes.status;
      if (checkRes.ok) {
        return;
      }
    } catch {
      lastStatus = 0;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(
    `Public website verification failed (HTTP ${lastStatus || 'unreachable'}). Ensure the "hosted-websites" public bucket and policies exist by running the Hosting SQL in Supabase Dashboard -> SQL Editor.`,
  );
}

class SupabaseHostingAdapter implements StaticHostingAdapter {
  readonly id = 'supabase-hosting' as const;
  readonly displayName = 'Supabase Storage Hosting';

  getMissingCredentialFields(_creds: ProviderCredentialsBundle): string[] {
    // Uses built-in Supabase Storage; zero Cloudflare or external provider keys required.
    return [];
  }

  async publish(input: AdapterPublishInput): Promise<AdapterPublishResponse> {
    const authBearer = getSupabaseStorageAuthToken(input.userJwt);
    const ownerFolder = (input.userId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '');
    const envFolder =
      input.environment === 'preview'
        ? `previews/${(input.deploymentId || Date.now().toString(36)).replace(/[^a-zA-Z0-9_-]/g, '')}`
        : 'production';
    const sitePrefix = `${ownerFolder}/${input.slug}/${envFolder}`;

    // Pick entry HTML page
    const entryFile =
      input.files.find((f) => f.path.toLowerCase() === 'index.html') ||
      input.files.find((f) => !f.path.includes('/') && f.path.toLowerCase().endsWith('.html')) ||
      input.files.find((f) => f.path.toLowerCase().endsWith('.html'));
    if (!entryFile) {
      throw new Error('Static website must contain at least one HTML entry file (e.g. index.html).');
    }

    // Clear stale files in production directory before uploading updated bundle
    if (input.environment === 'production') {
      await removeSupabaseStoragePrefix(sitePrefix, input.userJwt).catch(() => {});
    }

    for (const file of input.files) {
      const cleanRel = file.path.replace(/^\/+/, '');
      const objectPath = `${sitePrefix}/${cleanRel}`;
      const encodedObjectPath = objectPath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');

      const upRes = await fetch(
        `${SUPABASE_HOSTING_URL}/storage/v1/object/${SUPABASE_HOSTING_BUCKET}/${encodedObjectPath}`,
        {
          method: 'POST',
          headers: {
            apikey: SUPABASE_HOSTING_ANON_KEY,
            Authorization: `Bearer ${authBearer}`,
            'Content-Type': file.mimeType.split(';')[0] || 'application/octet-stream',
            'x-upsert': 'true',
            'cache-control': '60',
          },
          body: new Uint8Array(file.buffer),
        },
      );

      if (!upRes.ok) {
        const errBody = await upRes.text().catch(() => '');
        if (errBody.includes('Bucket not found') || upRes.status === 404) {
          throw new Error(
            'Supabase Storage bucket "hosted-websites" does not exist yet. Run the latest Hosting SQL in Supabase Dashboard -> SQL Editor.',
          );
        }
        throw new Error(
          `Supabase Storage upload failed for "${cleanRel}" (${upRes.status}): ${errBody.slice(0, 220)}`,
        );
      }
    }

    const publicUrl = buildSupabaseStoragePublicUrl(`${sitePrefix}/${entryFile.path}`);
    await verifyPublicUrlAccessible(publicUrl);

    const storageHostname = new URL(SUPABASE_HOSTING_URL).hostname;
    return {
      ok: true,
      provider: this.id,
      providerDeploymentId: sitePrefix,
      productionUrl: input.environment === 'production' ? publicUrl : null,
      previewUrl: publicUrl,
      dnsTarget: storageHostname,
      subdomainRecordCreated: false,
      notes: [
        `Uploaded ${input.files.length} static asset(s) to isolated Supabase Storage directory "${sitePrefix}/".`,
        `Verified public URL returns HTTP 200 OK.`,
      ],
    };
  }

  async deleteProjectOrDeployment(params: {
    slug: string;
    providerDeploymentId?: string | null;
    credentials: ProviderCredentialsBundle;
    userId?: string;
    userJwt?: string;
  }): Promise<void> {
    if (params.providerDeploymentId) {
      await removeSupabaseStoragePrefix(params.providerDeploymentId, params.userJwt).catch(() => {});
      return;
    }
    if (params.userId) {
      const ownerFolder = params.userId.replace(/[^a-zA-Z0-9_-]/g, '');
      await removeSupabaseStoragePrefix(`${ownerFolder}/${params.slug}`, params.userJwt).catch(() => {});
    }
  }
}

class CloudflarePagesAdapter implements StaticHostingAdapter {
  readonly id = 'cloudflare-pages' as const;
  readonly displayName = 'Cloudflare Pages';

  getMissingCredentialFields(creds: ProviderCredentialsBundle): string[] {
    const missing: string[] = [];
    if (!creds.cloudflareAccountId?.trim()) missing.push('Cloudflare Account ID');
    if (!creds.cloudflareApiToken?.trim()) missing.push('Cloudflare API Token (Pages Edit)');
    return missing;
  }

  async publish(input: AdapterPublishInput): Promise<AdapterPublishResponse> {
    const missing = this.getMissingCredentialFields(input.credentials);
    if (missing.length > 0) {
      return {
        ok: false,
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: this.id,
        missingFields: missing,
        error: `Cloudflare Pages credentials required (${missing.join(', ')}). Configure in Admin Control -> Web Hosting.`,
      };
    }

    const accountId = input.credentials.cloudflareAccountId!.trim();
    const apiToken = input.credentials.cloudflareApiToken!.trim();
    const cfProjectName = `onewall-${input.slug}`.slice(0, 58);
    const notes: string[] = [];

    // 1. Ensure Cloudflare Pages project exists
    const getProjRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}`,
      {
        headers: { Authorization: `Bearer ${apiToken}` },
      },
    );

    if (getProjRes.status === 404) {
      const createRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: cfProjectName,
            production_branch: 'main',
          }),
        },
      );
      if (!createRes.ok) {
        const errBody = await createRes.text().catch(() => '');
        throw new Error(`Cloudflare Pages project creation failed (${createRes.status}): ${errBody.slice(0, 260)}`);
      }
      notes.push(`Provisioned Cloudflare Pages project "${cfProjectName}".`);
    } else if (!getProjRes.ok) {
      const errBody = await getProjRes.text().catch(() => '');
      throw new Error(`Cloudflare Pages API error (${getProjRes.status}): ${errBody.slice(0, 260)}`);
    }

    // 2. Request Direct Upload JWT
    const tokenRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/upload-token`,
      {
        headers: { Authorization: `Bearer ${apiToken}` },
      },
    );
    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => '');
      throw new Error(`Could not obtain Cloudflare Pages upload token (${tokenRes.status}): ${errBody.slice(0, 220)}`);
    }
    const tokenJson = (await tokenRes.json()) as { result?: { jwt?: string } };
    const uploadJwt = tokenJson.result?.jwt;
    if (!uploadJwt) {
      throw new Error('Cloudflare Pages did not return an upload JWT.');
    }

    // 3. Prepare file manifest keyed by 32-char digest + upload batches
    const manifest: Record<string, string> = {};
    const uploadItems: Array<{ key: string; value: string; metadata: { contentType: string }; base64: true }> = [];

    for (const file of input.files) {
      const key = crypto.createHash('sha256').update(`${file.path}:${file.sha256}`).digest('hex').slice(0, 32);
      const manifestPath = file.path.startsWith('/') ? file.path : `/${file.path}`;
      manifest[manifestPath] = key;
      uploadItems.push({
        key,
        value: file.buffer.toString('base64'),
        metadata: { contentType: file.mimeType.split(';')[0] || 'application/octet-stream' },
        base64: true,
      });
    }

    // Check missing hashes first
    const checkRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/check-missing', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${uploadJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes: uploadItems.map((i) => i.key) }),
    });

    let missingHashes = new Set<string>(uploadItems.map((i) => i.key));
    if (checkRes.ok) {
      const checkJson = (await checkRes.json()) as { result?: string[] };
      if (Array.isArray(checkJson.result)) {
        missingHashes = new Set(checkJson.result);
      }
    }

    const toUpload = uploadItems.filter((item) => missingHashes.has(item.key));
    const BATCH_SIZE = 30;
    for (let i = 0; i < toUpload.length; i += BATCH_SIZE) {
      const batch = toUpload.slice(i, i + BATCH_SIZE);
      const upRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${uploadJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
      });
      if (!upRes.ok) {
        const errBody = await upRes.text().catch(() => '');
        throw new Error(`Cloudflare Pages asset upload failed (${upRes.status}): ${errBody.slice(0, 240)}`);
      }
    }

    await fetch('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${uploadJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes: uploadItems.map((i) => i.key) }),
    });

    // 4. Create final deployment with manifest
    const form = new FormData();
    form.append('manifest', JSON.stringify(manifest));
    if (input.environment === 'preview') {
      form.append('branch', `preview-${Date.now().toString(36)}`);
    } else {
      form.append('branch', 'main');
    }

    const deployRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/deployments`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}` },
        body: form,
      },
    );

    if (!deployRes.ok) {
      const errBody = await deployRes.text().catch(() => '');
      throw new Error(`Cloudflare Pages deployment creation failed (${deployRes.status}): ${errBody.slice(0, 260)}`);
    }

    const deployJson = (await deployRes.json()) as {
      result?: { id?: string; url?: string; aliases?: string[] };
    };
    const deployId = deployJson.result?.id;
    const cfPagesHost = `${cfProjectName}.pages.dev`;
    const cfDeployUrl = deployJson.result?.url || `https://${cfPagesHost}`;

    let subdomainRecordCreated = false;
    if (input.environment === 'production' && input.credentials.cloudflareZoneId?.trim()) {
      subdomainRecordCreated = await upsertCloudflareSubdomainCname({
        zoneId: input.credentials.cloudflareZoneId.trim(),
        apiToken,
        fqdn: input.subdomain,
        targetHost: cfPagesHost,
      });
      if (subdomainRecordCreated) {
        // Attach custom subdomain to Cloudflare Pages project too
        await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/domains`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ name: input.subdomain }),
          },
        ).catch(() => {});
        notes.push(`Configured Cloudflare DNS CNAME ${input.subdomain} -> ${cfPagesHost}.`);
      }
    }

    if (!deployId) {
      throw new Error('Cloudflare Pages did not return a deployment ID.');
    }

    return {
      ok: true,
      provider: this.id,
      providerDeploymentId: deployId,
      productionUrl:
        input.environment === 'production'
          ? subdomainRecordCreated
            ? `https://${input.subdomain}`
            : `https://${cfPagesHost}`
          : null,
      previewUrl: cfDeployUrl,
      dnsTarget: cfPagesHost,
      subdomainRecordCreated,
      notes,
    };
  }

  async deleteProjectOrDeployment(params: {
    slug: string;
    providerDeploymentId?: string | null;
    credentials: ProviderCredentialsBundle;
  }): Promise<void> {
    const accountId = params.credentials.cloudflareAccountId?.trim();
    const apiToken = params.credentials.cloudflareApiToken?.trim();
    if (!accountId || !apiToken) return;
    const cfProjectName = `onewall-${params.slug}`.slice(0, 58);

    if (params.providerDeploymentId) {
      await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}/deployments/${encodeURIComponent(params.providerDeploymentId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${apiToken}` },
        },
      ).catch(() => {});
    } else {
      await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(cfProjectName)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${apiToken}` },
        },
      ).catch(() => {});
    }
  }
}

class NetlifyAdapter implements StaticHostingAdapter {
  readonly id = 'netlify' as const;
  readonly displayName = 'Netlify';

  getMissingCredentialFields(creds: ProviderCredentialsBundle): string[] {
    return creds.netlifyAccessToken?.trim() ? [] : ['Netlify Personal Access Token'];
  }

  async publish(input: AdapterPublishInput): Promise<AdapterPublishResponse> {
    const missing = this.getMissingCredentialFields(input.credentials);
    if (missing.length > 0) {
      return {
        ok: false,
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: this.id,
        missingFields: missing,
        error: 'Netlify Access Token required. Configure in Admin Control -> Web Hosting.',
      };
    }

    const token = input.credentials.netlifyAccessToken!.trim();
    const siteName = `onewall-${input.slug}`.slice(0, 58);
    const notes: string[] = [];

    // 1. Find or create site
    let siteId = '';
    let siteSslUrl = `https://${siteName}.netlify.app`;

    const existingRes = await fetch(
      `https://api.netlify.com/api/v1/sites/${encodeURIComponent(`${siteName}.netlify.app`)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    if (existingRes.ok) {
      const siteJson = (await existingRes.json()) as { id?: string; ssl_url?: string; url?: string };
      siteId = siteJson.id || '';
      siteSslUrl = siteJson.ssl_url || siteJson.url || siteSslUrl;
    } else {
      const createRes = await fetch('https://api.netlify.com/api/v1/sites', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: siteName }),
      });
      if (!createRes.ok) {
        const errBody = await createRes.text().catch(() => '');
        throw new Error(`Netlify site creation failed (${createRes.status}): ${errBody.slice(0, 240)}`);
      }
      const created = (await createRes.json()) as { id?: string; ssl_url?: string; url?: string };
      siteId = created.id || '';
      siteSslUrl = created.ssl_url || created.url || siteSslUrl;
      notes.push(`Created Netlify site "${siteName}".`);
    }

    if (!siteId) {
      throw new Error('Netlify did not return a valid site ID.');
    }

    // 2. Compute SHA1 digests for file digest deploy
    const fileDigests: Record<string, string> = {};
    const sha1ToFile = new Map<string, ValidatedArchiveFile>();

    for (const file of input.files) {
      const sha1 = crypto.createHash('sha1').update(file.buffer).digest('hex');
      const netlifyPath = file.path.startsWith('/') ? file.path : `/${file.path}`;
      fileDigests[netlifyPath] = sha1;
      sha1ToFile.set(sha1, file);
    }

    const deployRes = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: fileDigests,
        draft: input.environment === 'preview',
      }),
    });

    if (!deployRes.ok) {
      const errBody = await deployRes.text().catch(() => '');
      throw new Error(`Netlify deploy initialization failed (${deployRes.status}): ${errBody.slice(0, 240)}`);
    }

    const deployJson = (await deployRes.json()) as {
      id?: string;
      required?: string[];
      deploy_ssl_url?: string;
      ssl_url?: string;
      state?: string;
    };
    const deployId = deployJson.id;
    if (!deployId) {
      throw new Error('Netlify did not return a deploy ID.');
    }

    const requiredHashes = Array.isArray(deployJson.required) ? deployJson.required : [];
    for (const reqHash of requiredHashes) {
      const matched = sha1ToFile.get(reqHash);
      if (!matched) continue;
      const netlifyPath = matched.path.startsWith('/') ? matched.path : `/${matched.path}`;
      const uploadRes = await fetch(
        `https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployId)}/files${netlifyPath}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(matched.buffer),
        },
      );
      if (!uploadRes.ok) {
        const errBody = await uploadRes.text().catch(() => '');
        throw new Error(`Netlify file upload failed for ${matched.path} (${uploadRes.status}): ${errBody.slice(0, 200)}`);
      }
    }

    let finalState = deployJson.state || 'ready';
    let finalPreviewUrl = deployJson.deploy_ssl_url || siteSslUrl;
    for (let attempt = 0; attempt < 15 && finalState !== 'ready'; attempt += 1) {
      await new Promise((r) => setTimeout(r, 1200));
      const pollRes = await fetch(`https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (pollRes.ok) {
        const polled = (await pollRes.json()) as { state?: string; deploy_ssl_url?: string; error_message?: string };
        finalState = polled.state || finalState;
        finalPreviewUrl = polled.deploy_ssl_url || finalPreviewUrl;
        if (finalState === 'error') {
          throw new Error(polled.error_message || 'Netlify reported a deployment processing error.');
        }
      }
    }

    let subdomainRecordCreated = false;
    const dnsHost = `${siteName}.netlify.app`;
    if (
      input.environment === 'production' &&
      input.credentials.cloudflareZoneId?.trim() &&
      input.credentials.cloudflareApiToken?.trim()
    ) {
      subdomainRecordCreated = await upsertCloudflareSubdomainCname({
        zoneId: input.credentials.cloudflareZoneId.trim(),
        apiToken: input.credentials.cloudflareApiToken.trim(),
        fqdn: input.subdomain,
        targetHost: dnsHost,
      });
    }

    return {
      ok: true,
      provider: this.id,
      providerDeploymentId: deployId,
      productionUrl:
        input.environment === 'production'
          ? subdomainRecordCreated
            ? `https://${input.subdomain}`
            : siteSslUrl
          : null,
      previewUrl: finalPreviewUrl,
      dnsTarget: dnsHost,
      subdomainRecordCreated,
      notes,
    };
  }

  async deleteProjectOrDeployment(params: {
    slug: string;
    providerDeploymentId?: string | null;
    credentials: ProviderCredentialsBundle;
  }): Promise<void> {
    const token = params.credentials.netlifyAccessToken?.trim();
    if (!token) return;
    if (params.providerDeploymentId) {
      await fetch(`https://api.netlify.com/api/v1/deploys/${encodeURIComponent(params.providerDeploymentId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    } else {
      const siteName = `onewall-${params.slug}`.slice(0, 58);
      await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(`${siteName}.netlify.app`)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }
}

class VercelAdapter implements StaticHostingAdapter {
  readonly id = 'vercel' as const;
  readonly displayName = 'Vercel';

  getMissingCredentialFields(creds: ProviderCredentialsBundle): string[] {
    return creds.vercelToken?.trim() ? [] : ['Vercel API Token'];
  }

  async publish(input: AdapterPublishInput): Promise<AdapterPublishResponse> {
    const missing = this.getMissingCredentialFields(input.credentials);
    if (missing.length > 0) {
      return {
        ok: false,
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: this.id,
        missingFields: missing,
        error: 'Vercel API Token required. Configure in Admin Control -> Web Hosting.',
      };
    }

    const token = input.credentials.vercelToken!.trim();
    const teamQuery = input.credentials.vercelTeamId?.trim()
      ? `?teamId=${encodeURIComponent(input.credentials.vercelTeamId.trim())}`
      : '';
    const projectName = `onewall-${input.slug}`.slice(0, 58);
    const fileEntries: Array<{ file: string; sha: string; size: number }> = [];

    for (const file of input.files) {
      const sha1 = crypto.createHash('sha1').update(file.buffer).digest('hex');
      const uploadRes = await fetch(`https://api.vercel.com/v2/files${teamQuery}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'x-vercel-digest': sha1,
        },
        body: new Uint8Array(file.buffer),
      });
      if (!uploadRes.ok && uploadRes.status !== 409) {
        const errBody = await uploadRes.text().catch(() => '');
        throw new Error(`Vercel file upload failed (${uploadRes.status}): ${errBody.slice(0, 220)}`);
      }
      fileEntries.push({
        file: file.path,
        sha: sha1,
        size: file.size,
      });
    }

    const createRes = await fetch(`https://api.vercel.com/v13/deployments${teamQuery}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: projectName,
        files: fileEntries,
        projectSettings: { framework: null },
        ...(input.environment === 'production' ? { target: 'production' } : {}),
      }),
    });

    if (!createRes.ok) {
      const errBody = await createRes.text().catch(() => '');
      throw new Error(`Vercel deployment creation failed (${createRes.status}): ${errBody.slice(0, 240)}`);
    }

    const created = (await createRes.json()) as {
      id?: string;
      url?: string;
      readyState?: string;
      alias?: string[];
    };
    const deployId = created.id;
    if (!deployId) {
      throw new Error('Vercel did not return a deployment ID.');
    }

    let readyState = created.readyState || 'BUILDING';
    let hostUrl = created.url || `${projectName}.vercel.app`;
    let aliases = Array.isArray(created.alias) ? created.alias : [];

    for (let attempt = 0; attempt < 20 && readyState !== 'READY'; attempt += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      const pollRes = await fetch(
        `https://api.vercel.com/v13/deployments/${encodeURIComponent(deployId)}${teamQuery}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (pollRes.ok) {
        const polled = (await pollRes.json()) as {
          readyState?: string;
          url?: string;
          alias?: string[];
        };
        readyState = polled.readyState || readyState;
        hostUrl = polled.url || hostUrl;
        if (Array.isArray(polled.alias)) aliases = polled.alias;
        if (readyState === 'ERROR' || readyState === 'CANCELED') {
          throw new Error(`Vercel deployment ended with state "${readyState}".`);
        }
      }
    }

    const primaryHost = aliases[0] || hostUrl;
    let subdomainRecordCreated = false;
    if (
      input.environment === 'production' &&
      input.credentials.cloudflareZoneId?.trim() &&
      input.credentials.cloudflareApiToken?.trim()
    ) {
      subdomainRecordCreated = await upsertCloudflareSubdomainCname({
        zoneId: input.credentials.cloudflareZoneId.trim(),
        apiToken: input.credentials.cloudflareApiToken.trim(),
        fqdn: input.subdomain,
        targetHost: 'cname.vercel-dns.com',
      });
    }

    return {
      ok: true,
      provider: this.id,
      providerDeploymentId: deployId,
      productionUrl:
        input.environment === 'production'
          ? subdomainRecordCreated
            ? `https://${input.subdomain}`
            : `https://${primaryHost.replace(/^https?:\/\//, '')}`
          : null,
      previewUrl: `https://${hostUrl.replace(/^https?:\/\//, '')}`,
      dnsTarget: 'cname.vercel-dns.com',
      subdomainRecordCreated,
      notes: [],
    };
  }

  async deleteProjectOrDeployment(params: {
    slug: string;
    providerDeploymentId?: string | null;
    credentials: ProviderCredentialsBundle;
  }): Promise<void> {
    const token = params.credentials.vercelToken?.trim();
    if (!token) return;
    const teamQuery = params.credentials.vercelTeamId?.trim()
      ? `?teamId=${encodeURIComponent(params.credentials.vercelTeamId.trim())}`
      : '';
    if (params.providerDeploymentId) {
      await fetch(
        `https://api.vercel.com/v13/deployments/${encodeURIComponent(params.providerDeploymentId)}${teamQuery}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        },
      ).catch(() => {});
    }
  }
}

const ADAPTER_REGISTRY: Record<HostingProviderKind, StaticHostingAdapter> = {
  'supabase-hosting': new SupabaseHostingAdapter(),
  'cloudflare-pages': new CloudflarePagesAdapter(),
  netlify: new NetlifyAdapter(),
  vercel: new VercelAdapter(),
};

export function getHostingAdapter(provider: HostingProviderKind): StaticHostingAdapter {
  return ADAPTER_REGISTRY[provider] ?? ADAPTER_REGISTRY['supabase-hosting'];
}
