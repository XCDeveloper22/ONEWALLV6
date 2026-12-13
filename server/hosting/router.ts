import crypto from 'crypto';
import express from 'express';
import type {
  DeploymentEnvironment,
  HostedDeployment,
  HostingFrameworkId,
  HostingProjectStatus,
  HostingProviderKind,
  ProjectEnvVarInput,
} from '../../src/types/hosting';
import {
  getHostingAdapter,
  removeSupabaseStoragePrefix,
  type ProviderCredentialsBundle,
} from './adapters';
import { runIsolatedBuildWorkspace } from './builder';
import { detectProjectFramework, FRAMEWORK_DEFAULTS } from './frameworkDetector';
import { createHostingGatewayRouter } from './gateway';
import {
  createUserRateLimiter,
  unpackAndScanUpload,
  validateCustomDomain,
  validateSubdomainSlug,
} from './security';
import {
  addCustomDomainRecord,
  appendDeploymentLog,
  createDeploymentRecord,
  createProjectRecord,
  deleteDeploymentRecordAndArtifact,
  deleteDomainRecord,
  deleteProjectRecord,
  findProjectById,
  findProjectOwnedByUser,
  getAdminDashboardData,
  getDecryptedProjectEnvVars,
  getDeploymentById,
  getDeploymentLogs,
  getDomainById,
  getPublicHostingConfig,
  getResolvedCredentials,
  getStoredSettings,
  getUserDashboardData,
  getUserUsageTotals,
  isSubdomainSlugAvailable,
  loadDeploymentArtifactBundle,
  recordSiteRequestHit,
  recordUsageAfterDeployment,
  replaceProjectFilesSnapshot,
  saveDeploymentArtifactBundle,
  setEncryptedProjectEnvVars,
  syncTableToSupabase,
  toPublicProject,
  updateDeploymentRecord,
  updateDomainRecord,
  updateHostingSettings,
  updateProjectRecord,
  updateProviderCredentials,
} from './store';

interface VerifiedActor {
  userId: string;
  email: string;
}

