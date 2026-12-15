import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  EyeOff,
  FileCode2,
  Globe,
  HardDrive,
  History,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HOSTING_SETUP_SQL } from '../services/hostingSchemaSql';
import {
  addCustomDomain,
  checkSubdomainAvailability,
  createHostedProject,
  deleteHostedDeployment,
  deleteHostedDomain,
  deleteHostedProject,
  deployHostedProject,
  fetchDeploymentLogs,
  fetchHostingDashboard,
  formatBytes,
  HostingApiError,
  inspectArchiveUpload,
  publishHostedProject,
  resolveInteractiveSiteUrl,
  rollbackDeployment,
  unpublishHostedProject,
  updateHostedProject,
  verifyHostedDomain,
} from '../services/hostingService';
import {
  HOSTING_STARTER_TEMPLATES,
  type HostingStarterTemplate,
  serializeTemplateForUpload,
} from '../services/hostingTemplates';
import type {
  DeploymentEnvironment,
  HostedDeployment,
  HostedDeploymentLog,
  HostedDomain,
  HostedProject,
  HostingDashboardBundle,
  HostingFrameworkId,
  ProjectEnvVarInput,
} from '../types/hosting';
import {
  type PreparedUploadBundle,
  ProjectUploadDropzone,
} from './hosting/ProjectUploadDropzone';

interface WebsitesWorkspaceViewProps {
  user: User;
  isOwner: boolean;
  onOpenAdminHosting?: () => void;
}

type ProjectTabId = 'overview' | 'deploy' | 'deployments' | 'domains' | 'analytics' | 'settings';
type PreviewViewportMode = 'desktop' | 'mobile';

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getAppInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function renderStatusLabel(status: string, isPublished?: boolean): {
  kind: 'suspended' | 'pending' | 'failed' | 'building' | 'live' | 'draft';
  textClass: string;
  label: string;
} {
  if (status === 'suspended') {
    return {
      kind: 'suspended',
      textClass: 'text-red-700 dark:text-red-300',
      label: 'Suspended',
    };
  }
  if (status === 'pending_review') {
    return {
      kind: 'pending',
      textClass: 'text-amber-700 dark:text-amber-300',
      label: 'Pending Review',
    };
  }
  if (status === 'failed' || status === 'error') {
    return {
      kind: 'failed',
      textClass: 'text-red-700 dark:text-red-300',
      label: 'Failed',
    };
  }
  if (status === 'building' || status === 'deploying' || status === 'validating' || status === 'scanning') {
    return {
      kind: 'building',
      textClass: 'text-amber-700 dark:text-amber-300',
      label: status.charAt(0).toUpperCase() + status.slice(1),
    };
  }
  if (isPublished || status === 'live') {
    return {
      kind: 'live',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      label: 'Live',
    };
  }
  return {
    kind: 'draft',
    textClass: 'text-[#6B5058] dark:text-zinc-400',
    label: 'Draft',
  };
}

