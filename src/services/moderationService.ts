import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

export type ThemeMode = 'light' | 'dark';

export type ReportTargetType = 'post' | 'comment' | 'account' | 'message';
export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';

export interface CommunityReportRecord {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId: string;
  targetAuthorName: string;
  targetExcerpt: string;
  reason: string;
  reporterId: string;
  reporterName: string;
  status: ReportStatus;
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetLabel: string;
  details: string;
  createdAt: string;
}

export interface AccountRestriction {
  userId: string;
  status: 'suspended' | 'restricted';
  reason: string;
  updatedBy: string;
  updatedAt: string;
  expiresAt?: string;
  adminNote?: string;
}

export interface FeatureFlags {
  worldChat: boolean;
  feedPosting: boolean;
  anonymousPosting: boolean;
  aiReviewer: boolean;
  confessions: boolean;
  polls: boolean;
  marketplace: boolean;
  live: boolean;
  suggestions: boolean;
  lostFound: boolean;
  groups: boolean;
  events: boolean;
  tutoring: boolean;
  games: boolean;
  stories: boolean;
  directMessages: boolean;
  aiAssistant: boolean;
  voiceVideoCalls: boolean;
  profileEditing: boolean;
  profileWallAndQa: boolean;
  mediaUploads: boolean;
  linkPreviews: boolean;
  savedPosts: boolean;
  onlineDirectory: boolean;
  androidApkDownload: boolean;
  pwaInstallPrompt: boolean;
  adsEnabled: boolean;
  verificationRequests: boolean;
  websites: boolean;
}

export interface GameFlags {
  tetris: boolean;
  stickman: boolean;
  game2048: boolean;
  snake: boolean;
  memory: boolean;
  multiplayerRooms: boolean;
}

export interface AccessControlConfig {
  allowNewSignups: boolean;
  signupsPausedMessage: string;
  requireVerifiedToPost: boolean;
  allowPublicLandingDirectory: boolean;
  forceThemeMode: 'user' | 'light' | 'dark';
}

export interface SiteBrandingConfig {
  heroBadgeText: string;
  heroHeadline: string;
  heroSubheadline: string;
  footerNote: string;
  statusBannerMode: 'auto' | 'operational' | 'degraded' | 'maintenance';
  statusBannerMessage: string;
}

export interface ContentPolicyConfig {
  maxPostLength: number;
  maxChatLength: number;
  maxCommentLength: number;
  blockExternalLinks: boolean;
  disableDuplicateSpamGuard: boolean;
  feedPostCooldownSeconds: number;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt: string;
}

export interface ReadOnlyModeState {
  enabled: boolean;
  message: string;
  updatedAt: string;
}

export interface SystemAlertBroadcast {
  id: string;
  title: string;
  body: string;
  tone?: 'info' | 'warning' | 'error';
  createdAt: string;
}

export interface PrivacySettings {
  profileVisibility: 'everyone' | 'friends' | 'private';
  dmPermission: 'everyone' | 'friends';
  anonymousByDefault: boolean;
  autoplayMedia: boolean;
}

export interface GovernanceSnapshot {
  reports: CommunityReportRecord[];
  auditLogs: AuditLogEntry[];
  restrictions: Record<string, AccountRestriction>;
  featureFlags: FeatureFlags;
  gameFlags: GameFlags;
  accessControl: AccessControlConfig;
  siteBranding: SiteBrandingConfig;
  contentPolicies: ContentPolicyConfig;
  pinnedFeedPostId: string | null;
  forceReloadNonce: string;
  maintenance: MaintenanceState;
  readOnlyMode: ReadOnlyModeState;
  chatSlowModeSeconds: number;
  blockedWords: string[];
  developerUserIds: string[];
  lastSystemAlert: SystemAlertBroadcast | null;
}

const THEME_STORAGE_KEY = 'onewall_theme_mode_v4';
const GOVERNANCE_STORAGE_KEY = 'onewall_governance_state_v1';
const SAFETY_PREFIX = 'onewall_user_safety_v1_';

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  worldChat: true,
  feedPosting: true,
  anonymousPosting: true,
  aiReviewer: true,
  confessions: true,
  polls: true,
  marketplace: true,
  live: true,
  suggestions: true,
  lostFound: true,
  groups: true,
  events: true,
  tutoring: true,
  games: true,
  stories: true,
  directMessages: true,
  aiAssistant: true,
  voiceVideoCalls: true,
  profileEditing: true,
  profileWallAndQa: true,
  mediaUploads: true,
  linkPreviews: true,
  savedPosts: true,
  onlineDirectory: true,
  androidApkDownload: true,
  pwaInstallPrompt: true,
  adsEnabled: true,
  verificationRequests: true,
  websites: true,
};

