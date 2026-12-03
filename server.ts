import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(
    '/api/livestream/whip',
    express.text({
      type: ['application/sdp', 'application/trickle-ice-sdpfrag', 'text/plain'],
      limit: '2mb',
    }),
  );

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
    },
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
      chatSlowModeSeconds:
        typeof obj.chatSlowModeSeconds === 'number' && Number.isFinite(obj.chatSlowModeSeconds)
          ? Math.max(0, Math.min(300, Math.round(obj.chatSlowModeSeconds)))
          : 0,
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
    const protoHeader = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'].split(',')[0].trim() : '';
    const proto = protoHeader || req.protocol || 'https';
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

  app.post('/api/livestreams', (req, res) => {
    pruneStaleLiveStreams();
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

  const AI_CHAT_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  const aiRateLimitBuckets = new Map<string, number[]>();
  const AI_RATE_LIMIT_WINDOW_MS = 60_000;
  const AI_RATE_LIMIT_MAX_REQUESTS = 15;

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
      const userJson = (await authRes.json()) as { id?: string };
      userId = typeof userJson?.id === 'string' ? userJson.id : '';
      if (!userId) {
        return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
      }
    } catch {
      return res.status(503).json({ error: 'Could not verify your session. Please try again.' });
    }

    const rateLimit = checkServerAiRateLimit(userId);
    if (!rateLimit.allowed) {
      res.setHeader('Retry-After', String(rateLimit.retryAfterSeconds));
      return res.status(429).json({
        error: `Too many requests. Please wait ${rateLimit.retryAfterSeconds}s before trying again.`,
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
                'The Gemini API key appears invalid or lacks permission. Please check your GEMINI_API_KEY in Settings > Secrets.',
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
          'ONEWALL AI reached its Gemini quota limit right now. Please try again shortly or check your API key tier in Settings > Secrets.',
        code: 'RESOURCE_EXHAUSTED',
      });
    }

    return res.status(503).json({
      error: 'ONEWALL AI is experiencing high demand right now. Please try again in a moment.',
      code: 'HIGH_DEMAND',
    });
  });

  // ==========================================================
  // Spotify OAuth 2.0 & Live Listening Activity Integration
  // ==========================================================
  const SPOTIFY_REQUIRED_SCOPES = 'user-read-currently-playing user-read-playback-state';
  const SPOTIFY_POLL_COOLDOWN_MS = 18_000;
  const SPOTIFY_FORCE_COOLDOWN_MS = 3_000;
  const SPOTIFY_STALE_ACTIVITY_MS = 150_000;
  const EPHEMERAL_SERVER_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

  interface SpotifyConnectionDbRow {
    user_id: string;
    spotify_user_id: string;
    spotify_display_name: string;
    encrypted_access_token: string;
    encrypted_refresh_token: string;
    token_expires_at: string | null;
    connection_status: 'connected' | 'disconnected' | 'revoked' | 'expired' | 'error';
    show_listening_activity: boolean;
    display_on_profile: boolean;
    display_in_online_list: boolean;
    display_in_messenger: boolean;
    current_track_id: string;
    current_track_name: string;
    current_artist_name: string;
    current_album_name: string;
    current_artwork_url: string;
    current_track_url: string;
    current_duration_ms: number;
    current_progress_ms: number;
    current_is_playing: boolean;
    current_item_type: 'track' | 'episode';
    activity_updated_at: string | null;
    last_error: string;
    updated_at: string | null;
  }

  interface PendingSpotifyOAuthState {
    userId: string;
    redirectUri: string;
    exp: number;
  }

  const pendingSpotifyStates = new Map<string, PendingSpotifyOAuthState>();
  const inFlightSpotifyRefreshes = new Map<string, Promise<SpotifyConnectionDbRow | null>>();
  const spotifyPollTimestamps = new Map<string, number>();
  const spotifyUserBackoffUntil = new Map<string, number>();
  let globalSpotifyBackoffUntil = 0;

  const getSpotifyServerEnv = () => {
    const clientId = process.env.SPOTIFY_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim() || '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    const encSecret =
      process.env.SPOTIFY_TOKEN_ENCRYPTION_KEY?.trim() ||
      clientSecret ||
      EPHEMERAL_SERVER_SIGNING_SECRET;
    const stateSigningSecret =
      process.env.SPOTIFY_TOKEN_ENCRYPTION_KEY?.trim() ||
      clientSecret ||
      EPHEMERAL_SERVER_SIGNING_SECRET;

    const missingSetup: string[] = [];
    if (!clientId) missingSetup.push('SPOTIFY_CLIENT_ID');
    if (!clientSecret) missingSetup.push('SPOTIFY_CLIENT_SECRET');
    if (!serviceRoleKey) missingSetup.push('SUPABASE_SERVICE_ROLE_KEY');

    return {
      clientId,
      clientSecret,
      serviceRoleKey,
      encKey: crypto.createHash('sha256').update(encSecret).digest(),
      stateSigningKey: crypto.createHash('sha256').update(`state:${stateSigningSecret}`).digest(),
      configured: missingSetup.length === 0,
      missingSetup,
    };
  };

  const encryptSpotifyToken = (plain: string): string => {
    if (!plain) return '';
    const { encKey } = getSpotifyServerEnv();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  };

  const decryptSpotifyToken = (encoded: string): string | null => {
    if (!encoded || !encoded.startsWith('v1:')) return null;
    const parts = encoded.split(':');
    if (parts.length !== 4) return null;
    try {
      const { encKey } = getSpotifyServerEnv();
      const iv = Buffer.from(parts[1], 'hex');
      const authTag = Buffer.from(parts[2], 'hex');
      const ciphertext = Buffer.from(parts[3], 'hex');
      const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
      decipher.setAuthTag(authTag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      return plain || null;
    } catch {
      return null;
    }
  };

  const signSpotifyState = (nonce: string): string => {
    const { stateSigningKey } = getSpotifyServerEnv();
    const sig = crypto.createHmac('sha256', stateSigningKey).update(nonce).digest('hex');
    return `${nonce}.${sig}`;
  };

  const verifyAndConsumeSpotifyState = (rawState: string): PendingSpotifyOAuthState | null => {
    const now = Date.now();
    for (const [k, entry] of pendingSpotifyStates.entries()) {
      if (entry.exp <= now) pendingSpotifyStates.delete(k);
    }
    const dotIdx = rawState.indexOf('.');
    if (dotIdx <= 0) return null;
    const nonce = rawState.slice(0, dotIdx);
    const providedSig = rawState.slice(dotIdx + 1);
    if (!nonce || !providedSig) return null;

    const { stateSigningKey } = getSpotifyServerEnv();
    const expectedSig = crypto.createHmac('sha256', stateSigningKey).update(nonce).digest('hex');
    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const entry = pendingSpotifyStates.get(nonce);
    pendingSpotifyStates.delete(nonce);
    if (!entry || entry.exp <= now) return null;
    return entry;
  };

  const sanitizeSpotifyHttpUrl = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return '';
    } catch {
      return '';
    }
  };

  const resolveValidatedSpotifyRedirectUri = (req: express.Request): string => {
    const requestedOrigin =
      typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const envAppUrl = process.env.APP_URL?.trim();
    let appUrlHost = '';
    if (envAppUrl && /^https?:\/\//i.test(envAppUrl)) {
      try {
        appUrlHost = new URL(envAppUrl).host.toLowerCase();
      } catch {
        appUrlHost = '';
      }
    }

    if (requestedOrigin) {
      try {
        const parsed = new URL(requestedOrigin);
        const host = parsed.hostname.toLowerCase();
        const isAllowedLocal =
          parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1');
        const isAllowedHttps =
          parsed.protocol === 'https:' &&
          (host.endsWith('.run.app') ||
            host === 'onewall.online' ||
            host.endsWith('.onewall.online') ||
            (appUrlHost && parsed.host.toLowerCase() === appUrlHost));
        if (isAllowedLocal || isAllowedHttps) {
          return `${parsed.origin}/api/spotify/callback`;
        }
      } catch {
        // Fallback to APP_URL
      }
    }

    return `${buildPublicBaseUrl(req)}/api/spotify/callback`;
  };

  const authenticateOneWallRequest = async (
    req: express.Request,
    res: express.Response,
  ): Promise<{ userId: string; accessToken: string } | null> => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length <= 7) {
      res.status(401).json({ error: 'Please sign in to OneWall first.' });
      return null;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid OneWall session token.' });
      return null;
    }
    try {
      const authRes = await fetch(`${SUPABASE_AUTH_BASE_URL}/auth/v1/user`, {
        headers: {
          apikey: SUPABASE_AUTH_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!authRes.ok) {
        res.status(401).json({ error: 'OneWall session expired. Please sign in again.' });
        return null;
      }
      const userJson = (await authRes.json()) as { id?: string };
      const uid = typeof userJson?.id === 'string' ? userJson.id.trim() : '';
      if (!uid) {
        res.status(401).json({ error: 'Unable to verify OneWall account.' });
        return null;
      }
      return { userId: uid, accessToken: token };
    } catch {
      res.status(503).json({ error: 'Could not verify OneWall session.' });
      return null;
    }
  };

  const isMissingSpotifyTableError = (status: number, bodyText: string): boolean => {
    const lower = bodyText.toLowerCase();
    return (
      status === 404 ||
      lower.includes('pgrst205') ||
      lower.includes('42p01') ||
      (lower.includes('spotify_connections') && lower.includes('does not exist')) ||
      lower.includes('could not find the table')
    );
  };

  const fetchSpotifyMetaWithUserJwt = async (
    userId: string,
    accessToken: string,
  ): Promise<{ row: SpotifyConnectionDbRow | null; tableReady: boolean }> => {
    try {
      const cols =
        'user_id,spotify_user_id,spotify_display_name,connection_status,show_listening_activity,display_on_profile,display_in_online_list,display_in_messenger,current_track_id,current_track_name,current_artist_name,current_album_name,current_artwork_url,current_track_url,current_duration_ms,current_progress_ms,current_is_playing,current_item_type,activity_updated_at,updated_at';
      const resp = await fetch(
        `${SUPABASE_AUTH_BASE_URL}/rest/v1/spotify_connections?user_id=eq.${encodeURIComponent(userId)}&select=${cols}&limit=1`,
        {
          headers: {
            apikey: SUPABASE_AUTH_ANON_KEY,
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );
      const text = await resp.text();
      if (!resp.ok) {
        return {
          row: null,
          tableReady: !isMissingSpotifyTableError(resp.status, text),
        };
      }
      const rows = JSON.parse(text || '[]') as SpotifyConnectionDbRow[];
      return { row: rows[0] ?? null, tableReady: true };
    } catch {
      return { row: null, tableReady: false };
    }
  };

  const supabaseSpotifyFetch = async (
    restPath: string,
    init?: RequestInit,
  ): Promise<{ ok: boolean; status: number; data: unknown; tableMissing: boolean; errorText: string }> => {
    const { serviceRoleKey } = getSpotifyServerEnv();
    if (!serviceRoleKey) {
      return {
        ok: false,
        status: 503,
        data: null,
        tableMissing: false,
        errorText: 'Missing SUPABASE_SERVICE_ROLE_KEY on server.',
      };
    }

    const headers = new Headers(init?.headers || {});
    headers.set('apikey', serviceRoleKey);
    headers.set('Authorization', `Bearer ${serviceRoleKey}`);
    if (!headers.has('Content-Type') && init?.body) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${SUPABASE_AUTH_BASE_URL}/rest/v1/${restPath}`, {
      ...init,
      headers,
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    const tableMissing = !response.ok && isMissingSpotifyTableError(response.status, text);
    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
      tableMissing,
      errorText: !response.ok ? text : '',
    };
  };

  const fetchSpotifyRow = async (
    userId: string,
  ): Promise<{ row: SpotifyConnectionDbRow | null; tableReady: boolean; error: string | null }> => {
    const res = await supabaseSpotifyFetch(
      `spotify_connections?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`,
    );
    if (res.tableMissing) {
      return { row: null, tableReady: false, error: null };
    }
    if (!res.ok) {
      return { row: null, tableReady: true, error: res.errorText || 'Failed to read Spotify connection.' };
    }
    const rows = Array.isArray(res.data) ? (res.data as SpotifyConnectionDbRow[]) : [];
    return { row: rows[0] ?? null, tableReady: true, error: null };
  };

  const fetchSpotifyRowsBatch = async (
    userIds: string[],
  ): Promise<{ rows: SpotifyConnectionDbRow[]; tableReady: boolean }> => {
    if (userIds.length === 0) return { rows: [], tableReady: true };
    const safeIds = userIds
      .filter((id) => /^[0-9a-f-]{20,64}$/i.test(id))
      .slice(0, 40);
    if (safeIds.length === 0) return { rows: [], tableReady: true };

    const inList = safeIds.map((id) => `"${id}"`).join(',');
    const res = await supabaseSpotifyFetch(
      `spotify_connections?user_id=in.(${encodeURIComponent(inList)})&select=*`,
    );
    if (res.tableMissing || !res.ok) {
      return { rows: [], tableReady: !res.tableMissing };
    }
    return {
      rows: Array.isArray(res.data) ? (res.data as SpotifyConnectionDbRow[]) : [],
      tableReady: true,
    };
  };

  const upsertSpotifyRow = async (
    payload: Partial<SpotifyConnectionDbRow> & { user_id: string },
  ): Promise<{ row: SpotifyConnectionDbRow | null; tableReady: boolean; error: string | null }> => {
    const res = await supabaseSpotifyFetch('spotify_connections?on_conflict=user_id', {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    });
    if (res.tableMissing) {
      return { row: null, tableReady: false, error: 'Missing spotify_connections table in Supabase.' };
    }
    if (!res.ok) {
      return { row: null, tableReady: true, error: res.errorText || 'Could not save Spotify state.' };
    }
    const rows = Array.isArray(res.data) ? (res.data as SpotifyConnectionDbRow[]) : [];
    return { row: rows[0] ?? null, tableReady: true, error: null };
  };

  const patchSpotifyRow = async (
    userId: string,
    patch: Partial<SpotifyConnectionDbRow>,
  ): Promise<SpotifyConnectionDbRow | null> => {
    const res = await supabaseSpotifyFetch(
      `spotify_connections?user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify(patch),
      },
    );
    if (!res.ok) return null;
    const rows = Array.isArray(res.data) ? (res.data as SpotifyConnectionDbRow[]) : [];
    return rows[0] ?? null;
  };

  const clearedTrackFields = (): Partial<SpotifyConnectionDbRow> => ({
    current_track_id: '',
    current_track_name: '',
    current_artist_name: '',
    current_album_name: '',
    current_artwork_url: '',
    current_track_url: '',
    current_duration_ms: 0,
    current_progress_ms: 0,
    current_is_playing: false,
    current_item_type: 'track',
    activity_updated_at: new Date().toISOString(),
  });

  const isRowActivityFresh = (row: SpotifyConnectionDbRow): boolean => {
    if (row.connection_status !== 'connected') return false;
    if (!row.show_listening_activity || !row.current_is_playing) return false;
    if (!row.current_track_name.trim()) return false;
    const updatedMs = row.activity_updated_at ? Date.parse(row.activity_updated_at) : 0;
    if (!updatedMs || Number.isNaN(updatedMs)) return false;
    const ageMs = Date.now() - updatedMs;
    if (ageMs > SPOTIFY_STALE_ACTIVITY_MS) return false;
    if (row.current_duration_ms > 0) {
      const remainingMs = Math.max(0, row.current_duration_ms - (row.current_progress_ms || 0));
      if (ageMs > remainingMs + 45_000) return false;
    }
    return true;
  };

  const buildTrackActivityFromRow = (row: SpotifyConnectionDbRow) => {
    if (!isRowActivityFresh(row)) return null;
    const updatedMs = row.activity_updated_at ? Date.parse(row.activity_updated_at) : Date.now();
    const elapsedMs = Math.max(0, Date.now() - updatedMs);
    const liveProgress =
      row.current_duration_ms > 0
        ? Math.min(row.current_duration_ms, (row.current_progress_ms || 0) + elapsedMs)
        : row.current_progress_ms || 0;
    return {
      trackId: row.current_track_id,
      trackName: row.current_track_name,
      artistName: row.current_artist_name,
      albumName: row.current_album_name,
      artworkUrl: sanitizeSpotifyHttpUrl(row.current_artwork_url),
      trackUrl: sanitizeSpotifyHttpUrl(row.current_track_url),
      durationMs: row.current_duration_ms || 0,
      progressMs: liveProgress,
      isPlaying: true,
      itemType: row.current_item_type === 'episode' ? ('episode' as const) : ('track' as const),
      updatedAt: row.activity_updated_at,
    };
  };

  const buildSelfStatusResponse = (
    userId: string,
    row: SpotifyConnectionDbRow | null,
    tableReady: boolean,
    explicitError?: string | null,
  ) => {
    const env = getSpotifyServerEnv();
    return {
      configured: env.configured,
      missingSetup: env.missingSetup,
      tableReady,
      connectionStatus: row?.connection_status ?? 'disconnected',
      spotifyUserId: row?.spotify_user_id ?? '',
      spotifyDisplayName: row?.spotify_display_name ?? '',
      settings: {
        showListeningActivity: row?.show_listening_activity ?? true,
        displayOnProfile: row?.display_on_profile ?? true,
        displayInOnlineList: row?.display_in_online_list ?? true,
        displayInMessenger: row?.display_in_messenger ?? true,
      },
      activity: row && row.user_id === userId ? buildTrackActivityFromRow(row) : null,
      lastError: explicitError ?? (row?.last_error ? row.last_error : null),
      updatedAt: row?.updated_at ?? null,
    };
  };

  const refreshSpotifyAccessToken = async (
    row: SpotifyConnectionDbRow,
  ): Promise<{ accessToken: string | null; updatedRow: SpotifyConnectionDbRow | null }> => {
    const env = getSpotifyServerEnv();
    if (!env.configured) return { accessToken: null, updatedRow: row };

    const refreshToken = decryptSpotifyToken(row.encrypted_refresh_token);
    if (!refreshToken) {
      const updated = await patchSpotifyRow(row.user_id, {
        ...clearedTrackFields(),
        encrypted_access_token: '',
        encrypted_refresh_token: '',
        token_expires_at: null,
        connection_status: 'expired',
        last_error: 'Your Spotify session expired. Reconnect Spotify to resume.',
      });
      return { accessToken: null, updatedRow: updated ?? row };
    }

    const basicAuth = Buffer.from(`${env.clientId}:${env.clientSecret}`).toString('base64');
    const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });

    if (!tokenRes.ok) {
      let errCode = '';
      try {
        const errJson = (await tokenRes.json()) as { error?: string };
        errCode = errJson?.error || '';
      } catch {
        // Ignore parse failure
      }
      if (tokenRes.status === 400 || tokenRes.status === 401 || errCode === 'invalid_grant') {
        const revoked = await patchSpotifyRow(row.user_id, {
          ...clearedTrackFields(),
          encrypted_access_token: '',
          encrypted_refresh_token: '',
          token_expires_at: null,
          connection_status: 'revoked',
          last_error: 'Spotify permissions were revoked or expired. Reconnect Spotify.',
        });
        return { accessToken: null, updatedRow: revoked ?? row };
      }
      return { accessToken: null, updatedRow: row };
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokenData.access_token) {
      return { accessToken: null, updatedRow: row };
    }

    const expiresInSec = Math.max(60, Number(tokenData.expires_in) || 3600);
    const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();
    const nextRefresh = tokenData.refresh_token?.trim()
      ? encryptSpotifyToken(tokenData.refresh_token.trim())
      : row.encrypted_refresh_token;

    const updated = await patchSpotifyRow(row.user_id, {
      encrypted_access_token: encryptSpotifyToken(tokenData.access_token),
      encrypted_refresh_token: nextRefresh,
      token_expires_at: expiresAtIso,
      connection_status: 'connected',
      last_error: '',
    });

    return {
      accessToken: tokenData.access_token,
      updatedRow: updated ?? {
        ...row,
        token_expires_at: expiresAtIso,
        connection_status: 'connected',
        last_error: '',
      },
    };
  };

  const pollSpotifyCurrentlyPlaying = async (
    row: SpotifyConnectionDbRow,
    force = false,
  ): Promise<SpotifyConnectionDbRow | null> => {
    if (row.connection_status !== 'connected' || !row.show_listening_activity) {
      return row;
    }

    const now = Date.now();
    const minCooldown = force ? SPOTIFY_FORCE_COOLDOWN_MS : SPOTIFY_POLL_COOLDOWN_MS;
    const lastPolled = spotifyPollTimestamps.get(row.user_id) || 0;
    const userBackoff = spotifyUserBackoffUntil.get(row.user_id) || 0;

    if (now < globalSpotifyBackoffUntil || now < userBackoff) {
      return row;
    }
    if (now - lastPolled < minCooldown) {
      return row;
    }

    const existingFlight = inFlightSpotifyRefreshes.get(row.user_id);
    if (existingFlight) {
      return existingFlight;
    }

    const task = (async (): Promise<SpotifyConnectionDbRow | null> => {
      spotifyPollTimestamps.set(row.user_id, Date.now());
      let workingRow = row;
      let accessToken = decryptSpotifyToken(workingRow.encrypted_access_token);
      const expiresMs = workingRow.token_expires_at ? Date.parse(workingRow.token_expires_at) : 0;

      if (!accessToken || !expiresMs || Date.now() >= expiresMs - 60_000) {
        const refreshed = await refreshSpotifyAccessToken(workingRow);
        accessToken = refreshed.accessToken;
        if (refreshed.updatedRow) workingRow = refreshed.updatedRow;
        if (!accessToken) return workingRow;
      }

      const callSpotify = async (token: string) =>
        fetch('https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

      let spotifyRes = await callSpotify(accessToken);

      if (spotifyRes.status === 401) {
        const refreshed = await refreshSpotifyAccessToken(workingRow);
        accessToken = refreshed.accessToken;
        if (refreshed.updatedRow) workingRow = refreshed.updatedRow;
        if (!accessToken) return workingRow;
        spotifyRes = await callSpotify(accessToken);
      }

      if (spotifyRes.status === 429) {
        const retryAfter = Number(spotifyRes.headers.get('retry-after') || '30');
        const waitMs = Math.min(180_000, Math.max(5_000, (Number.isFinite(retryAfter) ? retryAfter : 30) * 1000));
        spotifyUserBackoffUntil.set(row.user_id, Date.now() + waitMs);
        if (waitMs >= 30_000) {
          globalSpotifyBackoffUntil = Date.now() + Math.min(waitMs, 30_000);
        }
        return workingRow;
      }

      if (spotifyRes.status === 401) {
        const revoked = await patchSpotifyRow(workingRow.user_id, {
          ...clearedTrackFields(),
          encrypted_access_token: '',
          encrypted_refresh_token: '',
          token_expires_at: null,
          connection_status: 'revoked',
          last_error: 'Spotify authorization expired or was revoked. Reconnect Spotify.',
        });
        return revoked ?? workingRow;
      }

      if (spotifyRes.status === 403) {
        const forbidden = await patchSpotifyRow(workingRow.user_id, {
          ...clearedTrackFields(),
          last_error:
            'Spotify declined playback access (403). Ensure your Spotify account is allowed in the Spotify Developer app.',
        });
        return forbidden ?? workingRow;
      }

      if (spotifyRes.status === 204) {
        const cleared = await patchSpotifyRow(workingRow.user_id, {
          ...clearedTrackFields(),
          last_error: '',
        });
        return cleared ?? workingRow;
      }

      if (!spotifyRes.ok) {
        return workingRow;
      }

      const payload = (await spotifyRes.json().catch(() => null)) as {
        is_playing?: boolean;
        progress_ms?: number;
        currently_playing_type?: string;
        item?: {
          id?: string;
          name?: string;
          duration_ms?: number;
          external_urls?: { spotify?: string };
          artists?: Array<{ name?: string }>;
          album?: { name?: string; images?: Array<{ url?: string }> };
          images?: Array<{ url?: string }>;
          show?: { name?: string; publisher?: string; images?: Array<{ url?: string }> };
        } | null;
      } | null;

      if (!payload || !payload.item || payload.is_playing !== true) {
        const cleared = await patchSpotifyRow(workingRow.user_id, {
          ...clearedTrackFields(),
          last_error: '',
        });
        return cleared ?? workingRow;
      }

      const item = payload.item;
      const itemType: 'track' | 'episode' =
        payload.currently_playing_type === 'episode' ? 'episode' : 'track';
      const trackName = typeof item.name === 'string' ? item.name.trim().slice(0, 180) : '';
      if (!trackName) {
        const cleared = await patchSpotifyRow(workingRow.user_id, {
          ...clearedTrackFields(),
          last_error: '',
        });
        return cleared ?? workingRow;
      }

      const artistName =
        itemType === 'episode'
          ? (item.show?.publisher || item.show?.name || 'Spotify Podcast').trim().slice(0, 180)
          : (Array.isArray(item.artists)
              ? item.artists
                  .map((a) => (typeof a?.name === 'string' ? a.name.trim() : ''))
                  .filter(Boolean)
                  .join(', ')
              : ''
            ).slice(0, 180) || 'Unknown Artist';

      const albumName =
        itemType === 'episode'
          ? (item.show?.name || '').trim().slice(0, 180)
          : (item.album?.name || '').trim().slice(0, 180);

      const artworkCandidate =
        item.album?.images?.[0]?.url ||
        item.images?.[0]?.url ||
        item.show?.images?.[0]?.url ||
        '';
      const artworkUrl = sanitizeSpotifyHttpUrl(artworkCandidate);
      const trackUrl = sanitizeSpotifyHttpUrl(item.external_urls?.spotify || '');
      const durationMs = Math.max(0, Math.round(Number(item.duration_ms) || 0));
      const progressMs = Math.max(
        0,
        Math.min(durationMs || Number.MAX_SAFE_INTEGER, Math.round(Number(payload.progress_ms) || 0)),
      );

      const updated = await patchSpotifyRow(workingRow.user_id, {
        current_track_id: typeof item.id === 'string' ? item.id.slice(0, 120) : '',
        current_track_name: trackName,
        current_artist_name: artistName,
        current_album_name: albumName,
        current_artwork_url: artworkUrl,
        current_track_url: trackUrl,
        current_duration_ms: durationMs,
        current_progress_ms: progressMs,
        current_is_playing: true,
        current_item_type: itemType,
        activity_updated_at: new Date().toISOString(),
        last_error: '',
      });
      return updated ?? workingRow;
    })()
      .catch(() => row)
      .finally(() => {
        inFlightSpotifyRefreshes.delete(row.user_id);
      });

    inFlightSpotifyRefreshes.set(row.user_id, task);
    return task;
  };

  app.get('/api/spotify/auth-url', async (req, res) => {
    const auth = await authenticateOneWallRequest(req, res);
    if (!auth) return;
    const { userId } = auth;

    const env = getSpotifyServerEnv();
    const redirectUri = resolveValidatedSpotifyRedirectUri(req);
    if (!env.configured) {
      return res.status(503).json({
        error: `Spotify integration requires server secrets: ${env.missingSetup.join(', ')}`,
        missingSetup: env.missingSetup,
        redirectUri,
      });
    }

    const nonce = crypto.randomBytes(18).toString('hex');
    pendingSpotifyStates.set(nonce, {
      userId,
      redirectUri,
      exp: Date.now() + 10 * 60 * 1000,
    });
    const state = signSpotifyState(nonce);

    const params = new URLSearchParams({
      client_id: env.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SPOTIFY_REQUIRED_SCOPES,
      state,
      show_dialog: 'true',
    });

    return res.json({
      url: `https://accounts.spotify.com/authorize?${params.toString()}`,
      redirectUri,
    });
  });

  const renderSpotifyCallbackHtml = (ok: boolean, message: string): string => {
    const safePayload = JSON.stringify({
      type: 'SPOTIFY_OAUTH_RESULT',
      ok,
      error: ok ? undefined : message,
    }).replace(/</g, '\\u003c');
    const escapedText = message
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>ONEWALL · Spotify Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #0f0a0c; color: #f9f5f7; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .card { max-width: 360px; background: #1c1317; border: 1px solid #38222c; border-radius: 16px; padding: 24px; }
      h1 { font-size: 17px; margin: 0 0 8px; }
      p { font-size: 13px; color: #c7b4bc; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${ok ? 'Spotify Connected to ONEWALL' : 'Spotify Connection Failed'}</h1>
      <p>${escapedText}</p>
    </div>
    <script>
      (function () {
        var payload = ${safePayload};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, '*');
            setTimeout(function () { window.close(); }, 350);
          } else {
            setTimeout(function () { window.location.href = '/'; }, 1200);
          }
        } catch (e) {
          setTimeout(function () { window.close(); }, 500);
        }
      })();
    </script>
  </body>