function renderStatusIcon(kind: ReturnType<typeof renderStatusLabel>['kind']) {
  switch (kind) {
    case 'live':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'building':
      return <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />;
    case 'failed':
      return <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'suspended':
      return <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'pending':
      return <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function WebsitesWorkspaceView({
  isOwner,
  onOpenAdminHosting,
}: WebsitesWorkspaceViewProps) {
  const [bundle, setBundle] = useState<HostingDashboardBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorCode, setLoadErrorCode] = useState<string | null>(null);
  const [copiedSetupSql, setCopiedSetupSql] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Navigation within My Websites
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [activeProjectTab, setActiveProjectTab] = useState<ProjectTabId>('overview');
  const [isCreatingNew, setIsCreatingNew] = useState(false);

  // Create New Website Wizard state
  const [createName, setCreateName] = useState('');
  const [createSlug, setCreateSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    subdomain: string;
    reason: string | null;
  }>({ checking: false, available: null, subdomain: '', reason: null });
  const [createDesc, setCreateDesc] = useState('');
  const [createFramework, setCreateFramework] = useState<HostingFrameworkId>('static');
  const [createBuildCmd, setCreateBuildCmd] = useState('');
  const [createOutputDir, setCreateOutputDir] = useState('.');
  const [createEnvVars, setCreateEnvVars] = useState<ProjectEnvVarInput[]>([]);
  const [createEnv, setCreateEnv] = useState<DeploymentEnvironment>('production');
  const [createPreparedUpload, setCreatePreparedUpload] = useState<PreparedUploadBundle | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Deploy / Redeploy state inside project
  const [deployPreparedUpload, setDeployPreparedUpload] = useState<PreparedUploadBundle | null>(null);
  const [deployEnv, setDeployEnv] = useState<DeploymentEnvironment>('production');
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployProgress, setDeployProgress] = useState(0);
  const [deployNotice, setDeployNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const deployAbortRef = useRef<AbortController | null>(null);

  // Overview Live App Frame
  const [previewViewport, setPreviewViewport] = useState<PreviewViewportMode>('desktop');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);

  // Logs Inspector
  const [inspectedDeploymentId, setInspectedDeploymentId] = useState<string | null>(null);
  const [inspectedLogs, setInspectedLogs] = useState<HostedDeploymentLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Domains
  const [newCustomDomain, setNewCustomDomain] = useState('');
  const [isAddingDomain, setIsAddingDomain] = useState(false);
  const [verifyingDomainId, setVerifyingDomainId] = useState<string | null>(null);
  const [domainDiagnostics, setDomainDiagnostics] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Files Search
  const [fileFilter, setFileFilter] = useState('');

  // Project Settings & Env Vars
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editFramework, setEditFramework] = useState<HostingFrameworkId>('static');
  const [editBuildCmd, setEditBuildCmd] = useState('');
  const [editOutputDir, setEditOutputDir] = useState('.');
  const [editEnvDrafts, setEditEnvDrafts] = useState<ProjectEnvVarInput[]>([]);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [confirmDeleteDeploymentId, setConfirmDeleteDeploymentId] = useState<string | null>(null);
  const [isTogglingPublish, setIsTogglingPublish] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);
    setLoadError(null);
    setLoadErrorCode(null);
    try {
      const next = await fetchHostingDashboard();
      setBundle(next);
    } catch (err) {
      setLoadErrorCode(err instanceof HostingApiError ? err.code || null : null);
      setLoadError(err instanceof Error ? err.message : 'Unable to load hosting dashboard.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  // Auto-slug from website name until user edits slug manually
  useEffect(() => {
    if (slugTouched) return;
    const auto = createName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    setCreateSlug(auto);
  }, [createName, slugTouched]);

  // Debounced subdomain availability check
  useEffect(() => {
    if (!isCreatingNew) return;
    const clean = createSlug.trim();
    if (clean.length < 3) {
      setSlugCheck({
        checking: false,
        available: null,
        subdomain: clean ? `${clean}.${bundle?.config.baseDomain || 'onewall.online'}` : '',
        reason: clean ? 'Minimum 3 characters required.' : null,
      });
      return;
    }

    setSlugCheck((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(() => {
      void checkSubdomainAvailability(clean)
        .then((res) => {
          setSlugCheck({
            checking: false,
            available: res.available,
            subdomain: res.subdomain,
            reason: res.reason,
          });
        })
        .catch(() => {
          setSlugCheck((prev) => ({ ...prev, checking: false }));
        });
    }, 280);

    return () => window.clearTimeout(timer);
  }, [createSlug, isCreatingNew, bundle?.config.baseDomain]);

  const selectedProject: HostedProject | null = useMemo(() => {
    if (!bundle || !selectedProjectId) return null;
    return bundle.projects.find((p) => p.id === selectedProjectId) ?? null;
  }, [bundle, selectedProjectId]);

  useEffect(() => {
    if (!selectedProject) return;
    setEditName(selectedProject.name);
    setEditDesc(selectedProject.description);
    setEditFramework(selectedProject.framework);
    setEditBuildCmd(selectedProject.build_command);
    setEditOutputDir(selectedProject.output_directory);
    setEditEnvDrafts(
      selectedProject.env_vars_masked.map((v) => ({
        key: v.key,
        value: '__KEEP_EXISTING__',
      })),
    );
    setConfirmDeleteProject(false);
    setDeployNotice(null);
    setFileFilter('');
    setPreviewViewport('desktop');
    setPreviewReloadKey((k) => k + 1);
  }, [selectedProject]);

  const projectDeployments: HostedDeployment[] = useMemo(() => {
    if (!bundle || !selectedProject) return [];
    return bundle.deployments.filter((d) => d.project_id === selectedProject.id);
  }, [bundle, selectedProject]);

  const projectDomains: HostedDomain[] = useMemo(() => {
    if (!bundle || !selectedProject) return [];
    return bundle.domains.filter((d) => d.project_id === selectedProject.id);
  }, [bundle, selectedProject]);

  const projectUsage = useMemo(() => {
    if (!bundle || !selectedProject) return null;
    return bundle.usage.find((u) => u.project_id === selectedProject.id) ?? null;
  }, [bundle, selectedProject]);

  const projectFiles = useMemo(() => {
    if (!bundle || !selectedProject) return [];
    return bundle.filesByProject[selectedProject.id] ?? [];
  }, [bundle, selectedProject]);

  const filteredProjectFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return projectFiles;
    return projectFiles.filter((f) => f.file_path.toLowerCase().includes(q));
  }, [projectFiles, fileFilter]);

  const totalStorageUsed = useMemo(
    () => (bundle?.projects ?? []).reduce((sum, p) => sum + (p.storage_bytes || 0), 0),
    [bundle],
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const deploymentsToday = useMemo(
    () =>
      (bundle?.usage ?? [])
        .filter((u) => u.last_deploy_date === todayStr)
        .reduce((sum, u) => sum + (u.daily_deployments || 0), 0),
    [bundle, todayStr],
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bundle?.projects ?? [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.subdomain.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q),
    );
  }, [bundle, searchQuery]);

  function copyText(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  }

  function applyFrameworkPreset(fw: HostingFrameworkId, mode: 'create' | 'edit') {
    const def = bundle?.config.supportedFrameworks.find((f) => f.id === fw);
    if (mode === 'create') {
      setCreateFramework(fw);
      if (def) {
        setCreateBuildCmd(def.defaultBuildCommand);
        setCreateOutputDir(def.defaultOutputDir);
      }
    } else {
      setEditFramework(fw);
      if (def) {
        setEditBuildCmd(def.defaultBuildCommand);
        setEditOutputDir(def.defaultOutputDir);
      }
    }
  }

  function handlePreparedCreateUpload(prepared: PreparedUploadBundle | null) {
    setCreatePreparedUpload(prepared);
    if (!prepared) {
      setSelectedTemplateId(null);
      return;
    }
    const rec = prepared.inspection.recommendation;
    setCreateFramework(rec.framework);
    setCreateBuildCmd(rec.buildCommand);
    setCreateOutputDir(rec.outputDirectory);
  }

  async function handleSelectStarterTemplate(template: HostingStarterTemplate, openWizard = false) {
    if (openWizard) {
      setSelectedProjectId(null);
      setIsCreatingNew(true);
    }
    setCreateError(null);
    setLoadingTemplateId(template.id);
    try {
      const files = serializeTemplateForUpload(template);
      const inspection = await inspectArchiveUpload({ files });
      const uniqueSuffix = Math.random().toString(36).slice(2, 6);
      if (!createName.trim() || selectedTemplateId !== null) {
        setCreateName(template.name);
        setCreateDesc(template.tagline);
      }
      if (!slugTouched) {
        setCreateSlug(`${template.defaultSlug}-${uniqueSuffix}`);
      }
      setSelectedTemplateId(template.id);
      handlePreparedCreateUpload({
        mode: 'files',
        label: `${template.name} Starter (${inspection.fileCount} files)`,
        files,
        inspection,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not prepare starter template.');
    } finally {
      setLoadingTemplateId(null);
    }
  }

  function openProjectConsole(project: HostedProject, tabOverride?: ProjectTabId) {
    const hasDeployment = Boolean(project.active_deployment_id || project.production_url || project.preview_url);
    setSelectedProjectId(project.id);
    setIsCreatingNew(false);
    setActiveProjectTab(tabOverride ?? (hasDeployment ? 'overview' : 'deploy'));
  }

  async function handleInspectDeploymentLogs(deploymentId: string) {
    setInspectedDeploymentId(deploymentId);
    setIsLoadingLogs(true);
    try {
      const res = await fetchDeploymentLogs(deploymentId);
      setInspectedLogs(res.logs);
    } catch {
      setInspectedLogs([]);
    } finally {
      setIsLoadingLogs(false);
    }
  }

  async function handleCreateAndOptionalDeploy(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    if (createName.trim().length < 2) {
      setCreateError('Enter a website name (at least 2 characters).');
      return;
    }
    if (createSlug.trim().length < 3 || slugCheck.available === false) {
      setCreateError(slugCheck.reason || 'Choose an available subdomain slug (3+ characters).');
      return;
    }

    setIsSubmittingCreate(true);
    try {
      const { project } = await createHostedProject({
        name: createName.trim(),
        slug: createSlug.trim(),
        description: createDesc.trim(),
        framework: createFramework,
        build_command: createBuildCmd,
        output_directory: createOutputDir,
        env_vars: createEnvVars.filter((v) => v.key.trim() && v.value.trim()),
      });

      const pendingUpload = createPreparedUpload;
      const targetEnv = createEnv;
      setIsCreatingNew(false);
      setCreateName('');
      setCreateSlug('');
      setSlugTouched(false);
      setCreateDesc('');
      setCreateEnvVars([]);
      setCreatePreparedUpload(null);
      setSelectedTemplateId(null);

      setSelectedProjectId(project.id);

      if (pendingUpload) {
        setActiveProjectTab('deployments');
        setIsDeploying(true);
        setDeployProgress(12);
        setDeployNotice(null);
        const controller = new AbortController();
        deployAbortRef.current = controller;

        try {
          const result = await deployHostedProject(
            project.id,
            {
              environment: targetEnv,
              framework: createFramework,
              build_command: createBuildCmd,
              output_directory: createOutputDir,
              zipBase64: pendingUpload.zipBase64,
              files: pendingUpload.files,
            },
            {
              signal: controller.signal,
              onProgress: (pct) => setDeployProgress(pct),
            },
          );
          setInspectedDeploymentId(result.deployment.id);
          setInspectedLogs(result.logs);
          setActiveProjectTab('overview');
          setPreviewReloadKey((k) => k + 1);
          setDeployNotice({
            tone: 'success',
            text: `Published live at ${result.deployment.deployment_url || result.deployment.preview_url || project.subdomain}`,
          });
        } catch (deployErr) {
          const msg =
            deployErr instanceof Error ? deployErr.message : 'Initial deployment failed.';
          if (deployErr instanceof HostingApiError && deployErr.logs) {
            setInspectedLogs(deployErr.logs);
            const firstLogDepId = deployErr.logs[0]?.deployment_id;
            if (firstLogDepId) setInspectedDeploymentId(firstLogDepId);
          }
          setDeployNotice({ tone: 'error', text: msg });
        } finally {
          deployAbortRef.current = null;
          setIsDeploying(false);
          setDeployProgress(0);
        }
      } else {
        setActiveProjectTab('deploy');
      }

      await loadDashboard(true);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create website.');
    } finally {
      setIsSubmittingCreate(false);
    }
  }

  async function handleDeployProject(useLastSource: boolean) {
    if (!selectedProject) return;
    if (!useLastSource && !deployPreparedUpload) {
      setDeployNotice({
        tone: 'error',
        text: 'Upload a ZIP archive, project folder, or files first before deploying.',
      });
      return;
    }

    setIsDeploying(true);
    setDeployProgress(8);
    setDeployNotice(null);

    const controller = new AbortController();
    deployAbortRef.current = controller;

    try {
      const frameworkToUse =
        deployPreparedUpload?.inspection.recommendation.framework ?? selectedProject.framework;
      const buildToUse =
        deployPreparedUpload?.inspection.recommendation.buildCommand ?? selectedProject.build_command;
      const outDirToUse =
        deployPreparedUpload?.inspection.recommendation.outputDirectory ??
        selectedProject.output_directory;

      const res = await deployHostedProject(
        selectedProject.id,
        {
          environment: deployEnv,
          framework: useLastSource ? selectedProject.framework : frameworkToUse,
          build_command: useLastSource ? selectedProject.build_command : buildToUse,
          output_directory: useLastSource ? selectedProject.output_directory : outDirToUse,
          zipBase64: deployPreparedUpload?.zipBase64,
          files: deployPreparedUpload?.files,
          useLastSource,
        },
        {
          signal: controller.signal,
          onProgress: (pct) => setDeployProgress(pct),
        },
      );

      setDeployPreparedUpload(null);
      setInspectedDeploymentId(res.deployment.id);
      setInspectedLogs(res.logs);
      setPreviewReloadKey((k) => k + 1);
      setDeployNotice({
        tone: 'success',
        text: `Published to ${res.deployment.deployment_url || res.deployment.preview_url}`,
      });
      await loadDashboard(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Deployment failed.';
      if (err instanceof HostingApiError && err.logs) {
        setInspectedLogs(err.logs);
        const firstId = err.logs[0]?.deployment_id;
        if (firstId) setInspectedDeploymentId(firstId);
      }
      setDeployNotice({ tone: 'error', text: msg });
      await loadDashboard(true);
    } finally {
      deployAbortRef.current = null;
      setIsDeploying(false);
      setDeployProgress(0);
    }
  }

  async function handleRollback(deploymentId: string) {
    setIsDeploying(true);
    setDeployNotice(null);
    try {
      const res = await rollbackDeployment(deploymentId);
      setInspectedDeploymentId(res.deployment.id);
      setInspectedLogs(res.logs);
      setPreviewReloadKey((k) => k + 1);
      setDeployNotice({
        tone: 'success',
        text: `Rolled back and published live at ${res.deployment.deployment_url || res.deployment.preview_url}`,
      });
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Rollback failed.',
      });
    } finally {
      setIsDeploying(false);
    }
  }

  async function handleDeleteDeployment(deploymentId: string) {
    try {
      await deleteHostedDeployment(deploymentId);
      setConfirmDeleteDeploymentId(null);
      if (inspectedDeploymentId === deploymentId) {
        setInspectedDeploymentId(null);
        setInspectedLogs([]);
      }
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not delete deployment.',
      });
    }
  }

  async function handleAddCustomDomain(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject || !newCustomDomain.trim()) return;
    setIsAddingDomain(true);
    try {
      await addCustomDomain(selectedProject.id, newCustomDomain.trim());
      setNewCustomDomain('');
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not add domain.',
      });
    } finally {
      setIsAddingDomain(false);
    }
  }

  async function handleVerifyDomain(domainId: string) {
    setVerifyingDomainId(domainId);
    try {
      const res = await verifyHostedDomain(domainId);
      if (!res.verified && res.diagnostics) {
        setDomainDiagnostics((prev) => ({
          ...prev,
          [domainId]: `DNS check incomplete — TXT record ${res.diagnostics!.txtFound ? 'found' : 'missing'}, CNAME record ${res.diagnostics!.cnameFound ? 'found' : 'missing'}.`,
        }));
      } else if (res.verified) {
        setDomainDiagnostics((prev) => ({
          ...prev,
          [domainId]: 'DNS ownership and CNAME routing verified.',
        }));
      }
      await loadDashboard(true);
    } catch (err) {
      setDomainDiagnostics((prev) => ({
        ...prev,
        [domainId]: err instanceof Error ? err.message : 'DNS check failed.',
      }));
    } finally {
      setVerifyingDomainId(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject) return;
    setIsSavingSettings(true);
    setDeployNotice(null);
    try {
      await updateHostedProject(selectedProject.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        framework: editFramework,
        build_command: editBuildCmd,
        output_directory: editOutputDir,
        env_vars: editEnvDrafts.filter((v) => v.key.trim()),
      });
      setDeployNotice({ tone: 'success', text: 'App settings and encrypted environment variables saved.' });
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save settings.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  }

  async function handleDeleteProjectConfirmed() {
    if (!selectedProject) return;
    setIsDeletingProject(true);
    try {
      await deleteHostedProject(selectedProject.id);
      setSelectedProjectId(null);
      setConfirmDeleteProject(false);
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not delete website.',
      });
    } finally {
      setIsDeletingProject(false);
    }
  }

  async function handleUnpublishProject() {
    if (!selectedProject) return;
    setIsTogglingPublish(true);
    setDeployNotice(null);
    try {
      await unpublishHostedProject(selectedProject.id);
      setPreviewReloadKey((k) => k + 1);
      setDeployNotice({
        tone: 'success',
        text: 'Website unpublished. Public routing is offline while your snapshots stay saved.',
      });
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not unpublish website.',
      });
    } finally {
      setIsTogglingPublish(false);
    }
  }

  async function handlePublishProject() {
    if (!selectedProject) return;
    if (!selectedProject.active_deployment_id) {
      setActiveProjectTab('deploy');
      setDeployNotice({
        tone: 'error',
        text: 'Upload your HTML/CSS/JS files or ZIP archive first to publish live.',
      });
      return;
    }
    setIsTogglingPublish(true);
    setDeployNotice(null);
    try {
      const res = await publishHostedProject(selectedProject.id);
      setPreviewReloadKey((k) => k + 1);
      setDeployNotice({
        tone: 'success',
        text: `Published live at ${res.project?.production_url || selectedProject.subdomain}`,
      });
      await loadDashboard(true);
    } catch (err) {
      setDeployNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not publish website.',
      });
    } finally {
      setIsTogglingPublish(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain flex flex-col p-6">
        <div className="my-auto mx-auto flex flex-col items-center gap-3 text-sm text-[#6B5058] dark:text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
          <span>Loading OneWall Web Hosting...</span>
        </div>
      </div>
    );
  }

  if (loadError || !bundle) {
    if (loadErrorCode === 'HOSTING_SCHEMA_MISSING') {
      return (
        <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain flex flex-col p-4 sm:p-6">
          <div className="my-auto mx-auto max-w-lg w-full p-6 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#1C1014] dark:text-zinc-100">
                  Web Hosting Setup Required
                </h2>
                <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                  {isOwner
                    ? 'The OneWall Web Hosting database tables or permissions need to be initialized in Supabase. Run the Hosting SQL script in your Supabase Dashboard.'
                    : 'OneWall Web Hosting is waiting for initial database setup by the site administrator.'}
                </p>
              </div>
            </div>

            {isOwner && (
              <div className="p-3.5 rounded-xl glass-subtle text-xs space-y-2 text-[#4A3239] dark:text-zinc-300">
                <p className="font-semibold">Supabase Dashboard Steps:</p>
                <ol className="list-decimal list-inside space-y-1 text-[11px]">
                  <li>Click Copy Hosting SQL below.</li>
                  <li>Open Supabase Dashboard → SQL Editor → New query.</li>
                  <li>Paste the script, click Run, then return here and click Retry.</li>
                </ol>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(HOSTING_SETUP_SQL);
                    setCopiedSetupSql(true);
                    window.setTimeout(() => setCopiedSetupSql(false), 2000);
                  }}
                  className="px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedSetupSql ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied Hosting SQL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Hosting SQL</span>
                    </>
                  )}
                </button>
              )}
              {isOwner && onOpenAdminHosting && (
                <button
                  type="button"
                  onClick={onOpenAdminHosting}
                  className="px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Admin Hosting</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadDashboard(false)}
                className="px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain flex flex-col p-4 sm:p-6">
        <div className="my-auto mx-auto max-w-md w-full p-6 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#1C1014] dark:text-zinc-100">Could not load My Websites</h2>
          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
            {loadError || 'Hosting service is currently unreachable.'}
          </p>
          <button
            type="button"
            onClick={() => void loadDashboard(false)}
            className="px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { config } = bundle;
  const quotaBytes = config.defaultStorageQuotaMb * 1024 * 1024;
  const storagePct = Math.min(100, Math.round((totalStorageUsed / Math.max(1, quotaBytes)) * 100));

  const activeAppInteractiveUrl = selectedProject
    ? resolveInteractiveSiteUrl(selectedProject)
    : null;
  const activeAppLiveStatus = selectedProject
    ? renderStatusLabel(
        selectedProject.status,
        selectedProject.is_published ?? Boolean(selectedProject.production_url),
      )
    : null;

  return (
    <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6 pb-28 sm:pb-12">
        {/* Top Console Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {(selectedProject || isCreatingNew) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProjectId(null);
                  setIsCreatingNew(false);
                  setDeployNotice(null);
                  setInspectedDeploymentId(null);
                }}
                className="min-h-[40px] min-w-[40px] rounded-xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 inline-flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                aria-label="Back to My Websites"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              {selectedProject ? (
                <div className="flex items-center gap-2 text-xs text-[#6B5058] dark:text-zinc-400">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProjectId(null);
                      setDeployNotice(null);
                    }}
                    className="hover:text-[#1C1014] dark:hover:text-zinc-100 cursor-pointer"
                  >
                    My Websites
                  </button>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono truncate">{selectedProject.slug}</span>
                </div>
              ) : null}
              <h1 className="font-serif text-xl sm:text-2xl font-extrabold tracking-tight text-[#1C1014] dark:text-zinc-100 truncate">
                {isCreatingNew
                  ? 'Deploy New App'
                  : selectedProject
                    ? selectedProject.name
                    : 'My Websites'}
              </h1>
              <p className="text-xs sm:text-sm text-[#6B5058] dark:text-zinc-400 truncate">
                {isCreatingNew
                  ? `Launch from a starter template or upload your own build to ${config.baseDomain}`
                  : selectedProject
                    ? `${selectedProject.subdomain} · ${selectedProject.framework}`
                    : `Host static apps, Vite & React builds, and interactive bundles on ${config.baseDomain}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              disabled={isRefreshing}
              className="min-h-[40px] px-3.5 py-2 rounded-xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {!isCreatingNew && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProjectId(null);
                  setIsCreatingNew(true);
                  setCreateError(null);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Deploy App</span>
              </button>
            )}
          </div>
        </div>

        {/* Hosting Provider Configuration Alert (never fakes deployments!) */}
        {!config.providerConfigured && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  External hosting provider credentials required before publishing live
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300/90">
                  Active adapter <span className="font-semibold">{config.activeProvider}</span> is missing:{' '}
                  {config.missingCredentialFields.join(', ')}. Configure credentials or switch to Supabase Storage Hosting in Admin Control.
                </p>
              </div>
            </div>
            {isOwner && onOpenAdminHosting && (
              <button
                type="button"
                onClick={onOpenAdminHosting}
                className="px-3.5 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Configure Provider</span>
              </button>
            )}
          </div>
        )}

        {/* Overview Quota Strip (Visible on main Apps Console list) */}
        {!selectedProject && !isCreatingNew && (
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-black/[0.06] dark:divide-white/[0.08]">
            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                <span>Hosted Apps</span>
                <Globe className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              </div>
              <p className="text-lg font-bold tabular-nums text-[#1C1014] dark:text-zinc-100">
                {bundle.projects.length}
                <span className="text-xs font-normal text-[#6B5058] dark:text-zinc-400">
                  {' '}
                  / {config.maxProjectsPerUser}
                </span>
              </p>
            </div>

            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                <span>Storage Used</span>
                <HardDrive className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              </div>
              <p className="text-lg font-bold tabular-nums text-[#1C1014] dark:text-zinc-100">
                {formatBytes(totalStorageUsed)}
                <span className="text-xs font-normal text-[#6B5058] dark:text-zinc-400">
                  {' '}
                  / {config.defaultStorageQuotaMb} MB
                </span>
              </p>
              <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#881337] dark:bg-rose-500 transition-all"
                  style={{ width: `${storagePct}%` }}
                />
              </div>
            </div>

            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                <span>Deploys Today</span>
                <Rocket className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              </div>
              <p className="text-lg font-bold tabular-nums text-[#1C1014] dark:text-zinc-100">
                {deploymentsToday}
                <span className="text-xs font-normal text-[#6B5058] dark:text-zinc-400">
                  {' '}
                  / {config.maxDeploymentsPerDay}
                </span>
              </p>
            </div>

            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                <span>Edge Runtime</span>
                <Server className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold truncate capitalize text-[#1C1014] dark:text-zinc-100">
                {config.activeProvider === 'supabase-hosting'
                  ? 'Supabase Edge Storage'
                  : config.activeProvider.replace('-', ' ')}
              </p>
              <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                {config.providerConfigured ? 'Instant HTTPS ready' : 'Setup required'}
              </p>
            </div>
          </div>
        )}

        {/* =====================================================================
            MODE 1: DEPLOY NEW APP WIZARD (TEMPLATES + DRAG & DROP)
            ===================================================================== */}
        {isCreatingNew && (
          <form onSubmit={(e) => void handleCreateAndOptionalDeploy(e)} className="space-y-5">
            <div className="p-5 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-5">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                  1. Choose a Starter Template or Upload Your Project
                </h2>
                <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                  Start immediately with an interactive template or drop a ZIP archive, build folder, or HTML/CSS/JS files.
                </p>
              </div>

              {/* Wasmer-style Quickstart Template Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {HOSTING_STARTER_TEMPLATES.map((tpl) => {
                  const isSelected = selectedTemplateId === tpl.id;
                  const isBusy = loadingTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={loadingTemplateId !== null}
                      onClick={() => void handleSelectStarterTemplate(tpl, false)}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                        isSelected
                          ? 'border-[#881337] bg-[#881337]/6 dark:border-rose-400 dark:bg-rose-500/10'
                          : 'border-[#E6D4D9] dark:border-zinc-800 hover:border-[#881337]/40'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#6B5058] dark:text-zinc-400">
                            {tpl.category}
                          </span>
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#881337]" aria-hidden="true" />
                          ) : isSelected ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          ) : null}
                        </div>
                        <p className="text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                          {tpl.name}
                        </p>
                        <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 line-clamp-2 leading-relaxed">
                          {tpl.tagline}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <ProjectUploadDropzone
                maxUploadSizeMb={config.maxUploadSizeMb}
                preparedBundle={createPreparedUpload}
                onPrepared={handlePreparedCreateUpload}
              />
            </div>

            <div className="p-5 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-4">
              <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                2. App Identity, Subdomain &amp; Build Settings
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block">App Name</label>
                  <input
                    type="text"
                    required
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="My Portfolio"
                    className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block">
                    Subdomain ({config.baseDomain})
                  </label>
                  <div className="flex items-center rounded-xl glass-input overflow-hidden">
                    <input
                      type="text"
                      required
                      value={createSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setCreateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                      }}
                      placeholder="myportfolio"
                      className="flex-1 min-w-0 px-3.5 py-2.5 bg-transparent text-sm outline-none font-mono"
                    />
                    <span className="px-3 py-2.5 text-xs font-mono text-[#6B5058] dark:text-zinc-400 border-l border-black/10 dark:border-white/10 shrink-0">
                      .{config.baseDomain}
                    </span>
                  </div>
                  <div className="text-[11px] flex items-center gap-1.5">
                    {slugCheck.checking ? (
                      <span className="text-[#6B5058] dark:text-zinc-400 inline-flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        Checking availability...
                      </span>
                    ) : slugCheck.available === true ? (
                      <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        {slugCheck.subdomain} is available
                      </span>
                    ) : slugCheck.reason ? (
                      <span className="text-red-700 dark:text-red-300">{slugCheck.reason}</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold block">Description</label>
                <input
                  type="text"
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  placeholder="Personal portfolio, campus club site, or web app"
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block">Framework Preset</label>
                  <select
                    value={createFramework}
                    onChange={(e) => applyFrameworkPreset(e.target.value as HostingFrameworkId, 'create')}
                    className="w-full px-3 py-2.5 rounded-xl glass-input text-sm outline-none"
                  >
                    {config.supportedFrameworks.map((fw) => (
                      <option key={fw.id} value={fw.id}>
                        {fw.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block">Build Command</label>
                  <input
                    type="text"
                    value={createBuildCmd}
                    onChange={(e) => setCreateBuildCmd(e.target.value)}
                    placeholder="npm run build (or blank for static)"
                    className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm font-mono outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold block">Output Directory</label>
                  <input
                    type="text"
                    value={createOutputDir}
                    onChange={(e) => setCreateOutputDir(e.target.value)}
                    placeholder="dist, build, out, or ."
                    className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm font-mono outline-none"
                  />
                </div>
              </div>

              {/* Deployment Target */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold">Deployment Environment</p>
                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                    Production publishes to your primary site URL; Preview generates an isolated preview deployment.
                  </p>
                </div>
                <div className="inline-flex rounded-xl p-1 glass-subtle gap-1">
                  {(['production', 'preview'] as const).map((env) => (
                    <button
                      key={env}
                      type="button"
                      onClick={() => setCreateEnv(env)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                        createEnv === env
                          ? 'bg-[#881337] text-white'
                          : 'text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      {env}
                    </button>
                  ))}
                </div>
              </div>

              {/* Encrypted Env Vars */}
              <div className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <span>Environment Variables (AES-256 Encrypted Server-Side)</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateEnvVars((prev) => [...prev, { key: '', value: '' }])}
                    className="px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Variable</span>
                  </button>
                </div>
                {createEnvVars.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                    <input
                      type="text"
                      value={item.key}
                      onChange={(e) =>
                        setCreateEnvVars((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, key: e.target.value } : row)),
                        )
                      }
                      placeholder="VITE_PUBLIC_KEY"
                      className="px-3 py-2 rounded-xl glass-input text-xs font-mono outline-none"
                    />
                    <input
                      type="password"
                      value={item.value}
                      onChange={(e) =>
                        setCreateEnvVars((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row)),
                        )
                      }
                      placeholder="Value"
                      className="px-3 py-2 rounded-xl glass-input text-xs font-mono outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCreateEnvVars((prev) => prev.filter((_, i) => i !== idx))}
                      className="px-2.5 py-2 rounded-xl glass-subtle text-red-700 dark:text-red-300 cursor-pointer shrink-0"
                      aria-label="Remove variable"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300">
                {createError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreatingNew(false)}
                className="px-4 py-2.5 rounded-xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingCreate}
                className="px-5 py-2.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmittingCreate ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Rocket className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {createPreparedUpload ? 'Create & Deploy App' : 'Create App'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* =====================================================================
            MODE 2: WASMER-STYLE APPS CONSOLE LIST VIEW
            ===================================================================== */}
        {!selectedProject && !isCreatingNew && (
          <div className="space-y-6">
            {/* Search & Runtime Indicator */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search
                  className="w-4 h-4 text-[#6B5058] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter apps by name, slug, or framework..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl glass-input text-xs outline-none"
                />
              </div>

              <div className="text-xs text-[#6B5058] dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  {config.activeProvider === 'supabase-hosting'
                    ? 'Supabase Storage Edge active · Zero external tokens required'
                    : `Provider: ${config.activeProvider}`}
                </span>
              </div>
            </div>

            {/* Apps Grid */}
            {filteredProjects.length === 0 ? (
              <div className="p-8 sm:p-10 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#881337]/12 dark:bg-rose-500/15 flex items-center justify-center mx-auto text-[#881337] dark:text-rose-300">
                  <Globe className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#1C1014] dark:text-zinc-100">
                    {bundle.projects.length === 0 ? 'Deploy your first OneWall app' : 'No matching apps'}
                  </h2>
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-md mx-auto">
                    Launch instantly from a starter template below or upload any ZIP archive, project folder, or static HTML/CSS/JS bundle.
                  </p>
                </div>
                {bundle.projects.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setIsCreatingNew(true)}
                    className="px-4 py-2.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UploadCloud className="w-4 h-4" aria-hidden="true" />
                    <span>Upload Project or ZIP</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredProjects.map((project) => {
                  const isPublished = project.is_published ?? Boolean(project.production_url);
                  const liveUrl = resolveInteractiveSiteUrl(project);
                  const statusMeta = renderStatusLabel(project.status, isPublished);

                  return (
                    <div
                      key={project.id}
                      className="p-5 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 flex flex-col justify-between gap-4 hover:border-[#881337]/40 dark:hover:border-rose-400/35 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                              {getAppInitials(project.name)}
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => openProjectConsole(project)}
                                className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 hover:text-[#881337] dark:hover:text-rose-300 truncate block text-left cursor-pointer"
                              >
                                {project.name}
                              </button>
                              <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                                {project.subdomain}
                              </p>
                            </div>
                          </div>

                          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${statusMeta.textClass}`}>
                            {renderStatusIcon(statusMeta.kind)}
                            <span>{statusMeta.label}</span>
                          </div>
                        </div>

                        {project.description && (
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400 line-clamp-2">
                            {project.description}
                          </p>
                        )}

                        <div className="text-xs text-[#6B5058] dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                          <span className="font-medium text-[#1C1014] dark:text-zinc-200 uppercase">
                            {project.framework}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(project.storage_bytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Deployed {formatShortDate(project.last_deployed_at)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                        <div className="flex items-center gap-2 min-w-0">
                          {liveUrl ? (
                            <>
                              <a
                                href={liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{isPublished ? 'Open App' : 'Open Preview'}</span>
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `card-${project.id}`,
                                    project.production_url ||
                                      (liveUrl.startsWith('/')
                                        ? `${window.location.origin}${liveUrl}`
                                        : liveUrl),
                                  )
                                }
                                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#6B5058] dark:text-zinc-400 cursor-pointer shrink-0"
                                aria-label="Copy app URL"
                                title="Copy public URL"
                              >
                                {copiedKey === `card-${project.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-[#6B5058] dark:text-zinc-400">
                              Ready to deploy
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => openProjectConsole(project)}
                          className="px-3.5 py-1.5 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                        >
                          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Open Console</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quickstart Templates Strip */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                    Quickstart Templates
                  </h2>
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                    Launch an interactive HTML, CSS &amp; JavaScript app in one click
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {HOSTING_STARTER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void handleSelectStarterTemplate(tpl, true)}
                    className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 hover:border-[#881337]/45 dark:hover:border-rose-400/40 hover:-translate-y-0.5 text-left transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-[#6B5058] dark:text-zinc-400">
                        {tpl.category}
                      </span>
                      <p className="text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                        {tpl.name}
                      </p>
                      <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {tpl.tagline}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1">
                      <span>Use Template</span>
                      <Rocket className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {config.activeProvider === 'supabase-hosting' && (
              <div className="p-4 rounded-2xl glass-subtle border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6B5058] dark:text-zinc-400 leading-relaxed">
                <span className="font-semibold text-[#1C1014] dark:text-zinc-200">
                  Supabase Storage Edge Hosting:{' '}
                </span>
                Sites publish to isolated project folders in Supabase Storage with path-traversal and malware checks plus live HTTP 200 verification. Limitations: supports static HTML/CSS/JS, fonts, media, and pre-built SPA bundles; custom domains require DNS TXT + CNAME verification paired with an external HTTPS reverse proxy.
              </div>
            )}
          </div>
        )}

        {/* =====================================================================
            MODE 3: WASMER-STYLE APP CONSOLE WORKSPACE
            ===================================================================== */}
        {selectedProject && activeAppLiveStatus && (
          <div className="space-y-4">
            {/* Console Summary & Quick Action Bar */}
            <div className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
                <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${activeAppLiveStatus.textClass}`}>
                  {renderStatusIcon(activeAppLiveStatus.kind)}
                  <span>{activeAppLiveStatus.label}</span>
                </div>

                <span className="text-xs font-mono text-[#1C1014] dark:text-zinc-200 truncate">
                  {selectedProject.subdomain}
                </span>

                <span className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
                  Last deployed: {formatShortDate(selectedProject.last_deployed_at)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeAppInteractiveUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `console-${selectedProject.id}`,
                          selectedProject.production_url ||
                            (activeAppInteractiveUrl.startsWith('/')
                              ? `${window.location.origin}${activeAppInteractiveUrl}`
                              : activeAppInteractiveUrl),
                        )
                      }
                      className="px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedKey === `console-${selectedProject.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          <span>Copied URL</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>

                    <a
                      href={activeAppInteractiveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-1.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <span>Open App</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </>
                )}

                {selectedProject.is_published ?? Boolean(selectedProject.production_url) ? (
                  <button
                    type="button"
                    disabled={isTogglingPublish || isDeploying}
                    onClick={() => void handleUnpublishProject()}
                    className="px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isTogglingPublish ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Unpublish</span>
                  </button>
                ) : selectedProject.active_deployment_id && selectedProject.status === 'active' ? (
                  <button
                    type="button"
                    disabled={isTogglingPublish || isDeploying}
                    onClick={() => void handlePublishProject()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isTogglingPublish ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Publish Live</span>
                  </button>
                ) : null}
              </div>
            </div>

            {selectedProject.status === 'suspended' && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  This website has been suspended by administration
                  {selectedProject.moderation_reason ? `: ${selectedProject.moderation_reason}` : '.'}
                </span>
              </div>
            )}

            {/* Console Navigation Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: Monitor },
                  { id: 'deploy', label: 'Deploy', icon: UploadCloud },
                  { id: 'deployments', label: `Deployments (${projectDeployments.length})`, icon: History },
                  { id: 'domains', label: `Domains (${projectDomains.length})`, icon: Globe },
                  { id: 'analytics', label: 'Files & Usage', icon: BarChart3 },
                  { id: 'settings', label: 'Settings & Env', icon: Settings },
                ] as const
              ).map((tab) => {
                const IconComp = tab.icon;
                const active = activeProjectTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveProjectTab(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#881337] text-white'
                        : 'glass-surface border border-transparent text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <IconComp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {deployNotice && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  deployNotice.tone === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                    : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
                }`}
              >
                {deployNotice.tone === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span className="flex-1 min-w-0 break-words">{deployNotice.text}</span>
              </div>
            )}

            {/* TAB 0: OVERVIEW (WASMER LIVE APP PREVIEW + METRICS) */}
            {activeProjectTab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-black/[0.06] dark:divide-white/[0.08]">
                  <div className="p-4 space-y-1">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Storage</p>
                    <p className="text-base font-bold tabular-nums">
                      {formatBytes(projectUsage?.storage_bytes ?? selectedProject.storage_bytes)}
                    </p>
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Deployments</p>
                    <p className="text-base font-bold tabular-nums">
                      {projectUsage?.deployment_count ?? projectDeployments.length}
                    </p>
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Requests Served</p>
                    <p className="text-base font-bold tabular-nums">
                      {projectUsage?.requests_count ?? 0}
                    </p>
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Published Files</p>
                    <p className="text-base font-bold tabular-nums">{projectFiles.length}</p>
                  </div>
                </div>

                <div className="rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 overflow-hidden">
                  {/* Interactive Browser Frame Bar */}
                  <div className="px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 shrink-0">
                        Live App Preview
                      </span>
                      {activeAppInteractiveUrl && (
                        <span className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                          {selectedProject.production_url || activeAppInteractiveUrl}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="inline-flex rounded-lg p-0.5 glass-subtle gap-0.5">
                        <button
                          type="button"
                          onClick={() => setPreviewViewport('desktop')}
                          className={`p-1.5 rounded-md cursor-pointer ${
                            previewViewport === 'desktop'
                              ? 'bg-[#881337] text-white'
                              : 'text-[#6B5058] dark:text-zinc-400'
                          }`}
                          aria-label="Desktop preview"
                          title="Desktop width"
                        >
                          <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewViewport('mobile')}
                          className={`p-1.5 rounded-md cursor-pointer ${
                            previewViewport === 'mobile'
                              ? 'bg-[#881337] text-white'
                              : 'text-[#6B5058] dark:text-zinc-400'
                          }`}
                          aria-label="Mobile preview"
                          title="Mobile width (390px)"
                        >
                          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {activeAppInteractiveUrl && (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewReloadKey((k) => k + 1)}
                            className="p-1.5 rounded-lg glass-subtle text-[#5C434B] dark:text-zinc-300 cursor-pointer"
                            aria-label="Reload preview"
                            title="Reload preview"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <a
                            href={activeAppInteractiveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <span>Fullscreen</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {activeAppInteractiveUrl &&
                  (selectedProject.is_published ?? Boolean(selectedProject.production_url)) ? (
                    <div className="p-3 sm:p-4 bg-black/[0.03] dark:bg-black/30 flex justify-center">
                      <iframe
                        key={`${selectedProject.id}-${previewReloadKey}`}
                        src={`${activeAppInteractiveUrl}${activeAppInteractiveUrl.includes('?') ? '&' : '?'}_v=${previewReloadKey}`}
                        title={`Live interactive preview of ${selectedProject.name}`}
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                        className={`h-[440px] rounded-xl bg-white border border-black/10 dark:border-white/10 transition-all ${
                          previewViewport === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
                        }`}
                      />
                    </div>
                  ) : (
                    <div className="p-10 text-center space-y-3">
                      <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
                        {selectedProject.active_deployment_id
                          ? 'App is currently unpublished'
                          : 'No live deployment yet'}
                      </p>
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-md mx-auto">
                        {selectedProject.active_deployment_id
                          ? 'Click "Publish Live" above to restore public HTTPS access and inspect the live preview.'
                          : 'Upload your ZIP archive, project folder, or static files in the Deploy tab to bring your app online.'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          selectedProject.active_deployment_id
                            ? void handlePublishProject()
                            : setActiveProjectTab('deploy')
                        }
                        className="px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {selectedProject.active_deployment_id ? 'Publish Live' : 'Go to Deploy'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 1: UPLOAD & DEPLOY */}
            {activeProjectTab === 'deploy' && (
              <div className="p-4 sm:p-5 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold">Deploy New Version</h2>
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                      Upload an updated ZIP, project folder, or static files. Security scan &amp; isolated build run automatically.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl p-1 glass-subtle gap-1">
                    {(['production', 'preview'] as const).map((env) => (
                      <button
                        key={env}
                        type="button"
                        onClick={() => setDeployEnv(env)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                          deployEnv === env
                            ? 'bg-[#881337] text-white'
                            : 'text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {env}
                      </button>
                    ))}
                  </div>
                </div>

                <ProjectUploadDropzone
                  maxUploadSizeMb={config.maxUploadSizeMb}
                  disabled={isDeploying || selectedProject.status === 'suspended'}
                  preparedBundle={deployPreparedUpload}
                  onPrepared={setDeployPreparedUpload}
                />

                {isDeploying && (
                  <div className="p-3.5 rounded-xl glass-subtle space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#881337]" aria-hidden="true" />
                        <span>Running 12-step isolated build &amp; deployment pipeline...</span>
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums">{deployProgress}%</span>
                        <button
                          type="button"
                          onClick={() => deployAbortRef.current?.abort()}
                          className="text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#881337] dark:bg-rose-500 transition-all"
                        style={{ width: `${Math.max(10, deployProgress)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {selectedProject.active_deployment_id && (
                    <button
                      type="button"
                      disabled={isDeploying || selectedProject.status === 'suspended'}
                      onClick={() => void handleDeployProject(true)}
                      className="px-4 py-2 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Redeploy Latest</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isDeploying || !deployPreparedUpload || selectedProject.status === 'suspended'}
                    onClick={() => void handleDeployProject(false)}
                    className="px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Deploy {deployEnv === 'production' ? 'to Production' : 'Preview'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: DEPLOYMENTS & LOGS */}
            {activeProjectTab === 'deployments' && (
              <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-4">
                <div className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-3">
                  <h2 className="text-sm font-bold">Deployment History</h2>
                  {projectDeployments.length === 0 ? (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-8 text-center">
                      No deployments recorded yet for this app.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {projectDeployments.map((dep) => {
                        const isCurrentProd = selectedProject.active_deployment_id === dep.id;
                        const isInspecting = inspectedDeploymentId === dep.id;
                        const depUrl = resolveInteractiveSiteUrl(selectedProject, dep);
                        const depStatus = renderStatusLabel(dep.status, dep.status === 'live');
                        return (
                          <div
                            key={dep.id}
                            className={`p-3.5 rounded-xl glass-subtle border space-y-2 ${
                              isInspecting
                                ? 'border-[#881337]/50 dark:border-rose-400/50'
                                : 'border-transparent'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${depStatus.textClass}`}>
                                  {renderStatusIcon(depStatus.kind)}
                                  <span>{depStatus.label}</span>
                                </span>
                                <span aria-hidden="true" className="text-[#6B5058] dark:text-zinc-500">·</span>
                                <span className="text-xs font-semibold capitalize">{dep.environment}</span>
                                {isCurrentProd && (
                                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                    · Active
                                  </span>
                                )}
                                {dep.is_rollback && (
                                  <span className="text-xs text-amber-700 dark:text-amber-300">
                                    · Rollback
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                {formatShortDate(dep.created_at)}
                              </span>
                            </div>

                            <div className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-mono">#{dep.id.slice(0, 8)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{dep.provider}</span>
                              <span aria-hidden="true">·</span>
                              <span>{dep.file_count} files ({formatBytes(dep.total_size_bytes)})</span>
                              {dep.duration_ms !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{(dep.duration_ms / 1000).toFixed(1)}s</span>
                                </>
                              )}
                            </div>

                            {dep.error_message && (
                              <p className="text-[11px] text-red-700 dark:text-red-300 break-words">
                                {dep.error_message}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleInspectDeploymentLogs(dep.id)}
                                className="px-2.5 py-1 rounded-lg glass-surface text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Terminal className="w-3 h-3" aria-hidden="true" />
                                <span>Logs</span>
                              </button>

                              {depUrl && (
                                <a
                                  href={depUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg glass-surface text-[11px] font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                  <span>{dep.environment === 'preview' ? 'Open Preview' : 'Open'}</span>
                                </a>
                              )}

                              {dep.status === 'live' && !isCurrentProd && (
                                <button
                                  type="button"
                                  disabled={isDeploying}
                                  onClick={() => void handleRollback(dep.id)}
                                  className="px-2.5 py-1 rounded-lg glass-surface text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                                >
                                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                  <span>Rollback</span>
                                </button>
                              )}

                              {confirmDeleteDeploymentId === dep.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteDeployment(dep.id)}
                                    className="px-2 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDeploymentId(null)}
                                    className="px-2 py-1 rounded-lg glass-surface text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDeploymentId(dep.id)}
                                  className="px-2.5 py-1 rounded-lg glass-surface text-[11px] font-semibold text-red-700 dark:text-red-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Deployment Logs Console */}
                <div className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold flex items-center gap-1.5">
                      <Terminal className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Build &amp; Deployment Logs</span>
                    </h2>
                    {inspectedDeploymentId && (
                      <span className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                        #{inspectedDeploymentId.slice(0, 8)}
                      </span>
                    )}
                  </div>

                  {!inspectedDeploymentId ? (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-8 text-center">
                      Select &ldquo;Logs&rdquo; on any deployment to inspect its 12-stage execution trail.
                    </p>
                  ) : isLoadingLogs ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#6B5058]">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Loading deployment logs...</span>
                    </div>
                  ) : inspectedLogs.length === 0 ? (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-8 text-center">
                      No logs recorded for this deployment.
                    </p>
                  ) : (
                    <div className="rounded-xl bg-zinc-950 text-zinc-100 p-3 font-mono text-[11px] space-y-1.5 max-h-[440px] overflow-y-auto">
                      {inspectedLogs.map((log) => (
                        <div key={log.id} className="leading-relaxed break-words">
                          <span className="text-zinc-500 tabular-nums mr-2">
                            [{String(log.step_number).padStart(2, '0')} · {log.step_name}]
                          </span>
                          <span
                            className={
                              log.level === 'error'
                                ? 'text-red-400'
                                : log.level === 'warn'
                                  ? 'text-amber-300'
                                  : log.level === 'success'
                                    ? 'text-emerald-400'
                                    : 'text-zinc-200'
                            }
                          >
                            {log.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: DOMAINS & DNS VERIFICATION */}
            {activeProjectTab === 'domains' && (
              <div className="space-y-4">
                {config.activeProvider === 'supabase-hosting' && (
                  <div className="p-3.5 rounded-2xl glass-subtle border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6B5058] dark:text-zinc-400 space-y-1">
                    <p className="font-semibold text-[#1C1014] dark:text-zinc-200">
                      Custom Domains on Supabase Storage Hosting
                    </p>
                    <p>
                      After DNS TXT + CNAME verification passes here, point a Cloudflare proxy or reverse proxy worker from your domain to your verified OneWall entry URL for custom HTTPS termination.
                    </p>
                  </div>
                )}

                {config.allowCustomDomains && (
                  <form
                    onSubmit={(e) => void handleAddCustomDomain(e)}
                    className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newCustomDomain}
                      onChange={(e) => setNewCustomDomain(e.target.value)}
                      placeholder="Add custom domain (e.g. portfolio.example.com)"
                      className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl glass-input text-xs font-mono outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isAddingDomain || !newCustomDomain.trim()}
                      className="px-4 py-2.5 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isAddingDomain ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Add Custom Domain</span>
                    </button>
                  </form>
                )}

                <div className="space-y-3">
                  {projectDomains.map((dom) => (
                    <div
                      key={dom.id}
                      className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold font-mono truncate">{dom.domain}</span>
                            <span aria-hidden="true" className="text-[#6B5058] dark:text-zinc-500">·</span>
                            <span
                              className={`text-xs font-semibold ${
                                dom.verified
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {dom.verified ? 'Verified · SSL Active' : 'Pending DNS Verification'}
                            </span>
                          </div>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            {dom.domain_type === 'subdomain' ? 'OneWall Subdomain' : 'Custom Domain'} · CNAME target:{' '}
                            <span className="font-mono">{dom.dns_target}</span>
                          </p>
                        </div>

                        {dom.domain_type === 'custom' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={verifyingDomainId === dom.id}
                              onClick={() => void handleVerifyDomain(dom.id)}
                              className="px-3 py-1.5 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {verifyingDomainId === dom.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>Verify DNS</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteHostedDomain(dom.id).then(() => loadDashboard(true))}
                              className="px-2.5 py-1.5 rounded-xl glass-subtle text-xs text-red-700 dark:text-red-300 cursor-pointer shrink-0"
                              aria-label="Remove custom domain"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {dom.domain_type === 'custom' && !dom.verified && (
                        <div className="p-3 rounded-xl glass-subtle text-[11px] space-y-2">
                          <p className="font-semibold">
                            Add both DNS records at your DNS provider (e.g. Cloudflare) to verify ownership:
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono">
                            <div className="p-2.5 rounded-lg bg-black/[0.04] dark:bg-black/30 space-y-1">
                              <p className="text-[#6B5058] dark:text-zinc-400">TXT Record (Ownership)</p>
                              <p className="truncate">Host: _onewall-verification.{dom.domain}</p>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">{dom.verification_token}</span>
                                <button
                                  type="button"
                                  onClick={() => copyText(`txt-${dom.id}`, dom.verification_token)}
                                  className="px-2 py-0.5 rounded glass-surface text-[10px] cursor-pointer shrink-0"
                                >
                                  {copiedKey === `txt-${dom.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                </button>
                              </div>
                            </div>
                            <div className="p-2.5 rounded-lg bg-black/[0.04] dark:bg-black/30 space-y-1">
                              <p className="text-[#6B5058] dark:text-zinc-400">CNAME Record (Routing)</p>
                              <p className="truncate">Host: {dom.domain}</p>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">Target: {dom.dns_target}</span>
                                <button
                                  type="button"
                                  onClick={() => copyText(`cname-${dom.id}`, dom.dns_target)}
                                  className="px-2 py-0.5 rounded glass-surface text-[10px] cursor-pointer shrink-0"
                                >
                                  {copiedKey === `cname-${dom.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                </button>
                              </div>
                            </div>
                          </div>
                          {domainDiagnostics[dom.id] && (
                            <p className="text-amber-800 dark:text-amber-300 font-medium">
                              {domainDiagnostics[dom.id]}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: FILES & USAGE */}
            {activeProjectTab === 'analytics' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-black/[0.06] dark:divide-white/[0.08]">
                  <div className="p-4">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Storage Used</p>
                    <p className="text-base font-bold tabular-nums mt-1">
                      {formatBytes(projectUsage?.storage_bytes ?? selectedProject.storage_bytes)}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Deploy Bandwidth</p>
                    <p className="text-base font-bold tabular-nums mt-1">
                      {formatBytes(projectUsage?.bandwidth_bytes ?? 0)}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Requests Served</p>
                    <p className="text-base font-bold tabular-nums mt-1">
                      {projectUsage?.requests_count ?? 0}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">Published Assets</p>
                    <p className="text-base font-bold tabular-nums mt-1">{projectFiles.length}</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Active Published File Manifest</span>
                    </h3>
                    <div className="flex items-center gap-3">
                      <input
                        type="text"
                        value={fileFilter}
                        onChange={(e) => setFileFilter(e.target.value)}
                        placeholder="Filter file paths..."
                        className="px-3 py-1.5 rounded-lg glass-input text-xs outline-none w-44"
                      />
                      <span className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums shrink-0">
                        {filteredProjectFiles.length} files
                      </span>
                    </div>
                  </div>
                  {filteredProjectFiles.length === 0 ? (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-6 text-center">
                      {projectFiles.length === 0
                        ? 'No published output files yet. Deploy your website to populate the asset manifest.'
                        : 'No files matched your filter.'}
                    </p>
                  ) : (
                    <div className="rounded-xl bg-black/[0.03] dark:bg-black/30 border border-black/[0.06] dark:border-white/[0.08] max-h-80 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                      {filteredProjectFiles.map((file) => (
                        <div
                          key={file.id}
                          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono truncate max-w-md">{file.file_path}</span>
                          <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                            {file.mime_type.split(';')[0]} · {formatBytes(file.size_bytes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: SETTINGS & ENCRYPTED ENV VARS */}
            {activeProjectTab === 'settings' && (
              <div className="space-y-4">
                <form
                  onSubmit={(e) => void handleSaveSettings(e)}
                  className="p-4 sm:p-5 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-4"
                >
                  <h2 className="text-sm font-bold">App &amp; Build Configuration</h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold block">App Name</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl glass-input text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold block">Framework</label>
                      <select
                        value={editFramework}
                        onChange={(e) => applyFrameworkPreset(e.target.value as HostingFrameworkId, 'edit')}
                        className="w-full px-3 py-2 rounded-xl glass-input text-sm outline-none"
                      >
                        {config.supportedFrameworks.map((fw) => (
                          <option key={fw.id} value={fw.id}>
                            {fw.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">Description</label>
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl glass-input text-sm outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold block">Build Command</label>
                      <input
                        type="text"
                        value={editBuildCmd}
                        onChange={(e) => setEditBuildCmd(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl glass-input text-sm font-mono outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold block">Output Directory</label>
                      <input
                        type="text"
                        value={editOutputDir}
                        onChange={(e) => setEditOutputDir(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl glass-input text-sm font-mono outline-none"
                      />
                    </div>
                  </div>

                  {/* Encrypted Env Vars Editor */}
                  <div className="space-y-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        <span>Encrypted Build Environment Variables</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setEditEnvDrafts((prev) => [...prev, { key: '', value: '' }])}
                        className="px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add Variable</span>
                      </button>
                    </div>

                    {editEnvDrafts.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                        <input
                          type="text"
                          value={row.key}
                          onChange={(e) =>
                            setEditEnvDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item)),
                            )
                          }
                          placeholder="VARIABLE_NAME"
                          className="px-3 py-2 rounded-xl glass-input text-xs font-mono outline-none"
                        />
                        <input
                          type="password"
                          value={row.value === '__KEEP_EXISTING__' ? '' : row.value}
                          placeholder={
                            row.value === '__KEEP_EXISTING__'
                              ? 'Stored encrypted (type new value to rotate)'
                              : 'Enter secret value'
                          }
                          onChange={(e) =>
                            setEditEnvDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item)),
                            )
                          }
                          className="px-3 py-2 rounded-xl glass-input text-xs font-mono outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setEditEnvDrafts((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2.5 py-2 rounded-xl glass-subtle text-red-700 dark:text-red-300 cursor-pointer shrink-0"
                          aria-label="Remove variable"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingSettings}
                      className="px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isSavingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                      <span>Save Settings</span>
                    </button>
                  </div>
                </form>

                {/* Danger Zone */}
                <div className="p-4 rounded-2xl bg-red-500/8 border border-red-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-red-700 dark:text-red-300">
                      Delete App &amp; All Deployments
                    </p>
                    <p className="text-[11px] text-red-700/80 dark:text-red-300/80">
                      Removes {selectedProject.subdomain}, custom domains, logs, and hosted provider assets.
                    </p>
                  </div>
                  {confirmDeleteProject ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isDeletingProject}
                        onClick={() => void handleDeleteProjectConfirmed()}
                        className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {isDeletingProject ? 'Deleting...' : 'Confirm Permanent Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProject(false)}
                        className="px-3 py-1.5 rounded-xl glass-surface text-xs cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProject(true)}
                      className="px-3.5 py-2 rounded-xl bg-red-600/15 hover:bg-red-600/25 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Delete App
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