export const DEFAULT_GAME_FLAGS: GameFlags = {
  tetris: true,
  stickman: true,
  game2048: true,
  snake: true,
  memory: true,
  multiplayerRooms: true,
};

export const DEFAULT_ACCESS_CONTROL: AccessControlConfig = {
  allowNewSignups: true,
  signupsPausedMessage: 'New account registrations are temporarily paused by an administrator.',
  requireVerifiedToPost: false,
  allowPublicLandingDirectory: true,
  forceThemeMode: 'user',
};

export const DEFAULT_SITE_BRANDING: SiteBrandingConfig = {
  heroBadgeText: '',
  heroHeadline: 'A campus space for students.',
  heroSubheadline:
    'Post with your name or a codename, chat with your school in real time, and turn study notes into practice quizzes.',
  footerNote: '',
  statusBannerMode: 'auto',
  statusBannerMessage: '',
};

export const DEFAULT_CONTENT_POLICIES: ContentPolicyConfig = {
  maxPostLength: 5000,
  maxChatLength: 2000,
  maxCommentLength: 1500,
  blockExternalLinks: false,
  disableDuplicateSpamGuard: false,
  feedPostCooldownSeconds: 0,
};

export const DEFAULT_GOVERNANCE: GovernanceSnapshot = {
  reports: [],
  auditLogs: [],
  restrictions: {},
  featureFlags: DEFAULT_FEATURE_FLAGS,
  gameFlags: DEFAULT_GAME_FLAGS,
  accessControl: DEFAULT_ACCESS_CONTROL,
  siteBranding: DEFAULT_SITE_BRANDING,
  contentPolicies: DEFAULT_CONTENT_POLICIES,
  pinnedFeedPostId: null,
  forceReloadNonce: '',
  maintenance: {
    enabled: false,
    message: 'ONEWALL is undergoing brief scheduled maintenance. We will be right back shortly.',
    updatedAt: '',
  },
  readOnlyMode: {
    enabled: false,
    message: 'Community is temporarily in Read-Only mode while admins review recent activity.',
    updatedAt: '',
  },
  chatSlowModeSeconds: 0,
  blockedWords: [],
  developerUserIds: [],
  lastSystemAlert: null,
};

const DEFAULT_PRIVACY: PrivacySettings = {
  profileVisibility: 'everyone',
  dmPermission: 'everyone',
  anonymousByDefault: false,
  autoplayMedia: true,
};

export interface UserSafetyState {
  blockedUserIds: string[];
  mutedUserIds: string[];
  privacy: PrivacySettings;
}

const DEFAULT_SAFETY: UserSafetyState = {
  blockedUserIds: [],
  mutedUserIds: [],
  privacy: DEFAULT_PRIVACY,
};

// In-memory rate limit & duplicate spam guards
const actionBuckets = new Map<string, number[]>();
const recentSubmissions = new Map<string, Array<{ text: string; at: number }>>();

export function checkRateLimit(
  key: string,
  maxActions: number,
  windowMs: number,
): { allowed: boolean; waitSeconds: number } {
  const now = Date.now();
  const prev = (actionBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxActions) {
    const oldest = prev[0] ?? now;
    const waitSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    actionBuckets.set(key, prev);
    return { allowed: false, waitSeconds };
  }
  prev.push(now);
  actionBuckets.set(key, prev);
  return { allowed: true, waitSeconds: 0 };
}

export function checkDuplicateSpam(userId: string, content: string): boolean {
  const normalized = content.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized.length < 4) return false;
  const now = Date.now();
  const history = (recentSubmissions.get(userId) || []).filter(
    (entry) => now - entry.at < 45_000,
  );
  const duplicateCount = history.filter((entry) => entry.text === normalized).length;
  history.push({ text: normalized, at: now });
  recentSubmissions.set(userId, history.slice(-10));
  return duplicateCount >= 2;
}

// Theme helpers (default is light/white mode unless user selects dark)
export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Ignore storage issues
  }
  return 'light';
}

export function applyThemeMode(mode: ThemeMode, persist = false): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    if (persist) {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
    window.dispatchEvent(new CustomEvent('onewall:theme', { detail: mode }));
  } catch {
    // Ignore
  }
}

export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void, () => void] {
  const [theme, setThemeState] = useState<ThemeMode>(() => getStoredThemeMode());

  useEffect(() => {
    applyThemeMode(theme, false);
  }, [theme]);

  useEffect(() => {
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail;
      if (next === 'dark' || next === 'light') {
        setThemeState(next);
      }
    };
    window.addEventListener('onewall:theme', onThemeEvent);
    return () => window.removeEventListener('onewall:theme', onThemeEvent);
  }, []);

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    applyThemeMode(next, true);
  };

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  return [theme, setTheme, toggleTheme];
}

