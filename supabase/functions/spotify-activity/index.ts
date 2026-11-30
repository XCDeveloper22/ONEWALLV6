import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SPOTIFY_REQUIRED_SCOPES =
  "user-read-currently-playing user-read-playback-state";
const SPOTIFY_POLL_COOLDOWN_MS = 18_000;
const SPOTIFY_FORCE_COOLDOWN_MS = 3_000;
const SPOTIFY_STALE_ACTIVITY_MS = 150_000;

interface SpotifyConnectionDbRow {
  user_id: string;
  spotify_user_id: string;
  spotify_display_name: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string;
  token_expires_at: string | null;
  connection_status:
    | "connected"
    | "disconnected"
    | "revoked"
    | "expired"
    | "error";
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
  current_item_type: "track" | "episode";
  activity_updated_at: string | null;
  last_error: string;
  updated_at: string | null;
}

const ALLOWED_STATIC_ORIGINS = new Set<string>([
  "https://onewall.online",
  "https://www.onewall.online",
  "https://supabase.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function resolveAllowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const customOrigin = Deno.env.get("ALLOWED_ORIGIN")?.trim();
  if (customOrigin && origin === customOrigin) return origin;
  if (ALLOWED_STATIC_ORIGINS.has(origin)) return origin;
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === "https:" &&
      (parsed.hostname.endsWith(".onewall.online") ||
        parsed.hostname.endsWith(".run.app") ||
        parsed.hostname.endsWith(".vercel.app") ||
        parsed.hostname.endsWith(".supabase.com") ||
        parsed.hostname.endsWith(".supabase.co"))
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = resolveAllowedOrigin(origin);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function getEnv() {
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").trim().replace(/\/+$/, "");
  const supabaseAnonKey = (Deno.env.get("SUPABASE_ANON_KEY") || "").trim();
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  const clientId = (Deno.env.get("SPOTIFY_CLIENT_ID") || "").trim();
  const clientSecret = (Deno.env.get("SPOTIFY_CLIENT_SECRET") || "").trim();
  const encSecret =
    (Deno.env.get("SPOTIFY_TOKEN_ENCRYPTION_KEY") || "").trim() ||
    clientSecret ||
    serviceRoleKey;

  const missingSetup: string[] = [];
  if (!clientId) missingSetup.push("SPOTIFY_CLIENT_ID");
  if (!clientSecret) missingSetup.push("SPOTIFY_CLIENT_SECRET");
  if (!serviceRoleKey) missingSetup.push("SUPABASE_SERVICE_ROLE_KEY");

  return {
    supabaseUrl,
    supabaseAnonKey,
    serviceRoleKey,
    clientId,
    clientSecret,
    encSecret,
    configured: missingSetup.length === 0,
    missingSetup,
  };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64: string): string {
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const normalized = b64.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(normalized);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function deriveHmacKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`state:${secret}`),
  );
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function encryptToken(plain: string, secret: string): Promise<string> {
  if (!plain) return "";
  const key = await deriveAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(plain),
    ),
  );
  const tagStart = sealed.length - 16;
  const ciphertext = sealed.slice(0, tagStart);
  const authTag = sealed.slice(tagStart);
  return `v1:${toHex(iv)}:${toHex(authTag)}:${toHex(ciphertext)}`;
}

async function decryptToken(encoded: string, secret: string): Promise<string | null> {
  if (!encoded || !encoded.startsWith("v1:")) return null;
  const parts = encoded.split(":");
  if (parts.length !== 4) return null;
  try {
    const iv = fromHex(parts[1]);
    const authTag = fromHex(parts[2]);
    const ciphertext = fromHex(parts[3]);
    const combined = new Uint8Array(ciphertext.length + authTag.length);
    combined.set(ciphertext, 0);
    combined.set(authTag, ciphertext.length);
    const key = await deriveAesKey(secret);
    const plainBytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      combined,
    );
    const text = new TextDecoder().decode(plainBytes);
    return text || null;
  } catch {
    return null;
  }
}

