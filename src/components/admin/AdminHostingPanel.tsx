import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminDeleteHostedProject,
  adminFetchHostingOverview,
  adminForceVerifyDomain,
  adminModerateHostedProject,
  adminUpdateHostingCredentials,
  adminUpdateHostingSettings,
  fetchDeploymentLogs,
  formatBytes,
  HostingApiError,
} from '../../services/hostingService';
import { HOSTING_SETUP_SQL } from '../../services/hostingSchemaSql';
import type {
  AdminHostingOverviewBundle,
  HostedDeploymentLog,
  HostingProviderKind,
} from '../../types/hosting';

interface AdminHostingPanelProps {
  onNotice: (message: string) => void;
}

type HostingAdminSubtab = 'websites' | 'failures-logs' | 'domains' | 'settings-credentials';

function formatShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AdminHostingPanel({ onNotice }: AdminHostingPanelProps) {
  const [bundle, setBundle] = useState<AdminHostingOverviewBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorCode, setLoadErrorCode] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [subtab, setSubtab] = useState<HostingAdminSubtab>('websites');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending_review' | 'suspended'>('all');

  // Moderation & Delete confirmations
  const [suspendReasons, setSuspendReasons] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);

  // Logs Inspector
  const [selectedLogDeploymentId, setSelectedLogDeploymentId] = useState<string | null>(null);
  const [inspectedLogs, setInspectedLogs] = useState<HostedDeploymentLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Settings Form
  const [provider, setProvider] = useState<HostingProviderKind>('supabase-hosting');
  const [baseDomain, setBaseDomain] = useState('onewall.online');
  const [maxUploadMb, setMaxUploadMb] = useState(35);
  const [quotaMb, setQuotaMb] = useState(250);
  const [maxProjects, setMaxProjects] = useState(10);
  const [maxDeploysPerDay, setMaxDeploysPerDay] = useState(25);
  const [buildTimeoutSec, setBuildTimeoutSec] = useState(90);
  const [autoApprove, setAutoApprove] = useState(true);
  const [allowCustomDomains, setAllowCustomDomains] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Write-Only Credentials Form (blank unless rotating/setting)
  const [cfAccountId, setCfAccountId] = useState('');
  const [cfApiToken, setCfApiToken] = useState('');
  const [cfZoneId, setCfZoneId] = useState('');
  const [netlifyToken, setNetlifyToken] = useState('');
  const [vercelToken, setVercelToken] = useState('');
  const [vercelTeamId, setVercelTeamId] = useState('');
  const [isSavingCreds, setIsSavingCreds] = useState(false);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setLoadErrorCode(null);
    try {
      const data = await adminFetchHostingOverview();
      setBundle(data);
      const s = data.settings;
      setProvider(s.active_provider);
      setBaseDomain(s.base_domain);
      setMaxUploadMb(s.max_upload_size_mb);
      setQuotaMb(s.default_storage_quota_mb);
      setMaxProjects(s.max_projects_per_user);
      setMaxDeploysPerDay(s.max_deployments_per_day);
      setBuildTimeoutSec(s.build_timeout_seconds);
      setAutoApprove(s.auto_approve_websites);
      setAllowCustomDomains(s.allow_custom_domains);
    } catch (err) {
      const code = err instanceof HostingApiError ? err.code || null : null;
      const msg = err instanceof Error ? err.message : 'Could not load hosting overview.';
      setLoadErrorCode(code);
      setLoadError(msg);
      if (code !== 'HOSTING_SCHEMA_MISSING') {
        onNotice(msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredProjects = useMemo(() => {
    if (!bundle) return [];
    const q = searchQuery.trim().toLowerCase();
    return bundle.projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.subdomain.toLowerCase().includes(q) ||
        (p.owner_email || '').toLowerCase().includes(q) ||
        (p.owner_name || '').toLowerCase().includes(q)
      );
    });
  }, [bundle, searchQuery, statusFilter]);

  const failedDeployments = useMemo(() => {
    if (!bundle) return [];
    return bundle.deployments.filter((d) => d.status === 'failed');
  }, [bundle]);

  async function handleInspectLogs(deploymentId: string) {
    setSelectedLogDeploymentId(deploymentId);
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

  async function handleModerate(projectId: string, nextStatus: 'active' | 'suspended' | 'pending_review') {
    setBusyProjectId(projectId);
    try {
      await adminModerateHostedProject(
        projectId,
        nextStatus,
        nextStatus === 'suspended' ? suspendReasons[projectId] : undefined,
      );
      onNotice(`Website status updated to ${nextStatus}.`);
      await loadOverview();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Moderation update failed.');
    } finally {
      setBusyProjectId(null);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setBusyProjectId(projectId);
    try {
      await adminDeleteHostedProject(projectId);
      setConfirmDeleteId(null);
      onNotice('Website and hosted assets deleted permanently.');
      await loadOverview();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyProjectId(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      await adminUpdateHostingSettings({
        active_provider: provider,
        base_domain: baseDomain,
        max_upload_size_mb: maxUploadMb,
        default_storage_quota_mb: quotaMb,
        max_projects_per_user: maxProjects,
        max_deployments_per_day: maxDeploysPerDay,
        build_timeout_seconds: buildTimeoutSec,
        auto_approve_websites: autoApprove,
        allow_custom_domains: allowCustomDomains,
      });
      onNotice('Saved hosting quotas, limits, and active provider settings.');
      await loadOverview();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save hosting settings.');
    } finally {
      setIsSavingSettings(false);
    }
  }

  async function handleSaveCredentials(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingCreds(true);
    try {
      const payload: Record<string, string> = {};
      if (cfAccountId.trim()) payload.cloudflareAccountId = cfAccountId.trim();
      if (cfApiToken.trim()) payload.cloudflareApiToken = cfApiToken.trim();
      if (cfZoneId.trim()) payload.cloudflareZoneId = cfZoneId.trim();
      if (netlifyToken.trim()) payload.netlifyAccessToken = netlifyToken.trim();
      if (vercelToken.trim()) payload.vercelToken = vercelToken.trim();
      if (vercelTeamId.trim()) payload.vercelTeamId = vercelTeamId.trim();

      if (Object.keys(payload).length === 0) {
        onNotice('Enter at least one credential field to update.');
        setIsSavingCreds(false);
        return;
      }

      await adminUpdateHostingCredentials(payload);
      setCfAccountId('');
      setCfApiToken('');
      setCfZoneId('');
      setNetlifyToken('');
      setVercelToken('');
      setVercelTeamId('');
      onNotice('Hosting provider credentials encrypted and stored server-side.');
      await loadOverview();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not update credentials.');
    } finally {
      setIsSavingCreds(false);
    }
  }

  if (isLoading && !bundle) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B5058] dark:text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#881337]" aria-hidden="true" />
        <span>Loading hosting control metrics...</span>
      </div>
    );
  }

  if (!bundle) {
    if (loadErrorCode === 'HOSTING_SCHEMA_MISSING') {
      return (
        <div className="p-5 rounded-2xl glass-surface space-y-3">
          <div className="flex items-start gap-3">
            <Server className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold">Hosting Database Setup or Permissions Required</h3>
              <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                Run the latest OneWall Hosting SQL script in Supabase Dashboard → SQL Editor to create tables, RLS policies, and role grants.
              </p>
            </div>
          </div>
          <div className="p-3 rounded-xl glass-subtle text-[11px] space-y-1 text-[#4A3239] dark:text-zinc-300">
            <p className="font-semibold">Quick Setup in Supabase Dashboard:</p>
            <p>1. Copy the Hosting SQL below and execute it in SQL Editor (creates tables, RLS policies, and the public <code className="font-mono">hosted-websites</code> Storage bucket).</p>
            <p>
              2. Deploy the <code className="font-mono">hosting-api</code> Edge Function in Supabase Dashboard → Edge Functions. No Cloudflare API keys are needed for default Supabase Storage Hosting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(HOSTING_SETUP_SQL);
                setCopiedSql(true);
                window.setTimeout(() => setCopiedSql(false), 2000);
                onNotice('Copied Hosting SQL script to clipboard.');
              }}
              className="px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedSql ? (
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
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="p-6 rounded-2xl glass-surface text-center space-y-2">
        <p className="text-xs text-[#6B5058] dark:text-zinc-400">
          {loadError || 'Could not load hosting management data.'}
        </p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { totals, settings } = bundle;

  return (
    <div className="space-y-4">
      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl glass-surface space-y-1">
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 flex items-center justify-between">
            <span>Hosted Websites</span>
            <Globe className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
          </p>
          <p className="text-lg font-bold tabular-nums">{totals.totalProjects}</p>
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
            {totals.activeProjects} active · {totals.suspendedProjects} suspended
          </p>
        </div>

        <div className="p-3.5 rounded-2xl glass-surface space-y-1">
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 flex items-center justify-between">
            <span>Storage &amp; Bandwidth</span>
            <HardDrive className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
          </p>
          <p className="text-lg font-bold tabular-nums">{formatBytes(totals.totalStorageBytes)}</p>
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
            {formatBytes(totals.totalBandwidthBytes)} deployed
          </p>
        </div>

        <div className="p-3.5 rounded-2xl glass-surface space-y-1">
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 flex items-center justify-between">
            <span>Builds &amp; Failures</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
          </p>
          <p className="text-lg font-bold tabular-nums">{totals.totalDeployments}</p>
          <p className="text-[11px] text-red-700 dark:text-red-300 tabular-nums">
            {totals.failedDeployments} failed builds
          </p>
        </div>

        <div className="p-3.5 rounded-2xl glass-surface space-y-1">
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 flex items-center justify-between">
            <span>Provider Status</span>
            <Server className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
          </p>
          <p className="text-sm font-bold capitalize truncate">
            {settings.active_provider === 'supabase-hosting'
              ? 'Supabase Storage Hosting'
              : settings.active_provider.replace('-', ' ')}
          </p>
          <p
            className={`text-[11px] font-semibold ${
              settings.credentials_status.providerConfigured
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {settings.active_provider === 'supabase-hosting'
              ? 'Active (Zero external keys)'
              : settings.credentials_status.providerConfigured
                ? 'Credentials configured'
                : 'Credentials needed'}
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'websites', label: `All Websites (${bundle.projects.length})` },
              { id: 'failures-logs', label: `Deployments & Failed (${failedDeployments.length})` },
              { id: 'domains', label: `Domains (${bundle.domains.length})` },
              { id: 'settings-credentials', label: 'Quotas & Provider Keys' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubtab(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                subtab === tab.id ? 'bg-[#881337] text-white' : 'glass-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-2.5 py-1.5 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* SUBTAB 1: ALL REGISTERED USERS' WEBSITES */}
      {subtab === 'websites' && (
        <div className="p-4 rounded-2xl glass-surface space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-3.5 h-3.5 text-[#6B5058] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search website, subdomain, or owner email..."
                className="w-full pl-8 pr-3 py-2 rounded-xl glass-subtle text-xs outline-none"
              />
            </div>

            <div className="flex items-center gap-1">
              {(['all', 'active', 'pending_review', 'suspended'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                    statusFilter === st ? 'bg-[#881337] text-white' : 'glass-subtle'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-8 text-center">
              No hosted websites match this filter.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredProjects.map((proj) => {
                const liveUrl = proj.production_url || proj.preview_url;
                const isBusy = busyProjectId === proj.id;
                return (
                  <div
                    key={proj.id}
                    className="p-3.5 rounded-xl glass-subtle space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold">{proj.name}</span>
                          <span className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                            {proj.subdomain}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              proj.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : proj.status === 'suspended'
                                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {proj.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                          Owner: {proj.owner_email || proj.user_id} · {proj.framework} ·{' '}
                          {formatBytes(proj.storage_bytes)} · Deployed: {formatShort(proj.last_deployed_at)}
                        </p>
                        {liveUrl && (
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 hover:underline"
                          >
                            <span>{liveUrl}</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {proj.status !== 'active' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleModerate(proj.id, 'active')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>Approve</span>
                          </button>
                        )}
                        {proj.status !== 'suspended' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleModerate(proj.id, 'suspended')}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Ban className="w-3 h-3" aria-hidden="true" />
                            <span>Suspend</span>
                          </button>
                        )}
                        {confirmDeleteId === proj.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteProject(proj.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg glass-surface text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(proj.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/15 text-red-700 dark:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {proj.status !== 'suspended' && (
                      <input
                        type="text"
                        value={suspendReasons[proj.id] ?? ''}
                        onChange={(e) =>
                          setSuspendReasons((prev) => ({ ...prev, [proj.id]: e.target.value }))
                        }
                        placeholder="Optional suspension reason..."
                        className="w-full px-2.5 py-1.5 rounded-lg glass-surface text-[11px] outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: FAILED BUILDS & DEPLOYMENT LOGS INSPECTOR */}
      {subtab === 'failures-logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl glass-surface space-y-2.5">
            <h3 className="text-xs font-bold">Recent &amp; Failed Deployments ({bundle.deployments.length})</h3>
            {bundle.deployments.length === 0 ? (
              <p className="text-xs text-[#6B5058] py-6 text-center">No deployments yet.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {bundle.deployments.map((dep) => (
                  <div
                    key={dep.id}
                    className="p-3 rounded-xl glass-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            dep.status === 'live'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : dep.status === 'failed'
                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {dep.status}
                        </span>
                        <span className="font-mono text-[11px]">{dep.id.slice(0, 8)}</span>
                        <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 capitalize">
                          {dep.environment} · {dep.provider}
                        </span>
                      </div>
                      {dep.error_message && (
                        <p className="text-[11px] text-red-700 dark:text-red-300 truncate max-w-xs">
                          {dep.error_message}
                        </p>
                      )}
                      <p className="text-[10px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                        {formatShort(dep.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleInspectLogs(dep.id)}
                      className="px-2.5 py-1.5 rounded-lg glass-surface text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Terminal className="w-3 h-3" aria-hidden="true" />
                      <span>Inspect Logs</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl glass-surface space-y-2.5">
            <h3 className="text-xs font-bold flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#881337]" aria-hidden="true" />
              <span>Deployment Log Console</span>
            </h3>
            {!selectedLogDeploymentId ? (
              <p className="text-xs text-[#6B5058] py-8 text-center">
                Select a deployment to inspect full step-by-step build &amp; provider logs.
              </p>
            ) : isLoadingLogs ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Loading logs...</span>
              </div>
            ) : (
              <div className="rounded-xl bg-zinc-950 text-zinc-100 p-3 font-mono text-[11px] space-y-1 max-h-96 overflow-y-auto">
                {inspectedLogs.map((entry) => (
                  <div key={entry.id} className="break-words">
                    <span className="text-zinc-500 mr-1.5">
                      [{entry.step_number}. {entry.step_name}]
                    </span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                            ? 'text-amber-300'
                            : entry.level === 'success'
                              ? 'text-emerald-400'
                              : 'text-zinc-200'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: CUSTOM & SUBDOMAINS */}
      {subtab === 'domains' && (
        <div className="p-4 rounded-2xl glass-surface space-y-2.5">
          <h3 className="text-xs font-bold">Registered Domains &amp; Subdomains ({bundle.domains.length})</h3>
          {bundle.domains.length === 0 ? (
            <p className="text-xs text-[#6B5058] py-6 text-center">No domains created yet.</p>
          ) : (
            <div className="space-y-2">
              {bundle.domains.map((dom) => (
                <div
                  key={dom.id}
                  className="p-3 rounded-xl glass-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{dom.domain}</span>
                      <span className="text-[10px] uppercase text-[#6B5058] dark:text-zinc-400">
                        {dom.domain_type}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          dom.verified
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {dom.verified ? 'Verified' : 'Pending'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                      Target: {dom.dns_target}
                    </p>
                  </div>
                  {dom.domain_type === 'custom' && (
                    <button
                      type="button"
                      onClick={() =>
                        void adminForceVerifyDomain(dom.id, !dom.verified).then(() => {
                          onNotice(`Updated verification for ${dom.domain}.`);
                          return loadOverview();
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg glass-surface text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                      <span>{dom.verified ? 'Mark Unverified' : 'Force Verify'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: QUOTAS, LIMITS & WRITE-ONLY PROVIDER CREDENTIALS */}
      {subtab === 'settings-credentials' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Quotas & Platform Limits */}
          <form onSubmit={(e) => void handleSaveSettings(e)} className="p-4 rounded-2xl glass-surface space-y-3">
            <h3 className="text-xs font-bold flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#881337]" aria-hidden="true" />
              <span>Hosting Quotas &amp; Platform Limits</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs block">
                <span className="font-semibold">Active Provider</span>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as HostingProviderKind)}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none"
                >
                  <option value="supabase-hosting">Supabase Storage Hosting (Default · Zero Config)</option>
                  <option value="cloudflare-pages">Cloudflare Pages (Optional)</option>
                  <option value="netlify">Netlify (Optional)</option>
                  <option value="vercel">Vercel (Optional)</option>
                </select>
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold">Root Domain</span>
                <input
                  type="text"
                  value={baseDomain}
                  onChange={(e) => setBaseDomain(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs font-mono outline-none"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold">Max Upload Size (MB)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxUploadMb}
                  onChange={(e) => setMaxUploadMb(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs tabular-nums outline-none"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold">User Storage Quota (MB)</span>
                <input
                  type="number"
                  min={10}
                  max={10240}
                  value={quotaMb}
                  onChange={(e) => setQuotaMb(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs tabular-nums outline-none"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold">Max Sites Per User</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxProjects}
                  onChange={(e) => setMaxProjects(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs tabular-nums outline-none"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold">Daily Deploy Limit</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={maxDeploysPerDay}
                  onChange={(e) => setMaxDeploysPerDay(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs tabular-nums outline-none"
                />
              </label>

              <label className="space-y-1 text-xs block sm:col-span-2">
                <span className="font-semibold">Isolated Build Timeout (Seconds)</span>
                <input
                  type="number"
                  min={30}
                  max={180}
                  value={buildTimeoutSec}
                  onChange={(e) => setBuildTimeoutSec(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl glass-subtle text-xs tabular-nums outline-none"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl glass-subtle cursor-pointer">
                <span>Auto-approve new user websites</span>
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl glass-subtle cursor-pointer">
                <span>Allow custom domains</span>
                <input
                  type="checkbox"
                  checked={allowCustomDomains}
                  onChange={(e) => setAllowCustomDomains(e.target.checked)}
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={isSavingSettings}
              className="w-full py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSavingSettings ? 'Saving Limits...' : 'Save Hosting Settings'}
            </button>
          </form>

          {/* Write-Only Provider Credentials */}
          <form onSubmit={(e) => void handleSaveCredentials(e)} className="p-4 rounded-2xl glass-surface space-y-3">
            <div>
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#881337]" aria-hidden="true" />
                <span>Optional External Provider Credentials (Write-Only Encrypted)</span>
              </h3>
              <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 mt-0.5">
                Not required when using Supabase Storage Hosting. Only fill these in if you switch the Active Provider to Cloudflare Pages, Netlify, or Vercel.
              </p>
            </div>

            {provider === 'supabase-hosting' && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-800 dark:text-emerald-200 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Supabase Storage Hosting Active — No Cloudflare API Keys Required</span>
                </p>
                <p className="opacity-90">
                  Websites upload to isolated per-user folders in the public <code className="font-mono">hosted-websites</code> bucket and verify HTTP 200 availability before reporting live status.
                </p>
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl glass-subtle space-y-2">
                <p className="font-bold text-[11px] uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                  Cloudflare Pages &amp; Subdomain DNS
                </p>
                <input
                  type="password"
                  value={cfAccountId}
                  onChange={(e) => setCfAccountId(e.target.value)}
                  placeholder={
                    settings.credentials_status.cloudflareAccountIdMasked
                      ? `Account ID (${settings.credentials_status.cloudflareAccountIdMasked})`
                      : 'Cloudflare Account ID'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
                <input
                  type="password"
                  value={cfApiToken}
                  onChange={(e) => setCfApiToken(e.target.value)}
                  placeholder={
                    settings.credentials_status.cloudflareApiTokenMasked
                      ? `API Token (${settings.credentials_status.cloudflareApiTokenMasked})`
                      : 'Cloudflare API Token (Pages Edit + DNS Edit)'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
                <input
                  type="password"
                  value={cfZoneId}
                  onChange={(e) => setCfZoneId(e.target.value)}
                  placeholder={
                    settings.credentials_status.cloudflareZoneIdMasked
                      ? `Zone ID (${settings.credentials_status.cloudflareZoneIdMasked})`
                      : 'Cloudflare Zone ID for *.onewall.online (Optional)'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
              </div>

              <div className="p-3 rounded-xl glass-subtle space-y-2">
                <p className="font-bold text-[11px] uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                  Netlify Adapter
                </p>
                <input
                  type="password"
                  value={netlifyToken}
                  onChange={(e) => setNetlifyToken(e.target.value)}
                  placeholder={
                    settings.credentials_status.netlifyAccessTokenMasked
                      ? `Access Token (${settings.credentials_status.netlifyAccessTokenMasked})`
                      : 'Netlify Personal Access Token'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
              </div>

              <div className="p-3 rounded-xl glass-subtle space-y-2">
                <p className="font-bold text-[11px] uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                  Vercel Adapter
                </p>
                <input
                  type="password"
                  value={vercelToken}
                  onChange={(e) => setVercelToken(e.target.value)}
                  placeholder={
                    settings.credentials_status.vercelTokenMasked
                      ? `Vercel Token (${settings.credentials_status.vercelTokenMasked})`
                      : 'Vercel API Token'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
                <input
                  type="password"
                  value={vercelTeamId}
                  onChange={(e) => setVercelTeamId(e.target.value)}
                  placeholder={
                    settings.credentials_status.vercelTeamIdMasked
                      ? `Team ID (${settings.credentials_status.vercelTeamIdMasked})`
                      : 'Vercel Team ID (Optional)'
                  }
                  className="w-full px-3 py-2 rounded-lg glass-surface text-xs font-mono outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingCreds}
              className="w-full py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSavingCreds ? 'Encrypting Credentials...' : 'Save Provider Credentials'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