// Governance persistence + realtime sync
export function normalizeGovernanceSnapshot(
  parsed: Partial<GovernanceSnapshot> | null | undefined,
): GovernanceSnapshot {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_GOVERNANCE;
  const rawAccess = parsed.accessControl;
  const rawBranding = parsed.siteBranding;
  const rawPolicies = parsed.contentPolicies;
  return {
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    restrictions:
      parsed.restrictions && typeof parsed.restrictions === 'object'
        ? parsed.restrictions
        : {},
    featureFlags: {
      ...DEFAULT_FEATURE_FLAGS,
      ...(parsed.featureFlags || {}),
    },
    gameFlags: {
      ...DEFAULT_GAME_FLAGS,
      ...(parsed.gameFlags || {}),
    },
    accessControl: {
      allowNewSignups:
        typeof rawAccess?.allowNewSignups === 'boolean'
          ? rawAccess.allowNewSignups
          : DEFAULT_ACCESS_CONTROL.allowNewSignups,
      signupsPausedMessage:
        typeof rawAccess?.signupsPausedMessage === 'string' && rawAccess.signupsPausedMessage.trim()
          ? rawAccess.signupsPausedMessage.trim().slice(0, 300)
          : DEFAULT_ACCESS_CONTROL.signupsPausedMessage,
      requireVerifiedToPost:
        typeof rawAccess?.requireVerifiedToPost === 'boolean'
          ? rawAccess.requireVerifiedToPost
          : DEFAULT_ACCESS_CONTROL.requireVerifiedToPost,
      allowPublicLandingDirectory:
        typeof rawAccess?.allowPublicLandingDirectory === 'boolean'
          ? rawAccess.allowPublicLandingDirectory
          : DEFAULT_ACCESS_CONTROL.allowPublicLandingDirectory,
      forceThemeMode:
        rawAccess?.forceThemeMode === 'light' || rawAccess?.forceThemeMode === 'dark'
          ? rawAccess.forceThemeMode
          : 'user',
    },
    siteBranding: {
      heroBadgeText:
        typeof rawBranding?.heroBadgeText === 'string'
          ? rawBranding.heroBadgeText.slice(0, 120)
          : DEFAULT_SITE_BRANDING.heroBadgeText,
      heroHeadline:
        typeof rawBranding?.heroHeadline === 'string' && rawBranding.heroHeadline.trim()
          ? rawBranding.heroHeadline.slice(0, 140)
          : DEFAULT_SITE_BRANDING.heroHeadline,
      heroSubheadline:
        typeof rawBranding?.heroSubheadline === 'string' && rawBranding.heroSubheadline.trim()
          ? rawBranding.heroSubheadline.slice(0, 320)
          : DEFAULT_SITE_BRANDING.heroSubheadline,
      footerNote:
        typeof rawBranding?.footerNote === 'string'
          ? rawBranding.footerNote.slice(0, 220)
          : DEFAULT_SITE_BRANDING.footerNote,
      statusBannerMode:
        rawBranding?.statusBannerMode === 'operational' ||
        rawBranding?.statusBannerMode === 'degraded' ||
        rawBranding?.statusBannerMode === 'maintenance'
          ? rawBranding.statusBannerMode
          : 'auto',
      statusBannerMessage:
        typeof rawBranding?.statusBannerMessage === 'string'
          ? rawBranding.statusBannerMessage.slice(0, 300)
          : DEFAULT_SITE_BRANDING.statusBannerMessage,
    },
    contentPolicies: {
      maxPostLength:
        typeof rawPolicies?.maxPostLength === 'number' && Number.isFinite(rawPolicies.maxPostLength)
          ? Math.max(100, Math.min(20000, Math.round(rawPolicies.maxPostLength)))
          : DEFAULT_CONTENT_POLICIES.maxPostLength,
      maxChatLength:
        typeof rawPolicies?.maxChatLength === 'number' && Number.isFinite(rawPolicies.maxChatLength)
          ? Math.max(50, Math.min(5000, Math.round(rawPolicies.maxChatLength)))
          : DEFAULT_CONTENT_POLICIES.maxChatLength,
      maxCommentLength:
        typeof rawPolicies?.maxCommentLength === 'number' && Number.isFinite(rawPolicies.maxCommentLength)
          ? Math.max(50, Math.min(5000, Math.round(rawPolicies.maxCommentLength)))
          : DEFAULT_CONTENT_POLICIES.maxCommentLength,
      blockExternalLinks: Boolean(rawPolicies?.blockExternalLinks),
      disableDuplicateSpamGuard: Boolean(rawPolicies?.disableDuplicateSpamGuard),
      feedPostCooldownSeconds:
        typeof rawPolicies?.feedPostCooldownSeconds === 'number' &&
        Number.isFinite(rawPolicies.feedPostCooldownSeconds)
          ? Math.max(0, Math.min(300, Math.round(rawPolicies.feedPostCooldownSeconds)))
          : DEFAULT_CONTENT_POLICIES.feedPostCooldownSeconds,
    },
    pinnedFeedPostId:
      typeof parsed.pinnedFeedPostId === 'string' && parsed.pinnedFeedPostId.trim()
        ? parsed.pinnedFeedPostId.trim().slice(0, 120)
        : null,
    forceReloadNonce:
      typeof parsed.forceReloadNonce === 'string' ? parsed.forceReloadNonce.slice(0, 80) : '',
    maintenance: {
      ...DEFAULT_GOVERNANCE.maintenance,
      ...(parsed.maintenance || {}),
    },
    readOnlyMode: {
      ...DEFAULT_GOVERNANCE.readOnlyMode,
      ...(parsed.readOnlyMode || {}),
    },
    chatSlowModeSeconds:
      typeof parsed.chatSlowModeSeconds === 'number' && parsed.chatSlowModeSeconds >= 0
        ? Math.min(300, Math.round(parsed.chatSlowModeSeconds))
        : 0,
    blockedWords: Array.isArray(parsed.blockedWords)
      ? parsed.blockedWords
          .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          .map((w) => w.trim().toLowerCase())
      : [],
    developerUserIds: Array.isArray(parsed.developerUserIds)
      ? Array.from(
          new Set(
            parsed.developerUserIds.filter((id): id is string => typeof id === 'string' && id.length > 0),
          ),
        )
      : [],
    lastSystemAlert:
      parsed.lastSystemAlert &&
      typeof parsed.lastSystemAlert === 'object' &&
      typeof parsed.lastSystemAlert.id === 'string'
        ? parsed.lastSystemAlert
        : null,
  };
}

