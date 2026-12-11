import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { type FunctionDeclaration, GoogleGenAI, Type } from "npm:@google/genai@latest";

type VoiceActionName =
  | "session_get"
  | "session_clear"
  | "voice"
  | "confirm"
  | "transcribe"
  | "tts";

type PendingActionType =
  | "publish_announcement"
  | "delete_content"
  | "resolve_report"
  | "restrict_user"
  | "toggle_site_mode"
  | "broadcast_alert";

interface AdminVoiceTurn {
  id: string;
  role: "user" | "model";
  text: string;
  createdAt: string;
  toolsUsed?: string[];
}

interface PendingAdminAction {
  confirmationId: string;
  actionType: PendingActionType;
  permission: string;
  riskLevel: "medium" | "high";
  title: string;
  summary: string;
  targetLabel: string;
  payload: Record<string, unknown>;
  createdAt: string;
  expiresAtMs: number;
}

interface AdminAiAuditEntry {
  id: string;
  adminUserId: string;
  adminEmail: string;
  action: string;
  permission: string;
  target: string;
  outcome: "executed" | "pending_confirmation" | "cancelled" | "denied";
  details: string;
  createdAt: string;
}

interface AdminSessionState {
  history: AdminVoiceTurn[];
  pendingActions: PendingAdminAction[];
  auditLogs: AdminAiAuditEntry[];
  consumedConfirmIds: Set<string>;
}

const VOICE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;
const TRANSCRIBE_MODELS = [
  "gemini-3.5-transcribe",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
] as const;
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const ALLOWED_VOICES = new Set(["Kore", "Fenrir", "Zephyr", "Puck", "Charon"]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
]);

const MAX_BODY_BYTES = 11_000_000; // supports base64 audio up to ~8MB
const MAX_AUDIO_BASE64_CHARS = 10_800_000;
const MAX_TTS_TEXT_CHARS = 1_500;
const MAX_MESSAGE_CHARS = 2_000;
const CONFIRMATION_TTL_MS = 10 * 60_000;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const RATE_LIMIT_IP_MAX_REQUESTS = 45;
const rateLimitBuckets = new Map<string, number[]>();
const adminSessions = new Map<string, AdminSessionState>();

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

  const customOrigins = [
    ...(Deno.env.get("ALLOWED_ORIGIN") ?? "").split(","),
    ...(Deno.env.get("ALLOWED_ORIGINS") ?? "").split(","),
  ]
    .map((item) => item.trim())
    .filter(Boolean);
  if (customOrigins.includes(origin)) {
    return origin;
  }

  if (ALLOWED_STATIC_ORIGINS.has(origin)) {
    return origin;
  }

  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) ||
      (parsed.protocol === "https:" &&
        (parsed.hostname.endsWith(".onewall.online") ||
          parsed.hostname.endsWith(".pages.dev") ||
          parsed.hostname.endsWith(".run.app") ||
          parsed.hostname.endsWith(".supabase.com") ||
          parsed.hostname.endsWith(".supabase.co")))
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
      "authorization, x-client-info, apikey, content-type, x-requested-with",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers": "Retry-After, X-RateLimit-Remaining",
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
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp ? realIp.slice(0, 64) : "unknown";
}

function checkSlidingBucket(
  bucketKey: string,
  maxRequests: number,
): {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (rateLimitBuckets.size > 1000) {
    for (const [key, timestamps] of rateLimitBuckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) rateLimitBuckets.delete(key);
      else rateLimitBuckets.set(key, active);
    }
  }

  const recent = (rateLimitBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    rateLimitBuckets.set(bucketKey, recent);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  rateLimitBuckets.set(bucketKey, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

function checkRateLimit(userId: string, clientIp: string) {
  const userCheck = checkSlidingBucket(`user:${userId}`, RATE_LIMIT_MAX_REQUESTS);
  if (!userCheck.allowed) return userCheck;

  if (clientIp && clientIp !== "unknown") {
    const ipCheck = checkSlidingBucket(`ip:${clientIp}`, RATE_LIMIT_IP_MAX_REQUESTS);
    if (!ipCheck.allowed) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: ipCheck.retryAfterSeconds,
      };
    }
  }
  return userCheck;
}

function sanitizeServerLogMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const configuredKey = (Deno.env.get("AI_API_KEY") ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
  let redacted = raw
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, "[REDACTED_KEY]")
    .replace(/sk-(?:or-|ant-|proj-)?[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED]");
  if (configuredKey.length > 6) {
    redacted = redacted.split(configuredKey).join("[REDACTED_KEY]");
  }
  return redacted.slice(0, 240);
}

function extractErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const candidate = err as {
    status?: unknown;
    code?: unknown;
    error?: { code?: unknown; status?: unknown };
    response?: { status?: unknown };
  };
  for (const val of [
    candidate.status,
    candidate.code,
    candidate.error?.code,
    candidate.response?.status,
  ]) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function isPermanentAuthOrConfigError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  if (status === 401 || status === 403) return true;
  if (
    msg.includes("api_key_invalid") ||
    msg.includes("api key not valid") ||
    msg.includes("invalid api key") ||
    msg.includes("api key expired") ||
    msg.includes("permission_denied") ||
    msg.includes("unauthenticated") ||
    msg.includes("requests from referer") ||
    msg.includes("referer") ||
    msg.includes("has not been used in project") ||
    msg.includes("api is not enabled") ||
    msg.includes("billing")
  ) {
    return true;
  }
  if (
    status === 400 &&
    (msg.includes("api key") || msg.includes("api_key") || msg.includes("key"))
  ) {
    return true;
  }
  return false;
}

function isModelNotFoundError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status === 404) return true;
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("not_found") ||
    msg.includes("not found") ||
    msg.includes("is not supported") ||
    msg.includes("unknown model")
  );
}

function getOrCreateSession(userId: string): AdminSessionState {
  let state = adminSessions.get(userId);
  if (!state) {
    state = {
      history: [],
      pendingActions: [],
      auditLogs: [],
      consumedConfirmIds: new Set(),
    };
    adminSessions.set(userId, state);
  }
  const now = Date.now();
  state.pendingActions = state.pendingActions.filter((p) => p.expiresAtMs > now);
  return state;
}

function toBase64Url(bytes: Uint8Array): string {
  const bin = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function getHmacCryptoKey(secretMaterial: string): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(secretMaterial);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

interface SignedPendingEnvelope {
  jti: string;
  uid: string;
  actionType: PendingActionType;
  targetLabel: string;
  payload: Record<string, unknown>;
  exp: number;
}

async function signConfirmationToken(
  envelope: SignedPendingEnvelope,
  secretMaterial: string,
): Promise<string> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(envelope));
  const payloadB64 = toBase64Url(payloadBytes);
  const key = await getHmacCryptoKey(secretMaterial);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sig));
  return `v1.${payloadB64}.${sigB64}`;
}