async function signStatePayload(
  payload: { userId: string; redirectUri: string; exp: number },
  secret: string,
): Promise<string> {
  const encoded = toBase64Url(JSON.stringify(payload));
  const key = await deriveHmacKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)),
  );
  return `${encoded}.${toHex(sig)}`;
}

async function verifyStatePayload(
  rawState: string,
  secret: string,
): Promise<{ userId: string; redirectUri: string; exp: number } | null> {
  const dot = rawState.indexOf(".");
  if (dot <= 0) return null;
  const encoded = rawState.slice(0, dot);
  const sigHex = rawState.slice(dot + 1);
  if (!encoded || !sigHex || sigHex.length % 2 !== 0) return null;
  try {
    const key = await deriveHmacKey(secret);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      fromHex(sigHex),
      new TextEncoder().encode(encoded),
    );
    if (!ok) return null;
    const parsed = JSON.parse(fromBase64Url(encoded)) as {
      userId?: string;
      redirectUri?: string;
      exp?: number;
    };
    if (
      !parsed?.userId ||
      !parsed?.redirectUri ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      redirectUri: parsed.redirectUri,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function sanitizeSpotifyHttpUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function clearedTrackFields(): Partial<SpotifyConnectionDbRow> {
  return {
    current_track_id: "",
    current_track_name: "",
    current_artist_name: "",
    current_album_name: "",
    current_artwork_url: "",
    current_track_url: "",
    current_duration_ms: 0,
    current_progress_ms: 0,
    current_is_playing: false,
    current_item_type: "track",
    activity_updated_at: new Date().toISOString(),
  };
}

function isRowActivityFresh(row: SpotifyConnectionDbRow): boolean {
  if (row.connection_status !== "connected") return false;
  if (!row.show_listening_activity || !row.current_is_playing) return false;
  if (!row.current_track_name.trim()) return false;
  const updatedMs = row.activity_updated_at
    ? Date.parse(row.activity_updated_at)
    : 0;
  if (!updatedMs || Number.isNaN(updatedMs)) return false;
  const ageMs = Date.now() - updatedMs;
  if (ageMs > SPOTIFY_STALE_ACTIVITY_MS) return false;
  if (row.current_duration_ms > 0) {
    const remainingMs = Math.max(
      0,
      row.current_duration_ms - (row.current_progress_ms || 0),
    );
    if (ageMs > remainingMs + 45_000) return false;
  }
  return true;
}

function buildTrackActivityFromRow(row: SpotifyConnectionDbRow) {
  if (!isRowActivityFresh(row)) return null;
  const updatedMs = row.activity_updated_at
    ? Date.parse(row.activity_updated_at)
    : Date.now();
  const elapsedMs = Math.max(0, Date.now() - updatedMs);
  const liveProgress =
    row.current_duration_ms > 0
      ? Math.min(
          row.current_duration_ms,
          (row.current_progress_ms || 0) + elapsedMs,
        )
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
    itemType:
      row.current_item_type === "episode"
        ? ("episode" as const)
        : ("track" as const),
    updatedAt: row.activity_updated_at,
  };
}

function buildSelfStatusResponse(
  userId: string,
  row: SpotifyConnectionDbRow | null,
  tableReady: boolean,
  explicitError?: string | null,
) {
  const env = getEnv();
  return {
    configured: env.configured,
    missingSetup: env.missingSetup,
    tableReady,
    connectionStatus: row?.connection_status ?? "disconnected",
    spotifyUserId: row?.spotify_user_id ?? "",
    spotifyDisplayName: row?.spotify_display_name ?? "",
    settings: {
      showListeningActivity: row?.show_listening_activity ?? true,
      displayOnProfile: row?.display_on_profile ?? true,
      displayInOnlineList: row?.display_in_online_list ?? true,
      displayInMessenger: row?.display_in_messenger ?? true,
    },
    activity:
      row && row.user_id === userId ? buildTrackActivityFromRow(row) : null,
    lastError: explicitError ?? (row?.last_error ? row.last_error : null),
    updatedAt: row?.updated_at ?? null,
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || "").toUpperCase();
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    (msg.includes("spotify_connections") && msg.includes("does not exist")) ||
    msg.includes("could not find the table")
  );
}