function readGovernanceSnapshot(): GovernanceSnapshot {
  if (typeof window === 'undefined') return DEFAULT_GOVERNANCE;
  try {
    const raw = window.localStorage.getItem(GOVERNANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_GOVERNANCE;
    return normalizeGovernanceSnapshot(JSON.parse(raw) as Partial<GovernanceSnapshot>);
  } catch {
    return DEFAULT_GOVERNANCE;
  }
}

export function isRestrictionActive(restriction?: AccountRestriction | null): boolean {
  if (!restriction) return false;
  if (restriction.expiresAt) {
    const expMs = Date.parse(restriction.expiresAt);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return false;
    }
  }
  return true;
}

export function getActiveRestriction(
  restrictions: Record<string, AccountRestriction>,
  userId: string,
): AccountRestriction | undefined {
  const rec = restrictions[userId];
  return isRestrictionActive(rec) ? rec : undefined;
}

async function getCurrentAccessToken(): Promise<string | null> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function syncGovernanceToServer(next: GovernanceSnapshot): Promise<void> {
  if (typeof window === 'undefined') return;
  const token = await getCurrentAccessToken();
  if (!token) return;
  try {
    await fetch('/api/admin/governance', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(next),
    });
  } catch {
    // Non-blocking fallback to local + realtime broadcast
  }
}

function writeGovernanceSnapshot(
  next: GovernanceSnapshot,
  broadcast = true,
  syncServer = true,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GOVERNANCE_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('onewall:governance', { detail: next }));
  } catch {
    // Ignore quota issues
  }
  if (broadcast) {
    try {
      const channel = supabase.channel('onewall-governance-sync');
      void channel.send({
        type: 'broadcast',
        event: 'governance-update',
        payload: next,
      });
    } catch {
      // Ignore realtime channel issues
    }
  }
  if (syncServer) {
    void syncGovernanceToServer(next);
  }
}