export function createHostingRouter(deps: {
  verifyUser: (req: express.Request) => Promise<VerifiedActor | null>;
  verifyAdmin: (req: express.Request) => Promise<VerifiedActor | null>;
}): express.Router {
  const router = express.Router();

  // Mount live website interactive app gateway (/sites/:slug/*)
  router.use(
    createHostingGatewayRouter({
      onHit: (projectId) => recordSiteRequestHit(projectId),
    }),
  );

  // Route-scoped higher body limit for archive & project uploads (global limit stays 1mb)
  const largeUploadJsonParser = express.json({ limit: '60mb' });
  const deployRateLimit = createUserRateLimiter(60_000, 6);
  const inspectRateLimit = createUserRateLimiter(60_000, 20);

  function extractBearerJwt(req: express.Request): string | undefined {
    const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    return auth.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
  }

  async function lookupTxtAndCnameDns(fqdn: string): Promise<{ txtRecords: string[]; cnameRecords: string[] }> {
    const fetchRecords = async (type: 'TXT' | 'CNAME'): Promise<string[]> => {
      try {
        const res = await fetch(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(fqdn)}&type=${type}`,
          { headers: { Accept: 'application/dns-json' } },
        );
        if (!res.ok) return [];
        const json = (await res.json()) as { Answer?: Array<{ data?: string }> };
        return Array.isArray(json.Answer)
          ? json.Answer.map((a) => (a.data || '').replace(/^"|"$/g, '').trim()).filter(Boolean)
          : [];
      } catch {
        return [];
      }
    };
    const [txtRecords, cnameRecords] = await Promise.all([fetchRecords('TXT'), fetchRecords('CNAME')]);
    return { txtRecords, cnameRecords };
  }

  // Public non-secret hosting limits & adapter availability
  router.get('/api/hosting/config', (_req, res) => {
    return res.json(getPublicHostingConfig());
  });

  // Subdomain availability check
  router.get('/api/hosting/subdomain-check', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const rawSlug = typeof req.query.slug === 'string' ? req.query.slug : '';
    const excludeProjectId =
      typeof req.query.excludeProjectId === 'string' ? req.query.excludeProjectId : undefined;
    const validation = validateSubdomainSlug(rawSlug);
    if (!validation.ok) {
      return res.json({
        available: false,
        slug: rawSlug,
        subdomain: '',
        reason: validation.error,
      });
    }
    const available = isSubdomainSlugAvailable(validation.slug, excludeProjectId);
    const settings = getStoredSettings();
    return res.json({
      available,
      slug: validation.slug,
      subdomain: `${validation.slug}.${settings.base_domain}`,
      reason: available ? null : `Subdomain "${validation.slug}.${settings.base_domain}" is already taken.`,
    });
  });

  // User Hosting Dashboard Bundle
  router.get('/api/hosting/dashboard', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    const data = getUserDashboardData(user.userId);
    return res.json({
      config: getPublicHostingConfig(),
      ...data,
    });
  });

  // Create new website project
  router.post('/api/hosting/projects', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const body = (req.body || {}) as {
      name?: string;
      slug?: string;
      description?: string;
      framework?: HostingFrameworkId;
      build_command?: string;
      output_directory?: string;
      env_vars?: ProjectEnvVarInput[];
    };

    const settings = getStoredSettings();
    const totals = getUserUsageTotals(user.userId);
    if (totals.projectCount >= settings.max_projects_per_user) {
      return res.status(403).json({
        error: `Project limit reached (${settings.max_projects_per_user} websites max per user). Delete an unused site or contact admin.`,
      });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2) {
      return res.status(400).json({ error: 'Website name must be at least 2 characters.' });
    }

    const slugInput = typeof body.slug === 'string' && body.slug.trim() ? body.slug : name;
    const slugCheck = validateSubdomainSlug(slugInput);
    if (!slugCheck.ok) {
      return res.status(400).json({ error: slugCheck.error });
    }
    if (!isSubdomainSlugAvailable(slugCheck.slug)) {
      return res.status(409).json({
        error: `Subdomain "${slugCheck.slug}.${settings.base_domain}" is already in use.`,
      });
    }

    const framework: HostingFrameworkId =
      body.framework && body.framework in FRAMEWORK_DEFAULTS ? body.framework : 'static';
    const defaults = FRAMEWORK_DEFAULTS[framework];
    const buildCommand =
      typeof body.build_command === 'string' ? body.build_command : defaults.defaultBuildCommand;
    const outputDirectory =
      typeof body.output_directory === 'string' && body.output_directory.trim()
        ? body.output_directory
        : defaults.defaultOutputDir;

    const created = createProjectRecord({
      userId: user.userId,
      ownerEmail: user.email,
      ownerName: user.email.split('@')[0] || 'OneWall Creator',
      name,
      slug: slugCheck.slug,
      description: typeof body.description === 'string' ? body.description : '',
      framework,
      buildCommand,
      outputDirectory,
      envVars: Array.isArray(body.env_vars) ? body.env_vars : [],
    });

    const jwt = extractBearerJwt(req);
    void syncTableToSupabase({
      table: 'hosted_projects',
      method: 'POST',
      userJwt: jwt,
      body: {
        id: created.id,
        user_id: created.user_id,
        owner_email: created.owner_email,
        owner_name: created.owner_name,
        name: created.name,
        slug: created.slug,
        subdomain: created.subdomain,
        description: created.description,
        framework: created.framework,
        build_command: created.build_command,
        output_directory: created.output_directory,
        status: created.status,
      },
    });

    return res.status(201).json({ project: toPublicProject(created) });
  });

  // Update own website project configuration & encrypted env vars
  router.patch('/api/hosting/projects/:id', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const existing = findProjectOwnedByUser(req.params.id, user.userId);
    if (!existing) return res.status(404).json({ error: 'Website project not found.' });
    if (existing.status === 'suspended') {
      return res.status(403).json({
        error: `Website is suspended by administration${existing.moderation_reason ? `: ${existing.moderation_reason}` : '.'}`,
      });
    }

    const body = (req.body || {}) as {
      name?: string;
      description?: string;
      framework?: HostingFrameworkId;
      build_command?: string;
      output_directory?: string;
      env_vars?: ProjectEnvVarInput[];
    };

    const updated = updateProjectRecord(existing.id, {
      name: body.name,
      description: body.description,
      framework:
        body.framework && body.framework in FRAMEWORK_DEFAULTS ? body.framework : undefined,
      build_command: body.build_command,
      output_directory: body.output_directory,
    });

    if (Array.isArray(body.env_vars)) {
      setEncryptedProjectEnvVars(existing.id, body.env_vars);
    }

    const finalProject = updated ? findProjectOwnedByUser(existing.id, user.userId) : null;
    return res.json({ project: finalProject ? toPublicProject(finalProject) : null });
  });

  // Delete own website project
  router.delete('/api/hosting/projects/:id', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const existing = findProjectOwnedByUser(req.params.id, user.userId);
    if (!existing) return res.status(404).json({ error: 'Website project not found.' });

    const jwt = extractBearerJwt(req);
    const settings = getStoredSettings();
    const creds = getResolvedCredentials();
    const adapter = getHostingAdapter(settings.active_provider);
    await adapter.deleteProjectOrDeployment({
      slug: existing.slug,
      credentials: creds,
      userId: existing.user_id,
      userJwt: jwt,
    });
    if (settings.active_provider === 'supabase-hosting' || existing.production_url?.includes('/hosted-websites/')) {
      await removeSupabaseStoragePrefix(`${existing.user_id}/${existing.slug}`, jwt).catch(() => {});
    }

    deleteProjectRecord(existing.id);

    void syncTableToSupabase({
      table: 'hosted_projects',
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(existing.id)}`,
      userJwt: jwt,
    });

    return res.json({ deleted: true, id: existing.id });
  });

  // Inspect uploaded ZIP / files BEFORE deployment (server-side validation + framework detection)
  router.post('/api/hosting/inspect-archive', largeUploadJsonParser, async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const rate = inspectRateLimit(user.userId);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({ error: 'Archive inspection rate limit exceeded. Please wait a few seconds.' });
    }

    const body = (req.body || {}) as {
      zipBase64?: string;
      files?: Array<{ path: string; contentBase64: string; mimeType?: string }>;
    };

    try {
      const settings = getStoredSettings();
      const maxUploadBytes = settings.max_upload_size_mb * 1024 * 1024;
      const unpacked = await unpackAndScanUpload({
        zipBase64: body.zipBase64,
        files: body.files,
        maxUploadBytes,
      });

      const recommendation = detectProjectFramework(unpacked.files);
      return res.json({
        fileCount: unpacked.files.length,
        totalBytes: unpacked.totalBytes,
        hasPackageJson: unpacked.files.some((f) => f.path === 'package.json'),
        hasIndexHtml: unpacked.files.some((f) => f.path.toLowerCase().endsWith('index.html')),
        recommendation,
        warnings: unpacked.warnings,
        blockedFiles: unpacked.blockedFiles,
        files: unpacked.files.slice(0, 1200).map((f) => ({
          path: f.path,
          size: f.size,
          mimeType: f.mimeType,
        })),
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Archive validation failed.',
      });
    }
  });

  // Full 12-Step Deployment Pipeline
  router.post('/api/hosting/projects/:id/deploy', largeUploadJsonParser, async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const rate = deployRateLimit(user.userId);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: `Too many deployment requests. Try again in ${rate.retryAfterSec}s.`,
      });
    }

    const project = findProjectOwnedByUser(req.params.id, user.userId);
    if (!project) return res.status(404).json({ error: 'Website project not found.' });

    if (project.status === 'suspended') {
      return res.status(403).json({
        error: `Website "${project.name}" is suspended${project.moderation_reason ? `: ${project.moderation_reason}` : '.'}`,
      });
    }
    if (project.status === 'pending_review') {
      return res.status(403).json({
        error: `Website "${project.name}" is awaiting administrator approval before live deployment.`,
      });
    }

    const settings = getStoredSettings();
    const userTotals = getUserUsageTotals(user.userId);
    if (userTotals.deploymentsToday >= settings.max_deployments_per_day) {
      return res.status(429).json({
        error: `Daily deployment quota reached (${settings.max_deployments_per_day}/day).`,
      });
    }

    const creds: ProviderCredentialsBundle = getResolvedCredentials();
    const adapter = getHostingAdapter(settings.active_provider);
    const missingCreds = adapter.getMissingCredentialFields(creds);
    if (missingCreds.length > 0) {
      return res.status(412).json({
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: adapter.id,
        missingFields: missingCreds,
        error: `Hosting provider (${adapter.displayName}) is not configured yet. Missing: ${missingCreds.join(', ')}. Configure credentials in Admin Control -> Web Hosting.`,
      });
    }

    const body = (req.body || {}) as {
      environment?: DeploymentEnvironment;
      framework?: HostingFrameworkId;
      build_command?: string;
      output_directory?: string;
      zipBase64?: string;
      files?: Array<{ path: string; contentBase64: string; mimeType?: string }>;
      useLastSource?: boolean;
    };

    const environment: DeploymentEnvironment =
      body.environment === 'preview' ? 'preview' : 'production';
    const deploymentId = crypto.randomUUID();
    const startedAt = Date.now();
    const nowIso = new Date().toISOString();

    const deployment: HostedDeployment = {
      id: deploymentId,
      project_id: project.id,
      user_id: user.userId,
      environment,
      status: 'validating',
      provider: adapter.id,
      provider_deployment_id: null,
      deployment_url: null,
      preview_url: null,
      framework:
        body.framework && body.framework in FRAMEWORK_DEFAULTS
          ? body.framework
          : project.framework,
      build_command:
        typeof body.build_command === 'string' ? body.build_command : project.build_command,
      output_directory:
        typeof body.output_directory === 'string' && body.output_directory.trim()
          ? body.output_directory
          : project.output_directory,
      file_count: 0,
      total_size_bytes: 0,
      duration_ms: null,
      error_message: null,
      is_rollback: false,
      rollback_from_deployment_id: null,
      deployed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    createDeploymentRecord(deployment);

    const stepLog = (
      stepNumber: number,
      stepName: string,
      level: 'info' | 'warn' | 'error' | 'success',
      message: string,
    ) => {
      appendDeploymentLog({
        deploymentId,
        projectId: project.id,
        userId: user.userId,
        stepNumber,
        stepName,
        level,
        message,
      });
    };

    try {
      // Step 1 & 2: Upload & Validate Files
      stepLog(1, 'Upload project', 'info', `Received ${environment} deployment payload for ${project.subdomain}.`);
      const maxUploadBytes = settings.max_upload_size_mb * 1024 * 1024;
      const quotaBytes = settings.default_storage_quota_mb * 1024 * 1024;

      let sourceFiles;
      let blockedCount = 0;

      if (body.useLastSource && project.active_deployment_id) {
        const cached = loadDeploymentArtifactBundle(project.id, project.active_deployment_id);
        if (!cached || cached.length === 0) {
          throw new Error('No cached deployment bundle found for redeploy. Upload your project archive or folder.');
        }
        sourceFiles = cached;
        stepLog(2, 'Validate files', 'info', `Loaded ${sourceFiles.length} cached files for redeploy.`);
      } else {
        const unpacked = await unpackAndScanUpload({
          zipBase64: body.zipBase64,
          files: body.files,
          maxUploadBytes,
        });
        sourceFiles = unpacked.files;
        blockedCount = unpacked.blockedFiles.length;
        stepLog(
          2,
          'Validate files',
          'success',
          `Validated ${sourceFiles.length} files (${(unpacked.totalBytes / 1024).toFixed(1)} KB).`,
        );
        if (unpacked.warnings.length > 0) {
          stepLog(2, 'Validate files', 'info', unpacked.warnings.join(' '));
        }
        if (blockedCount > 0) {
          stepLog(
            3,
            'Scan uploaded archive',
            'warn',
            `Filtered ${blockedCount} restricted/blocked entries (${unpacked.blockedFiles
              .slice(0, 3)
              .map((b) => b.path)
              .join(', ')}).`,
          );
        } else {
          stepLog(3, 'Scan uploaded archive', 'success', 'Malware, secret-file, and path-traversal security scan passed.');
        }
      }

      // Quota guard
      const otherProjectsStorage = Math.max(0, userTotals.totalStorageBytes - project.storage_bytes);
      const sourceBytes = sourceFiles.reduce((acc, f) => acc + f.size, 0);
      if (otherProjectsStorage + sourceBytes > quotaBytes) {
        throw new Error(
          `Storage quota exceeded (${settings.default_storage_quota_mb} MB max across your websites).`,
        );
      }

      // Step 4 & 5: Extract Workspace & Detect Framework
      updateDeploymentRecord(deploymentId, { status: 'scanning' });
      stepLog(4, 'Extract isolated workspace', 'info', 'Prepared path-confined temporary build workspace.');
      const detected = detectProjectFramework(sourceFiles);
      const activeFramework = deployment.framework || detected.framework;
      stepLog(
        5,
        'Detect framework',
        'info',
        `Detected ${detected.label}; deploying as "${FRAMEWORK_DEFAULTS[activeFramework].label}" (output "${deployment.output_directory}").`,
      );

      // Step 6, 7, 8: Install Deps, Isolated Build, Validate Build Output
      updateDeploymentRecord(deploymentId, { status: 'building' });
      const envVars = getDecryptedProjectEnvVars(project.id);
      const buildResult = await runIsolatedBuildWorkspace({
        deploymentId,
        files: sourceFiles,
        framework: activeFramework,
        buildCommand: deployment.build_command,
        outputDirectory: deployment.output_directory,
        envVars,
        timeoutSeconds: settings.build_timeout_seconds,
        maxOutputBytes: Math.min(quotaBytes, 150 * 1024 * 1024),
        onLog: (line) => {
          stepLog(7, 'Build project', 'info', line);
        },
      });

      if (buildResult.usedIsolatedBuild) {
        stepLog(6, 'Install dependencies', 'success', 'Installed project dependencies inside isolated sandbox.');
      } else {
        stepLog(6, 'Install dependencies', 'info', 'Static/prebuilt assets detected; skipped package install.');
      }

      stepLog(
        8,
        'Validate build output',
        'success',
        `Verified ${buildResult.outputFiles.length} publishable files (${(
          buildResult.totalOutputBytes / 1024
        ).toFixed(1)} KB).`,
      );

      // Step 9, 10, 11: Publish to Real Hosting Provider
      updateDeploymentRecord(deploymentId, {
        status: 'deploying',
        file_count: buildResult.outputFiles.length,
        total_size_bytes: buildResult.totalOutputBytes,
      });
      stepLog(9, 'Publish files', 'info', `Uploading validated build to ${adapter.displayName}...`);

      const jwt = extractBearerJwt(req);
      const publishRes = await adapter.publish({
        slug: project.slug,
        subdomain: project.subdomain,
        environment,
        files: buildResult.outputFiles,
        credentials: creds,
        userId: user.userId,
        deploymentId,
        userJwt: jwt,
      });

      if (!publishRes.ok) {
        throw new Error(publishRes.error);
      }
      for (const note of publishRes.notes) {
        stepLog(9, 'Publish files', 'info', note);
      }

      stepLog(
        10,
        'Configure routing',
        'success',
        publishRes.subdomainRecordCreated
          ? `Configured HTTPS routing for ${project.subdomain} -> ${publishRes.dnsTarget}.`
          : `Configured ${adapter.displayName} HTTPS hosting target (${publishRes.dnsTarget}).`,
      );

      const finalLiveUrl = publishRes.productionUrl || publishRes.previewUrl;
      stepLog(
        11,
        'Assign URL',
        'success',
        `Assigned live URL: ${finalLiveUrl || 'Pending URL'}`,
      );

      // Save artifact snapshot for future rollback/redeploy
      saveDeploymentArtifactBundle(project.id, deploymentId, buildResult.outputFiles);
      replaceProjectFilesSnapshot({
        projectId: project.id,
        deploymentId,
        userId: user.userId,
        files: buildResult.outputFiles,
        isOutput: true,
      });

      const durationMs = Date.now() - startedAt;
      const deployedAt = new Date().toISOString();
      const finishedDep = updateDeploymentRecord(deploymentId, {
        status: 'live',
        provider_deployment_id: publishRes.providerDeploymentId,
        deployment_url: finalLiveUrl,
        preview_url: publishRes.previewUrl,
        duration_ms: durationMs,
        deployed_at: deployedAt,
      });

      recordUsageAfterDeployment({
        projectId: project.id,
        userId: user.userId,
        storageBytes: buildResult.totalOutputBytes,
        transferredBytes: buildResult.totalOutputBytes,
        productionUrl: publishRes.productionUrl,
        previewUrl: publishRes.previewUrl,
        activeDeploymentId: deploymentId,
        dnsTarget: publishRes.dnsTarget,
      });

      updateProjectRecord(project.id, {
        framework: activeFramework,
        build_command: deployment.build_command,
        output_directory: deployment.output_directory,
      });

      stepLog(
        12,
        'Report result',
        'success',
        `Deployment complete in ${(durationMs / 1000).toFixed(1)}s on ${adapter.displayName}.`,
      );

      if (finishedDep) {
        void syncTableToSupabase({
          table: 'hosted_deployments',
          method: 'POST',
          userJwt: jwt,
          body: finishedDep,
        });
      }

      const refreshedProject = findProjectById(project.id);
      if (refreshedProject) {
        void syncTableToSupabase({
          table: 'hosted_projects',
          method: 'PATCH',
          query: `id=eq.${encodeURIComponent(project.id)}`,
          userJwt: jwt,
          body: {
            is_published: refreshedProject.is_published,
            production_url: refreshedProject.production_url,
            preview_url: refreshedProject.preview_url,
            active_deployment_id: refreshedProject.active_deployment_id,
            storage_bytes: refreshedProject.storage_bytes,
            last_deployed_at: refreshedProject.last_deployed_at,
          },
        });
      }
      return res.status(201).json({
        deployment: finishedDep,
        project: refreshedProject ? toPublicProject(refreshedProject) : null,
        logs: getDeploymentLogs(deploymentId),
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Deployment failed unexpectedly.';
      updateDeploymentRecord(deploymentId, {
        status: 'failed',
        duration_ms: Date.now() - startedAt,
        error_message: errorMessage,
      });
      stepLog(12, 'Report result', 'error', errorMessage);
      return res.status(400).json({
        error: errorMessage,
        deployment: getDeploymentById(deploymentId),
        logs: getDeploymentLogs(deploymentId),
      });
    }
  });

  // Rollback to a prior live deployment snapshot
  router.post('/api/hosting/deployments/:deploymentId/rollback', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const target = getDeploymentById(req.params.deploymentId);
    if (!target || target.user_id !== user.userId) {
      return res.status(404).json({ error: 'Deployment not found.' });
    }
    const project = findProjectOwnedByUser(target.project_id, user.userId);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    if (project.status === 'suspended') {
      return res.status(403).json({ error: 'Cannot rollback a suspended website.' });
    }

    const bundle = loadDeploymentArtifactBundle(project.id, target.id);
    if (!bundle || bundle.length === 0) {
      return res.status(400).json({
        error: 'Stored artifact snapshot for this deployment is unavailable. Upload the project archive to redeploy.',
      });
    }

    const settings = getStoredSettings();
    const creds = getResolvedCredentials();
    const adapter = getHostingAdapter(settings.active_provider);
    const missingCreds = adapter.getMissingCredentialFields(creds);
    if (missingCreds.length > 0) {
      return res.status(412).json({
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: adapter.id,
        missingFields: missingCreds,
        error: `Hosting provider (${adapter.displayName}) is not configured yet.`,
      });
    }

    const newDeployId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const startedAt = Date.now();

    const rollbackDep: HostedDeployment = {
      id: newDeployId,
      project_id: project.id,
      user_id: user.userId,
      environment: 'production',
      status: 'deploying',
      provider: adapter.id,
      provider_deployment_id: null,
      deployment_url: null,
      preview_url: null,
      framework: target.framework,
      build_command: target.build_command,
      output_directory: target.output_directory,
      file_count: bundle.length,
      total_size_bytes: target.total_size_bytes,
      duration_ms: null,
      error_message: null,
      is_rollback: true,
      rollback_from_deployment_id: target.id,
      deployed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    createDeploymentRecord(rollbackDep);

    try {
      appendDeploymentLog({
        deploymentId: newDeployId,
        projectId: project.id,
        userId: user.userId,
        stepNumber: 1,
        stepName: 'Rollback snapshot',
        level: 'info',
        message: `Rolling back ${project.subdomain} to deployment ${target.id.slice(0, 8)}...`,
      });

      const jwt = extractBearerJwt(req);
      const publishRes = await adapter.publish({
        slug: project.slug,
        subdomain: project.subdomain,
        environment: 'production',
        files: bundle,
        credentials: creds,
        userId: user.userId,
        deploymentId: newDeployId,
        userJwt: jwt,
      });

      if (!publishRes.ok) {
        throw new Error(publishRes.error);
      }

      saveDeploymentArtifactBundle(project.id, newDeployId, bundle);
      const finished = updateDeploymentRecord(newDeployId, {
        status: 'live',
        provider_deployment_id: publishRes.providerDeploymentId,
        deployment_url: publishRes.productionUrl || publishRes.previewUrl,
        preview_url: publishRes.previewUrl,
        duration_ms: Date.now() - startedAt,
        deployed_at: new Date().toISOString(),
      });

      recordUsageAfterDeployment({
        projectId: project.id,
        userId: user.userId,
        storageBytes: target.total_size_bytes,
        transferredBytes: target.total_size_bytes,
        productionUrl: publishRes.productionUrl,
        previewUrl: publishRes.previewUrl,
        activeDeploymentId: newDeployId,
        dnsTarget: publishRes.dnsTarget,
      });

      appendDeploymentLog({
        deploymentId: newDeployId,
        projectId: project.id,
        userId: user.userId,
        stepNumber: 12,
        stepName: 'Report result',
        level: 'success',
        message: `Rollback complete -> ${publishRes.productionUrl || publishRes.previewUrl}`,
      });

      return res.status(201).json({
        deployment: finished,
        logs: getDeploymentLogs(newDeployId),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rollback failed.';
      updateDeploymentRecord(newDeployId, {
        status: 'failed',
        error_message: msg,
        duration_ms: Date.now() - startedAt,
      });
      return res.status(400).json({ error: msg });
    }
  });

  // Deployment logs
  router.get('/api/hosting/deployments/:deploymentId/logs', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const dep = getDeploymentById(req.params.deploymentId);
    if (!dep) return res.status(404).json({ error: 'Deployment not found.' });
    const admin = await deps.verifyAdmin(req);
    if (dep.user_id !== user.userId && !admin) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    return res.json({ logs: getDeploymentLogs(dep.id) });
  });

  // Delete single deployment
  router.delete('/api/hosting/deployments/:deploymentId', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const dep = getDeploymentById(req.params.deploymentId);
    if (!dep || dep.user_id !== user.userId) {
      return res.status(404).json({ error: 'Deployment not found.' });
    }

    const project = findProjectOwnedByUser(dep.project_id, user.userId);
    const jwt = extractBearerJwt(req);
    if (project && dep.provider_deployment_id) {
      const adapter = getHostingAdapter(dep.provider);
      await adapter.deleteProjectOrDeployment({
        slug: project.slug,
        providerDeploymentId: dep.provider_deployment_id,
        credentials: getResolvedCredentials(),
        userId: user.userId,
        userJwt: jwt,
      });
    }

    deleteDeploymentRecordAndArtifact(dep.project_id, dep.id);
    return res.json({ deleted: true, id: dep.id });
  });

  // Unpublish live website (removes live Supabase Storage production folder while keeping deployment history)
  router.post('/api/hosting/projects/:id/unpublish', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const project = findProjectOwnedByUser(req.params.id, user.userId);
    if (!project) return res.status(404).json({ error: 'Website project not found.' });

    const jwt = extractBearerJwt(req);
    const settings = getStoredSettings();
    const adapter = getHostingAdapter(settings.active_provider);
    if (settings.active_provider === 'supabase-hosting' || project.production_url?.includes('/hosted-websites/')) {
      await removeSupabaseStoragePrefix(`${project.user_id}/${project.slug}/production`, jwt).catch(() => {});
    } else {
      await adapter.deleteProjectOrDeployment({
        slug: project.slug,
        credentials: getResolvedCredentials(),
        userId: project.user_id,
        userJwt: jwt,
      });
    }

    const updated = updateProjectRecord(project.id, {
      is_published: false,
      production_url: null,
    });

    if (project.active_deployment_id) {
      appendDeploymentLog({
        deploymentId: project.active_deployment_id,
        projectId: project.id,
        userId: user.userId,
        stepNumber: 13,
        stepName: 'Unpublish website',
        level: 'warn',
        message: 'Website unpublished by owner; public production files removed from live hosting directory.',
      });
    }

    void syncTableToSupabase({
      table: 'hosted_projects',
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(project.id)}`,
      userJwt: jwt,
      body: { is_published: false, production_url: null },
    });

    return res.json({ project: updated ? toPublicProject(updated) : null });
  });

  // Republish latest deployment snapshot live
  router.post('/api/hosting/projects/:id/publish', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const project = findProjectOwnedByUser(req.params.id, user.userId);
    if (!project) return res.status(404).json({ error: 'Website project not found.' });
    if (project.status === 'suspended') {
      return res.status(403).json({ error: 'Cannot publish a suspended website.' });
    }
    if (project.status === 'pending_review') {
      return res.status(403).json({ error: 'Website is awaiting administrator approval.' });
    }

    const targetDepId = project.active_deployment_id;
    const bundle = targetDepId ? loadDeploymentArtifactBundle(project.id, targetDepId) : null;
    if (!bundle || bundle.length === 0) {
      return res.status(400).json({
        error: 'No saved deployment snapshot found. Upload your website ZIP or files to publish.',
      });
    }

    const jwt = extractBearerJwt(req);
    const settings = getStoredSettings();
    const creds = getResolvedCredentials();
    const adapter = getHostingAdapter(settings.active_provider);
    const missingCreds = adapter.getMissingCredentialFields(creds);
    if (missingCreds.length > 0) {
      return res.status(412).json({
        code: 'HOSTING_PROVIDER_NOT_CONFIGURED',
        provider: adapter.id,
        missingFields: missingCreds,
        error: `Hosting provider (${adapter.displayName}) is missing credentials.`,
      });
    }

    try {
      const publishRes = await adapter.publish({
        slug: project.slug,
        subdomain: project.subdomain,
        environment: 'production',
        files: bundle,
        credentials: creds,
        userId: user.userId,
        deploymentId: targetDepId || undefined,
        userJwt: jwt,
      });
      if (!publishRes.ok) {
        return res.status(412).json(publishRes);
      }
      const updated = updateProjectRecord(project.id, {
        is_published: true,
        production_url: publishRes.productionUrl || publishRes.previewUrl,
      });
      void syncTableToSupabase({
        table: 'hosted_projects',
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(project.id)}`,
        userJwt: jwt,
        body: {
          is_published: true,
          production_url: publishRes.productionUrl || publishRes.previewUrl,
        },
      });
      return res.json({ project: updated ? toPublicProject(updated) : null });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not publish website.',
      });
    }
  });

  // Add custom domain
  router.post('/api/hosting/projects/:id/domains', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const settings = getStoredSettings();
    if (!settings.allow_custom_domains) {
      return res.status(403).json({ error: 'Custom domains are currently disabled by site administration.' });
    }

    const project = findProjectOwnedByUser(req.params.id, user.userId);
    if (!project) return res.status(404).json({ error: 'Website project not found.' });

    const rawDomain = typeof req.body?.domain === 'string' ? req.body.domain : '';
    const check = validateCustomDomain(rawDomain);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    try {
      const dnsTarget =
        settings.active_provider === 'supabase-hosting'
          ? 'cname.onewall.online'
          : `onewall-${project.slug}.pages.dev`;
      const domain = addCustomDomainRecord({
        projectId: project.id,
        userId: user.userId,
        domain: check.domain,
        dnsTarget,
      });
      return res.status(201).json({ domain });
    } catch (err) {
      return res.status(409).json({
        error: err instanceof Error ? err.message : 'Domain could not be added.',
      });
    }
  });

  // Verify custom domain ownership via real DNS TXT + CNAME lookup
  router.post('/api/hosting/domains/:domainId/verify', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const dom = getDomainById(req.params.domainId);
    if (!dom) return res.status(404).json({ error: 'Domain not found.' });
    const admin = await deps.verifyAdmin(req);
    if (dom.user_id !== user.userId && !admin) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    if (dom.domain_type === 'subdomain') {
      const updated = updateDomainRecord(dom.id, {
        verified: true,
        ssl_status: 'active',
        last_checked_at: new Date().toISOString(),
      });
      return res.json({ verified: true, domain: updated });
    }

    const [txtLookup, rootLookup] = await Promise.all([
      lookupTxtAndCnameDns(`_onewall-verification.${dom.domain}`),
      lookupTxtAndCnameDns(dom.domain),
    ]);

    const hasTokenTxt =
      txtLookup.txtRecords.some((t) => t.includes(dom.verification_token)) ||
      rootLookup.txtRecords.some((t) => t.includes(dom.verification_token));
    const hasCname = rootLookup.cnameRecords.some((c) =>
      c.toLowerCase().includes(dom.dns_target.toLowerCase()),
    );

    const verified = hasTokenTxt && hasCname;
    const updated = updateDomainRecord(dom.id, {
      verified,
      ssl_status: verified ? 'active' : 'pending',
      last_checked_at: new Date().toISOString(),
    });

    if (!verified) {
      return res.status(200).json({
        verified: false,
        domain: updated,
        diagnostics: {
          txtFound: hasTokenTxt,
          cnameFound: hasCname,
          expectedTxtHost: `_onewall-verification.${dom.domain}`,
          expectedTxtValue: dom.verification_token,
          expectedCnameTarget: dom.dns_target,
        },
      });
    }

    return res.json({ verified: true, domain: updated });
  });

  router.delete('/api/hosting/domains/:domainId', async (req, res) => {
    const user = await deps.verifyUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });

    const dom = getDomainById(req.params.domainId);
    if (!dom) return res.status(404).json({ error: 'Domain not found.' });
    const admin = await deps.verifyAdmin(req);
    if (dom.user_id !== user.userId && !admin) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    if (dom.domain_type === 'subdomain') {
      return res.status(400).json({ error: 'Default project subdomain cannot be deleted independently; delete the website project instead.' });
    }
    deleteDomainRecord(dom.id);
    return res.json({ deleted: true, id: dom.id });
  });

  // =========================================================================
  // ADMIN HOSTING MANAGEMENT ROUTES (xandercamarin@gmail.com ONLY)
  // =========================================================================
  router.get('/api/admin/hosting/dashboard', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });
    return res.json(getAdminDashboardData());
  });

  router.patch('/api/admin/hosting/settings', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });

    const body = (req.body || {}) as {
      active_provider?: HostingProviderKind;
      base_domain?: string;
      max_upload_size_mb?: number;
      default_storage_quota_mb?: number;
      max_projects_per_user?: number;
      max_deployments_per_day?: number;
      auto_approve_websites?: boolean;
      allow_custom_domains?: boolean;
      build_timeout_seconds?: number;
    };

    updateHostingSettings(body);
    return res.json({ settings: getAdminDashboardData().settings });
  });

  // Write-only provider credentials update (never echoes plaintext back!)
  router.put('/api/admin/hosting/credentials', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });

    const body = (req.body || {}) as Partial<ProviderCredentialsBundle>;
    updateProviderCredentials(body);
    return res.json({ settings: getAdminDashboardData().settings });
  });

  router.patch('/api/admin/hosting/projects/:id/moderation', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });

    const proj = findProjectById(req.params.id);
    if (!proj) return res.status(404).json({ error: 'Website project not found.' });

    const status = req.body?.status as HostingProjectStatus | undefined;
    if (
      status !== 'active' &&
      status !== 'suspended' &&
      status !== 'pending_review' &&
      status !== 'archived'
    ) {
      return res.status(400).json({ error: 'Invalid website moderation status.' });
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : null;
    const updated = updateProjectRecord(proj.id, {
      status,
      moderation_reason: status === 'suspended' ? reason || 'Suspended by administrator' : null,
    });
    return res.json({ project: updated ? toPublicProject(updated) : null });
  });

  router.delete('/api/admin/hosting/projects/:id', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });

    const proj = findProjectById(req.params.id);
    if (!proj) return res.status(404).json({ error: 'Website project not found.' });

    const jwt = extractBearerJwt(req);
    const settings = getStoredSettings();
    const adapter = getHostingAdapter(settings.active_provider);
    await adapter.deleteProjectOrDeployment({
      slug: proj.slug,
      credentials: getResolvedCredentials(),
      userId: proj.user_id,
      userJwt: jwt,
    });
    if (settings.active_provider === 'supabase-hosting' || proj.production_url?.includes('/hosted-websites/')) {
      await removeSupabaseStoragePrefix(`${proj.user_id}/${proj.slug}`, jwt).catch(() => {});
    }
    deleteProjectRecord(proj.id);
    return res.json({ deleted: true, id: proj.id });
  });

  router.post('/api/admin/hosting/domains/:domainId/force-verify', async (req, res) => {
    const admin = await deps.verifyAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Administrator privileges required.' });

    const dom = getDomainById(req.params.domainId);
    if (!dom) return res.status(404).json({ error: 'Domain not found.' });
    const nextVerified = typeof req.body?.verified === 'boolean' ? req.body.verified : true;
    const updated = updateDomainRecord(dom.id, {
      verified: nextVerified,
      ssl_status: nextVerified ? 'active' : 'pending',
      last_checked_at: new Date().toISOString(),
    });
    return res.json({ domain: updated });
  });

  return router;
}
