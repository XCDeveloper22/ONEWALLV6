import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';
import {
  DEFAULT_SPOTIFY_SETTINGS,
  type SpotifyPublicActivity,
  type SpotifySelfStatus,
  type SpotifySurface,
  type SpotifyVisibilitySettings,
} from '../types/spotify';

export const SPOTIFY_SETUP_SQL = `-- ONEWALL Spotify Listening Activity Setup SQL (Supabase PostgreSQL)
-- Run once in Supabase -> SQL Editor

create table if not exists public.spotify_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  spotify_user_id text not null default '',
  spotify_display_name text not null default '',
  encrypted_access_token text not null default '',
  encrypted_refresh_token text not null default '',
  token_expires_at timestamptz null,
  connection_status text not null default 'disconnected'
    check (connection_status in ('connected', 'disconnected', 'revoked', 'expired', 'error')),
  show_listening_activity boolean not null default true,
  display_on_profile boolean not null default true,
  display_in_online_list boolean not null default true,
  display_in_messenger boolean not null default true,
  current_track_id text not null default '',
  current_track_name text not null default '',
  current_artist_name text not null default '',
  current_album_name text not null default '',
  current_artwork_url text not null default '',
  current_track_url text not null default '',
  current_duration_ms integer not null default 0,
  current_progress_ms integer not null default 0,
  current_is_playing boolean not null default false,
  current_item_type text not null default 'track'
    check (current_item_type in ('track', 'episode')),
  activity_updated_at timestamptz null,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists spotify_connections_active_idx
  on public.spotify_connections (connection_status, show_listening_activity, current_is_playing)
  where connection_status = 'connected' and show_listening_activity = true;

create or replace function public.set_spotify_connections_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_spotify_connections_updated_at on public.spotify_connections;
create trigger trg_spotify_connections_updated_at
  before update on public.spotify_connections
  for each row
  execute function public.set_spotify_connections_updated_at();

revoke all on table public.spotify_connections from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant all on table public.spotify_connections to service_role;

grant select (
  user_id,
  spotify_user_id,
  spotify_display_name,
  connection_status,
  show_listening_activity,
  display_on_profile,
  display_in_online_list,
  display_in_messenger,
  current_track_id,
  current_track_name,
  current_artist_name,
  current_album_name,
  current_artwork_url,
  current_track_url,
  current_duration_ms,
  current_progress_ms,
  current_is_playing,
  current_item_type,
  activity_updated_at,
  updated_at
) on table public.spotify_connections to authenticated;

alter table public.spotify_connections enable row level security;

drop policy if exists "Users read own spotify metadata" on public.spotify_connections;
create policy "Users read own spotify metadata"
  on public.spotify_connections
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Members read shared active spotify listening" on public.spotify_connections;
create policy "Members read shared active spotify listening"
  on public.spotify_connections
  for select
  to authenticated
  using (
    connection_status = 'connected'
    and show_listening_activity = true
    and current_is_playing = true
  );`;

