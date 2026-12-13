import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { createHostingRouter } from './server/hosting/router';
import { isNotFoundRoute, isPrivateWorkspaceRoute } from './src/lib/router';
import {
  applySeoToHtmlTemplate,
  normalizePathname,
  resolvePublicSeoRouteKey,
} from './src/lib/seoConfig';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (
      req.path === '/api/hosting/inspect-archive' ||
      /^\/api\/hosting\/projects\/[^/]+\/deploy$/.test(req.path)
    ) {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });
  app.use(
    '/api/livestream/whip',
    express.text({
      type: ['application/sdp', 'application/trickle-ice-sdpfrag', 'text/plain'],
      limit: '2mb',
    }),
  );

  const isAllowedOriginServer = (origin: string): boolean => {
    if (!origin) return false;
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (parsed.protocol === 'https:') {
        if (
          host === 'onewall.online' ||
          host === 'www.onewall.online' ||
          host.endsWith('.onewall.online') ||
          host.endsWith('.pages.dev') ||
          host.endsWith('.run.app')
        ) {
          return true;
        }
      }
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (host === 'localhost' || host === '127.0.0.1')
      ) {
        return true;
      }
      const extraOrigin = process.env.ALLOWED_ORIGIN?.trim() || process.env.APP_URL?.trim();
      if (extraOrigin) {
        try {
          if (new URL(extraOrigin).origin === parsed.origin) return true;
        } catch {
          // ignore malformed env URL
        }
      }
      return false;
    } catch {
      return false;
    }
  };

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/') && !req.path.startsWith('/api/livestream/whip')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (origin && isAllowedOriginServer(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-Requested-With, X-Stream-Key',
        );
        res.setHeader('Access-Control-Expose-Headers', 'Retry-After, X-RateLimit-Remaining');
      }
      if (req.method === 'OPTIONS') {
        if (origin && !isAllowedOriginServer(origin)) {
          return res.status(403).json({ error: 'Origin not allowed.' });
        }
        return res.status(204).end();
      }
    }
    return next();
  });

  const OWNER_EMAIL_SERVER = 'xandercamarin@gmail.com';
  const SUPABASE_AUTH_BASE_URL =
    process.env.SUPABASE_URL?.trim() || 'https://qmgewvlufdezdtcmvudj.supabase.co';
  const SUPABASE_AUTH_ANON_KEY =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    'sb_publishable_IUM8aHgeC1vEC2icBp5S0Q_oQMoErDH';

  const verifySupabaseUserToken = async (
    req: express.Request,
  ): Promise<{ userId: string; email: string } | null> => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length <= 7) return null;
    const accessToken = authHeader.slice(7).trim();
    if (!accessToken) return null;
    try {
      const authRes = await fetch(`${SUPABASE_AUTH_BASE_URL}/auth/v1/user`, {
        headers: {
          apikey: SUPABASE_AUTH_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!authRes.ok) return null;
      const userJson = (await authRes.json()) as { id?: unknown; email?: unknown };
      const userId = typeof userJson?.id === 'string' ? userJson.id : '';
      const email = typeof userJson?.email === 'string' ? userJson.email.trim().toLowerCase() : '';
      if (!userId) return null;
      return { userId, email };
    } catch {
      return null;
    }
  };

  const verifySupabaseAdminRequest = async (
    req: express.Request,
  ): Promise<{ userId: string; email: string } | null> => {
    const verified = await verifySupabaseUserToken(req);
    if (!verified || verified.email !== OWNER_EMAIL_SERVER) return null;
    return verified;
  };

  app.use(
    createHostingRouter({
      verifyUser: verifySupabaseUserToken,
      verifyAdmin: verifySupabaseAdminRequest,
    }),
  );

  // Persistent platform governance state (synced with Admin Command Center)
  interface ServerFeatureFlags {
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

  interface ServerGameFlags {
    tetris: boolean;
    stickman: boolean;
    game2048: boolean;
    snake: boolean;
    memory: boolean;
    multiplayerRooms: boolean;
  }

  interface ServerAccessControl {
    allowNewSignups: boolean;
    signupsPausedMessage: string;
    requireVerifiedToPost: boolean;
    allowPublicLandingDirectory: boolean;
    forceThemeMode: 'user' | 'light' | 'dark';
  }

  interface ServerSiteBranding {
    heroBadgeText: string;
    heroHeadline: string;
    heroSubheadline: string;
    footerNote: string;
    statusBannerMode: 'auto' | 'operational' | 'degraded' | 'maintenance';
    statusBannerMessage: string;
  }

  interface ServerContentPolicies {
    maxPostLength: number;
    maxChatLength: number;
    maxCommentLength: number;
    blockExternalLinks: boolean;
    disableDuplicateSpamGuard: boolean;
    feedPostCooldownSeconds: number;
  }

  interface ServerGovernanceState {
    reports: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
    restrictions: Record<
      string,
      {
        userId: string;
        status: 'suspended' | 'restricted';
        reason: string;
        updatedBy: string;
        updatedAt: string;
        expiresAt?: string;
        adminNote?: string;
      }
    >;
    featureFlags: ServerFeatureFlags;
    gameFlags: ServerGameFlags;
    accessControl: ServerAccessControl;
    siteBranding: ServerSiteBranding;
    contentPolicies: ServerContentPolicies;
    pinnedFeedPostId: string | null;
    forceReloadNonce: string;
    maintenance: { enabled: boolean; message: string; updatedAt: string };
    readOnlyMode: { enabled: boolean; message: string; updatedAt: string };
    chatSlowModeSeconds: number;
    blockedWords: string[];
    developerUserIds: string[];
    lastSystemAlert: {
      id: string;
      title: string;
      body: string;
      tone?: 'info' | 'warning' | 'error';
      createdAt: string;
    } | null;
  }

  const DEFAULT_SERVER_GOVERNANCE: ServerGovernanceState = {
    reports: [],
    auditLogs: [],
    restrictions: {},
    featureFlags: {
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
    },
    gameFlags: {
      tetris: true,
      stickman: true,
      game2048: true,
      snake: true,
      memory: true,
      multiplayerRooms: true,
    },
    accessControl: {
      allowNewSignups: true,
      signupsPausedMessage: 'New account registrations are temporarily paused by an administrator.',
      requireVerifiedToPost: false,
      allowPublicLandingDirectory: true,
      forceThemeMode: 'user',
    },
    siteBranding: {
      heroBadgeText: '',
      heroHeadline: 'A campus space for students.',
      heroSubheadline:
        'Post with your name or a codename, chat with your school in real time, and turn study notes into practice quizzes.',
      footerNote: '',
      statusBannerMode: 'auto',
      statusBannerMessage: '',
    },
    contentPolicies: {
      maxPostLength: 5000,
      maxChatLength: 2000,
      maxCommentLength: 1000,
      blockExternalLinks: false,
      disableDuplicateSpamGuard: false,
      feedPostCooldownSeconds: 0,
    },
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

  const GOVERNANCE_FILE_PATH = path.resolve(process.cwd(), '.onewall-governance.json');

  const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.max(min, Math.min(max, Math.round(value)));
  };

  const sanitizeServerGovernance = (raw: unknown): ServerGovernanceState => {
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const rawFlags =
      obj.featureFlags && typeof obj.featureFlags === 'object'
        ? (obj.featureFlags as Record<string, unknown>)
        : {};
    const flags: ServerFeatureFlags = { ...DEFAULT_SERVER_GOVERNANCE.featureFlags };
    (Object.keys(flags) as Array<keyof ServerFeatureFlags>).forEach((k) => {
      if (typeof rawFlags[k] === 'boolean') {
        flags[k] = rawFlags[k] as boolean;
      }
    });

    const rawGameFlags =
      obj.gameFlags && typeof obj.gameFlags === 'object'
        ? (obj.gameFlags as Record<string, unknown>)
        : {};
    const gameFlags: ServerGameFlags = { ...DEFAULT_SERVER_GOVERNANCE.gameFlags };
    (Object.keys(gameFlags) as Array<keyof ServerGameFlags>).forEach((k) => {
      if (typeof rawGameFlags[k] === 'boolean') {
        gameFlags[k] = rawGameFlags[k] as boolean;
      }
    });

    const rawAccess =
      obj.accessControl && typeof obj.accessControl === 'object'
        ? (obj.accessControl as Record<string, unknown>)
        : {};
    const accessControl: ServerAccessControl = {
      allowNewSignups:
        typeof rawAccess.allowNewSignups === 'boolean'
          ? rawAccess.allowNewSignups
          : DEFAULT_SERVER_GOVERNANCE.accessControl.allowNewSignups,
      signupsPausedMessage:
        typeof rawAccess.signupsPausedMessage === 'string' && rawAccess.signupsPausedMessage.trim()
          ? rawAccess.signupsPausedMessage.trim().slice(0, 300)
          : DEFAULT_SERVER_GOVERNANCE.accessControl.signupsPausedMessage,
      requireVerifiedToPost: Boolean(rawAccess.requireVerifiedToPost),
      allowPublicLandingDirectory:
        typeof rawAccess.allowPublicLandingDirectory === 'boolean'
          ? rawAccess.allowPublicLandingDirectory
          : DEFAULT_SERVER_GOVERNANCE.accessControl.allowPublicLandingDirectory,
      forceThemeMode:
        rawAccess.forceThemeMode === 'light' || rawAccess.forceThemeMode === 'dark'
          ? rawAccess.forceThemeMode
          : 'user',
    };

    const rawBranding =
      obj.siteBranding && typeof obj.siteBranding === 'object'
        ? (obj.siteBranding as Record<string, unknown>)
        : {};
    const siteBranding: ServerSiteBranding = {
      heroBadgeText:
        typeof rawBranding.heroBadgeText === 'string'
          ? rawBranding.heroBadgeText.trim().slice(0, 80)
          : DEFAULT_SERVER_GOVERNANCE.siteBranding.heroBadgeText,
      heroHeadline:
        typeof rawBranding.heroHeadline === 'string' && rawBranding.heroHeadline.trim()
          ? rawBranding.heroHeadline.trim().slice(0, 160)
          : DEFAULT_SERVER_GOVERNANCE.siteBranding.heroHeadline,
      heroSubheadline:
        typeof rawBranding.heroSubheadline === 'string' && rawBranding.heroSubheadline.trim()
          ? rawBranding.heroSubheadline.trim().slice(0, 400)
          : DEFAULT_SERVER_GOVERNANCE.siteBranding.heroSubheadline,
      footerNote:
        typeof rawBranding.footerNote === 'string'
          ? rawBranding.footerNote.trim().slice(0, 200)
          : DEFAULT_SERVER_GOVERNANCE.siteBranding.footerNote,
      statusBannerMode:
        rawBranding.statusBannerMode === 'operational' ||
        rawBranding.statusBannerMode === 'degraded' ||
        rawBranding.statusBannerMode === 'maintenance'
          ? rawBranding.statusBannerMode
          : 'auto',
      statusBannerMessage:
        typeof rawBranding.statusBannerMessage === 'string'
          ? rawBranding.statusBannerMessage.trim().slice(0, 400)
          : DEFAULT_SERVER_GOVERNANCE.siteBranding.statusBannerMessage,
    };

    const rawPolicies =
      obj.contentPolicies && typeof obj.contentPolicies === 'object'
        ? (obj.contentPolicies as Record<string, unknown>)
        : {};
    const contentPolicies: ServerContentPolicies = {
      maxPostLength: clampInt(
        rawPolicies.maxPostLength,
        DEFAULT_SERVER_GOVERNANCE.contentPolicies.maxPostLength,
        100,
        20000,
      ),
      maxChatLength: clampInt(
        rawPolicies.maxChatLength,
        DEFAULT_SERVER_GOVERNANCE.contentPolicies.maxChatLength,
        100,
        10000,
      ),
      maxCommentLength: clampInt(
        rawPolicies.maxCommentLength,
        DEFAULT_SERVER_GOVERNANCE.contentPolicies.maxCommentLength,
        100,
        5000,
      ),
      blockExternalLinks: Boolean(rawPolicies.blockExternalLinks),
      disableDuplicateSpamGuard: Boolean(rawPolicies.disableDuplicateSpamGuard),
      feedPostCooldownSeconds: clampInt(rawPolicies.feedPostCooldownSeconds, 0, 0, 300),
    };

    const rawRestrictions =
      obj.restrictions && typeof obj.restrictions === 'object'
        ? (obj.restrictions as Record<string, unknown>)
        : {};
    const restrictions: ServerGovernanceState['restrictions'] = {};
    for (const [uid, val] of Object.entries(rawRestrictions)) {
      if (!uid || !val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const status = rec.status === 'suspended' ? 'suspended' : 'restricted';
      restrictions[uid] = {
        userId: typeof rec.userId === 'string' && rec.userId ? rec.userId : uid,
        status,
        reason: typeof rec.reason === 'string' ? rec.reason.slice(0, 300) : '',
        updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy.slice(0, 80) : 'Admin',
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
        expiresAt: typeof rec.expiresAt === 'string' && rec.expiresAt ? rec.expiresAt : undefined,
        adminNote: typeof rec.adminNote === 'string' && rec.adminNote ? rec.adminNote.slice(0, 400) : undefined,
      };
    }

    const rawMaint =
      obj.maintenance && typeof obj.maintenance === 'object'
        ? (obj.maintenance as Record<string, unknown>)
        : {};
    const rawReadOnly =
      obj.readOnlyMode && typeof obj.readOnlyMode === 'object'
        ? (obj.readOnlyMode as Record<string, unknown>)
        : {};

    const rawAlert =
      obj.lastSystemAlert && typeof obj.lastSystemAlert === 'object'
        ? (obj.lastSystemAlert as Record<string, unknown>)
        : null;

    return {
      reports: Array.isArray(obj.reports) ? obj.reports.slice(0, 250) : [],
      auditLogs: Array.isArray(obj.auditLogs) ? obj.auditLogs.slice(0, 300) : [],
      restrictions,
      featureFlags: flags,
      gameFlags,
      accessControl,
      siteBranding,
      contentPolicies,
      pinnedFeedPostId:
        typeof obj.pinnedFeedPostId === 'string' && obj.pinnedFeedPostId.trim()
          ? obj.pinnedFeedPostId.trim().slice(0, 120)
          : null,
      forceReloadNonce:
        typeof obj.forceReloadNonce === 'string' ? obj.forceReloadNonce.trim().slice(0, 80) : '',
      maintenance: {
        enabled: Boolean(rawMaint.enabled),
        message:
          typeof rawMaint.message === 'string' && rawMaint.message.trim()
            ? rawMaint.message.trim().slice(0, 400)
            : DEFAULT_SERVER_GOVERNANCE.maintenance.message,
        updatedAt: typeof rawMaint.updatedAt === 'string' ? rawMaint.updatedAt : '',
      },
      readOnlyMode: {
        enabled: Boolean(rawReadOnly.enabled),
        message:
          typeof rawReadOnly.message === 'string' && rawReadOnly.message.trim()
            ? rawReadOnly.message.trim().slice(0, 400)
            : DEFAULT_SERVER_GOVERNANCE.readOnlyMode.message,
        updatedAt: typeof rawReadOnly.updatedAt === 'string' ? rawReadOnly.updatedAt : '',
      },
      chatSlowModeSeconds: clampInt(obj.chatSlowModeSeconds, 0, 0, 300),
      blockedWords: Array.isArray(obj.blockedWords)
        ? Array.from(
            new Set(
              obj.blockedWords
                .filter((w): w is string => typeof w === 'string')
                .map((w) => w.trim().toLowerCase())
                .filter((w) => w.length >= 2 && w.length <= 60),
            ),
          ).slice(0, 120)
        : [],
      developerUserIds: Array.isArray(obj.developerUserIds)
        ? Array.from(
            new Set(
              obj.developerUserIds.filter((id): id is string => typeof id === 'string' && id.length > 0),
            ),
          ).slice(0, 200)
        : [],
      lastSystemAlert:
        rawAlert && typeof rawAlert.id === 'string' && typeof rawAlert.body === 'string'
          ? {
              id: rawAlert.id,
              title: typeof rawAlert.title === 'string' ? rawAlert.title.slice(0, 120) : 'System Notice',
              body: rawAlert.body.slice(0, 600),
              tone:
                rawAlert.tone === 'warning' || rawAlert.tone === 'error' ? rawAlert.tone : 'info',
              createdAt:
                typeof rawAlert.createdAt === 'string'
                  ? rawAlert.createdAt
                  : new Date().toISOString(),
            }
          : null,
    };
  };

  let serverGovernanceState: ServerGovernanceState = DEFAULT_SERVER_GOVERNANCE;
  try {
    if (fs.existsSync(GOVERNANCE_FILE_PATH)) {
      const diskRaw = fs.readFileSync(GOVERNANCE_FILE_PATH, 'utf8');
      serverGovernanceState = sanitizeServerGovernance(JSON.parse(diskRaw));
    }
  } catch {
    serverGovernanceState = DEFAULT_SERVER_GOVERNANCE;
  }

  const persistServerGovernance = (next: ServerGovernanceState) => {
    serverGovernanceState = next;
    try {
      fs.writeFileSync(GOVERNANCE_FILE_PATH, JSON.stringify(next, null, 2), 'utf8');
    } catch {
      // Ephemeral filesystem fallback is safe
    }
  };

  const getPublicGovernancePayload = () => {
    const now = Date.now();
    const publicRestrictions: Record<
      string,
      {
        userId: string;
        status: 'suspended' | 'restricted';
        reason: string;
        updatedBy: string;
        updatedAt: string;
        expiresAt?: string;
      }
    > = {};
    for (const [uid, rec] of Object.entries(serverGovernanceState.restrictions)) {
      if (rec.expiresAt && Number.isFinite(Date.parse(rec.expiresAt)) && Date.parse(rec.expiresAt) <= now) {
        continue;
      }
      publicRestrictions[uid] = {
        userId: rec.userId,
        status: rec.status,
        reason: rec.reason,
        updatedBy: rec.updatedBy,
        updatedAt: rec.updatedAt,
        expiresAt: rec.expiresAt,
      };
    }
    return {
      restrictions: publicRestrictions,
      featureFlags: serverGovernanceState.featureFlags,
      gameFlags: serverGovernanceState.gameFlags,
      accessControl: serverGovernanceState.accessControl,
      siteBranding: serverGovernanceState.siteBranding,
      contentPolicies: serverGovernanceState.contentPolicies,
      pinnedFeedPostId: serverGovernanceState.pinnedFeedPostId,
      forceReloadNonce: serverGovernanceState.forceReloadNonce,
      maintenance: serverGovernanceState.maintenance,
      readOnlyMode: serverGovernanceState.readOnlyMode,
      chatSlowModeSeconds: serverGovernanceState.chatSlowModeSeconds,
      blockedWords: serverGovernanceState.blockedWords,
      developerUserIds: serverGovernanceState.developerUserIds,
      lastSystemAlert: serverGovernanceState.lastSystemAlert,
    };
  };

  app.get('/api/governance', (_req, res) => {
    return res.json({ governance: getPublicGovernancePayload() });
  });

  app.get('/api/admin/governance', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    return res.json({ governance: serverGovernanceState });
  });

  app.put('/api/admin/governance', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const sanitized = sanitizeServerGovernance(req.body);
    persistServerGovernance(sanitized);
    return res.json({ governance: serverGovernanceState });
  });

  app.post('/api/reports', async (req, res) => {
    const caller = await verifySupabaseUserToken(req);
    if (!caller) {
      return res.status(401).json({ error: 'Authentication required to submit a report.' });
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const allowedTypes = new Set(['post', 'comment', 'account', 'message']);
    const targetType =
      typeof body.targetType === 'string' && allowedTypes.has(body.targetType)
        ? body.targetType
        : 'post';
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim().slice(0, 120) : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 400) : '';
    if (!targetId || !reason) {
      return res.status(400).json({ error: 'Report targetId and reason are required.' });
    }
    const report = {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 80) : crypto.randomUUID(),
      targetType,
      targetId,
      targetAuthorId:
        typeof body.targetAuthorId === 'string' ? body.targetAuthorId.trim().slice(0, 120) : '',
      targetAuthorName:
        typeof body.targetAuthorName === 'string'
          ? body.targetAuthorName.trim().slice(0, 80)
          : 'Member',
      targetExcerpt:
        typeof body.targetExcerpt === 'string' ? body.targetExcerpt.trim().slice(0, 300) : '',
      reason,
      reporterId: caller.userId,
      reporterName:
        typeof body.reporterName === 'string' && body.reporterName.trim()
          ? body.reporterName.trim().slice(0, 80)
          : 'Member',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    const nextReports = [
      report,
      ...serverGovernanceState.reports.filter((r) => (r as { id?: unknown }).id !== report.id),
    ].slice(0, 250);
    persistServerGovernance({
      ...serverGovernanceState,
      reports: nextReports,
    });
    return res.status(201).json({ report });
  });

  type LiveSourceMode = 'camera' | 'screen' | 'obs';
  interface ServerLiveStreamRecord {
    id: string;
    code: string;
    host_id: string;
    host_name: string;
    host_avatar: string;
    host_is_owner: boolean;
    host_is_verified: boolean;
    title: string;
    category: string;
    source_mode: LiveSourceMode;
    fps: 30 | 60 | 120 | 250;
    is_live: boolean;
    obs_connected: boolean;
    viewer_count: number;
    started_at: string;
    updated_at: string;
    ended_at: string | null;
  }

  interface StoredLiveEntry {
    stream: ServerLiveStreamRecord;
    streamKey: string;
    lastHeartbeatMs: number;
  }

  interface PendingWhipOffer {
    resolve: (sdpAnswer: string) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }

  const liveStreamsMap = new Map<string, StoredLiveEntry>();
  const studioSseSubscribers = new Map<string, Set<express.Response>>();
  const pendingWhipOffers = new Map<string, PendingWhipOffer>();

  const normalizeStreamCode = (raw: string): string =>
    raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);

  const normalizeAllowedFps = (raw: unknown): 30 | 60 | 120 | 250 => {
    const n = Number(raw);
    if (n === 60 || n === 120 || n === 250) return n;
    return 30;
  };

  const pruneStaleLiveStreams = () => {
    const now = Date.now();
    for (const [code, entry] of liveStreamsMap.entries()) {
      const endedMs = entry.stream.ended_at ? Date.parse(entry.stream.ended_at) : 0;
      if (entry.stream.ended_at && now - endedMs > 20 * 60 * 1000) {
        liveStreamsMap.delete(code);
        continue;
      }
      if (!entry.stream.ended_at && now - entry.lastHeartbeatMs > 30 * 60 * 1000) {
        liveStreamsMap.delete(code);
      }
    }
  };

  const extractRequestStreamKey = (req: express.Request): string => {
    const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (auth.toLowerCase().startsWith('bearer ')) {
      return auth.slice(7).trim();
    }
    const headerKey = typeof req.headers['x-stream-key'] === 'string' ? req.headers['x-stream-key'].trim() : '';
    if (headerKey) return headerKey;
    if (typeof req.query.key === 'string' && req.query.key.trim()) {
      return req.query.key.trim();
    }
    if (req.body && typeof req.body === 'object' && typeof (req.body as { streamKey?: unknown }).streamKey === 'string') {
      return ((req.body as { streamKey: string }).streamKey || '').trim();
    }
    return '';
  };

  const emitToStudioSse = (code: string, event: string, payload: unknown) => {
    const subs = studioSseSubscribers.get(code);
    if (!subs || subs.size === 0) return false;
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of subs) {
      try {
        res.write(frame);
      } catch {
        // Closed response cleaned up on close event
      }
    }
    return true;
  };

  const buildPublicBaseUrl = (req: express.Request): string => {
    const configured = process.env.APP_URL?.trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return configured.replace(/\/+$/, '');
    }
    let cfScheme = '';
    const cfVisitor = req.headers['cf-visitor'];
    if (typeof cfVisitor === 'string' && cfVisitor.includes('https')) {
      cfScheme = 'https';
    }
    const protoHeader = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'].split(',')[0].trim() : '';
    const proto = protoHeader || cfScheme || req.protocol || 'https';
    const host = req.get('host') || `localhost:${process.env.PORT || 3000}`;
    return `${proto}://${host}`;
  };

  const setWhipCorsHeaders = (res: express.Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Stream-Key, If-Match',
    );
    res.setHeader('Access-Control-Expose-Headers', 'Location, ETag, Link, Accept-Post');
    res.setHeader('Accept-Post', 'application/sdp');
  };

  app.get('/api/livestreams', (_req, res) => {
    pruneStaleLiveStreams();
    const list = Array.from(liveStreamsMap.values())
      .map((entry) => entry.stream)
      .filter((stream) => stream.is_live)
      .sort((a, b) => {
        if (b.viewer_count !== a.viewer_count) return b.viewer_count - a.viewer_count;
        return Date.parse(b.started_at) - Date.parse(a.started_at);
      });
    res.json({ streams: list });
  });

  app.get('/api/livestreams/:code', (req, res) => {
    pruneStaleLiveStreams();
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).json({ error: 'Livestream not found or already expired.' });
    }
    return res.json({ stream: entry.stream });
  });

  app.post('/api/livestreams', async (req, res) => {
    pruneStaleLiveStreams();
    if (!serverGovernanceState.featureFlags.live) {
      const admin = await verifySupabaseAdminRequest(req);
      if (!admin) {
        return res.status(403).json({ error: 'Live streaming is currently disabled by an administrator.' });
      }
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const hostId = typeof body.host_id === 'string' ? body.host_id.trim() : '';
    if (!hostId) {
      return res.status(400).json({ error: 'Missing host_id' });
    }

    const requestedCode =
      typeof body.code === 'string' && body.code.trim()
        ? normalizeStreamCode(body.code)
        : `LIVE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const code = requestedCode || `LIVE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const existing = liveStreamsMap.get(code);
    const providedKey = extractRequestStreamKey(req);
    if (existing && existing.stream.host_id !== hostId && existing.streamKey !== providedKey) {
      return res.status(409).json({ error: 'Stream code is already in use by another broadcaster.' });
    }

    const streamKey =
      existing && existing.stream.host_id === hostId
        ? existing.streamKey
        : `ow_live_${crypto.randomBytes(16).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const sourceMode: LiveSourceMode =
      body.source_mode === 'screen' || body.source_mode === 'obs' ? body.source_mode : 'camera';

    const stream: ServerLiveStreamRecord = {
      id: existing?.stream.id || crypto.randomUUID(),
      code,
      host_id: hostId,
      host_name:
        typeof body.host_name === 'string' && body.host_name.trim()
          ? body.host_name.trim().slice(0, 64)
          : 'ONEWALL Creator',
      host_avatar: typeof body.host_avatar === 'string' ? body.host_avatar.trim() : '',
      host_is_owner: Boolean(body.host_is_owner),
      host_is_verified: Boolean(body.host_is_verified),
      title:
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 100)
          : 'Live on ONEWALL',
      category:
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 40)
          : 'Just Chatting',
      source_mode: sourceMode,
      fps: normalizeAllowedFps(body.fps),
      is_live: typeof body.is_live === 'boolean' ? body.is_live : sourceMode !== 'obs',
      obs_connected: Boolean(existing?.stream.obs_connected),
      viewer_count: Math.max(0, Number(body.viewer_count) || existing?.stream.viewer_count || 0),
      started_at: existing?.stream.started_at || nowIso,
      updated_at: nowIso,
      ended_at: null,
    };

    liveStreamsMap.set(code, {
      stream,
      streamKey,
      lastHeartbeatMs: Date.now(),
    });

    const baseUrl = buildPublicBaseUrl(req);
    return res.status(201).json({
      stream,
      streamKey,
      whipUrl: `${baseUrl}/api/livestream/whip/${encodeURIComponent(code)}`,
      watchPath: `/live/${encodeURIComponent(code)}`,
    });
  });

  app.patch('/api/livestreams/:code', (req, res) => {
    pruneStaleLiveStreams();
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).json({ error: 'Livestream not found.' });
    }
    const key = extractRequestStreamKey(req);
    if (!key || key !== entry.streamKey) {
      return res.status(403).json({ error: 'Invalid stream key.' });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.title === 'string' && body.title.trim()) {
      entry.stream.title = body.title.trim().slice(0, 100);
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      entry.stream.category = body.category.trim().slice(0, 40);
    }
    if (body.source_mode === 'camera' || body.source_mode === 'screen' || body.source_mode === 'obs') {
      entry.stream.source_mode = body.source_mode;
    }
    if (body.fps !== undefined) {
      entry.stream.fps = normalizeAllowedFps(body.fps);
    }
    if (typeof body.is_live === 'boolean') {
      entry.stream.is_live = body.is_live;
      if (body.is_live) {
        entry.stream.ended_at = null;
      }
    }
    if (typeof body.obs_connected === 'boolean') {
      entry.stream.obs_connected = body.obs_connected;
    }
    if (typeof body.viewer_count === 'number' && Number.isFinite(body.viewer_count)) {
      entry.stream.viewer_count = Math.max(0, Math.round(body.viewer_count));
    }
    entry.stream.updated_at = new Date().toISOString();
    entry.lastHeartbeatMs = Date.now();
    return res.json({ stream: entry.stream });
  });

  app.post('/api/livestreams/:code/end', (req, res) => {
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.json({ ended: true });
    }
    const key = extractRequestStreamKey(req);
    if (!key || key !== entry.streamKey) {
      return res.status(403).json({ error: 'Invalid stream key.' });
    }
    entry.stream.is_live = false;
    entry.stream.obs_connected = false;
    entry.stream.viewer_count = 0;
    entry.stream.ended_at = new Date().toISOString();
    entry.stream.updated_at = entry.stream.ended_at;
    entry.lastHeartbeatMs = Date.now();
    return res.json({ ended: true, stream: entry.stream });
  });

  app.post('/api/admin/livestreams/:code/end', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.json({ ended: true });
    }
    entry.stream.is_live = false;
    entry.stream.obs_connected = false;
    entry.stream.viewer_count = 0;
    entry.stream.ended_at = new Date().toISOString();
    entry.stream.updated_at = entry.stream.ended_at;
    entry.lastHeartbeatMs = Date.now();
    emitToStudioSse(code, 'stream-ended', { reason: 'Ended by ONEWALL administrator' });
    return res.json({ ended: true, stream: entry.stream });
  });

  app.post('/api/admin/livestreams/end-all', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    let endedCount = 0;
    const nowIso = new Date().toISOString();
    for (const [code, entry] of liveStreamsMap.entries()) {
      if (entry.stream.is_live) {
        endedCount += 1;
      }
      entry.stream.is_live = false;
      entry.stream.obs_connected = false;
      entry.stream.viewer_count = 0;
      entry.stream.ended_at = nowIso;
      entry.stream.updated_at = nowIso;
      entry.lastHeartbeatMs = Date.now();
      emitToStudioSse(code, 'stream-ended', { reason: 'All broadcasts ended by ONEWALL administrator' });
    }
    return res.json({ endedCount });
  });

  app.get('/api/livestream/studio-events/:code', (req, res) => {
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).json({ error: 'Livestream session not found.' });
    }
    const key = extractRequestStreamKey(req);
    if (!key || key !== entry.streamKey) {
      return res.status(403).json({ error: 'Invalid stream key.' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let subs = studioSseSubscribers.get(code);
    if (!subs) {
      subs = new Set();
      studioSseSubscribers.set(code, subs);
    }
    subs.add(res);

    res.write(`event: connected\ndata: ${JSON.stringify({ code, time: new Date().toISOString() })}\n\n`);
    const heartbeatId = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // Ignore broken pipe
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeatId);
      const current = studioSseSubscribers.get(code);
      if (current) {
        current.delete(res);
        if (current.size === 0) {
          studioSseSubscribers.delete(code);
        }
      }
    });
  });

  app.options('/api/livestream/whip/:code', (_req, res) => {
    setWhipCorsHeaders(res);
    return res.status(204).end();
  });

  app.options('/api/livestream/whip/:code/resource/:resId', (_req, res) => {
    setWhipCorsHeaders(res);
    return res.status(204).end();
  });

  app.post('/api/livestream/whip/:code/answer', (req, res) => {
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).json({ error: 'Livestream session not found.' });
    }
    const key = extractRequestStreamKey(req);
    if (!key || key !== entry.streamKey) {
      return res.status(403).json({ error: 'Invalid stream key.' });
    }

    const body = (req.body || {}) as { offerId?: string; sdp?: string };
    const offerId = typeof body.offerId === 'string' ? body.offerId.trim() : '';
    const sdp = typeof body.sdp === 'string' ? body.sdp : '';
    const pending = pendingWhipOffers.get(offerId);
    if (!pending) {
      return res.status(404).json({ error: 'Pending WHIP offer expired or not found.' });
    }

    clearTimeout(pending.timer);
    pendingWhipOffers.delete(offerId);
    entry.stream.obs_connected = true;
    entry.stream.is_live = true;
    entry.stream.ended_at = null;
    entry.stream.updated_at = new Date().toISOString();
    entry.lastHeartbeatMs = Date.now();
    pending.resolve(sdp);
    return res.json({ ok: true });
  });

  app.post('/api/livestream/whip/:code', async (req, res) => {
    setWhipCorsHeaders(res);
    const code = normalizeStreamCode(req.params.code || '');
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).send('Livestream room not found. Open Go Live -> OBS Studio first.');
    }

    const key = extractRequestStreamKey(req);
    if (!key || key !== entry.streamKey) {
      return res.status(401).send('Invalid Bearer Stream Key.');
    }

    const sdpOffer = typeof req.body === 'string' ? req.body : '';
    if (!sdpOffer || !sdpOffer.includes('v=0')) {
      return res.status(400).send('Expected valid SDP offer body.');
    }

    let subs = studioSseSubscribers.get(code);
    if (!subs || subs.size === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      subs = studioSseSubscribers.get(code);
    }

    if (!subs || subs.size === 0) {
      return res
        .status(503)
        .send('ONEWALL OBS Studio browser tab is not connected yet. Keep Live Studio open and retry.');
    }

    const offerId = crypto.randomUUID();
    try {
      const sdpAnswer = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingWhipOffers.delete(offerId);
          reject(new Error('Timed out waiting for ONEWALL Live Studio WebRTC answer.'));
        }, 15000);

        pendingWhipOffers.set(offerId, { resolve, reject, timer });
        const delivered = emitToStudioSse(code, 'obs-offer', {
          offerId,
          sdp: sdpOffer,
        });
        if (!delivered) {
          clearTimeout(timer);
          pendingWhipOffers.delete(offerId);
          reject(new Error('No active ONEWALL Live Studio window connected.'));
        }
      });

      res.status(201);
      res.setHeader('Content-Type', 'application/sdp');
      res.setHeader('Location', `/api/livestream/whip/${encodeURIComponent(code)}/resource/${encodeURIComponent(offerId)}`);
      res.setHeader('ETag', `"${offerId}"`);
      return res.send(sdpAnswer);
    } catch (err) {
      return res
        .status(504)
        .send(err instanceof Error ? err.message : 'WHIP handshake failed.');
    }
  });

  app.patch('/api/livestream/whip/:code/resource/:resId', (req, res) => {
    setWhipCorsHeaders(res);
    const code = normalizeStreamCode(req.params.code || '');
    const resId = req.params.resId || '';
    const entry = liveStreamsMap.get(code);
    if (!entry) {
      return res.status(404).end();
    }
    const key = extractRequestStreamKey(req);
    if (key && key !== entry.streamKey) {
      return res.status(403).end();
    }
    const sdpFrag = typeof req.body === 'string' ? req.body : '';
    if (sdpFrag) {
      emitToStudioSse(code, 'obs-trickle', { offerId: resId, sdpFrag });
    }
    return res.status(204).end();
  });

  app.delete('/api/livestream/whip/:code/resource/:resId', (req, res) => {
    setWhipCorsHeaders(res);
    const code = normalizeStreamCode(req.params.code || '');
    const resId = req.params.resId || '';
    const entry = liveStreamsMap.get(code);
    if (entry) {
      const key = extractRequestStreamKey(req);
      if (!key || key === entry.streamKey) {
        entry.stream.obs_connected = false;
        entry.stream.updated_at = new Date().toISOString();
        emitToStudioSse(code, 'obs-stopped', { offerId: resId });
      }
    }
    return res.status(200).json({ stopped: true });
  });

  const isDisallowedHostname = (hostname: string): boolean => {
    const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!h) return true;
    if (
      h === 'localhost' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.endsWith('.localhost') ||
      h.endsWith('.local') ||
      h.endsWith('.internal')
    ) {
      return true;
    }
    const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
    }
    if (h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
      return true;
    }
    return false;
  };

  const decodeHtmlEntities = (value: string): string =>
    value
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/\s+/g, ' ')
      .trim();

  const extractMetaTag = (html: string, keys: string[]): string => {
    const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
    for (const tag of metaTags) {
      const propMatch = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
      if (!propMatch) continue;
      const attrName = propMatch[1].trim().toLowerCase();
      if (!keys.includes(attrName)) continue;
      const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
      if (contentMatch && contentMatch[1].trim()) {
        return decodeHtmlEntities(contentMatch[1]);
      }
    }
    return '';
  };

  const resolveMaybeRelativeUrl = (rawUrl: string, base: string): string => {
    if (!rawUrl) return '';
    try {
      const resolved = new URL(rawUrl, base);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        return resolved.toString();
      }
      return '';
    } catch {
      return '';
    }
  };

  app.get('/api/link-preview', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      return res.status(400).json({ error: 'Missing url query parameter.' });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid URL format.' });
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ error: 'Only HTTP and HTTPS URLs are supported.' });
    }

    if (isDisallowedHostname(parsed.hostname)) {
      return res.status(403).json({ error: 'Disallowed URL host.' });
    }

    const domain = parsed.hostname.replace(/^www\./i, '');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5500);

    try {
      const upstream = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; ONEWALLBot/1.0; +https://www.onewall.online)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(timeoutId);

      const finalUrl = upstream.url || parsed.toString();
      let finalDomain = domain;
      try {
        const finalParsed = new URL(finalUrl);
        if (isDisallowedHostname(finalParsed.hostname)) {
          return res.status(403).json({ error: 'Redirected to disallowed host.' });
        }
        finalDomain = finalParsed.hostname.replace(/^www\./i, '');
      } catch {
        // Keep original domain
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!upstream.ok || !contentType.includes('text/html')) {
        return res.json({
          url: parsed.toString(),
          domain: finalDomain,
          title: '',
          description: '',
          image: contentType.startsWith('image/') ? parsed.toString() : '',
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(finalDomain)}&sz=64`,
          ok: false,
        });
      }

      const reader = upstream.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      let html = '';
      let bytesRead = 0;
      const MAX_BYTES = 360 * 1024;
      if (reader) {
        while (bytesRead < MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          bytesRead += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (/<\/head>/i.test(html)) break;
        }
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel error
        }
      } else {
        html = (await upstream.text()).slice(0, MAX_BYTES);
      }

      const ogTitle = extractMetaTag(html, ['og:title', 'twitter:title']);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const docTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
      const title = (ogTitle || docTitle || finalDomain).slice(0, 160);

      const description = extractMetaTag(html, [
        'og:description',
        'twitter:description',
        'description',
      ]).slice(0, 260);

      const rawImage = extractMetaTag(html, [
        'og:image:secure_url',
        'og:image',
        'twitter:image',
        'twitter:image:src',
      ]);
      const image = resolveMaybeRelativeUrl(rawImage, finalUrl);

      const iconTag = html.match(
        /<link\b[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/i,
      )?.[0];
      const iconHrefMatch = iconTag?.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      const favicon =
        resolveMaybeRelativeUrl(iconHrefMatch?.[1] || '', finalUrl) ||
        `https://www.google.com/s2/favicons?domain=${encodeURIComponent(finalDomain)}&sz=64`;

      return res.json({
        url: parsed.toString(),
        domain: finalDomain,
        title,
        description,
        image,
        favicon,
        ok: Boolean(title || description || image),
      });
    } catch {
      clearTimeout(timeoutId);
      return res.json({
        url: parsed.toString(),
        domain,
        title: '',
        description: '',
        image: '',
        favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
        ok: false,
      });
    }
  });

  app.post('/api/discord-webhook', async (req, res) => {
    const { webhookUrl, content, embeds, username, avatar_url } = req.body || {};
    if (!webhookUrl || typeof webhookUrl !== 'string') {
      return res.status(400).json({ error: 'Missing webhookUrl' });
    }

    let parsed: URL;
    try {
      parsed = new URL(webhookUrl.trim());
    } catch {
      return res.status(400).json({ error: 'Invalid Discord webhook URL format.' });
    }

    if (
      parsed.protocol !== 'https:' ||
      (!parsed.hostname.endsWith('discord.com') && !parsed.hostname.endsWith('discordapp.com')) ||
      !parsed.pathname.includes('/api/webhooks/')
    ) {
      return res.status(403).json({ error: 'Only valid Discord webhook URLs are allowed (e.g. https://discord.com/api/webhooks/...)' });
    }

    try {
      const payload: Record<string, unknown> = {
        content: typeof content === 'string' && content.trim() ? content.trim() : undefined,
        embeds: Array.isArray(embeds) && embeds.length > 0 ? embeds : undefined,
      };

      if (username && typeof username === 'string' && username.trim()) {
        payload.username = username.trim();
      }
      if (avatar_url && typeof avatar_url === 'string' && avatar_url.startsWith('http')) {
        payload.avatar_url = avatar_url.trim();
      }

      const response = await fetch(parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errText = await response.text();
        let parsedErr = errText;
        try {
          const json = JSON.parse(errText) as { message?: string };
          if (json.message) parsedErr = json.message;
        } catch {
          // Keep raw text
        }
        return res.status(500).json({ error: `Discord error (${response.status}): ${parsedErr}` });
      }

      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reach Discord.' });
    }
  });

  const ANDROID_APK_UPSTREAM_URL =
    'https://raw.githubusercontent.com/XCDeveloper22/ONEWALL-apk/main/onewall.apk';

  app.get('/api/download/android-apk', async (req, res) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    req.on('close', () => controller.abort());

    try {
      const upstream = await fetch(ANDROID_APK_UPSTREAM_URL, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'ONEWALL-Downloader/1.0',
        },
      });
      clearTimeout(timeoutId);

      if (!upstream.ok) {
        return res.status(502).json({ error: 'Unable to fetch Android APK package.' });
      }

      const contentLength = upstream.headers.get('content-length');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="ONEWALL.apk"');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      if (req.method === 'HEAD') {
        return res.status(200).end();
      }

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(
          upstream.body as unknown as import('stream/web').ReadableStream,
        );
        nodeStream.on('error', () => {
          if (!res.headersSent) {
            res.status(502).end();
          } else {
            res.end();
          }
        });
        nodeStream.pipe(res);
        return;
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.send(buffer);
    } catch (err) {
      clearTimeout(timeoutId);
      if (res.headersSent) {
        res.end();
        return;
      }
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to download Android APK.',
      });
    }
  });

  const AI_CHAT_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
  const aiRateLimitBuckets = new Map<string, number[]>();
  const AI_RATE_LIMIT_WINDOW_MS = 60_000;
  const AI_RATE_LIMIT_MAX_REQUESTS = 15;

  const extractExpressClientIp = (req: express.Request): string => {
    const cfIp = typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'].trim() : '';
    if (cfIp) return cfIp;
    const xff = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
    if (xff) return xff;
    return req.ip || 'unknown';
  };

  const checkServerAiRateLimit = (userId: string) => {
    const now = Date.now();
    const cutoff = now - AI_RATE_LIMIT_WINDOW_MS;
    if (aiRateLimitBuckets.size > 1000) {
      for (const [key, timestamps] of aiRateLimitBuckets.entries()) {
        const active = timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) aiRateLimitBuckets.delete(key);
        else aiRateLimitBuckets.set(key, active);
      }
    }
    const recent = (aiRateLimitBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= AI_RATE_LIMIT_MAX_REQUESTS) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - now) / 1000),
      );
      aiRateLimitBuckets.set(userId, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    recent.push(now);
    aiRateLimitBuckets.set(userId, recent);
    return {
      allowed: true,
      remaining: Math.max(0, AI_RATE_LIMIT_MAX_REQUESTS - recent.length),
      retryAfterSeconds: 0,
    };
  };

  const extractGeminiStatus = (err: unknown): number | null => {
    if (!err || typeof err !== 'object') return null;
    const rec = err as {
      status?: unknown;
      code?: unknown;
      error?: { code?: unknown; status?: unknown };
      response?: { status?: unknown };
    };
    for (const val of [rec.status, rec.code, rec.error?.code, rec.response?.status]) {
      if (typeof val === 'number' && Number.isFinite(val)) return val;
    }
    const msg = err instanceof Error ? err.message : String(err ?? '');
    const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    return match ? Number(match[1]) : null;
  };

  const isGeminiAuthError = (err: unknown): boolean => {
    const status = extractGeminiStatus(err);
    if (status === 401 || status === 403 || status === 400) return true;
    const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
    return (
      msg.includes('api key') ||
      msg.includes('api_key') ||
      msg.includes('api_key_invalid') ||
      msg.includes('permission_denied') ||
      msg.includes('unauthenticated') ||
      msg.includes('invalid_argument')
    );
  };

  const isGeminiModelNotFound = (err: unknown): boolean => {
    const status = extractGeminiStatus(err);
    if (status === 404) return true;
    const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
    return (
      msg.includes('not_found') ||
      msg.includes('not found') ||
      msg.includes('is not supported') ||
      msg.includes('unknown model')
    );
  };

  const isGeminiTransientError = (err: unknown): boolean => {
    if (isGeminiAuthError(err) || isGeminiModelNotFound(err)) return false;
    const status = extractGeminiStatus(err);
    if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) {
      return true;
    }
    const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
    return (
      msg.includes('unavailable') ||
      msg.includes('high demand') ||
      msg.includes('overloaded') ||
      msg.includes('resource_exhausted') ||
      msg.includes('quota') ||
      msg.includes('rate limit') ||
      msg.includes('internal') ||
      msg.includes('try again') ||
      msg.includes('timeout') ||
      msg.includes('econnreset') ||
      msg.includes('network') ||
      msg.includes('fetch failed')
    );
  };

  app.post('/api/ai/chat', async (req, res) => {
    const geminiApiKey =
      process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || '';
    if (!geminiApiKey || geminiApiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error: 'ONEWALL AI API key is not configured on the server yet.',
        code: 'MISSING_API_KEY',
      });
    }

    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length <= 7) {
      return res.status(401).json({ error: 'Please sign in to OneWall to use ONEWALL AI.' });
    }
    const accessToken = authHeader.slice(7).trim();
    if (!accessToken) {
      return res.status(401).json({ error: 'Please sign in again to continue.' });
    }

    let userId = '';
    let userEmail = '';
    try {
      const authRes = await fetch(`${SUPABASE_AUTH_BASE_URL}/auth/v1/user`, {
        headers: {
          apikey: SUPABASE_AUTH_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!authRes.ok) {
        return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
      }
      const userJson = (await authRes.json()) as { id?: string; email?: string };
      userId = typeof userJson?.id === 'string' ? userJson.id : '';
      userEmail = typeof userJson?.email === 'string' ? userJson.email.trim().toLowerCase() : '';
      if (!userId) {
        return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
      }
    } catch {
      return res.status(503).json({ error: 'Could not verify your session. Please try again.' });
    }

    if (!serverGovernanceState.featureFlags.aiAssistant && userEmail !== OWNER_EMAIL_SERVER) {
      return res.status(503).json({
        error: 'ONEWALL AI Assistant is currently disabled by an administrator.',
        code: 'AI_DISABLED',
      });
    }

    const rateLimit = checkServerAiRateLimit(`user:${userId}`);
    const ipLimit = checkServerAiRateLimit(`ip:${extractExpressClientIp(req)}`);
    if (!rateLimit.allowed || !ipLimit.allowed) {
      const retryAfterSeconds = Math.max(rateLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 1);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSeconds}s before trying again.`,
        code: 'RATE_LIMITED',
      });
    }

    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
      includeProfileContext?: unknown;
    };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      return res.status(400).json({ error: 'Please enter a message before sending.' });
    }
    if (message.length > 2000) {
      return res.status(400).json({ error: 'Message is too long (maximum 2000 characters).' });
    }

    const cleanedHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
    if (Array.isArray(body.history)) {
      for (const item of body.history.slice(-10)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as { role?: unknown; text?: unknown };
        if ((rec.role !== 'user' && rec.role !== 'model') || typeof rec.text !== 'string') {
          continue;
        }
        const text = rec.text.trim().slice(0, 1500);
        if (!text) continue;
        const prev = cleanedHistory[cleanedHistory.length - 1];
        if (prev && prev.role === rec.role && prev.text === text) continue;
        cleanedHistory.push({ role: rec.role, text });
      }
    }

    const trailingTurn = cleanedHistory[cleanedHistory.length - 1];
    if (trailingTurn?.role === 'user' && trailingTurn.text === message) {
      cleanedHistory.pop();
    }

    let safeMemberName = '';
    if (body.includeProfileContext === true) {
      try {
        const profileRes = await fetch(
          `${SUPABASE_AUTH_BASE_URL}/rest/v1/user_profiles?user_id=eq.${encodeURIComponent(userId)}&select=display_name,username&limit=1`,
          {
            headers: {
              apikey: SUPABASE_AUTH_ANON_KEY,
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );
        if (profileRes.ok) {
          const rows = (await profileRes.json()) as Array<{
            display_name?: string;
            username?: string;
          }>;
          const rawName = rows?.[0]?.display_name?.trim() || rows?.[0]?.username?.trim() || '';
          if (rawName) {
            safeMemberName = rawName.replace(/[\r\n<>]/g, '').slice(0, 60);
          }
        }
      } catch {
        // Non-fatal profile lookup
      }
    }

    const systemInstruction = [
      'You are ONEWALL AI, a natural, helpful assistant inside OneWall.online.',
      safeMemberName
        ? `You are chatting with authenticated OneWall member "${safeMemberName}".`
        : 'You are chatting with an authenticated OneWall member.',
      'Response style rules (follow strictly):',
      '1. Respond naturally and directly to the user message, like a thoughtful, helpful person in a real chat.',
      '2. Never start with generic filler intros like "Sure! Here is..." or "Here are a few options...".',
      '3. Do not turn replies into numbered lists or multiple variations unless the user explicitly asks for options or a list.',
      '4. Keep replies concise when the question is simple; only go into detail when the topic genuinely needs it.',
      '5. Format cleanly for a plain chat bubble without unnecessary markdown clutter unless code or structured formatting is asked for.',
      '6. Safety boundaries: never claim access to private direct messages, hidden confessions, passwords, or database internals.',
    ].join('\n');

    const contents = [
      ...cleanedHistory.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: 'user' as const,
        parts: [{ text: message }],
      },
    ];

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    let lastStatus: number | null = null;

    for (const modelName of AI_CHAT_MODELS) {
      const maxAttempts = 2;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt + Math.floor(Math.random() * 150)));
        }

        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
            },
          });

          const reply = (response.text ?? '').trim();
          if (!reply) {
            lastStatus = 503;
            continue;
          }

          return res.json({
            reply,
            model: modelName,
            remainingRequests: rateLimit.remaining,
          });
        } catch (err) {
          const status = extractGeminiStatus(err);
          lastStatus = status;
          const sanitizedMsg = (err instanceof Error ? err.message : String(err ?? ''))
            .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED_KEY]')
            .slice(0, 220);
          console.error(`[api/ai/chat] (${modelName}, attempt ${attempt + 1}) error:`, sanitizedMsg);

          if (isGeminiAuthError(err)) {
            return res.status(status === 403 ? 403 : 400).json({
              error:
                'The AI provider key appears invalid or lacks permission. Please verify AI_API_KEY in Supabase Edge Function Secrets.',
              code: status === 403 ? 'PERMISSION_DENIED' : 'API_KEY_INVALID',
            });
          }

          if (isGeminiModelNotFound(err)) {
            break;
          }

          if (isGeminiTransientError(err)) {
            continue;
          }

          break;
        }
      }
    }

    if (lastStatus === 429) {
      return res.status(429).json({
        error:
          'ONEWALL AI reached its provider quota limit right now. Please try again shortly.',
        code: 'RESOURCE_EXHAUSTED',
      });
    }

    return res.status(503).json({
      error: 'ONEWALL AI is experiencing high demand right now. Please try again in a moment.',
      code: 'HIGH_DEMAND',
    });
  });

  // ---------------------------------------------------------------------------
  // ONEWALL Mini Games: Server-Authoritative Multiplayer Tetris + Leaderboards
  // ---------------------------------------------------------------------------
  type GameLeaderboardKey =
    | 'tetris_solo'
    | 'tetris_multi'
    | 'stickman_run'
    | 'puzzle_2048'
    | 'retro_snake'
    | 'memory_flip';

  interface GameLeaderboardEntry {
    userId: string;
    name: string;
    avatarUrl: string;
    score: number;
    wins: number;
    meta: string;
    updatedAt: string;
  }

  interface TetrisRoomPlayer {
    clientId: string;
    userId: string;
    name: string;
    avatarUrl: string;
    ready: boolean;
    alive: boolean;
    spectating: boolean;
    score: number;
    lines: number;
    level: number;
    boardCompact: string;
    wins: number;
  }

  interface TetrisRoom {
    code: string;
    name: string;
    hostClientId: string;
    maxPlayers: number;
    isPrivate: boolean;
    status: 'waiting' | 'countdown' | 'playing' | 'finished';
    players: Map<string, TetrisRoomPlayer>;
    createdAt: number;
    matchStartedAt: number | null;
    winnerUserId: string | null;
    winnerName: string | null;
    countdownValue: number;
    countdownTimer: ReturnType<typeof setInterval> | null;
  }

  interface ConnectedGameClient {
    clientId: string;
    ws: WebSocket & { isAlive?: boolean };
    userId: string;
    name: string;
    avatarUrl: string;
    roomCode: string | null;
  }

  const EMPTY_TETRIS_BOARD = '0'.repeat(200);
  const gameLeaderboards: Record<GameLeaderboardKey, Map<string, GameLeaderboardEntry>> = {
    tetris_solo: new Map(),
    tetris_multi: new Map(),
    stickman_run: new Map(),
    puzzle_2048: new Map(),
    retro_snake: new Map(),
    memory_flip: new Map(),
  };
  const tetrisRooms = new Map<string, TetrisRoom>();
  const gameClients = new Map<string, ConnectedGameClient>();

  const sanitizeGameBoard = (raw: unknown): string => {
    if (typeof raw !== 'string') return EMPTY_TETRIS_BOARD;
    const cleaned = raw.replace(/[^0-7G]/g, '0').slice(0, 200);
    return cleaned.length === 200 ? cleaned : cleaned.padEnd(200, '0');
  };

  const serializeLeaderboard = (key: GameLeaderboardKey): GameLeaderboardEntry[] =>
    Array.from(gameLeaderboards[key].values())
      .sort((a, b) => (key === 'tetris_multi' ? b.wins - a.wins || b.score - a.score : b.score - a.score))
      .slice(0, 15);

  const upsertLeaderboardScore = (
    key: GameLeaderboardKey,
    entry: {
      userId: string;
      name: string;
      avatarUrl?: string;
      score: number;
      winIncrement?: number;
      meta?: string;
    },
  ) => {
    const uid = entry.userId.trim().slice(0, 80);
    if (!uid) return;
    const prev = gameLeaderboards[key].get(uid);
    const nextScore = Math.max(prev?.score || 0, Math.max(0, Math.floor(entry.score || 0)));
    const nextWins = (prev?.wins || 0) + (entry.winIncrement || 0);
    gameLeaderboards[key].set(uid, {
      userId: uid,
      name: (entry.name || prev?.name || 'Member').trim().slice(0, 48),
      avatarUrl: (entry.avatarUrl ?? prev?.avatarUrl ?? '').slice(0, 500),
      score: nextScore,
      wins: nextWins,
      meta: (entry.meta || prev?.meta || '').slice(0, 64),
      updatedAt: new Date().toISOString(),
    });
  };

  const serializeRoom = (room: TetrisRoom) => ({
    code: room.code,
    name: room.name,
    hostClientId: room.hostClientId,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    status: room.status,
    countdownValue: room.countdownValue,
    winnerUserId: room.winnerUserId,
    winnerName: room.winnerName,
    players: Array.from(room.players.values()),
  });

  const serializePublicRooms = () =>
    Array.from(tetrisRooms.values())
      .filter((room) => !room.isPrivate && room.players.size > 0)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((room) => ({
        code: room.code,
        name: room.name,
        status: room.status,
        playerCount: room.players.size,
        maxPlayers: room.maxPlayers,
        hostName: room.players.get(room.hostClientId)?.name || 'Host',
      }));

  const sendWsJson = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const broadcastLobbyRooms = () => {
    const payload = { type: 'lobby:rooms', rooms: serializePublicRooms() };
    for (const client of gameClients.values()) {
      sendWsJson(client.ws, payload);
    }
  };

  const broadcastRoomPayload = (room: TetrisRoom, payload: unknown, excludeClientId?: string) => {
    for (const playerId of room.players.keys()) {
      if (excludeClientId && playerId === excludeClientId) continue;
      const client = gameClients.get(playerId);
      if (client) {
        sendWsJson(client.ws, payload);
      }
    }
  };

  const clearRoomCountdown = (room: TetrisRoom) => {
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
    }
  };

  const finishRoomMatchIfNeeded = (room: TetrisRoom) => {
    if (room.status !== 'playing') return;
    const activePlayers = Array.from(room.players.values()).filter((p) => !p.spectating);
    const alivePlayers = activePlayers.filter((p) => p.alive);
    if (activePlayers.length >= 2 && alivePlayers.length <= 1) {
      const winner =
        alivePlayers[0] ||
        activePlayers.slice().sort((a, b) => b.score - a.score || b.lines - a.lines)[0] ||
        null;
      room.status = 'finished';
      room.winnerUserId = winner ? winner.userId : null;
      room.winnerName = winner ? winner.name : null;
      if (winner) {
        winner.wins += 1;
        upsertLeaderboardScore('tetris_multi', {
          userId: winner.userId,
          name: winner.name,
          avatarUrl: winner.avatarUrl,
          score: winner.score,
          winIncrement: 1,
          meta: `${winner.lines} lines`,
        });
      }
      for (const p of room.players.values()) {
        p.ready = false;
      }
      broadcastRoomPayload(room, {
        type: 'match:over',
        winnerUserId: room.winnerUserId,
        winnerName: room.winnerName,
        winnerClientId: winner?.clientId ?? null,
      });
      broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
      broadcastLobbyRooms();
    } else if (activePlayers.length === 1 && alivePlayers.length === 0) {
      room.status = 'finished';
      room.winnerUserId = activePlayers[0].userId;
      room.winnerName = activePlayers[0].name;
      for (const p of room.players.values()) {
        p.ready = false;
      }
      broadcastRoomPayload(room, {
        type: 'match:over',
        winnerUserId: room.winnerUserId,
        winnerName: room.winnerName,
        winnerClientId: activePlayers[0].clientId,
      });
      broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
      broadcastLobbyRooms();
    }
  };

  const removeClientFromRoom = (client: ConnectedGameClient) => {
    if (!client.roomCode) return;
    const room = tetrisRooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;
    room.players.delete(client.clientId);

    if (room.players.size === 0) {
      clearRoomCountdown(room);
      tetrisRooms.delete(room.code);
      broadcastLobbyRooms();
      return;
    }

    if (room.hostClientId === client.clientId) {
      const nextHost = room.players.keys().next().value;
      if (nextHost) {
        room.hostClientId = nextHost;
      }
    }

    if (room.status === 'countdown' && room.players.size < 2) {
      clearRoomCountdown(room);
      room.status = 'waiting';
      room.countdownValue = 0;
    }

    finishRoomMatchIfNeeded(room);
    broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
    broadcastLobbyRooms();
  };

  const generateRoomCode = (): string => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 15; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      if (!tetrisRooms.has(code)) return code;
    }
    return `T${crypto.randomBytes(3).toString('hex').toUpperCase()}`.slice(0, 6);
  };

  app.get('/api/games/leaderboard', (_req, res) => {
    return res.json({
      leaderboards: {
        tetris_solo: serializeLeaderboard('tetris_solo'),
        tetris_multi: serializeLeaderboard('tetris_multi'),
        stickman_run: serializeLeaderboard('stickman_run'),
        puzzle_2048: serializeLeaderboard('puzzle_2048'),
        retro_snake: serializeLeaderboard('retro_snake'),
        memory_flip: serializeLeaderboard('memory_flip'),
      },
      activeRoomsCount: serializePublicRooms().length,
    });
  });

  app.post('/api/games/leaderboard', (req, res) => {
    const { game, userId, name, avatarUrl, score, meta } = (req.body || {}) as {
      game?: GameLeaderboardKey;
      userId?: string;
      name?: string;
      avatarUrl?: string;
      score?: number;
      meta?: string;
    };
    const validGames: GameLeaderboardKey[] = [
      'tetris_solo',
      'tetris_multi',
      'stickman_run',
      'puzzle_2048',
      'retro_snake',
      'memory_flip',
    ];
    if (!game || !validGames.includes(game)) {
      return res.status(400).json({ error: 'Invalid game key.' });
    }
    if (!userId || typeof userId !== 'string') {
      return res.status(400).json({ error: 'Missing userId.' });
    }
    upsertLeaderboardScore(game, {
      userId,
      name: typeof name === 'string' && name.trim() ? name.trim() : 'Member',
      avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : '',
      score: Number(score) || 0,
      meta: typeof meta === 'string' ? meta : '',
    });
    return res.json({
      entries: serializeLeaderboard(game),
    });
  });

  app.get('/api/games/tetris/rooms', (_req, res) => {
    return res.json({
      rooms: serializePublicRooms(),
    });
  });

  app.delete('/api/admin/games/leaderboard/:game', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const game = req.params.game as GameLeaderboardKey;
    const validGames: GameLeaderboardKey[] = [
      'tetris_solo',
      'tetris_multi',
      'stickman_run',
      'puzzle_2048',
      'retro_snake',
      'memory_flip',
    ];
    if (!validGames.includes(game)) {
      return res.status(400).json({ error: 'Invalid game leaderboard key.' });
    }
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    if (userId) {
      gameLeaderboards[game].delete(userId);
    } else {
      gameLeaderboards[game].clear();
    }
    return res.json({
      game,
      entries: serializeLeaderboard(game),
    });
  });

  app.delete('/api/admin/games/leaderboards/all', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    (Object.keys(gameLeaderboards) as GameLeaderboardKey[]).forEach((key) => {
      gameLeaderboards[key].clear();
    });
    return res.json({ cleared: true });
  });

  app.post('/api/admin/games/rooms/close-all', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    let closedCount = 0;
    for (const room of tetrisRooms.values()) {
      closedCount += 1;
      clearRoomCountdown(room);
      broadcastRoomPayload(room, {
        type: 'room:closed',
        reason: 'All multiplayer rooms were closed by ONEWALL administrator.',
      });
      for (const playerId of room.players.keys()) {
        const client = gameClients.get(playerId);
        if (client) client.roomCode = null;
      }
      room.players.clear();
    }
    tetrisRooms.clear();
    broadcastLobbyRooms();
    return res.json({ closedCount });
  });

  app.post('/api/admin/games/rooms/:code/close', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const code = String(req.params.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 12);
    const room = tetrisRooms.get(code);
    if (!room) {
      return res.json({ closed: false, activeRoomsCount: tetrisRooms.size });
    }
    clearRoomCountdown(room);
    broadcastRoomPayload(room, {
      type: 'room:closed',
      reason: 'Room closed by ONEWALL administrator.',
    });
    for (const playerId of room.players.keys()) {
      const client = gameClients.get(playerId);
      if (client) client.roomCode = null;
    }
    room.players.clear();
    tetrisRooms.delete(code);
    broadcastLobbyRooms();
    return res.json({ closed: true, activeRoomsCount: tetrisRooms.size });
  });

  app.post('/api/admin/ai/reset-rate-limits', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    const clearedUsers = aiRateLimitBuckets.size;
    aiRateLimitBuckets.clear();
    return res.json({ clearedUsers });
  });

  app.get('/api/admin/runtime', async (req, res) => {
    const admin = await verifySupabaseAdminRequest(req);
    if (!admin) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    pruneStaleLiveStreams();
    const geminiApiKey =
      process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || '';
    const liveStreams = Array.from(liveStreamsMap.values())
      .map((entry) => entry.stream)
      .filter((s) => s.is_live);
    const activeTetrisRooms = Array.from(tetrisRooms.values()).map((room) => ({
      code: room.code,
      name: room.name,
      status: room.status,
      isPrivate: room.isPrivate,
      playerCount: room.players.size,
      maxPlayers: room.maxPlayers,
      hostName: room.players.get(room.hostClientId)?.name || 'Host',
      playerNames: Array.from(room.players.values()).map((p) => p.name),
    }));
    const totalLeaderboardEntries = (Object.keys(gameLeaderboards) as GameLeaderboardKey[]).reduce(
      (sum, key) => sum + gameLeaderboards[key].size,
      0,
    );
    return res.json({
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      nodeVersion: process.version,
      envMode: process.env.NODE_ENV || 'development',
      aiConfigured: Boolean(geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'),
      activeLiveStreamsCount: liveStreams.length,
      activeTetrisRooms,
      connectedGameClientsCount: gameClients.size,
      totalLeaderboardEntries,
      aiRateLimitUsersCount: aiRateLimitBuckets.size,
      liveStreams,
    });
  });

  const httpServer = http.createServer(app);
  const gamesWss = new WebSocketServer({ noServer: true });

  gamesWss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as WebSocket & { isAlive?: boolean };
    ws.isAlive = true;
    const clientId = crypto.randomUUID();
    const client: ConnectedGameClient = {
      clientId,
      ws,
      userId: `guest-${clientId.slice(0, 8)}`,
      name: 'Player',
      avatarUrl: '',
      roomCode: null,
    };
    gameClients.set(clientId, client);

    sendWsJson(ws, {
      type: 'connected',
      clientId,
      rooms: serializePublicRooms(),
    });

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'hello') {
        if (typeof msg.userId === 'string' && msg.userId.trim()) {
          client.userId = msg.userId.trim().slice(0, 80);
        }
        if (typeof msg.name === 'string' && msg.name.trim()) {
          client.name = msg.name.trim().slice(0, 48);
        }
        if (typeof msg.avatarUrl === 'string') {
          client.avatarUrl = msg.avatarUrl.trim().slice(0, 500);
        }
        sendWsJson(ws, {
          type: 'hello:ack',
          clientId,
          rooms: serializePublicRooms(),
        });
        return;
      }

      if (type === 'room:list') {
        sendWsJson(ws, {
          type: 'lobby:rooms',
          rooms: serializePublicRooms(),
        });
        return;
      }

      if (type === 'room:create') {
        if (
          !serverGovernanceState.featureFlags.games ||
          !serverGovernanceState.gameFlags.tetris ||
          !serverGovernanceState.gameFlags.multiplayerRooms
        ) {
          sendWsJson(ws, {
            type: 'error',
            message: 'Multiplayer Tetris rooms are currently disabled by an administrator.',
          });
          return;
        }
        removeClientFromRoom(client);
        const code = generateRoomCode();
        const rawName = typeof msg.name === 'string' ? msg.name.trim() : '';
        const roomName = (rawName || `${client.name}'s Arena`).slice(0, 40);
        const maxPlayers = Math.min(6, Math.max(2, Number(msg.maxPlayers) || 4));
        const isPrivate = Boolean(msg.isPrivate);

        const room: TetrisRoom = {
          code,
          name: roomName,
          hostClientId: clientId,
          maxPlayers,
          isPrivate,
          status: 'waiting',
          players: new Map(),
          createdAt: Date.now(),
          matchStartedAt: null,
          winnerUserId: null,
          winnerName: null,
          countdownValue: 0,
          countdownTimer: null,
        };

        room.players.set(clientId, {
          clientId,
          userId: client.userId,
          name: client.name,
          avatarUrl: client.avatarUrl,
          ready: true,
          alive: true,
          spectating: false,
          score: 0,
          lines: 0,
          level: 1,
          boardCompact: EMPTY_TETRIS_BOARD,
          wins: 0,
        });
        tetrisRooms.set(code, room);
        client.roomCode = code;

        sendWsJson(ws, { type: 'room:state', room: serializeRoom(room) });
        broadcastLobbyRooms();
        return;
      }

      if (type === 'room:join') {
        const code = String(msg.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 12);
        const room = tetrisRooms.get(code);
        if (!room) {
          sendWsJson(ws, { type: 'error', message: `Room ${code || '?'} was not found.` });
          return;
        }
        if (client.roomCode === code && room.players.has(clientId)) {
          sendWsJson(ws, { type: 'room:state', room: serializeRoom(room) });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          sendWsJson(ws, { type: 'error', message: `Room ${code} is currently full.` });
          return;
        }
        removeClientFromRoom(client);
        const isMidMatch = room.status === 'playing' || room.status === 'countdown';
        room.players.set(clientId, {
          clientId,
          userId: client.userId,
          name: client.name,
          avatarUrl: client.avatarUrl,
          ready: false,
          alive: !isMidMatch,
          spectating: isMidMatch,
          score: 0,
          lines: 0,
          level: 1,
          boardCompact: EMPTY_TETRIS_BOARD,
          wins: 0,
        });
        client.roomCode = code;
        broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
        broadcastLobbyRooms();
        return;
      }

      if (type === 'room:leave') {
        removeClientFromRoom(client);
        sendWsJson(ws, { type: 'room:left' });
        return;
      }

      if (!client.roomCode) return;
      const room = tetrisRooms.get(client.roomCode);
      if (!room) return;
      const player = room.players.get(clientId);
      if (!player) return;

      if (type === 'room:ready') {
        if (room.status !== 'waiting' && room.status !== 'finished') return;
        player.ready = typeof msg.ready === 'boolean' ? msg.ready : !player.ready;
        broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:rematch') {
        if (room.status === 'playing' || room.status === 'countdown') return;
        room.status = 'waiting';
        room.winnerUserId = null;
        room.winnerName = null;
        for (const p of room.players.values()) {
          p.alive = true;
          p.spectating = false;
          p.score = 0;
          p.lines = 0;
          p.level = 1;
          p.boardCompact = EMPTY_TETRIS_BOARD;
          p.ready = p.clientId === room.hostClientId;
        }
        broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
        broadcastLobbyRooms();
        return;
      }

      if (type === 'room:start') {
        if (room.hostClientId !== clientId) {
          sendWsJson(ws, { type: 'error', message: 'Only the room host can start the match.' });
          return;
        }
        if (room.players.size < 2) {
          sendWsJson(ws, {
            type: 'error',
            message: 'Wait for at least 2 players to start a multiplayer battle.',
          });
          return;
        }
        if (room.status === 'countdown' || room.status === 'playing') return;

        clearRoomCountdown(room);
        room.status = 'countdown';
        room.winnerUserId = null;
        room.winnerName = null;
        room.countdownValue = 3;
        for (const p of room.players.values()) {
          p.alive = true;
          p.spectating = false;
          p.score = 0;
          p.lines = 0;
          p.level = 1;
          p.boardCompact = EMPTY_TETRIS_BOARD;
        }
        broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
        broadcastLobbyRooms();

        room.countdownTimer = setInterval(() => {
          if (!tetrisRooms.has(room.code) || room.players.size < 2) {
            clearRoomCountdown(room);
            if (tetrisRooms.has(room.code)) {
              room.status = 'waiting';
              room.countdownValue = 0;
              broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
              broadcastLobbyRooms();
            }
            return;
          }
          room.countdownValue -= 1;
          if (room.countdownValue > 0) {
            broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
          } else {
            clearRoomCountdown(room);
            room.status = 'playing';
            room.countdownValue = 0;
            room.matchStartedAt = Date.now();
            const matchSeed = Math.floor(Math.random() * 1_000_000_000);
            broadcastRoomPayload(room, { type: 'match:start', seed: matchSeed });
            broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
            broadcastLobbyRooms();
          }
        }, 850);
        return;
      }

      if (type === 'game:update') {
        if (room.status !== 'playing' || !player.alive || player.spectating) return;
        player.boardCompact = sanitizeGameBoard(msg.boardCompact);
        player.score = Math.max(0, Math.floor(Number(msg.score) || 0));
        player.lines = Math.max(0, Math.floor(Number(msg.lines) || 0));
        player.level = Math.max(1, Math.floor(Number(msg.level) || 1));

        const clearedLines = Math.min(4, Math.max(0, Math.floor(Number(msg.clearedLines) || 0)));
        if (clearedLines >= 2) {
          const garbageCount = clearedLines === 2 ? 1 : clearedLines === 3 ? 2 : 4;
          const targets = Array.from(room.players.values()).filter(
            (p) => p.clientId !== clientId && p.alive && !p.spectating,
          );
          if (targets.length > 0) {
            const target = targets[Math.floor(Math.random() * targets.length)];
            const targetClient = gameClients.get(target.clientId);
            if (targetClient) {
              sendWsJson(targetClient.ws, {
                type: 'game:garbage',
                lines: garbageCount,
                fromName: player.name,
                fromClientId: player.clientId,
              });
            }
          }
        }

        broadcastRoomPayload(
          room,
          {
            type: 'room:board',
            clientId,
            score: player.score,
            lines: player.lines,
            level: player.level,
            boardCompact: player.boardCompact,
          },
          clientId,
        );
        return;
      }

      if (type === 'game:topout') {
        if (room.status !== 'playing' || !player.alive) return;
        player.alive = false;
        player.score = Math.max(player.score, Math.floor(Number(msg.score) || 0));
        player.lines = Math.max(player.lines, Math.floor(Number(msg.lines) || 0));
        if (typeof msg.boardCompact === 'string') {
          player.boardCompact = sanitizeGameBoard(msg.boardCompact);
        }
        broadcastRoomPayload(room, { type: 'room:state', room: serializeRoom(room) });
        finishRoomMatchIfNeeded(room);
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
      gameClients.delete(clientId);
    });

    ws.on('error', () => {
      removeClientFromRoom(client);
      gameClients.delete(clientId);
    });
  });

  const gamesHeartbeatInterval = setInterval(() => {
    for (const client of gameClients.values()) {
      if (client.ws.isAlive === false) {
        client.ws.terminate();
        continue;
      }
      client.ws.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        // Ignore ping errors
      }
    }
  }, 25000);

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/ws/games') {
        gamesWss.handleUpgrade(req, socket, head, (ws) => {
          gamesWss.emit('connection', ws, req);
        });
      }
    } catch {
      // Ignore malformed upgrade URL
    }
  });

  let viteServer: { close: () => Promise<void> } | null = null;

  const resolveSeoHtmlForRequest = (baseHtml: string, req: express.Request) => {
    const pathname = normalizePathname(req.path);
    const queryIdx = req.originalUrl.indexOf('?');
    const search = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
    const routeKey = resolvePublicSeoRouteKey(pathname);

    if (routeKey) {
      return {
        status: 200,
        noIndex: false,
        html: applySeoToHtmlTemplate(baseHtml, { routeKey }),
      };
    }

    if (isPrivateWorkspaceRoute(pathname)) {
      return {
        status: 200,
        noIndex: true,
        html: applySeoToHtmlTemplate(baseHtml, { isPrivateNoIndex: true }),
      };
    }

    if (isNotFoundRoute(pathname, search, '')) {
      return {
        status: 404,
        noIndex: true,
        html: applySeoToHtmlTemplate(baseHtml, { isNotFound: true }),
      };
    }

    return {
      status: 200,
      noIndex: false,
      html: applySeoToHtmlTemplate(baseHtml, { routeKey: 'home' }),
    };
  };

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');

    app.get('/robots.txt', (_req, res) => {
      const robotsPath = path.join(distDir, 'robots.txt');
      if (fs.existsSync(robotsPath)) {
        res.type('text/plain; charset=utf-8').sendFile(robotsPath);
      } else {
        res.status(404).end();
      }
    });

    app.get('/sitemap.xml', (_req, res) => {
      const sitemapPath = path.join(distDir, 'sitemap.xml');
      if (fs.existsSync(sitemapPath)) {
        res.type('application/xml; charset=utf-8').sendFile(sitemapPath);
      } else {
        res.status(404).end();
      }
    });

    app.use(express.static(distDir, { index: false }));

    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/sites/') ||
        req.path === '/sites'
      ) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const ext = path.extname(req.path).toLowerCase();
      if (ext && ext !== '.html') {
        res.status(404).end();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtml)) {
        res.status(404).send('Build not found');
        return;
      }
      const baseHtml = fs.readFileSync(indexHtml, 'utf8');
      const resolved = resolveSeoHtmlForRequest(baseHtml, req);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      if (resolved.noIndex) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
      res.status(resolved.status).type('text/html; charset=utf-8').send(resolved.html);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      const noHmrViteClientSource = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    const id = el.getAttribute('data-vite-dev-id');
    if (id) sheetsMap.set(id, el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    const id = el.getAttribute('data-vite-dev-id');
    if (id) linkSheetsMap.set(id, el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
const BaseEl = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseEl {}
`;
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(noHmrViteClientSource);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: disableHmr ? false : { server: httpServer },
        hmr: !disableHmr,
      },
      appType: 'spa',
    });
    viteServer = vite;

    app.get('/robots.txt', (_req, res) => {
      const robotsPath = path.resolve(process.cwd(), 'public', 'robots.txt');
      if (fs.existsSync(robotsPath)) {
        res.type('text/plain; charset=utf-8').sendFile(robotsPath);
      } else {
        res.status(404).end();
      }
    });

    app.get('/sitemap.xml', (_req, res) => {
      const sitemapPath = path.resolve(process.cwd(), 'public', 'sitemap.xml');
      if (fs.existsSync(sitemapPath)) {
        res.type('application/xml; charset=utf-8').sendFile(sitemapPath);
      } else {
        res.status(404).end();
      }
    });

    app.get('*', async (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/ws/') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/sites/') ||
        req.path === '/sites' ||
        req.path === '/offline.html' ||
        req.query.import !== undefined
      ) {
        next();
        return;
      }

      const ext = path.extname(req.path).toLowerCase();
      if (ext && ext !== '.html') {
        next();
        return;
      }

      const secFetchDest = req.headers['sec-fetch-dest'];
      if (secFetchDest && secFetchDest !== 'document' && secFetchDest !== 'empty') {
        next();
        return;
      }

      const accept = req.headers.accept || '';
      if (accept && !accept.includes('text/html') && !accept.includes('*/*')) {
        next();
        return;
      }

      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const resolved = resolveSeoHtmlForRequest(transformed, req);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        if (resolved.noIndex) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        res.status(resolved.status).type('text/html; charset=utf-8').send(resolved.html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  let listenRetries = 0;
  const maxListenRetries = 5;

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenRetries < maxListenRetries) {
      listenRetries += 1;
      console.warn(
        `Port ${PORT} is currently in use, retrying (${listenRetries}/${maxListenRetries})...`,
      );
      setTimeout(() => {
        httpServer.listen(PORT, '0.0.0.0');
      }, 600);
      return;
    }
    console.error(`Server failed to listen on port ${PORT}:`, err.message);
    process.exit(1);
  });

  const shutdown = () => {
    clearInterval(gamesHeartbeatInterval);
    for (const room of tetrisRooms.values()) {
      clearRoomCountdown(room);
    }
    try {
      gamesWss.close();
    } catch {
      // Ignore WS close error
    }
    for (const subs of studioSseSubscribers.values()) {
      for (const res of subs) {
        try {
          res.end();
        } catch {
          // Ignore closed stream
        }
      }
      subs.clear();
    }
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      Promise.resolve(viteServer?.close())
        .catch(() => {})
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

void startServer();
