import type {
  CreateLiveStreamResponse,
  LiveStreamRecord,
  LiveStreamSourceMode,
} from '../types/livestream';
import type { ScreenShareFps } from '../lib/screenShare';
import { buildAppPath } from '../lib/router';

const LOCAL_LIVE_STORAGE_KEY = 'onewall_live_streams_cache_v1';
const localLiveStreams = new Map<string, { stream: LiveStreamRecord; streamKey?: string }>();

function generateLocalCode(preferred?: string): string {
  const clean = (preferred ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (clean.length >= 4 && clean.length <= 24) return clean;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `LIVE-${suffix}`;
}

function generateLocalStreamKey(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let key = 'ow_live_';
  for (let i = 0; i < 24; i += 1) {
    key += chars[Math.floor(Math.random() * chars.length)];
  }
  return key;
}

function readLocalCache(): Map<string, { stream: LiveStreamRecord; streamKey?: string }> {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(LOCAL_LIVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<
          string,
          { stream: LiveStreamRecord; streamKey?: string }
        >;
        for (const [k, v] of Object.entries(parsed)) {
          if (v?.stream?.code && !localLiveStreams.has(k)) {
            localLiveStreams.set(k, v);
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return localLiveStreams;
}

function writeLocalCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, { stream: LiveStreamRecord; streamKey?: string }> = {};
    for (const [k, v] of localLiveStreams.entries()) {
      obj[k] = v;
    }
    window.sessionStorage.setItem(LOCAL_LIVE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
}

export function rememberLiveStream(stream: LiveStreamRecord, streamKey?: string): void {
  if (!stream?.code) return;
  const code = stream.code.trim().toUpperCase();
  const prev = localLiveStreams.get(code);
  localLiveStreams.set(code, {
    stream: { ...stream, code },
    streamKey: streamKey ?? prev?.streamKey,
  });
  writeLocalCache();
}

export function forgetLiveStream(code: string): void {
  const clean = code.trim().toUpperCase();
  if (!clean) return;
  localLiveStreams.delete(clean);
  writeLocalCache();
}

export function getCachedLiveStreams(): LiveStreamRecord[] {
  const map = readLocalCache();
  return Array.from(map.values())
    .map((entry) => entry.stream)
    .filter((s) => s.is_live);
}

export function getCachedLiveStreamByCode(code: string): LiveStreamRecord | null {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  return readLocalCache().get(clean)?.stream ?? null;
}

export async function fetchLiveStreams(): Promise<LiveStreamRecord[]> {
  try {
    const res = await fetch('/api/livestreams', {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return getCachedLiveStreams();
    }
    const data = (await res.json()) as { streams?: LiveStreamRecord[] };
    const serverStreams = Array.isArray(data.streams) ? data.streams : [];
    for (const s of serverStreams) {
      rememberLiveStream(s);
    }
    return serverStreams;
  } catch {
    return getCachedLiveStreams();
  }
}

export async function fetchLiveStreamByCode(code: string): Promise<LiveStreamRecord | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  try {
    const res = await fetch(`/api/livestreams/${encodeURIComponent(clean)}`, {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return getCachedLiveStreamByCode(clean);
    }
    const data = (await res.json()) as { stream?: LiveStreamRecord };
    if (data.stream) {
      rememberLiveStream(data.stream);
      return data.stream;
    }
    return getCachedLiveStreamByCode(clean);
  } catch {
    return getCachedLiveStreamByCode(clean);
  }
}

function buildLocalFallbackSession(input: {
  code?: string;
  host_id: string;
  host_name: string;
  host_avatar: string;
  host_is_owner: boolean;
  host_is_developer?: boolean;
  host_is_verified: boolean;
  title: string;
  category: string;
  source_mode: LiveStreamSourceMode;
  fps: ScreenShareFps;
  is_live?: boolean;
}): CreateLiveStreamResponse {
  const code = generateLocalCode(input.code);
  const streamKey = generateLocalStreamKey();
  const now = new Date().toISOString();
  const stream: LiveStreamRecord = {
    id: code,
    code,
    host_id: input.host_id,
    host_name: input.host_name.trim() || 'ONEWALL Creator',
    host_avatar: input.host_avatar || '',
    host_is_owner: Boolean(input.host_is_owner),
    host_is_developer: Boolean(input.host_is_developer),
    host_is_verified: Boolean(input.host_is_verified),
    title: input.title.trim() || `${input.host_name.trim() || 'ONEWALL Creator'}'s Live`,
    category: input.category.trim() || 'Just Chatting',
    source_mode: input.source_mode,
    fps: input.fps,
    is_live: input.is_live ?? true,
    obs_connected: false,
    viewer_count: 0,
    started_at: now,
    updated_at: now,
    ended_at: null,
  };
  rememberLiveStream(stream, streamKey);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    stream,
    streamKey,
    whipUrl: origin ? `${origin}/api/livestream/whip/${encodeURIComponent(code)}` : '',
    watchPath: buildAppPath({ slot: '1', section: 'live', noteId: code }),
    serverBacked: false,
  };
}

export async function createLiveStreamSession(input: {
  code?: string;
  host_id: string;
  host_name: string;
  host_avatar: string;
  host_is_owner: boolean;
  host_is_developer?: boolean;
  host_is_verified: boolean;
  title: string;
  category: string;
  source_mode: LiveStreamSourceMode;
  fps: ScreenShareFps;
  is_live?: boolean;
}): Promise<CreateLiveStreamResponse> {
  if (!input.host_id) {
    throw new Error('Sign in to start a livestream.');
  }
  try {
    const res = await fetch('/api/livestreams', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const payload = (await res.json()) as CreateLiveStreamResponse;
      if (payload?.stream?.code) {
        const enrichedStream: LiveStreamRecord = {
          ...payload.stream,
          host_is_developer: Boolean(payload.stream.host_is_developer || input.host_is_developer),
        };
        rememberLiveStream(enrichedStream, payload.streamKey);
        return { ...payload, stream: enrichedStream, serverBacked: true };
      }
    }
    if (contentType.includes('application/json') && res.status >= 400 && res.status < 500) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      if (errBody.error && res.status === 400) {
        throw new Error(errBody.error);
      }
    }
    // Fallback to P2P Supabase room signaling when Express API isn't mounted (e.g. static preview host)
    return buildLocalFallbackSession(input);
  } catch (err) {
    if (err instanceof Error && err.message === 'Sign in to start a livestream.') {
      throw err;
    }
    return buildLocalFallbackSession(input);
  }
}

export async function updateLiveStreamSession(
  code: string,
  streamKey: string,
  patch: Partial<{
    title: string;
    category: string;
    source_mode: LiveStreamSourceMode;
    fps: ScreenShareFps;
    is_live: boolean;
    obs_connected: boolean;
    viewer_count: number;
  }>,
): Promise<LiveStreamRecord | null> {
  const clean = code.trim().toUpperCase();
  if (!clean || !streamKey) return null;

  const cached = localLiveStreams.get(clean);
  if (cached) {
    const nextLocal: LiveStreamRecord = {
      ...cached.stream,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    rememberLiveStream(nextLocal, streamKey);
  }

  try {
    const res = await fetch(`/api/livestreams/${encodeURIComponent(clean)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Stream-Key': streamKey,
      },
      body: JSON.stringify(patch),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return localLiveStreams.get(clean)?.stream ?? null;
    }
    const data = (await res.json()) as { stream?: LiveStreamRecord };
    if (data.stream) {
      rememberLiveStream(data.stream, streamKey);
      return data.stream;
    }
    return localLiveStreams.get(clean)?.stream ?? null;
  } catch {
    return localLiveStreams.get(clean)?.stream ?? null;
  }
}

export async function endLiveStreamSession(code: string, streamKey: string): Promise<void> {
  const clean = code.trim().toUpperCase();
  if (!clean || !streamKey) return;
  forgetLiveStream(clean);
  try {
    await fetch(`/api/livestreams/${encodeURIComponent(clean)}/end`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Stream-Key': streamKey,
      },
      body: JSON.stringify({ streamKey }),
      keepalive: true,
    });
  } catch {
    // Ignore unload/network errors
  }
}

export async function submitWhipAnswer(
  code: string,
  streamKey: string,
  offerId: string,
  sdp: string,
): Promise<boolean> {
  const clean = code.trim().toUpperCase();
  if (!clean || !streamKey || !offerId || !sdp) return false;
  try {
    const res = await fetch(`/api/livestream/whip/${encodeURIComponent(clean)}/answer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Stream-Key': streamKey,
      },
      body: JSON.stringify({ offerId, sdp }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function buildLiveWatchUrl(slot: string, code: string): string {
  const path = buildAppPath({ slot, section: 'live', noteId: code.trim().toUpperCase() });
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function formatLiveSourceLabel(stream: Pick<LiveStreamRecord, 'source_mode' | 'fps'>): string {
  if (stream.source_mode === 'obs') return 'OBS Studio';
  if (stream.source_mode === 'screen') return `Screen · ${stream.fps} FPS`;
  return 'Camera Live';
}

export function extractLiveCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
      const parsed = new URL(trimmed, 'https://onewall.local');
      const queryCode = parsed.searchParams.get('stream') || parsed.searchParams.get('live');
      if (queryCode) return queryCode.trim().toUpperCase();
      const parts = parsed.pathname.split('/').filter(Boolean);
      const liveIdx = parts.findIndex((p) => p.toLowerCase() === 'live');
      if (liveIdx >= 0 && parts[liveIdx + 1]) {
        return decodeURIComponent(parts[liveIdx + 1]).trim().toUpperCase();
      }
    }
  } catch {
    // Fallback to raw code normalization
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}