function renderCallbackHtml(ok: boolean, message: string): string {
  const safePayload = JSON.stringify({
    type: "SPOTIFY_OAUTH_RESULT",
    ok,
    error: ok ? undefined : message,
  }).replace(/</g, "\\u003c");
  const escapedText = message
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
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
      <h1>${ok ? "Spotify Connected to ONEWALL" : "Spotify Connection Failed"}</h1>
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
            setTimeout(function () { window.location.href = 'https://www.onewall.online/'; }, 1200);
          }
        } catch (e) {
          setTimeout(function () { window.close(); }, 500);
        }
      })();
    </script>
  </body>
</html>`;
}

async function refreshAccessToken(
  adminClient: ReturnType<typeof createClient>,
  row: SpotifyConnectionDbRow,
  env: ReturnType<typeof getEnv>,
): Promise<{ accessToken: string | null; updatedRow: SpotifyConnectionDbRow }> {
  const refreshToken = await decryptToken(row.encrypted_refresh_token, env.encSecret);
  if (!refreshToken) {
    const { data } = await adminClient
      .from("spotify_connections")
      .update({
        ...clearedTrackFields(),
        encrypted_access_token: "",
        encrypted_refresh_token: "",
        token_expires_at: null,
        connection_status: "expired",
        last_error: "Your Spotify session expired. Reconnect Spotify to resume.",
      })
      .eq("user_id", row.user_id)
      .select("*")
      .maybeSingle();
    return {
      accessToken: null,
      updatedRow: (data as SpotifyConnectionDbRow | null) ?? row,
    };
  }

  const basicAuth = btoa(`${env.clientId}:${env.clientSecret}`);
  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!tokenRes.ok) {
    if (tokenRes.status === 400 || tokenRes.status === 401) {
      const { data } = await adminClient
        .from("spotify_connections")
        .update({
          ...clearedTrackFields(),
          encrypted_access_token: "",
          encrypted_refresh_token: "",
          token_expires_at: null,
          connection_status: "revoked",
          last_error: "Spotify permissions were revoked or expired. Reconnect Spotify.",
        })
        .eq("user_id", row.user_id)
        .select("*")
        .maybeSingle();
      return {
        accessToken: null,
        updatedRow: (data as SpotifyConnectionDbRow | null) ?? row,
      };
    }
    return { accessToken: null, updatedRow: row };
  }

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  } | null;

  if (!tokenJson?.access_token) {
    return { accessToken: null, updatedRow: row };
  }

  const expiresInSec = Math.max(60, Number(tokenJson.expires_in) || 3600);
  const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();
  const nextEncryptedAccess = await encryptToken(tokenJson.access_token, env.encSecret);
  const nextEncryptedRefresh = tokenJson.refresh_token?.trim()
    ? await encryptToken(tokenJson.refresh_token.trim(), env.encSecret)
    : row.encrypted_refresh_token;

  const { data } = await adminClient
    .from("spotify_connections")
    .update({
      encrypted_access_token: nextEncryptedAccess,
      encrypted_refresh_token: nextEncryptedRefresh,
      token_expires_at: expiresAtIso,
      connection_status: "connected",
      last_error: "",
    })
    .eq("user_id", row.user_id)
    .select("*")
    .maybeSingle();

  return {
    accessToken: tokenJson.access_token,
    updatedRow: (data as SpotifyConnectionDbRow | null) ?? {
      ...row,
      token_expires_at: expiresAtIso,
      connection_status: "connected",
      last_error: "",
    },
  };
}

async function pollCurrentlyPlaying(
  adminClient: ReturnType<typeof createClient>,
  row: SpotifyConnectionDbRow,
  env: ReturnType<typeof getEnv>,
  force = false,
): Promise<SpotifyConnectionDbRow> {
  if (row.connection_status !== "connected" || !row.show_listening_activity) {
    return row;
  }

  const lastUpdated = row.activity_updated_at
    ? Date.parse(row.activity_updated_at)
    : 0;
  const cooldown = force ? SPOTIFY_FORCE_COOLDOWN_MS : SPOTIFY_POLL_COOLDOWN_MS;
  if (lastUpdated && Date.now() - lastUpdated < cooldown) {
    return row;
  }

  let workingRow = row;
  let accessToken = await decryptToken(workingRow.encrypted_access_token, env.encSecret);
  const expiresMs = workingRow.token_expires_at
    ? Date.parse(workingRow.token_expires_at)
    : 0;

  if (!accessToken || !expiresMs || Date.now() >= expiresMs - 60_000) {
    const refreshed = await refreshAccessToken(adminClient, workingRow, env);
    accessToken = refreshed.accessToken;
    workingRow = refreshed.updatedRow;
    if (!accessToken) return workingRow;
  }

  const callSpotify = (token: string) =>
    fetch(
      "https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode",
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

  let spotifyRes = await callSpotify(accessToken);
  if (spotifyRes.status === 401) {
    const refreshed = await refreshAccessToken(adminClient, workingRow, env);
    accessToken = refreshed.accessToken;
    workingRow = refreshed.updatedRow;
    if (!accessToken) return workingRow;
    spotifyRes = await callSpotify(accessToken);
  }

  if (spotifyRes.status === 401) {
    const { data } = await adminClient
      .from("spotify_connections")
      .update({
        ...clearedTrackFields(),
        encrypted_access_token: "",
        encrypted_refresh_token: "",
        token_expires_at: null,
        connection_status: "revoked",
        last_error: "Spotify authorization expired or was revoked. Reconnect Spotify.",
      })
      .eq("user_id", workingRow.user_id)
      .select("*")
      .maybeSingle();
    return (data as SpotifyConnectionDbRow | null) ?? workingRow;
  }

  if (spotifyRes.status === 204) {
    const { data } = await adminClient
      .from("spotify_connections")
      .update({ ...clearedTrackFields(), last_error: "" })
      .eq("user_id", workingRow.user_id)
      .select("*")
      .maybeSingle();
    return (data as SpotifyConnectionDbRow | null) ?? workingRow;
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
      show?: {
        name?: string;
        publisher?: string;
        images?: Array<{ url?: string }>;
      };
    } | null;
  } | null;

  if (!payload || !payload.item || payload.is_playing !== true) {
    const { data } = await adminClient
      .from("spotify_connections")
      .update({ ...clearedTrackFields(), last_error: "" })
      .eq("user_id", workingRow.user_id)
      .select("*")
      .maybeSingle();
    return (data as SpotifyConnectionDbRow | null) ?? workingRow;
  }

  const item = payload.item;
  const itemType: "track" | "episode" =
    payload.currently_playing_type === "episode" ? "episode" : "track";
  const trackName =
    typeof item.name === "string" ? item.name.trim().slice(0, 180) : "";
  if (!trackName) {
    return workingRow;
  }

  const artistName =
    itemType === "episode"
      ? (item.show?.publisher || item.show?.name || "Spotify Podcast")
          .trim()
          .slice(0, 180)
      : (Array.isArray(item.artists)
          ? item.artists
              .map((a) => (typeof a?.name === "string" ? a.name.trim() : ""))
              .filter(Boolean)
              .join(", ")
          : ""
        ).slice(0, 180) || "Unknown Artist";

  const albumName =
    itemType === "episode"
      ? (item.show?.name || "").trim().slice(0, 180)
      : (item.album?.name || "").trim().slice(0, 180);

  const artworkUrl = sanitizeSpotifyHttpUrl(
    item.album?.images?.[0]?.url ||
      item.images?.[0]?.url ||
      item.show?.images?.[0]?.url ||
      "",
  );
  const trackUrl = sanitizeSpotifyHttpUrl(item.external_urls?.spotify || "");
  const durationMs = Math.max(0, Math.round(Number(item.duration_ms) || 0));
  const progressMs = Math.max(
    0,
    Math.min(
      durationMs || Number.MAX_SAFE_INTEGER,
      Math.round(Number(payload.progress_ms) || 0),
    ),
  );

  const { data } = await adminClient
    .from("spotify_connections")
    .update({
      current_track_id: typeof item.id === "string" ? item.id.slice(0, 120) : "",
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
      last_error: "",
    })
    .eq("user_id", workingRow.user_id)
    .select("*")
    .maybeSingle();

  return (data as SpotifyConnectionDbRow | null) ?? workingRow;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const pathTail = url.pathname.replace(/^.*\/spotify-activity\/?/, "").replace(/\/+$/, "");
  const route = pathTail || url.searchParams.get("action") || "me";
  const env = getEnv();

  // OAuth callback from Spotify popup (browser navigation, no Bearer header)
  if (req.method === "GET" && route === "callback") {
    const rawError = url.searchParams.get("error") || "";
    const rawCode = url.searchParams.get("code") || "";
    const rawState = url.searchParams.get("state") || "";

    if (rawError) {
      const msg =
        rawError === "access_denied"
          ? "Spotify authorization was cancelled."
          : `Spotify returned an error: ${rawError}`;
      return new Response(renderCallbackHtml(false, msg), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (!env.configured) {
      return new Response(
        renderCallbackHtml(false, "Spotify secrets are not configured in Supabase Edge Function Secrets yet."),
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    const verifiedState = await verifyStatePayload(rawState, env.encSecret);
    if (!verifiedState || !rawCode) {
      return new Response(
        renderCallbackHtml(false, "Invalid or expired Spotify authorization session. Please try again."),
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    const basicAuth = btoa(`${env.clientId}:${env.clientSecret}`);
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: rawCode,
        redirect_uri: verifiedState.redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => "");
      return new Response(
        renderCallbackHtml(
          false,
          errText.includes("redirect_uri")
            ? "Redirect URI mismatch in Spotify Developer Dashboard."
            : "Could not complete Spotify token exchange.",
        ),
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    } | null;

    if (!tokenJson?.access_token || !tokenJson?.refresh_token) {
      return new Response(
        renderCallbackHtml(false, "Spotify did not issue a valid access session."),
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    let spotifyUserId = "";
    let spotifyDisplayName = "";
    try {
      const meRes = await fetch("https://api.spotify.com/v1/me", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (meRes.ok) {
        const meJson = (await meRes.json()) as { id?: string; display_name?: string };
        spotifyUserId = typeof meJson.id === "string" ? meJson.id.trim().slice(0, 120) : "";
        spotifyDisplayName =
          typeof meJson.display_name === "string" && meJson.display_name.trim()
            ? meJson.display_name.trim().slice(0, 120)
            : spotifyUserId;
      }
    } catch {
      // Optional display metadata
    }

    const adminClient = createClient(env.supabaseUrl, env.serviceRoleKey);
    const expiresInSec = Math.max(60, Number(tokenJson.expires_in) || 3600);
    const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

    const { data, error } = await adminClient
      .from("spotify_connections")
      .upsert(
        {
          user_id: verifiedState.userId,
          spotify_user_id: spotifyUserId,
          spotify_display_name: spotifyDisplayName,
          encrypted_access_token: await encryptToken(tokenJson.access_token, env.encSecret),
          encrypted_refresh_token: await encryptToken(tokenJson.refresh_token, env.encSecret),
          token_expires_at: expiresAtIso,
          connection_status: "connected",
          last_error: "",
        },
        { onConflict: "user_id" },
      )
      .select("*")
      .single();

    if (error) {
      return new Response(
        renderCallbackHtml(
          false,
          isMissingTableError(error)
            ? "Supabase table spotify_connections is missing. Run supabase_spotify.sql first."
            : error.message || "Could not store Spotify connection.",
        ),
        { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    await pollCurrentlyPlaying(adminClient, data as SpotifyConnectionDbRow, env, true);
    return new Response(
      renderCallbackHtml(true, "This window will close automatically."),
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  // All remaining routes require an authenticated Supabase OneWall user
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ error: "Please sign in to OneWall first." }, 401, corsHeaders);
  }
  const accessToken = authHeader.slice(7).trim();
  const userClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
  const userId = authData?.user?.id || "";
  if (authError || !userId) {
    return jsonResponse({ error: "Your OneWall session expired. Please sign in again." }, 401, corsHeaders);
  }

  if (req.method === "GET" && route === "auth-url") {
    if (!env.configured) {
      return jsonResponse(
        {
          error: `Spotify integration requires secrets: ${env.missingSetup.join(", ")}`,
          missingSetup: env.missingSetup,
        },
        503,
        corsHeaders,
      );
    }
    const redirectUri = `${env.supabaseUrl}/functions/v1/spotify-activity/callback`;
    const state = await signStatePayload(
      { userId, redirectUri, exp: Date.now() + 10 * 60 * 1000 },
      env.encSecret,
    );
    const params = new URLSearchParams({
      client_id: env.clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: SPOTIFY_REQUIRED_SCOPES,
      state,
      show_dialog: "true",
    });
    return jsonResponse(
      {
        url: `https://accounts.spotify.com/authorize?${params.toString()}`,
        redirectUri,
      },
      200,
      corsHeaders,
    );
  }

  if (!env.serviceRoleKey) {
    return jsonResponse(buildSelfStatusResponse(userId, null, false), 200, corsHeaders);
  }

  const adminClient = createClient(env.supabaseUrl, env.serviceRoleKey);

  if (req.method === "GET" && route === "me") {
    const force = url.searchParams.get("force") === "1";
    const { data, error } = await adminClient
      .from("spotify_connections")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        return jsonResponse(buildSelfStatusResponse(userId, null, false), 200, corsHeaders);
      }
      return jsonResponse(
        buildSelfStatusResponse(userId, null, true, error.message),
        200,
        corsHeaders,
      );
    }

    let currentRow = (data as SpotifyConnectionDbRow | null) ?? null;
    if (
      currentRow &&
      currentRow.connection_status === "connected" &&
      currentRow.show_listening_activity &&
      env.configured
    ) {
      currentRow = await pollCurrentlyPlaying(adminClient, currentRow, env, force);
    }
    return jsonResponse(buildSelfStatusResponse(userId, currentRow, true), 200, corsHeaders);
  }

  if (req.method === "PATCH" && route === "settings") {
    const body = (await req.json().catch(() => ({}))) as {
      showListeningActivity?: unknown;
      displayOnProfile?: unknown;
      displayInOnlineList?: unknown;
      displayInMessenger?: unknown;
    };

    const patch: Partial<SpotifyConnectionDbRow> & { user_id: string } = {
      user_id: userId,
    };
    if (typeof body.showListeningActivity === "boolean") {
      patch.show_listening_activity = body.showListeningActivity;
      if (!body.showListeningActivity) {
        Object.assign(patch, clearedTrackFields());
      }
    }
    if (typeof body.displayOnProfile === "boolean") {
      patch.display_on_profile = body.displayOnProfile;
    }
    if (typeof body.displayInOnlineList === "boolean") {
      patch.display_in_online_list = body.displayInOnlineList;
    }
    if (typeof body.displayInMessenger === "boolean") {
      patch.display_in_messenger = body.displayInMessenger;
    }

    const { data, error } = await adminClient
      .from("spotify_connections")
      .upsert(patch, { onConflict: "user_id" })
      .select("*")
      .single();

    if (error) {
      return jsonResponse(
        { error: error.message || "Could not save Spotify settings." },
        isMissingTableError(error) ? 503 : 500,
        corsHeaders,
      );
    }

    let finalRow = data as SpotifyConnectionDbRow;
    if (
      finalRow.connection_status === "connected" &&
      finalRow.show_listening_activity &&
      env.configured
    ) {
      finalRow = await pollCurrentlyPlaying(adminClient, finalRow, env, true);
    }
    return jsonResponse(buildSelfStatusResponse(userId, finalRow, true), 200, corsHeaders);
  }

  if (req.method === "POST" && route === "disconnect") {
    const { data, error } = await adminClient
      .from("spotify_connections")
      .upsert(
        {
          user_id: userId,
          spotify_user_id: "",
          spotify_display_name: "",
          encrypted_access_token: "",
          encrypted_refresh_token: "",
          token_expires_at: null,
          connection_status: "disconnected",
          last_error: "",
          ...clearedTrackFields(),
        },
        { onConflict: "user_id" },
      )
      .select("*")
      .single();

    if (error) {
      return jsonResponse(
        { error: error.message || "Could not disconnect Spotify." },
        isMissingTableError(error) ? 503 : 500,
        corsHeaders,
      );
    }
    return jsonResponse(
      buildSelfStatusResponse(userId, data as SpotifyConnectionDbRow, true),
      200,
      corsHeaders,
    );
  }

  if (req.method === "GET" && route === "activity") {
    const rawIds = url.searchParams.get("userIds") || "";
    const surface = url.searchParams.get("surface") || "all";
    const requestedIds = Array.from(
      new Set(
        rawIds
          .split(",")
          .map((id) => id.trim())
          .filter((id) => /^[0-9a-f-]{20,64}$/i.test(id)),
      ),
    ).slice(0, 40);

    if (requestedIds.length === 0) {
      return jsonResponse({ activities: {}, tableReady: true }, 200, corsHeaders);
    }

    const { data, error } = await adminClient
      .from("spotify_connections")
      .select("*")
      .in("user_id", requestedIds);

    if (error) {
      return jsonResponse(
        { activities: {}, tableReady: !isMissingTableError(error) },
        200,
        corsHeaders,
      );
    }

    const rows = (data as SpotifyConnectionDbRow[] | null) ?? [];
    const refreshedMap = new Map<string, SpotifyConnectionDbRow>();
    const toPoll: SpotifyConnectionDbRow[] = [];

    for (const row of rows) {
      refreshedMap.set(row.user_id, row);
      if (row.connection_status !== "connected" || !row.show_listening_activity || !env.configured) {
        continue;
      }
      if (row.user_id !== userId) {
        if (surface === "profile" && !row.display_on_profile) continue;
        if (surface === "online" && !row.display_in_online_list) continue;
        if (surface === "messenger" && !row.display_in_messenger) continue;
      }
      const lastUpdated = row.activity_updated_at
        ? Date.parse(row.activity_updated_at)
        : 0;
      if (!lastUpdated || Date.now() - lastUpdated >= SPOTIFY_POLL_COOLDOWN_MS) {
        toPoll.push(row);
      }
    }

    if (toPoll.length > 0) {
      const settled = await Promise.all(
        toPoll.slice(0, 8).map((r) => pollCurrentlyPlaying(adminClient, r, env, false)),
      );
      for (const updated of settled) {
        refreshedMap.set(updated.user_id, updated);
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
      const row = refreshedMap.get(uid);
      if (!row || row.connection_status !== "connected" || !row.show_listening_activity) {
        activities[uid] = { userId: uid, isListening: false, track: null };
        continue;
      }
      if (uid !== userId) {
        if (surface === "profile" && !row.display_on_profile) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (surface === "online" && !row.display_in_online_list) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (surface === "messenger" && !row.display_in_messenger) {
          activities[uid] = { userId: uid, isListening: false, track: null };
          continue;
        }
        if (
          surface === "all" &&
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

    return jsonResponse({ activities, tableReady: true }, 200, corsHeaders);
  }

  return jsonResponse({ error: "Unsupported Spotify route." }, 404, corsHeaders);
});