async function verifyConfirmationToken(
  token: string,
  expectedUserId: string,
  secretMaterial: string,
): Promise<SignedPendingEnvelope | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  try {
    const key = await getHmacCryptoKey(secretMaterial);
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64),
    );
    if (!ok) return null;
    const decoded = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payloadB64)),
    ) as SignedPendingEnvelope;
    if (!decoded || decoded.uid !== expectedUserId || typeof decoded.exp !== "number") {
      return null;
    }
    if (decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function buildDirectiveFromConfirmedAction(
  actionType: PendingActionType,
  payload: Record<string, unknown>,
): { directive: Record<string, unknown>; message: string } {
  switch (actionType) {
    case "publish_announcement":
      return {
        directive: {
          type: "announcement_published",
          title: String(payload.title ?? "Official Announcement"),
          body: String(payload.body ?? ""),
          pinBanner: payload.pinBanner !== false,
        },
        message: `Published announcement "${String(payload.title ?? "Official Announcement")}".`,
      };
    case "delete_content":
      return {
        directive: {
          type: "content_deleted",
          contentType: String(payload.contentType ?? "feed_post"),
          targetId: String(payload.targetId ?? ""),
        },
        message: `Removed ${String(payload.contentType ?? "content").replace(/_/g, " ")} (${String(payload.targetId ?? "")}).`,
      };
    case "resolve_report":
      return {
        directive: {
          type: "resolve_report",
          reportId: String(payload.reportId ?? ""),
          nextStatus: String(payload.nextStatus ?? "resolved"),
        },
        message: `Marked report ${String(payload.reportId ?? "")} as ${String(payload.nextStatus ?? "resolved")}.`,
      };
    case "restrict_user":
      return {
        directive: {
          type: "restrict_user",
          targetUserId: String(payload.targetUserId ?? ""),
          targetName: String(payload.targetName ?? "Member"),
          status: String(payload.status ?? "restricted"),
          reason: String(payload.reason ?? "Community guidelines moderation"),
        },
        message: `Applied ${String(payload.status ?? "restricted")} moderation status to ${String(payload.targetName ?? "member")}.`,
      };
    case "toggle_site_mode":
      return {
        directive: {
          type: "toggle_site_mode",
          modeType: payload.modeType === "read_only" ? "read_only" : "maintenance",
          enabled: Boolean(payload.enabled),
          message: typeof payload.message === "string" ? payload.message : undefined,
        },
        message: `Updated ${payload.modeType === "read_only" ? "Read-Only" : "Maintenance"} mode (${Boolean(payload.enabled) ? "ON" : "OFF"}).`,
      };
    case "broadcast_alert":
      return {
        directive: {
          type: "broadcast_alert",
          title: String(payload.title ?? "System Notice"),
          body: String(payload.body ?? ""),
          tone:
            payload.tone === "warning" || payload.tone === "error" ? payload.tone : "info",
        },
        message: `Sent broadcast alert "${String(payload.title ?? "System Notice")}".`,
      };
  }
}

const ADMIN_TOOLS: FunctionDeclaration[] = [
  {
    name: "navigate_admin_workspace",
    description:
      "Navigate to a specific Admin Suite tab or main OneWall workspace section immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        adminTab: {
          type: Type.STRING,
          description:
            "One of: overview, reports, moderation, members, live-arcade, announcements, controls, system.",
        },
        workspaceSection: {
          type: Type.STRING,
          description:
            "Optional OneWall main section: feed, messages, online, live, groups, events, tutoring, confessions, polls, marketplace, suggestions, lost-found, games.",
        },
        closeVoiceOverlay: {
          type: Type.BOOLEAN,
          description: "Whether to close the voice assistant overlay after switching tabs.",
        },
      },
    },
  },
  {
    name: "draft_announcement",
    description:
      "Prefill the Announcements composer in Admin Control without publishing immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        body: { type: Type.STRING },
      },
      required: ["title", "body"],
    },
  },
  {
    name: "queue_publish_announcement",
    description:
      "Queue an official platform announcement for admin confirmation before broadcasting.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        body: { type: Type.STRING },
        pinBanner: { type: Type.BOOLEAN },
      },
      required: ["title", "body"],
    },
  },
  {
    name: "queue_resolve_report",
    description: "Queue updating a pending moderation report status for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reportId: { type: Type.STRING },
        nextStatus: {
          type: Type.STRING,
          description: "One of: resolved, dismissed, reviewing",
        },
        targetLabel: { type: Type.STRING },
      },
      required: ["reportId", "nextStatus"],
    },
  },
  {
    name: "queue_delete_content",
    description: "Queue removing reported or policy-violating content for admin confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        contentType: {
          type: Type.STRING,
          description:
            "One of: feed_post, feed_comment, confession, poll, marketplace_item, world_chat_message",
        },
        targetId: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ["contentType", "targetId"],
    },
  },
  {
    name: "queue_restrict_user",
    description: "Queue restricting, suspending, or restoring a OneWall member for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetUserId: { type: Type.STRING },
        targetName: { type: Type.STRING },
        status: {
          type: Type.STRING,
          description: "One of: restricted, suspended, restore",
        },
        reason: { type: Type.STRING },
      },
      required: ["targetUserId", "targetName", "status"],
    },
  },
  {
    name: "queue_toggle_site_mode",
    description: "Queue enabling or disabling Maintenance mode or Read-Only mode for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        modeType: {
          type: Type.STRING,
          description: "Either maintenance or read_only",
        },
        enabled: { type: Type.BOOLEAN },
        message: { type: Type.STRING },
      },
      required: ["modeType", "enabled"],
    },
  },
  {
    name: "queue_broadcast_alert",
    description: "Queue sending an instant system-wide alert banner for confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        body: { type: Type.STRING },
        tone: { type: Type.STRING, description: "info, warning, or error" },
      },
      required: ["title", "body"],
    },
  },
];