function hasServerGovernanceData(raw: Partial<GovernanceSnapshot> | null | undefined): boolean {
  if (!raw) return false;
  const flags = raw.featureFlags ? Object.values(raw.featureFlags) : [];
  const gameFlags = raw.gameFlags ? Object.values(raw.gameFlags) : [];
  return Boolean(
    (raw.reports && raw.reports.length > 0) ||
      (raw.auditLogs && raw.auditLogs.length > 0) ||
      (raw.restrictions && Object.keys(raw.restrictions).length > 0) ||
      (raw.blockedWords && raw.blockedWords.length > 0) ||
      (raw.developerUserIds && raw.developerUserIds.length > 0) ||
      raw.maintenance?.enabled ||
      raw.maintenance?.updatedAt ||
      raw.readOnlyMode?.enabled ||
      raw.readOnlyMode?.updatedAt ||
      (typeof raw.chatSlowModeSeconds === 'number' && raw.chatSlowModeSeconds > 0) ||
      raw.lastSystemAlert ||
      raw.pinnedFeedPostId ||
      raw.forceReloadNonce ||
      raw.accessControl?.allowNewSignups === false ||
      raw.accessControl?.requireVerifiedToPost ||
      raw.accessControl?.allowPublicLandingDirectory === false ||
      (raw.accessControl?.forceThemeMode && raw.accessControl.forceThemeMode !== 'user') ||
      raw.siteBranding?.heroBadgeText ||
      raw.siteBranding?.footerNote ||
      raw.siteBranding?.statusBannerMessage ||
      (raw.siteBranding?.statusBannerMode && raw.siteBranding.statusBannerMode !== 'auto') ||
      (raw.siteBranding?.heroHeadline &&
        raw.siteBranding.heroHeadline !== DEFAULT_SITE_BRANDING.heroHeadline) ||
      (raw.siteBranding?.heroSubheadline &&
        raw.siteBranding.heroSubheadline !== DEFAULT_SITE_BRANDING.heroSubheadline) ||
      raw.contentPolicies?.blockExternalLinks ||
      raw.contentPolicies?.disableDuplicateSpamGuard ||
      (typeof raw.contentPolicies?.feedPostCooldownSeconds === 'number' &&
        raw.contentPolicies.feedPostCooldownSeconds > 0) ||
      flags.some((v) => v === false) ||
      gameFlags.some((v) => v === false),
  );
}

export function useGovernanceState(isAdmin = false): GovernanceSnapshot {
  const [snapshot, setSnapshot] = useState<GovernanceSnapshot>(() =>
    readGovernanceSnapshot(),
  );

  useEffect(() => {
    let active = true;

    const hydrateFromServer = async () => {
      try {
        if (isAdmin) {
          const token = await getCurrentAccessToken();
          if (token) {
            const adminRes = await fetch('/api/admin/governance', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (adminRes.ok && active) {
              const payload = (await adminRes.json()) as { governance?: Partial<GovernanceSnapshot> };
              if (payload?.governance && hasServerGovernanceData(payload.governance)) {
                const normalized = normalizeGovernanceSnapshot(payload.governance);
                writeGovernanceSnapshot(normalized, false, false);
                setSnapshot(normalized);
                return;
              }
            }
          }
        }

        const res = await fetch('/api/governance');
        if (!res.ok || !active) return;
        const payload = (await res.json()) as { governance?: Partial<GovernanceSnapshot> };
        if (payload?.governance && hasServerGovernanceData(payload.governance)) {
          const currentLocal = readGovernanceSnapshot();
          const merged = normalizeGovernanceSnapshot({
            ...currentLocal,
            ...payload.governance,
            reports: isAdmin ? currentLocal.reports : [],
            auditLogs: isAdmin ? currentLocal.auditLogs : [],
          });
          writeGovernanceSnapshot(merged, false, false);
          setSnapshot(merged);
        }
      } catch {
        // Offline or dev reload fallback to localStorage
      }
    };

    void hydrateFromServer();

    const onLocal = (e: Event) => {
      const detail = (e as CustomEvent<GovernanceSnapshot>).detail;
      if (detail) setSnapshot(detail);
    };
    window.addEventListener('onewall:governance', onLocal);

    const channel = supabase
      .channel('onewall-governance-sync')
      .on('broadcast', { event: 'governance-update' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const incoming = normalizeGovernanceSnapshot(payload as Partial<GovernanceSnapshot>);
        writeGovernanceSnapshot(incoming, false, false);
        setSnapshot(incoming);
      })
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener('onewall:governance', onLocal);
      void supabase.removeChannel(channel);
    };
  }, [isAdmin]);

  return snapshot;
}

export function submitCommunityReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId: string;
  targetAuthorName: string;
  targetExcerpt: string;
  reason: string;
  reporterId: string;
  reporterName: string;
}): CommunityReportRecord {
  const snap = readGovernanceSnapshot();
  const report: CommunityReportRecord = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...input,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  const next: GovernanceSnapshot = {
    ...snap,
    reports: [report, ...snap.reports].slice(0, 250),
  };
  writeGovernanceSnapshot(next, true, false);
  void (async () => {
    const token = await getCurrentAccessToken();
    if (!token) return;
    try {
      await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(report),
      });
    } catch {
      // Non-blocking fallback
    }
  })();
  return report;
}