</html>`;
  };

  const handleSpotifyOAuthCallback = async (req: express.Request, res: express.Response) => {
    const rawError = typeof req.query.error === 'string' ? req.query.error : '';
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state : '';

    if (rawError) {
      const msg =
        rawError === 'access_denied'
          ? 'Spotify authorization was cancelled.'
          : `Spotify returned an error: ${rawError}`;
      return res.status(200).send(renderSpotifyCallbackHtml(false, msg));
    }

    const stateData = verifyAndConsumeSpotifyState(rawState);
    if (!stateData || !rawCode) {
      return res
        .status(400)
        .send(renderSpotifyCallbackHtml(false, 'Invalid or expired Spotify authorization session. Please try again.'));
    }

    const env = getSpotifyServerEnv();
    if (!env.configured) {
      return res
        .status(503)
        .send(renderSpotifyCallbackHtml(false, 'Spotify server credentials are not configured yet.'));
    }

    try {
      const basicAuth = Buffer.from(`${env.clientId}:${env.clientSecret}`).toString('base64');
      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: rawCode,
          redirect_uri: stateData.redirectUri,
        }),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text().catch(() => '');
        return res
          .status(400)
          .send(
            renderSpotifyCallbackHtml(
              false,
              errText.includes('redirect_uri')
                ? 'Redirect URI mismatch in Spotify Developer Dashboard.'
                : 'Could not complete Spotify token exchange.',
            ),
          );
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!tokenJson.access_token || !tokenJson.refresh_token) {
        return res
          .status(400)
          .send(renderSpotifyCallbackHtml(false, 'Spotify did not issue a valid access session.'));
      }

      let spotifyUserId = '';
      let spotifyDisplayName = '';
      try {
        const meRes = await fetch('https://api.spotify.com/v1/me', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        if (meRes.ok) {
          const meJson = (await meRes.json()) as { id?: string; display_name?: string };
          spotifyUserId = typeof meJson.id === 'string' ? meJson.id.trim().slice(0, 120) : '';
          spotifyDisplayName =
            typeof meJson.display_name === 'string' && meJson.display_name.trim()
              ? meJson.display_name.trim().slice(0, 120)
              : spotifyUserId;
        }
      } catch {
        // Optional profile metadata
      }

      const expiresInSec = Math.max(60, Number(tokenJson.expires_in) || 3600);
      const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

      const saved = await upsertSpotifyRow({
        user_id: stateData.userId,
        spotify_user_id: spotifyUserId,
        spotify_display_name: spotifyDisplayName,
        encrypted_access_token: encryptSpotifyToken(tokenJson.access_token),
        encrypted_refresh_token: encryptSpotifyToken(tokenJson.refresh_token),
        token_expires_at: expiresAtIso,
        connection_status: 'connected',
        last_error: '',
      });

      if (!saved.tableReady) {
        return res
          .status(503)
          .send(
            renderSpotifyCallbackHtml(
              false,
              'Supabase table spotify_connections is missing. Run supabase_spotify.sql first.',
            ),
          );
      }
      if (saved.error || !saved.row) {
        return res
          .status(500)
          .send(renderSpotifyCallbackHtml(false, saved.error || 'Could not store Spotify connection.'));
      }

      await pollSpotifyCurrentlyPlaying(saved.row, true);
      return res
        .status(200)
        .send(renderSpotifyCallbackHtml(true, 'This window will close automatically.'));
    } catch {
      return res
        .status(500)
        .send(renderSpotifyCallbackHtml(false, 'Unexpected error while connecting Spotify.'));
    }
  };

  app.get(['/api/spotify/callback', '/api/spotify/callback/'], handleSpotifyOAuthCallback);

  app.get('/api/spotify/me', async (req, res) => {
    const auth = await authenticateOneWallRequest(req, res);
    if (!auth) return;
    const { userId, accessToken } = auth;

    const env = getSpotifyServerEnv();
    if (!env.serviceRoleKey) {
      const jwtMeta = await fetchSpotifyMetaWithUserJwt(userId, accessToken);
      return res.json(buildSelfStatusResponse(userId, jwtMeta.row, jwtMeta.tableReady));
    }

    const force = req.query.force === '1';
    const { row, tableReady, error } = await fetchSpotifyRow(userId);
    if (!tableReady) {
      return res.json(buildSelfStatusResponse(userId, null, false));
    }
    if (error) {
      return res.json(buildSelfStatusResponse(userId, row, true, error));
    }

    let currentRow = row;
    if (currentRow && currentRow.connection_status === 'connected' && currentRow.show_listening_activity) {
      currentRow = (await pollSpotifyCurrentlyPlaying(currentRow, force)) ?? currentRow;
    }

    return res.json(buildSelfStatusResponse(userId, currentRow, true));
  });

  app.patch('/api/spotify/settings', async (req, res) => {
    const auth = await authenticateOneWallRequest(req, res);
    if (!auth) return;
    const { userId } = auth;

    const env = getSpotifyServerEnv();
    if (!env.serviceRoleKey) {
      return res.status(503).json({
        error: 'Server requires SUPABASE_SERVICE_ROLE_KEY to save Spotify preferences.',
      });
    }

    const body = (req.body || {}) as {
      showListeningActivity?: unknown;
      displayOnProfile?: unknown;
      displayInOnlineList?: unknown;
      displayInMessenger?: unknown;
    };

    const existingRes = await fetchSpotifyRow(userId);
    if (!existingRes.tableReady) {
      return res.status(503).json({
        error: 'Supabase table spotify_connections has not been created yet.',
      });
    }

    const patch: Partial<SpotifyConnectionDbRow> & { user_id: string } = {
      user_id: userId,
    };
    if (typeof body.showListeningActivity === 'boolean') {
      patch.show_listening_activity = body.showListeningActivity;
      if (!body.showListeningActivity) {
        Object.assign(patch, clearedTrackFields());
      }
    }
    if (typeof body.displayOnProfile === 'boolean') {
      patch.display_on_profile = body.displayOnProfile;
    }
    if (typeof body.displayInOnlineList === 'boolean') {
      patch.display_in_online_list = body.displayInOnlineList;
    }
    if (typeof body.displayInMessenger === 'boolean') {
      patch.display_in_messenger = body.displayInMessenger;
    }

    const saved = await upsertSpotifyRow(patch);
    if (saved.error) {
      return res.status(500).json({ error: saved.error });
    }

    let finalRow = saved.row;
    if (finalRow && finalRow.connection_status === 'connected' && finalRow.show_listening_activity) {
      finalRow = (await pollSpotifyCurrentlyPlaying(finalRow, true)) ?? finalRow;
    }

    return res.json(buildSelfStatusResponse(userId, finalRow, true));
  });

  app.post('/api/spotify/disconnect', async (req, res) => {
    const auth = await authenticateOneWallRequest(req, res);
    if (!auth) return;
    const { userId } = auth;

    const env = getSpotifyServerEnv();
    if (!env.serviceRoleKey) {
      return res.status(503).json({
        error: 'Server requires SUPABASE_SERVICE_ROLE_KEY to disconnect Spotify.',
      });
    }

    const saved = await upsertSpotifyRow({
      user_id: userId,
      spotify_user_id: '',
      spotify_display_name: '',
      encrypted_access_token: '',
      encrypted_refresh_token: '',
      token_expires_at: null,
      connection_status: 'disconnected',
      last_error: '',
      ...clearedTrackFields(),
    });

    if (!saved.tableReady) {
      return res.status(503).json({ error: 'spotify_connections table not found.' });
    }
    if (saved.error) {
      return res.status(500).json({ error: saved.error });
    }

    return res.json(buildSelfStatusResponse(userId, saved.row, true));
  });

  app.get('/api/spotify/activity', async (req, res) => {
    const auth = await authenticateOneWallRequest(req, res);
    if (!auth) return;
    const { userId: requesterId } = auth;

    const env = getSpotifyServerEnv();
    if (!env.serviceRoleKey) {
      return res.json({ activities: {}, tableReady: false });
    }

    const rawUserIds = typeof req.query.userIds === 'string' ? req.query.userIds : '';
    const surface =
      req.query.surface === 'profile' ||
      req.query.surface === 'online' ||
      req.query.surface === 'messenger'
        ? req.query.surface
        : 'all';

    const requestedIds = Array.from(
      new Set(
        rawUserIds
          .split(',')
          .map((id) => id.trim())
          .filter((id) => /^[0-9a-f-]{20,64}$/i.test(id)),
      ),
    ).slice(0, 40);

    if (requestedIds.length === 0) {
      return res.json({ activities: {}, tableReady: true });
    }

    const { rows, tableReady } = await fetchSpotifyRowsBatch(requestedIds);
    if (!tableReady) {
      return res.json({ activities: {}, tableReady: false });
    }

    const refreshedRows = new Map<string, SpotifyConnectionDbRow>();
    const candidatesToPoll: SpotifyConnectionDbRow[] = [];

    for (const row of rows) {
      refreshedRows.set(row.user_id, row);
      if (row.connection_status !== 'connected' || !row.show_listening_activity) continue;
      if (row.user_id !== requesterId) {
        if (surface === 'profile' && !row.display_on_profile) continue;
        if (surface === 'online' && !row.display_in_online_list) continue;
        if (surface === 'messenger' && !row.display_in_messenger) continue;
      }
      const lastUpdated = row.activity_updated_at ? Date.parse(row.activity_updated_at) : 0;
      const lastPoll = spotifyPollTimestamps.get(row.user_id) || 0;
      if (
        Date.now() - lastPoll >= SPOTIFY_POLL_COOLDOWN_MS &&
        Date.now() - lastUpdated >= SPOTIFY_POLL_COOLDOWN_MS
      ) {
        candidatesToPoll.push(row);
      }
    }

    if (candidatesToPoll.length > 0) {
      const batch = candidatesToPoll.slice(0, 8);
      const settled = await Promise.all(batch.map((r) => pollSpotifyCurrentlyPlaying(r, false)));
      for (const updated of settled) {
        if (updated) {
          refreshedRows.set(updated.user_id, updated);
        }
      }
    }

    const activities: Record<
      string,
      {
        userId: string;
        isListening: boolean;
        track: ReturnType<typeof buildTrackActivityFromRow>;
      }
    > = {};

    for (const uid of requestedIds) {
      const row = refreshedRows.get(uid);
      if (!row || row.connection_status !== 'connected' || !row.show_listening_activity) {
        activities[uid] = { userId: uid, isListening: false, track: null };
        continue;
      }

      const isSelf = uid === requesterId;
      if (!isSelf) {
        if (surface === 'profile' && !row.display_on_profile) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (surface === 'online' && !row.display_in_online_list) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (surface === 'messenger' && !row.display_in_messenger) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (
          surface === 'all' &&
          !row.display_on_profile &&
          !row.display_in_online_list &&
          !row.display_in_messenger
        ) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
      }

      const track = buildTrackActivityFromRow(row);
      activities[uid] = {
        userId: uid,
        isListening: Boolean(track),
        track,
      };
    }

    return res.json({ activities, tableReady: true });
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

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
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