let cachedApiKey = "";
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsAiClient: GoogleGenAI | null = null;

function getGeminiClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI; aiApiKey: string } {
  const aiApiKey = (Deno.env.get("AI_API_KEY") ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!aiApiKey) {
    throw new Error("AI_API_KEY is not configured in Supabase Secrets.");
  }
  if (!cachedAiClient || !cachedTtsAiClient || cachedApiKey !== aiApiKey) {
    cachedApiKey = aiApiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey: aiApiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    // speechMetadata & speechConfig require v1beta on @google/genai 3.x
    cachedTtsAiClient = new GoogleGenAI({
      apiKey: aiApiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return { ai: cachedAiClient, ttsAi: cachedTtsAiClient, aiApiKey };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);

  if (origin && !corsHeaders["Access-Control-Allow-Origin"]) {
    return jsonResponse({ error: "Origin not allowed." }, 403, corsHeaders);
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed. Use POST." },
      405,
      corsHeaders,
      { Allow: "POST, OPTIONS" },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const supabaseAnonKey =
    Deno.env.get("SUPABASE_ANON_KEY")?.trim() ||
    req.headers.get("apikey")?.trim() ||
    "";

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { error: "Supabase environment is incomplete.", code: "SUPABASE_ENV_MISSING" },
      503,
      corsHeaders,
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
    return jsonResponse(
      { error: "Administrator sign-in required.", code: "UNAUTHENTICATED" },
      401,
      corsHeaders,
    );
  }
  const accessToken = authHeader.slice(7).trim();

  const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseUserClient.auth.getUser(accessToken);

  if (authError || !user) {
    return jsonResponse(
      { error: "Your OneWall session expired. Please sign in again.", code: "UNAUTHENTICATED" },
      401,
      corsHeaders,
    );
  }

  const allowedAdmins = new Set<string>(
    [
      "xandercamarin@gmail.com",
      ...(Deno.env.get("ONEWALL_ADMIN_EMAILS") ?? "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ],
  );
  const callerEmail = (user.email ?? "").trim().toLowerCase();
  const emailVerified = Boolean(
    user.email_confirmed_at ||
      user.confirmed_at ||
      user.app_metadata?.provider === "google",
  );
  const isAuthorizedAdmin =
    Boolean(callerEmail) &&
    emailVerified &&
    (allowedAdmins.has(callerEmail) || user.app_metadata?.onewall_admin === true);

  if (!isAuthorizedAdmin) {
    return jsonResponse(
      {
        error: "Access denied. Admin Voice AI is restricted exclusively to verified administrators.",
        code: "ADMIN_FORBIDDEN",
      },
      403,
      corsHeaders,
    );
  }

  const rateLimit = checkRateLimit(user.id, extractClientIp(req));
  if (!rateLimit.allowed) {
    return jsonResponse(
      {
        error: `Too many Admin Voice requests. Please wait ${rateLimit.retryAfterSeconds}s.`,
        code: "RATE_LIMITED",
      },
      429,
      corsHeaders,
      {
        "Retry-After": String(rateLimit.retryAfterSeconds),
        "X-RateLimit-Remaining": "0",
      },
    );
  }

  let rawBodyText = "";
  try {
    rawBodyText = await req.text();
  } catch {
    return jsonResponse({ error: "Unable to read request body." }, 400, corsHeaders);
  }

  if (new TextEncoder().encode(rawBodyText).length > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Request payload too large." }, 413, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBodyText) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? (body.action as VoiceActionName) : null;
  if (
    !action ||
    !["session_get", "session_clear", "voice", "confirm", "transcribe", "tts"].includes(action)
  ) {
    return jsonResponse({ error: "Invalid action specified." }, 400, corsHeaders);
  }

  const aiApiKeyConfigured = Boolean(Deno.env.get("AI_API_KEY")?.trim());
  const signingSecretMaterial = `${Deno.env.get("AI_API_KEY")?.trim() || supabaseAnonKey}::${supabaseUrl}::onewall-admin-voice`;
  const session = getOrCreateSession(user.id);
  const adminDisplayName =
    String(
      (user.user_metadata as { full_name?: string; name?: string } | undefined)?.full_name ??
        (user.user_metadata as { name?: string } | undefined)?.name ??
        callerEmail.split("@")[0] ??
        "Admin",
    ).slice(0, 80);

  if (action === "session_get") {
    return jsonResponse(
      {
        admin: {
          userId: user.id,
          email: callerEmail,
          displayName: adminDisplayName,
        },
        geminiConfigured: aiApiKeyConfigured,
        history: session.history.slice(-24),
        pendingActions: session.pendingActions,
        recentAuditLogs: session.auditLogs.slice(-20),
      },
      200,
      corsHeaders,
      { "X-RateLimit-Remaining": String(rateLimit.remaining) },
    );
  }

  if (action === "session_clear") {
    session.history = [];
    session.pendingActions = [];
    return jsonResponse({ success: true }, 200, corsHeaders);
  }

  if (action === "confirm") {
    const confirmationId =
      typeof body.confirmationId === "string" ? body.confirmationId.trim() : "";
    const decision = body.decision === "cancel" ? "cancel" : body.decision === "confirm" ? "confirm" : null;

    if (!confirmationId || !decision) {
      return jsonResponse(
        { error: "confirmationId and decision ('confirm' | 'cancel') are required." },
        400,
        corsHeaders,
      );
    }

    if (session.consumedConfirmIds.has(confirmationId)) {
      return jsonResponse(
        { error: "This confirmation request was already processed." },
        409,
        corsHeaders,
      );
    }

    const memIndex = session.pendingActions.findIndex(
      (p) => p.confirmationId === confirmationId,
    );
    const memEntry = memIndex >= 0 ? session.pendingActions[memIndex] : null;
    const verifiedToken = await verifyConfirmationToken(
      confirmationId,
      user.id,
      signingSecretMaterial,
    );

    if (!memEntry && !verifiedToken) {
      return jsonResponse(
        { error: "Confirmation request expired or could not be verified." },
        404,
        corsHeaders,
      );
    }

    const actionType = memEntry?.actionType ?? verifiedToken!.actionType;
    const actionPayload = memEntry?.payload ?? verifiedToken!.payload;
    const targetLabel = memEntry?.targetLabel ?? verifiedToken!.targetLabel;

    if (memIndex >= 0) {
      session.pendingActions.splice(memIndex, 1);
    }
    session.consumedConfirmIds.add(confirmationId);
    if (session.consumedConfirmIds.size > 200) {
      const oldest = session.consumedConfirmIds.values().next().value;
      if (oldest) session.consumedConfirmIds.delete(oldest);
    }

    if (decision === "cancel") {
      session.auditLogs.push({
        id: crypto.randomUUID(),
        adminUserId: user.id,
        adminEmail: callerEmail,
        action: actionType,
        permission: `admin:${actionType}`,
        target: targetLabel,
        outcome: "cancelled",
        details: "Cancelled by administrator",
        createdAt: new Date().toISOString(),
      });
      return jsonResponse(
        {
          status: "cancelled",
          confirmationId,
          actionType,
          message: `Cancelled ${actionType.replace(/_/g, " ")}. No changes were applied.`,
        },
        200,
        corsHeaders,
      );
    }

    const { directive, message } = buildDirectiveFromConfirmedAction(actionType, actionPayload);
    session.auditLogs.push({
      id: crypto.randomUUID(),
      adminUserId: user.id,
      adminEmail: callerEmail,
      action: actionType,
      permission: `admin:${actionType}`,
      target: targetLabel,
      outcome: "executed",
      details: message,
      createdAt: new Date().toISOString(),
    });

    return jsonResponse(
      {
        status: "executed",
        confirmationId,
        actionType,
        message,
        clientDirective: directive,
      },
      200,
      corsHeaders,
    );
  }

  let clients: { ai: GoogleGenAI; ttsAi: GoogleGenAI; aiApiKey: string };
  try {
    clients = getGeminiClients();
  } catch (err) {
    console.error("[admin-voice-ai] Init error:", sanitizeServerLogMessage(err));
    return jsonResponse(
      {
        error: "AI_API_KEY is not configured in Supabase Edge Function Secrets.",
        code: "AI_API_KEY_NOT_CONFIGURED",
      },
      503,
      corsHeaders,
    );
  }

  if (action === "transcribe") {
    const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
    const mimeTypeRaw = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
    const mimeType = mimeTypeRaw.split(";")[0].trim();

    if (!audioBase64 || audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
      return jsonResponse(
        { error: "Valid audio data (under 8 MB) is required for transcription." },
        400,
        corsHeaders,
      );
    }
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      return jsonResponse(
        { error: "Unsupported audio MIME type for transcription." },
        400,
        corsHeaders,
      );
    }

    for (const modelName of TRANSCRIBE_MODELS) {
      try {
        const res = await clients.ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType, data: audioBase64 } },
                {
                  text: "Transcribe this spoken administrator voice command accurately into plain text. Return only the spoken words without commentary.",
                },
              ],
            },
          ],
        });
        const transcript = (res.text ?? "").trim();
        return jsonResponse({ transcript }, 200, corsHeaders);
      } catch (err) {
        console.error(
          `[admin-voice-ai] Transcribe (${modelName}) error:`,
          sanitizeServerLogMessage(err),
        );
        if (isPermanentAuthOrConfigError(err)) {
          return jsonResponse(
            { error: "Transcription provider rejected credentials or audio payload." },
            502,
            corsHeaders,
          );
        }
        if (isModelNotFoundError(err)) continue;
      }
    }

    return jsonResponse(
      { error: "Unable to transcribe audio right now. Please try speaking again or type your command." },
      503,
      corsHeaders,
    );
  }

  if (action === "tts") {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const voiceNameRaw = typeof body.voiceName === "string" ? body.voiceName.trim() : "Kore";
    const voiceName = ALLOWED_VOICES.has(voiceNameRaw) ? voiceNameRaw : "Kore";

    if (!text) {
      return jsonResponse({ error: "Text is required for speech synthesis." }, 400, corsHeaders);
    }
    const cleanText = text.replace(/[*_`#>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TTS_TEXT_CHARS);

    try {
      const response = await clients.ttsAi.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: "Calm, crisp, authoritative operations assistant",
                },
              } as Record<string, unknown>,
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? "";
      if (!base64Audio) {
        return jsonResponse({ error: "No audio returned by TTS model." }, 502, corsHeaders);
      }

      return jsonResponse(
        {
          audioBase64: base64Audio,
          mimeType: "audio/wav",
          model: TTS_MODEL,
        },
        200,
        corsHeaders,
      );
    } catch (err) {
      console.error("[admin-voice-ai] TTS error:", sanitizeServerLogMessage(err));
      return jsonResponse(
        { error: "Voice synthesis temporarily unavailable." },
        503,
        corsHeaders,
      );
    }
  }

  // action === "voice"
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return jsonResponse({ error: "Please provide a voice or text command." }, 400, corsHeaders);
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return jsonResponse(
      { error: `Command exceeds ${MAX_MESSAGE_CHARS} character limit.` },
      400,
      corsHeaders,
    );
  }

  const snapshotJson = JSON.stringify(body.workspaceSnapshot ?? {}).slice(0, 14_000);
  const systemInstruction = [
    `You are ONEWALL AI Admin Voice Assistant for verified administrator ${adminDisplayName} (${callerEmail}).`,
    "You inspect the provided live OneWall Admin Workspace Snapshot and help the administrator summarize activity, inspect pending moderation reports, monitor spam signals, navigate tabs/sections, draft announcements, or queue state-changing moderation/site actions for explicit confirmation.",
    "STRICT RULES:",
    "1. Answer concisely and conversationally (2-4 crisp sentences unless detailed breakdown is asked) since replies are read aloud via TTS.",
    "2. Never invent statistics, report IDs, or usernames not present in the workspace snapshot.",
    "3. For navigation or drafting an announcement, call `navigate_admin_workspace` or `draft_announcement` directly.",
    "4. For publishing announcements, deleting content, resolving reports, restricting/suspending users, toggling maintenance/read-only mode, or broadcasting alerts, ALWAYS queue via the `queue_*` confirmation tool and tell the admin to say 'Confirm' or tap Confirm.",
    "5. Do not output raw markdown formatting symbols.",
    "",
    `LIVE WORKSPACE SNAPSHOT JSON:\n${snapshotJson}`,
  ].join("\n");

  const recentHistoryContents = session.history.slice(-10).map((t) => ({
    role: t.role,
    parts: [{ text: t.text }],
  }));

  const turnContents: Array<Record<string, unknown>> = [
    ...recentHistoryContents,
    { role: "user", parts: [{ text: message }] },
  ];

  const toolsUsed: string[] = [];
  const clientDirectives: Array<Record<string, unknown>> = [];
  const createdPendingActions: PendingAdminAction[] = [];

  for (const modelName of VOICE_MODELS) {
    try {
      const response1 = await clients.ai.models.generateContent({
        model: modelName,
        contents: turnContents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: ADMIN_TOOLS }],
        },
      });

      const firstContent = response1.candidates?.[0]?.content;
      const functionCalls = response1.functionCalls ?? [];
      let finalReply = (response1.text ?? "").trim();

      if (functionCalls.length > 0 && firstContent) {
        const functionResponseParts: Array<Record<string, unknown>> = [];

        for (const call of functionCalls) {
          const toolName = call.name ?? "";
          const args = (call.args ?? {}) as Record<string, unknown>;
          toolsUsed.push(toolName);
          let toolResult: Record<string, unknown> = { ok: true };

          if (toolName === "navigate_admin_workspace") {
            clientDirectives.push({
              type: "navigate",
              adminTab: args.adminTab,
              workspaceSection: args.workspaceSection,
              closeVoiceOverlay: Boolean(args.closeVoiceOverlay),
            });
            toolResult = {
              navigated: true,
              adminTab: args.adminTab ?? null,
              workspaceSection: args.workspaceSection ?? null,
            };
          } else if (toolName === "draft_announcement") {
            clientDirectives.push({
              type: "prefill_announcement",
              title: String(args.title ?? "Official Announcement"),
              body: String(args.body ?? ""),
            });
            toolResult = { drafted: true, title: String(args.title ?? "Official Announcement") };
          } else if (
            toolName === "queue_publish_announcement" ||
            toolName === "queue_resolve_report" ||
            toolName === "queue_delete_content" ||
            toolName === "queue_restrict_user" ||
            toolName === "queue_toggle_site_mode" ||
            toolName === "queue_broadcast_alert"
          ) {
            const mapping: Record<
              string,
              {
                actionType: PendingActionType;
                riskLevel: "medium" | "high";
                title: string;
                targetLabel: string;
                summary: string;
              }
            > = {
              queue_publish_announcement: {
                actionType: "publish_announcement",
                riskLevel: "medium",
                title: `Publish Announcement: ${String(args.title ?? "Notice").slice(0, 60)}`,
                targetLabel: String(args.title ?? "Announcement").slice(0, 80),
                summary: String(args.body ?? "").slice(0, 180),
              },
              queue_resolve_report: {
                actionType: "resolve_report",
                riskLevel: "medium",
                title: `Mark Report ${String(args.nextStatus ?? "resolved")}`,
                targetLabel: String(args.targetLabel ?? args.reportId ?? "Report").slice(0, 80),
                summary: `Update report ${String(args.reportId ?? "")} status to ${String(args.nextStatus ?? "resolved")}.`,
              },
              queue_delete_content: {
                actionType: "delete_content",
                riskLevel: "high",
                title: `Remove ${String(args.contentType ?? "content").replace(/_/g, " ")}`,
                targetLabel: String(args.targetId ?? "").slice(0, 80),
                summary: `Permanently delete ${String(args.contentType ?? "item")} (${String(args.targetId ?? "")}). ${String(args.reason ?? "")}`.trim(),
              },
              queue_restrict_user: {
                actionType: "restrict_user",
                riskLevel: "high",
                title: `${String(args.status ?? "restrict").toUpperCase()}: ${String(args.targetName ?? "Member").slice(0, 48)}`,
                targetLabel: String(args.targetName ?? args.targetUserId ?? "Member").slice(0, 80),
                summary: `Apply "${String(args.status ?? "restricted")}" status to ${String(args.targetName ?? "member")}. Reason: ${String(args.reason ?? "Moderation")}`.slice(0, 200),
              },
              queue_toggle_site_mode: {
                actionType: "toggle_site_mode",
                riskLevel: "high",
                title: `${Boolean(args.enabled) ? "Enable" : "Disable"} ${args.modeType === "read_only" ? "Read-Only" : "Maintenance"} Mode`,
                targetLabel: args.modeType === "read_only" ? "Read-Only Mode" : "Maintenance Mode",
                summary: `${Boolean(args.enabled) ? "Turn ON" : "Turn OFF"} platform ${args.modeType === "read_only" ? "Read-Only" : "Maintenance"} mode.`,
              },
              queue_broadcast_alert: {
                actionType: "broadcast_alert",
                riskLevel: "medium",
                title: `Broadcast Alert: ${String(args.title ?? "Notice").slice(0, 60)}`,
                targetLabel: String(args.title ?? "System Alert").slice(0, 80),
                summary: String(args.body ?? "").slice(0, 180),
              },
            };

            const meta = mapping[toolName];
            const exp = Date.now() + CONFIRMATION_TTL_MS;
            const confirmationId = await signConfirmationToken(
              {
                jti: crypto.randomUUID().slice(0, 12),
                uid: user.id,
                actionType: meta.actionType,
                targetLabel: meta.targetLabel,
                payload: args,
                exp,
              },
              signingSecretMaterial,
            );

            const pendingItem: PendingAdminAction = {
              confirmationId,
              actionType: meta.actionType,
              permission: `admin:${meta.actionType}`,
              riskLevel: meta.riskLevel,
              title: meta.title,
              summary: meta.summary,
              targetLabel: meta.targetLabel,
              payload: args,
              createdAt: new Date().toISOString(),
              expiresAtMs: exp,
            };

            session.pendingActions.push(pendingItem);
            createdPendingActions.push(pendingItem);
            toolResult = {
              queuedForConfirmation: true,
              actionType: meta.actionType,
              title: meta.title,
            };
          }

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: toolName,
              response: toolResult,
            },
          });
        }

        const response2 = await clients.ai.models.generateContent({
          model: modelName,
          contents: [
            ...turnContents,
            firstContent as Record<string, unknown>,
            { role: "user", parts: functionResponseParts },
          ],
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: ADMIN_TOOLS }],
          },
        });

        finalReply = (response2.text ?? "").trim() || finalReply;
      }

      if (!finalReply) {
        finalReply =
          createdPendingActions.length > 0
            ? `I have queued "${createdPendingActions[0].title}" for your confirmation. Say Confirm or tap Confirm below to execute.`
            : clientDirectives.length > 0
              ? "Done. I updated your Admin Control view."
              : "Command processed.";
      }

      const nowIso = new Date().toISOString();
      session.history.push(
        { id: `u-${Date.now()}`, role: "user", text: message, createdAt: nowIso },
        {
          id: `m-${Date.now() + 1}`,
          role: "model",
          text: finalReply,
          createdAt: nowIso,
          toolsUsed: toolsUsed.length > 0 ? Array.from(new Set(toolsUsed)) : undefined,
        },
      );
      if (session.history.length > 40) {
        session.history = session.history.slice(-40);
      }

      return jsonResponse(
        {
          reply: finalReply,
          model: modelName,
          toolsUsed: Array.from(new Set(toolsUsed)),
          createdPendingActions,
          pendingActions: session.pendingActions,
          clientDirectives,
          remainingRequests: rateLimit.remaining,
        },
        200,
        corsHeaders,
        { "X-RateLimit-Remaining": String(rateLimit.remaining) },
      );
    } catch (err) {
      console.error(
        `[admin-voice-ai] Voice (${modelName}) error:`,
        sanitizeServerLogMessage(err),
      );
      if (isPermanentAuthOrConfigError(err)) {
        return jsonResponse(
          {
            error: "AI provider rejected configuration. Verify AI_API_KEY in Supabase Secrets.",
          },
          502,
          corsHeaders,
        );
      }
      if (isModelNotFoundError(err)) continue;
    }
  }

  return jsonResponse(
    { error: "ONEWALL Admin Voice AI is experiencing high demand. Please retry shortly." },
    503,
    corsHeaders,
  );
});