export function appendAuditLog(input: {
  actorId: string;
  actorName: string;
  action: string;
  targetLabel: string;
  details: string;
}): void {
  const snap = readGovernanceSnapshot();
  const entry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...input,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      auditLogs: [entry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateReportStatus(
  reportId: string,
  status: ReportStatus,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const target = snap.reports.find((r) => r.id === reportId);
  const nextReports = snap.reports.map((r) =>
    r.id === reportId
      ? {
          ...r,
          status,
          resolvedBy: actorName,
          resolvedAt: new Date().toISOString(),
        }
      : r,
  );
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: `Report marked ${status}`,
    targetLabel: target ? `${target.targetType} by ${target.targetAuthorName}` : reportId,
    details: target?.reason || '',
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      reports: nextReports,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function setUserRestriction(input: {
  targetUserId: string;
  targetName: string;
  status: 'suspended' | 'restricted' | null;
  reason: string;
  actorId: string;
  actorName: string;
  durationHours?: number | null;
  adminNote?: string;
}): void {
  const snap = readGovernanceSnapshot();
  const nextRestrictions = { ...snap.restrictions };
  const expiresAt =
    input.status && input.durationHours && input.durationHours > 0
      ? new Date(Date.now() + input.durationHours * 3600 * 1000).toISOString()
      : undefined;
  if (input.status === null) {
    delete nextRestrictions[input.targetUserId];
  } else {
    nextRestrictions[input.targetUserId] = {
      userId: input.targetUserId,
      status: input.status,
      reason: input.reason || 'Policy violation review',
      updatedBy: input.actorName,
      updatedAt: new Date().toISOString(),
      expiresAt,
      adminNote: input.adminNote?.trim() || undefined,
    };
  }
  const durationLabel = expiresAt && input.durationHours ? ` (${input.durationHours}h)` : input.status ? ' (Permanent)' : '';
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId: input.actorId,
    actorName: input.actorName,
    action: input.status ? `Account ${input.status}${durationLabel}` : 'Restriction lifted',
    targetLabel: input.targetName || input.targetUserId,
    details: input.reason || '',
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      restrictions: nextRestrictions,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateFeatureFlags(
  patch: Partial<FeatureFlags>,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const nextFlags = { ...snap.featureFlags, ...patch };
  const changedKeys = Object.keys(patch).join(', ');
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated feature controls',
    targetLabel: changedKeys || 'Features',
    details: JSON.stringify(patch),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      featureFlags: nextFlags,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateMaintenanceMode(
  maintenance: { enabled: boolean; message: string },
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: maintenance.enabled ? 'Enabled maintenance mode' : 'Disabled maintenance mode',
    targetLabel: 'Platform Access',
    details: maintenance.message,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      maintenance: {
        ...maintenance,
        updatedAt: new Date().toISOString(),
      },
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateReadOnlyMode(
  readOnly: { enabled: boolean; message: string },
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: readOnly.enabled ? 'Enabled Read-Only lockdown' : 'Disabled Read-Only lockdown',
    targetLabel: 'Community Posting',
    details: readOnly.message,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      readOnlyMode: {
        ...readOnly,
        updatedAt: new Date().toISOString(),
      },
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateChatSlowMode(
  seconds: number,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const safeSeconds = Math.max(0, Math.min(300, Math.round(seconds)));
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: safeSeconds > 0 ? `Set World Chat slow-mode (${safeSeconds}s)` : 'Disabled World Chat slow-mode',
    targetLabel: 'World Chat',
    details: `${safeSeconds}s cooldown`,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      chatSlowModeSeconds: safeSeconds,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateBlockedWords(
  words: string[],
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const cleanWords = Array.from(
    new Set(
      words
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length >= 2 && w.length <= 60),
    ),
  ).slice(0, 100);
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated blocked words filter',
    targetLabel: `${cleanWords.length} blocked term${cleanWords.length === 1 ? '' : 's'}`,
    details: cleanWords.slice(0, 8).join(', '),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      blockedWords: cleanWords,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function setDeveloperBadgeStatus(
  targetUserId: string,
  targetName: string,
  isDeveloper: boolean,
  actorId: string,
  actorName: string,
): void {
  if (!targetUserId) return;
  const snap = readGovernanceSnapshot();
  const set = new Set(snap.developerUserIds);
  if (isDeveloper) {
    set.add(targetUserId);
  } else {
    set.delete(targetUserId);
  }
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: isDeveloper ? 'Granted Developer badge' : 'Revoked Developer badge',
    targetLabel: targetName || targetUserId,
    details: targetUserId,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      developerUserIds: Array.from(set),
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function broadcastSystemAlert(
  input: { title: string; body: string; tone?: 'info' | 'warning' | 'error' },
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const cleanTitle = input.title.trim() || 'ONEWALL Admin Alert';
  const cleanBody = input.body.trim();
  if (!cleanBody) return;
  const now = new Date().toISOString();
  const alert: SystemAlertBroadcast = {
    id: `sysalert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    body: cleanBody,
    tone: input.tone ?? 'info',
    createdAt: now,
  };
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Sent live system alert',
    targetLabel: cleanTitle,
    details: cleanBody.slice(0, 120),
    createdAt: now,
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      lastSystemAlert: alert,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function clearResolvedReports(actorId: string, actorName: string): number {
  const snap = readGovernanceSnapshot();
  const remaining = snap.reports.filter(
    (r) => r.status !== 'resolved' && r.status !== 'dismissed',
  );
  const removedCount = snap.reports.length - remaining.length;
  if (removedCount === 0) return 0;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Cleared resolved reports',
    targetLabel: `${removedCount} report${removedCount === 1 ? '' : 's'}`,
    details: '',
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      reports: remaining,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
  return removedCount;
}

export function clearAuditLogs(actorId: string, actorName: string): void {
  const snap = readGovernanceSnapshot();
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Cleared older audit logs',
    targetLabel: 'Audit Log',
    details: '',
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      auditLogs: [auditEntry],
    },
    true,
  );
}

export function updateGameFlags(
  patch: Partial<GameFlags>,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const nextGameFlags = { ...snap.gameFlags, ...patch };
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated arcade game toggles',
    targetLabel: Object.keys(patch).join(', ') || 'Arcade',
    details: JSON.stringify(patch),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      gameFlags: nextGameFlags,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateAccessControl(
  patch: Partial<AccessControlConfig>,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const nextAccess = normalizeGovernanceSnapshot({
    ...snap,
    accessControl: { ...snap.accessControl, ...patch },
  }).accessControl;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated access & registration controls',
    targetLabel: Object.keys(patch).join(', ') || 'Access Control',
    details: JSON.stringify(patch),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      accessControl: nextAccess,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateSiteBranding(
  patch: Partial<SiteBrandingConfig>,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const nextBranding = normalizeGovernanceSnapshot({
    ...snap,
    siteBranding: { ...snap.siteBranding, ...patch },
  }).siteBranding;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated website branding & status copy',
    targetLabel: Object.keys(patch).join(', ') || 'Site Branding',
    details: JSON.stringify(patch).slice(0, 180),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      siteBranding: nextBranding,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updateContentPolicies(
  patch: Partial<ContentPolicyConfig>,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const nextPolicies = normalizeGovernanceSnapshot({
    ...snap,
    contentPolicies: { ...snap.contentPolicies, ...patch },
  }).contentPolicies;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Updated posting & safety policies',
    targetLabel: Object.keys(patch).join(', ') || 'Content Policies',
    details: JSON.stringify(patch),
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      contentPolicies: nextPolicies,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function updatePinnedFeedPost(
  postId: string | null,
  actorId: string,
  actorName: string,
): void {
  const snap = readGovernanceSnapshot();
  const cleanId = postId && postId.trim() ? postId.trim() : null;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: cleanId ? 'Pinned feed post to top' : 'Unpinned feed post',
    targetLabel: cleanId || 'Feed Top Pin',
    details: '',
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      pinnedFeedPostId: cleanId,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function triggerForceSiteRefresh(actorId: string, actorName: string): void {
  const snap = readGovernanceSnapshot();
  const nonce = `reload-${Date.now()}`;
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Broadcast live site refresh signal',
    targetLabel: 'All Connected Browsers',
    details: nonce,
    createdAt: new Date().toISOString(),
  };
  writeGovernanceSnapshot(
    {
      ...snap,
      forceReloadNonce: nonce,
      auditLogs: [auditEntry, ...snap.auditLogs].slice(0, 300),
    },
    true,
  );
}

export function importGovernanceSnapshot(
  raw: Partial<GovernanceSnapshot>,
  actorId: string,
  actorName: string,
): GovernanceSnapshot {
  const current = readGovernanceSnapshot();
  const normalized = normalizeGovernanceSnapshot(raw);
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: 'Restored website config from backup JSON',
    targetLabel: 'Full Governance Snapshot',
    details: '',
    createdAt: new Date().toISOString(),
  };
  const next: GovernanceSnapshot = {
    ...normalized,
    auditLogs: [auditEntry, ...(normalized.auditLogs.length ? normalized.auditLogs : current.auditLogs)].slice(0, 300),
  };
  writeGovernanceSnapshot(next, true);
  return next;
}

export function resetGovernanceToDefaults(
  preserveModerationData: boolean,
  actorId: string,
  actorName: string,
): GovernanceSnapshot {
  const current = readGovernanceSnapshot();
  const auditEntry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId,
    actorName,
    action: preserveModerationData
      ? 'Reset site settings & flags to defaults'
      : 'Full factory reset of all governance controls',
    targetLabel: 'Platform Config',
    details: '',
    createdAt: new Date().toISOString(),
  };
  const next: GovernanceSnapshot = {
    ...DEFAULT_GOVERNANCE,
    reports: preserveModerationData ? current.reports : [],
    restrictions: preserveModerationData ? current.restrictions : {},
    developerUserIds: preserveModerationData ? current.developerUserIds : [],
    blockedWords: preserveModerationData ? current.blockedWords : [],
    auditLogs: [auditEntry, ...(preserveModerationData ? current.auditLogs : [])].slice(0, 300),
  };
  writeGovernanceSnapshot(next, true);
  return next;
}

export function containsExternalUrl(text: string): boolean {
  if (!text) return false;
  return /(?:https?:\/\/|www\.)[^\s<>"']+/i.test(text);
}

export function findBlockedWordMatch(
  text: string,
  blockedWords: string[],
): string | null {
  if (!text || !Array.isArray(blockedWords) || blockedWords.length === 0) return null;
  const normalized = text.toLowerCase();
  for (const term of blockedWords) {
    const clean = term.trim().toLowerCase();
    if (!clean) continue;
    if (normalized.includes(clean)) {
      return clean;
    }
  }
  return null;
}

// Per-user privacy & block/mute safety controls
export function readUserSafetyState(userId: string): UserSafetyState {
  if (typeof window === 'undefined' || !userId) return DEFAULT_SAFETY;
  try {
    const raw = window.localStorage.getItem(`${SAFETY_PREFIX}${userId}`);
    if (!raw) return DEFAULT_SAFETY;
    const parsed = JSON.parse(raw) as Partial<UserSafetyState>;
    return {
      blockedUserIds: Array.isArray(parsed.blockedUserIds) ? parsed.blockedUserIds : [],
      mutedUserIds: Array.isArray(parsed.mutedUserIds) ? parsed.mutedUserIds : [],
      privacy: {
        ...DEFAULT_PRIVACY,
        ...(parsed.privacy || {}),
      },
    };
  } catch {
    return DEFAULT_SAFETY;
  }
}

function writeUserSafetyState(userId: string, next: UserSafetyState): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${SAFETY_PREFIX}${userId}`, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent('onewall:safety', { detail: { userId, state: next } }),
    );
  } catch {
    // Ignore storage issues
  }
}

export function useUserSafety(userId: string) {
  const [safety, setSafety] = useState<UserSafetyState>(() => readUserSafetyState(userId));

  useEffect(() => {
    setSafety(readUserSafetyState(userId));
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ userId: string; state: UserSafetyState }>).detail;
      if (detail && detail.userId === userId) {
        setSafety(detail.state);
      }
    };
    window.addEventListener('onewall:safety', handler);
    return () => window.removeEventListener('onewall:safety', handler);
  }, [userId]);

  const toggleBlockUser = (targetUserId: string): boolean => {
    if (!targetUserId || targetUserId === userId) return false;
    const cur = readUserSafetyState(userId);
    const exists = cur.blockedUserIds.includes(targetUserId);
    const next: UserSafetyState = {
      ...cur,
      blockedUserIds: exists
        ? cur.blockedUserIds.filter((id) => id !== targetUserId)
        : [...cur.blockedUserIds, targetUserId],
    };
    writeUserSafetyState(userId, next);
    setSafety(next);
    return !exists;
  };

  const toggleMuteUser = (targetUserId: string): boolean => {
    if (!targetUserId || targetUserId === userId) return false;
    const cur = readUserSafetyState(userId);
    const exists = cur.mutedUserIds.includes(targetUserId);
    const next: UserSafetyState = {
      ...cur,
      mutedUserIds: exists
        ? cur.mutedUserIds.filter((id) => id !== targetUserId)
        : [...cur.mutedUserIds, targetUserId],
    };
    writeUserSafetyState(userId, next);
    setSafety(next);
    return !exists;
  };

  const updatePrivacy = (patch: Partial<PrivacySettings>) => {
    const cur = readUserSafetyState(userId);
    const next: UserSafetyState = {
      ...cur,
      privacy: {
        ...cur.privacy,
        ...patch,
      },
    };
    writeUserSafetyState(userId, next);
    setSafety(next);
  };

  return {
    safety,
    toggleBlockUser,
    toggleMuteUser,
    updatePrivacy,
  };
}