const SPOTIFY_EDGE_BASE = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/spotify-activity`;

export function isSafeSpotifyUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatSpotifyDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function isTrustedOAuthMessageOrigin(origin: string): boolean {
  if (!origin) return false;
  if (typeof window !== 'undefined' && origin === window.location.origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (host.endsWith('.run.app') ||
        host === 'onewall.online' ||
        host.endsWith('.onewall.online') ||
        host.endsWith('.supabase.co'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function getSpotifySessionContext(): Promise<{
  token: string;
  userId: string;
  headers: Record<string, string>;
}> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const userId = data.session?.user?.id || '';
  if (!token) {
    throw new Error('Please sign in to OneWall first.');
  }
  return {
    token,
    userId,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
}

export const EMPTY_SPOTIFY_SELF_STATUS: SpotifySelfStatus = {
  configured: false,
  missingSetup: [],
  tableReady: true,
  connectionStatus: 'disconnected',
  spotifyUserId: '',
  spotifyDisplayName: '',
  settings: { ...DEFAULT_SPOTIFY_SETTINGS },
  activity: null,
  lastError: null,
  updatedAt: null,
};

let preferSpotifyEdgeBackend = false;

async function callSpotifyBackendJson<T>(
  route: string,
  init: {
    method: 'GET' | 'POST' | 'PATCH';
    query?: string;
    body?: unknown;
  },
): Promise<{ ok: true; data: T } | { ok: false; unavailable: boolean; status: number; error: string }> {
  const { headers, token } = await getSpotifySessionContext();
  const suffix = init.query ? `?${init.query}` : '';

  const tryFetch = async (
    url: string,
    extraHeaders?: Record<string, string>,
  ): Promise<{ ok: true; data: T } | { ok: false; shouldFallback: boolean; status: number; error: string }> => {
    try {
      const res = await fetch(url, {
        method: init.method,
        headers: {
          ...headers,
          ...extraHeaders,
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        return {
          ok: false,
          shouldFallback: true,
          status: res.status || 404,
          error: 'Spotify backend endpoint is not reachable here.',
        };
      }
      const payload = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!res.ok || !payload) {
        return {
          ok: false,
          shouldFallback: res.status === 404 || res.status === 503,
          status: res.status,
          error:
            typeof payload?.error === 'string' && payload.error.trim()
              ? payload.error.trim()
              : `Spotify request failed (${res.status}).`,
        };
      }
      return { ok: true, data: payload };
    } catch {
      return {
        ok: false,
        shouldFallback: true,
        status: 0,
        error: 'Could not reach Spotify backend.',
      };
    }
  };

  const localUrl = `/api/spotify/${route}${suffix}`;
  const edgeUrl = `${SPOTIFY_EDGE_BASE}/${route}${suffix}`;
  const edgeHeaders = {
    apikey: SUPABASE_PUBLIC_KEY,
    Authorization: `Bearer ${token}`,
  };

  if (preferSpotifyEdgeBackend) {
    const edgeFirst = await tryFetch(edgeUrl, edgeHeaders);
    if (edgeFirst.ok) {
      return edgeFirst;
    }
    preferSpotifyEdgeBackend = false;
  }

  // 1. Try local Express /api/spotify/* first
  const localRes = await tryFetch(localUrl);
  if (localRes.ok) {
    // If Express is running without AI Studio secrets, check if Edge Function is configured
    if (route === 'me') {
      const localStatus = localRes.data as unknown as Partial<SpotifySelfStatus>;
      if (localStatus && localStatus.configured === false) {
        const edgeProbe = await tryFetch(edgeUrl, edgeHeaders);
        if (edgeProbe.ok) {
          const edgeStatus = edgeProbe.data as unknown as Partial<SpotifySelfStatus>;
          if (edgeStatus?.configured) {
            preferSpotifyEdgeBackend = true;
            return edgeProbe;
          }
        }
      }
    }
    return localRes;
  }
  if (!localRes.shouldFallback) {
    return { ok: false, unavailable: false, status: localRes.status, error: localRes.error };
  }

  // 2. Fallback to Supabase Edge Function `spotify-activity`
  const edgeRes = await tryFetch(edgeUrl, edgeHeaders);
  if (edgeRes.ok) {
    preferSpotifyEdgeBackend = true;
    return edgeRes;
  }
  return {
    ok: false,
    unavailable: edgeRes.shouldFallback,
    status: edgeRes.status,
    error: localRes.status === 503 ? localRes.error : edgeRes.error,
  };
}

async function readOwnSpotifyStatusFromSupabaseDirect(
  userId: string,
): Promise<SpotifySelfStatus> {
  if (!userId) {
    return {
      ...EMPTY_SPOTIFY_SELF_STATUS,
      configured: false,
      tableReady: false,
    };
  }
  const { data, error } = await supabase
    .from('spotify_connections')
    .select(
      'user_id,spotify_user_id,spotify_display_name,connection_status,show_listening_activity,display_on_profile,display_in_online_list,display_in_messenger,current_track_id,current_track_name,current_artist_name,current_album_name,current_artwork_url,current_track_url,current_duration_ms,current_progress_ms,current_is_playing,current_item_type,activity_updated_at,updated_at',
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    const code = (error.code || '').toUpperCase();
    const msg = (error.message || '').toLowerCase();
    const tableMissing =
      code === 'PGRST205' ||
      code === '42P01' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table');
    return {
      ...EMPTY_SPOTIFY_SELF_STATUS,
      configured: false,
      tableReady: !tableMissing,
      missingSetup: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY'],
      lastError: tableMissing
        ? null
        : 'Spotify backend service is unavailable. Ensure server secrets are configured.',
    };
  }

  const row = data as {
    spotify_user_id?: string;
    spotify_display_name?: string;
    connection_status?: SpotifySelfStatus['connectionStatus'];
    show_listening_activity?: boolean;
    display_on_profile?: boolean;
    display_in_online_list?: boolean;
    display_in_messenger?: boolean;
    updated_at?: string | null;
  } | null;

  return {
    configured: false,
    missingSetup: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY'],
    tableReady: true,
    connectionStatus: row?.connection_status ?? 'disconnected',
    spotifyUserId: row?.spotify_user_id ?? '',
    spotifyDisplayName: row?.spotify_display_name ?? '',
    settings: {
      showListeningActivity: row?.show_listening_activity ?? true,
      displayOnProfile: row?.display_on_profile ?? true,
      displayInOnlineList: row?.display_in_online_list ?? true,
      displayInMessenger: row?.display_in_messenger ?? true,
    },
    activity: null,
    lastError: null,
    updatedAt: row?.updated_at ?? null,
  };
}

export async function fetchSpotifySelfStatus(force = false): Promise<SpotifySelfStatus> {
  const { userId } = await getSpotifySessionContext();
  const res = await callSpotifyBackendJson<SpotifySelfStatus>('me', {
    method: 'GET',
    query: force ? 'force=1' : undefined,
  });

  if (res.ok) {
    return res.data;
  }
  if (res.unavailable) {
    return readOwnSpotifyStatusFromSupabaseDirect(userId);
  }
  throw new Error(res.error || 'Could not load Spotify status.');
}

export async function fetchSpotifyActivities(
  userIds: string[],
  surface: SpotifySurface,
): Promise<Record<string, SpotifyPublicActivity>> {
  const uniqueIds = Array.from(
    new Set(userIds.map((id) => id.trim()).filter(Boolean)),
  ).slice(0, 40);
  if (uniqueIds.length === 0) return {};

  try {
    const params = new URLSearchParams({
      userIds: uniqueIds.join(','),
      surface,
    });
    const res = await callSpotifyBackendJson<{
      activities?: Record<string, SpotifyPublicActivity>;
    }>('activity', {
      method: 'GET',
      query: params.toString(),
    });
    if (res.ok) {
      return res.data?.activities ?? {};
    }
  } catch {
    // Fallback below reads shared active Spotify playback directly from Supabase RLS
  }

  // Fallback: query public non-secret active listening rows directly via Supabase RLS
  try {
    const { data, error } = await supabase
      .from('spotify_connections')
      .select(
        'user_id,connection_status,show_listening_activity,display_on_profile,display_in_online_list,display_in_messenger,current_track_id,current_track_name,current_artist_name,current_album_name,current_artwork_url,current_track_url,current_duration_ms,current_progress_ms,current_is_playing,current_item_type,activity_updated_at',
      )
      .in('user_id', uniqueIds)
      .eq('connection_status', 'connected')
      .eq('show_listening_activity', true)
      .eq('current_is_playing', true);

    if (error || !Array.isArray(data)) return {};
    const out: Record<string, SpotifyPublicActivity> = {};
    for (const row of data) {
      if (!row.current_track_name) continue;
      if (surface === 'profile' && !row.display_on_profile) continue;
      if (surface === 'online' && !row.display_in_online_list) continue;
      if (surface === 'messenger' && !row.display_in_messenger) continue;
      const updatedMs = row.activity_updated_at ? Date.parse(row.activity_updated_at) : 0;
      if (!updatedMs || Date.now() - updatedMs > 150_000) continue;
      out[row.user_id] = {
        userId: row.user_id,
        isListening: true,
        track: {
          trackId: row.current_track_id || '',
          trackName: row.current_track_name,
          artistName: row.current_artist_name || '',
          albumName: row.current_album_name || '',
          artworkUrl: isSafeSpotifyUrl(row.current_artwork_url) ? row.current_artwork_url : '',
          trackUrl: isSafeSpotifyUrl(row.current_track_url) ? row.current_track_url : '',
          durationMs: row.current_duration_ms || 0,
          progressMs: row.current_progress_ms || 0,
          isPlaying: true,
          itemType: row.current_item_type === 'episode' ? 'episode' : 'track',
          updatedAt: row.activity_updated_at ?? null,
        },
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function updateSpotifyVisibilitySettings(
  patch: Partial<SpotifyVisibilitySettings>,
): Promise<SpotifySelfStatus> {
  const res = await callSpotifyBackendJson<SpotifySelfStatus>('settings', {
    method: 'PATCH',
    body: patch,
  });
  if (!res.ok) {
    throw new Error(res.error || 'Could not save Spotify settings.');
  }
  return res.data;
}

export async function disconnectSpotifyAccount(): Promise<SpotifySelfStatus> {
  const res = await callSpotifyBackendJson<SpotifySelfStatus>('disconnect', {
    method: 'POST',
    body: {},
  });
  if (!res.ok) {
    throw new Error(res.error || 'Could not disconnect Spotify.');
  }
  return res.data;
}

export async function startSpotifyConnectPopup(): Promise<{ ok: boolean; error?: string }> {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const params = new URLSearchParams();
  if (origin) {
    params.set('origin', origin);
  }
  const authRes = await callSpotifyBackendJson<{ url?: string; error?: string }>('auth-url', {
    method: 'GET',
    query: params.toString(),
  });

  if (!authRes.ok || !authRes.data?.url) {
    return {
      ok: false,
      error: authRes.ok
        ? 'Unable to start Spotify authorization.'
        : authRes.error || 'Unable to start Spotify authorization.',
    };
  }

  const width = 520;
  const height = 720;
  const left =
    typeof window !== 'undefined'
      ? Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
      : 100;
  const top =
    typeof window !== 'undefined'
      ? Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))
      : 80;

  const popup = window.open(
    authRes.data.url,
    'onewall_spotify_oauth',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
  );

  if (!popup) {
    return {
      ok: false,
      error: 'Pop-up was blocked by your browser. Please allow pop-ups for ONEWALL and try again.',
    };
  }

  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.clearInterval(pollClosed);
      window.clearTimeout(timeoutId);
    };

    const finish = (result: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthMessageOrigin(event.origin)) return;
      const data = event.data as {
        type?: string;
        ok?: boolean;
        error?: string;
      } | null;
      if (!data || data.type !== 'SPOTIFY_OAUTH_RESULT') return;
      if (data.ok) {
        finish({ ok: true });
      } else {
        finish({
          ok: false,
          error: data.error || 'Spotify authorization could not be completed.',
        });
      }
    };

    window.addEventListener('message', handleMessage);

    const pollClosed = window.setInterval(() => {
      if (popup.closed) {
        window.setTimeout(() => {
          finish({ ok: false, error: 'Spotify sign-in window closed before completing.' });
        }, 350);
      }
    }, 450);

    const timeoutId = window.setTimeout(() => {
      try {
        if (!popup.closed) popup.close();
      } catch {
        // Ignore cross-origin close error
      }
      finish({ ok: false, error: 'Spotify connection timed out. Please try again.' });
    }, 3 * 60 * 1000);
  });
}

export function useSpotifySelfStatus(userId: string) {
  const [status, setStatus] = useState<SpotifySelfStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (force = false) => {
      if (!userId) return null;
      setIsLoading(true);
      try {
        const next = await fetchSpotifySelfStatus(force);
        setStatus(next);
        setError(null);
        return next;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not check Spotify status.';
        setError(msg);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    void refresh(false);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void refresh(false);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refresh]);

  useEffect(() => {
    if (!userId) return;
    if (status?.connectionStatus !== 'connected' || !status.settings.showListeningActivity) {
      return;
    }

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void refresh(false);
    };

    const intervalId = window.setInterval(tick, 24_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, status?.connectionStatus, status?.settings.showListeningActivity, refresh]);

  const connect = useCallback(async () => {
    if (isMutating) return { ok: false, error: 'Spotify request already in progress.' };
    setIsMutating(true);
    try {
      const result = await startSpotifyConnectPopup();
      if (result.ok) {
        await refresh(true);
      }
      return result;
    } finally {
      setIsMutating(false);
    }
  }, [isMutating, refresh]);

  const disconnect = useCallback(async () => {
    if (isMutating) return null;
    setIsMutating(true);
    try {
      const next = await disconnectSpotifyAccount();
      setStatus(next);
      setError(null);
      return next;
    } finally {
      setIsMutating(false);
    }
  }, [isMutating]);

  const updateSettings = useCallback(
    async (patch: Partial<SpotifyVisibilitySettings>) => {
      if (isMutating) return null;
      setIsMutating(true);
      try {
        const next = await updateSpotifyVisibilitySettings(patch);
        setStatus(next);
        setError(null);
        return next;
      } finally {
        setIsMutating(false);
      }
    },
    [isMutating],
  );

  return {
    status,
    isLoading,
    isMutating,
    error,
    refresh,
    connect,
    disconnect,
    updateSettings,
  };
}

export function useSpotifyActivities(userIds: string[], surface: SpotifySurface) {
  const [activities, setActivities] = useState<Record<string, SpotifyPublicActivity>>({});
  const idsKey = useMemo(() => {
    const normalized = Array.from(
      new Set(userIds.map((id) => id.trim()).filter(Boolean)),
    )
      .slice(0, 40)
      .sort();
    return normalized.join(',');
  }, [userIds]);

  const latestIdsRef = useRef<string[]>([]);
  latestIdsRef.current = idsKey ? idsKey.split(',') : [];

  const refreshActivities = useCallback(
    async (overrideIds?: string[]) => {
      const ids = overrideIds && overrideIds.length > 0 ? overrideIds : latestIdsRef.current;
      if (ids.length === 0) return;
      const fetched = await fetchSpotifyActivities(ids, surface);
      if (Object.keys(fetched).length > 0) {
        setActivities((prev) => ({
          ...prev,
          ...fetched,
        }));
      }
    },
    [surface],
  );

  useEffect(() => {
    if (!idsKey) return;
    void refreshActivities(idsKey.split(','));
  }, [idsKey, refreshActivities]);

  useEffect(() => {
    if (!idsKey) return;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void refreshActivities();
    };
    const intervalId = window.setInterval(poll, 22_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshActivities();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [idsKey, refreshActivities]);

  return {
    activities,
    refreshActivities,
  };
}
