import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type ChatRole = "user" | "model";

interface HistoryTurn {
  role: ChatRole;
  text: string;
}

interface RequestPayload {
  message?: unknown;
  history?: unknown;
  includeProfileContext?: unknown;
}

const DEFAULT_MODEL_CANDIDATES = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const PER_ATTEMPT_TIMEOUT_MS = 28_000;
const TRANSIENT_RETRY_DELAY_MS = 550;

const HIGH_DEMAND_MESSAGE =
  "ONEWALL AI is temporarily unavailable right now. Please try again in a moment.";

const MAX_BODY_BYTES = 24_576;
const MAX_MESSAGE_LENGTH = 2_000;
const MAX_HISTORY_TURNS = 10;
const MAX_HISTORY_TURN_LENGTH = 1_500;

// Sliding-window rate limit per authenticated user
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateLimitBuckets = new Map<string, number[]>();

const RATE_LIMIT_IP_MAX_REQUESTS = 35;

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
      if (active.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, active);
      }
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

function checkRateLimit(userId: string, clientIp: string): {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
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

function sanitizeHistory(rawHistory: unknown): HistoryTurn[] {
  if (!Array.isArray(rawHistory)) return [];

  const cleaned: HistoryTurn[] = [];
  for (const item of rawHistory.slice(-MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== "object") continue;
    const record = item as { role?: unknown; text?: unknown };
    const role: ChatRole | null =
      record.role === "user" || record.role === "model" ? record.role : null;
    if (!role || typeof record.text !== "string") continue;
    const text = record.text.trim().slice(0, MAX_HISTORY_TURN_LENGTH);
    if (!text) continue;
    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.role === role && prev.text === text) {
      continue;
    }
    cleaned.push({ role, text });
  }
  return cleaned;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }

  const msg = err instanceof Error ? err.message : String(err ?? "");
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function isPermanentAuthOrConfigError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status === 401 || status === 403) {
    return true;
  }
  const apiStatus =
    err && typeof err === "object" && "apiStatus" in err
      ? String((err as { apiStatus?: unknown }).apiStatus ?? "").toUpperCase()
      : "";
  if (
    apiStatus === "API_KEY_INVALID" ||
    apiStatus === "PERMISSION_DENIED" ||
    apiStatus === "UNAUTHENTICATED"
  ) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("api key") ||
    msg.includes("api_key") ||
    msg.includes("api_key_invalid") ||
    msg.includes("invalid_api_key") ||
    msg.includes("incorrect api key") ||
    msg.includes("authentication_error") ||
    msg.includes("permission_denied") ||
    msg.includes("unauthenticated") ||
    msg.includes("unauthorized") ||
    msg.includes("has not been used") ||
    msg.includes("not been enabled") ||
    msg.includes("referer") ||
    msg.includes("key not valid") ||
    msg.includes("billing")
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status === 404) return true;
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("not_found") ||
    msg.includes("not found") ||
    msg.includes("is not supported") ||
    msg.includes("unknown model") ||
    msg.includes("does not exist")
  );
}

function isTransientRetryableError(err: unknown): boolean {
  if (isPermanentAuthOrConfigError(err) || isModelNotFoundError(err)) {
    return false;
  }
  const status = extractErrorStatus(err);
  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("rate limit") ||
    msg.includes("internal") ||
    msg.includes("try again") ||
    msg.includes("timeout") ||
    msg.includes("econnreset") ||
    msg.includes("network") ||
    msg.includes("fetch failed")
  );
}

function readConfiguredAiApiKey(): string {
  return (Deno.env.get("AI_API_KEY") ?? "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

function resolveModelCandidates(): string[] {
  const customModel = (Deno.env.get("AI_MODEL") ?? "").trim();
  const list = customModel
    ? [customModel, ...DEFAULT_MODEL_CANDIDATES]
    : [...DEFAULT_MODEL_CANDIDATES];
  return Array.from(new Set(list));
}

type ProviderKind = "gemini" | "openai" | "openrouter" | "groq" | "anthropic";

function detectProviderFromKey(apiKey: string): {
  kind: ProviderKind;
  baseUrl?: string;
} {
  const customProvider = (Deno.env.get("AI_PROVIDER") ?? "").trim().toLowerCase();
  const customBaseUrl = (Deno.env.get("AI_BASE_URL") ?? "").trim().replace(/\/+$/, "");
  if (customProvider === "openai" || customProvider === "openrouter" || customProvider === "groq" || customProvider === "anthropic" || customProvider === "gemini") {
    return { kind: customProvider, baseUrl: customBaseUrl || undefined };
  }
  if (customBaseUrl) {
    if (customBaseUrl.includes("anthropic.com")) return { kind: "anthropic", baseUrl: customBaseUrl };
    if (customBaseUrl.includes("generativelanguage.googleapis.com")) return { kind: "gemini", baseUrl: customBaseUrl };
    return { kind: "openai", baseUrl: customBaseUrl };
  }
  if (apiKey.startsWith("sk-or-")) return { kind: "openrouter" };
  if (apiKey.startsWith("gsk_")) return { kind: "groq" };
  if (apiKey.startsWith("sk-ant-")) return { kind: "anthropic" };
  if (apiKey.startsWith("sk-")) return { kind: "openai" };
  return { kind: "gemini" };
}

function resolveProviderModels(kind: ProviderKind): string[] {
  const customModel = (Deno.env.get("AI_MODEL") ?? "").trim();
  let defaults: string[];
  switch (kind) {
    case "openrouter":
      defaults = ["google/gemini-2.5-flash-lite", "openai/gpt-4o-mini", "google/gemini-2.5-flash"];
      break;
    case "groq":
      defaults = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
      break;
    case "anthropic":
      defaults = ["claude-haiku-4-5", "claude-3-5-haiku-latest", "claude-3-5-sonnet-latest"];
      break;
    case "openai":
      defaults = ["gpt-4o-mini", "gpt-4.1-mini"];
      break;
    default:
      defaults = [...DEFAULT_MODEL_CANDIDATES];
      break;
  }
  return Array.from(new Set(customModel ? [customModel, ...defaults] : defaults));
}

function sanitizeServerLogMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const configuredKey = readConfiguredAiApiKey();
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

class GeminiRestError extends Error {
  status: number;
  apiStatus: string;

  constructor(message: string, status: number, apiStatus = "") {
    super(message);
    this.name = "GeminiRestError";
    this.status = status;
    this.apiStatus = apiStatus;
  }
}

async function fetchGeminiWithRefererRetry(
  url: string,
  apiKey: string,
  body: string,
  siteOrigin: string | null,
): Promise<Response> {
  const doRequest = (referer?: string) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
      "User-Agent": "aistudio-build",
    };
    if (referer) {
      headers.Referer = referer;
      headers.Origin = referer.replace(/\/+$/, "");
    }
    return fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
    });
  };

  const firstRes = await doRequest();
  if (firstRes.status === 403) {
    const preview = await firstRes.clone().text();
    if (preview.toLowerCase().includes("referer")) {
      const candidateReferers = Array.from(
        new Set(
          [
            siteOrigin ? `${siteOrigin.replace(/\/+$/, "")}/` : "",
            "https://onewall.online/",
          ].filter(Boolean),
        ),
      );
      for (const ref of candidateReferers) {
        const retryRes = await doRequest(ref);
        if (retryRes.ok || retryRes.status !== 403) {
          return retryRes;
        }
      }
    }
  }
  return firstRes;
}

async function callProviderChat(params: {
  kind: ProviderKind;
  baseUrl?: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: Array<{ role: ChatRole; parts: Array<{ text: string }> }>;
  siteOrigin: string | null;
}): Promise<string> {
  if (params.kind === "gemini") {
    const base = params.baseUrl || GEMINI_API_BASE;
    const url = `${base}/models/${encodeURIComponent(params.model)}:generateContent`;
    const response = await fetchGeminiWithRefererRetry(
      url,
      params.apiKey,
      JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemInstruction }] },
        contents: params.contents,
      }),
      params.siteOrigin,
    );

    const rawText = await response.text();
    let parsed: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
      error?: { code?: unknown; message?: unknown; status?: unknown };
    } | null = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const apiMessage =
        typeof parsed?.error?.message === "string" ? parsed.error.message : rawText.slice(0, 220);
      const apiStatus =
        typeof parsed?.error?.status === "string" ? parsed.error.status : "";
      throw new GeminiRestError(apiMessage || `HTTP ${response.status}`, response.status, apiStatus);
    }

    const parts = parsed?.candidates?.[0]?.content?.parts ?? [];
    return parts
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();
  }

  if (params.kind === "anthropic") {
    const url = `${params.baseUrl || "https://api.anthropic.com/v1"}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": params.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: 2048,
        system: params.systemInstruction,
        messages: params.contents.map((c) => ({
          role: c.role === "model" ? "assistant" : "user",
          content: c.parts.map((p) => p.text).join("\n"),
        })),
      }),
      signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
    });
    const rawText = await response.text();
    let parsed: {
      content?: Array<{ text?: unknown }>;
      error?: { type?: unknown; message?: unknown };
    } | null = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      const msg = typeof parsed?.error?.message === "string" ? parsed.error.message : rawText.slice(0, 220);
      const st = typeof parsed?.error?.type === "string" ? parsed.error.type : "";
      throw new GeminiRestError(msg || `HTTP ${response.status}`, response.status, st);
    }
    return (parsed?.content ?? [])
      .map((b) => (typeof b.text === "string" ? b.text : ""))
      .join("")
      .trim();
  }

  const defaultBase =
    params.kind === "openrouter"
      ? "https://openrouter.ai/api/v1"
      : params.kind === "groq"
        ? "https://api.groq.com/openai/v1"
        : "https://api.openai.com/v1";
  const url = `${params.baseUrl || defaultBase}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
  };
  if (params.kind === "openrouter") {
    headers["HTTP-Referer"] = params.siteOrigin || "https://onewall.online/";
    headers["X-Title"] = "OneWall";
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: "system", content: params.systemInstruction },
        ...params.contents.map((c) => ({
          role: c.role === "model" ? "assistant" : "user",
          content: c.parts.map((p) => p.text).join("\n"),
        })),
      ],
    }),
    signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
  });
  const rawText = await response.text();
  let parsed: {
    choices?: Array<{ message?: { content?: unknown } }>;
    error?: { code?: unknown; message?: unknown; type?: unknown };
  } | null = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const msg = typeof parsed?.error?.message === "string" ? parsed.error.message : rawText.slice(0, 220);
    const st = typeof parsed?.error?.code === "string"
      ? parsed.error.code
      : typeof parsed?.error?.type === "string"
        ? parsed.error.type
        : "";
    throw new GeminiRestError(msg || `HTTP ${response.status}`, response.status, st);
  }
  const content = parsed?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : "";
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
      {
        error:
          "ONEWALL AI is temporarily unavailable right now. Please try again in a moment.",
        code: "SUPABASE_ENV_MISSING",
      },
      503,
      corsHeaders,
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
    return jsonResponse(
      { error: "Please sign in to OneWall to use ONEWALL AI." },
      401,
      corsHeaders,
    );
  }

  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) {
    return jsonResponse(
      { error: "Please sign in again to continue." },
      401,
      corsHeaders,
    );
  }

  // Create a user-scoped client using the caller's JWT so RLS is strictly enforced.
  const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseUserClient.auth.getUser(accessToken);

  if (authError || !user) {
    return jsonResponse(
      { error: "Your session expired. Please sign in again." },
      401,
      corsHeaders,
    );
  }

  const allowAllMembers =
    (Deno.env.get("AI_ALLOW_ALL_MEMBERS") ?? "").trim().toLowerCase() === "true";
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

  if (!allowAllMembers && !isAuthorizedAdmin) {
    return jsonResponse(
      {
        error:
          "Access denied. OneWall AI is restricted exclusively to verified administrators.",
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
        error: `Too many requests. Please wait ${rateLimit.retryAfterSeconds}s before trying again.`,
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
    return jsonResponse(
      { error: "Unable to read your message. Please try again." },
      400,
      corsHeaders,
    );
  }

  if (new TextEncoder().encode(rawBodyText).length > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: "Your message is too large to send at once." },
      413,
      corsHeaders,
    );
  }

  let parsedBody: RequestPayload;
  try {
    parsedBody = JSON.parse(rawBodyText) as RequestPayload;
  } catch {
    return jsonResponse({ error: "Invalid request format." }, 400, corsHeaders);
  }

  const message =
    typeof parsedBody.message === "string" ? parsedBody.message.trim() : "";
  if (!message) {
    return jsonResponse(
      { error: "Please enter a message before sending." },
      400,
      corsHeaders,
    );
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return jsonResponse(
      {
        error: `Message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).`,
      },
      400,
      corsHeaders,
    );
  }

  const history = sanitizeHistory(parsedBody.history);
  const includeProfileContext = parsedBody.includeProfileContext === true;

  // Optional RLS-safe profile greeting: only reads the signed-in user's own profile row.
  let safeMemberName = "";
  if (includeProfileContext) {
    try {
      const { data: ownProfile } = await supabaseUserClient
        .from("user_profiles")
        .select("display_name, username")
        .eq("user_id", user.id)
        .maybeSingle();

      const rawName =
        ownProfile?.display_name?.trim() ||
        ownProfile?.username?.trim() ||
        "";
      if (rawName) {
        safeMemberName = rawName.replace(/[\r\n<>]/g, "").slice(0, 60);
      }
    } catch {
      // Non-fatal: continue even if profile lookup is unavailable
    }
  }

  const systemInstruction = [
    "You are Openline AI (ONEWALL AI), a natural, helpful assistant inside OneWall.online.",
    safeMemberName
      ? `You are chatting with authenticated OneWall member "${safeMemberName}".`
      : "You are chatting with an authenticated OneWall member.",
    "Response style rules (follow strictly):",
    "1. Respond naturally and directly to the user's message, like a thoughtful, helpful person in a real chat.",
    "2. Never start with generic filler or template intros like 'Here are a few engaging styles...', 'Here are some options...', or 'Sure! Here is...'.",
    "3. Do not turn replies into numbered lists, labeled templates, multiple variations, or copy-and-paste menus unless the user explicitly asks for a list or multiple options.",
    "4. For writing requests (such as writing a feed post, announcement, or reply), just write the actual post or message directly—one strong, natural draft—without explaining styles first.",
    "5. Do not add unnecessary headings, horizontal dividers (---), repetitive summaries, or generic closing questions like 'Want something more specific?' or 'Let me know if you need more options!'.",
    "6. Keep replies concise when the question is simple; only go into detail when the topic genuinely needs it.",
    "7. Format cleanly for a plain chat bubble—avoid raw markdown clutter like **bold labels**, ### headings, or > blockquotes unless the user asks for formatted markdown or code.",
    "8. Safety boundaries: do not claim access to private direct messages, hidden confessions, passwords, or database internals, and never generate raw SQL or claim to execute database queries.",
  ].join("\n");

  const dedupedHistory = [...history];
  const trailingTurn = dedupedHistory[dedupedHistory.length - 1];
  if (trailingTurn?.role === "user" && trailingTurn.text === message) {
    dedupedHistory.pop();
  }

  const contents = [
    ...dedupedHistory.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: "user" as const,
      parts: [{ text: message }],
    },
  ];

  const aiApiKey = readConfiguredAiApiKey();
  if (!aiApiKey) {
    return jsonResponse(
      {
        error:
          "AI_API_KEY is not configured in Supabase Edge Function Secrets. Add AI_API_KEY under Edge Functions → Secrets.",
        code: "AI_API_KEY_NOT_CONFIGURED",
      },
      503,
      corsHeaders,
    );
  }

  const provider = detectProviderFromKey(aiApiKey);
  const modelCandidates = resolveProviderModels(provider.kind);
  let lastStatus: number | null = null;
  let sawQuotaLimit = false;
  let sawModelNotFound = false;

  for (const modelName of modelCandidates) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
      }

      try {
        const reply = await callProviderChat({
          kind: provider.kind,
          baseUrl: provider.baseUrl,
          apiKey: aiApiKey,
          model: modelName,
          systemInstruction,
          contents,
          siteOrigin: origin,
        });

        if (!reply) {
          lastStatus = 502;
          continue;
        }

        return jsonResponse(
          {
            reply,
            model: modelName,
            remainingRequests: rateLimit.remaining,
          },
          200,
          corsHeaders,
          { "X-RateLimit-Remaining": String(rateLimit.remaining) },
        );
      } catch (err: unknown) {
        const status = err instanceof GeminiRestError ? err.status : extractErrorStatus(err);
        lastStatus = status;
        const safeDetail = sanitizeServerLogMessage(err);
        console.error(
          `[ai-assistant] Provider (${provider.kind}:${modelName}) attempt ${attempt + 1} error (status=${status ?? "unknown"}):`,
          safeDetail,
        );

        // Missing or unsupported model -> immediately try next model candidate
        if (isModelNotFoundError(err)) {
          sawModelNotFound = true;
          break;
        }

        // Permanent API key / permission error -> stop immediately with sanitized provider reason
        if (isPermanentAuthOrConfigError(err)) {
          const detailSuffix = safeDetail ? ` (${status ?? "error"}: ${safeDetail})` : "";
          return jsonResponse(
            {
              error: `AI provider rejected AI_API_KEY${detailSuffix}. Verify AI_API_KEY in Supabase Edge Functions → Secrets.`,
              code: "AI_PROVIDER_AUTH_ERROR",
            },
            502,
            corsHeaders,
          );
        }

        // Quota / rate limit -> switch immediately to next fallback model
        if (status === 429) {
          sawQuotaLimit = true;
          break;
        }

        // Transient 5xx / timeout -> quick 1x retry, then move to next model candidate
        if (isTransientRetryableError(err) && attempt === 0) {
          continue;
        }

        break;
      }
    }
  }

  if (sawQuotaLimit) {
    return jsonResponse(
      {
        error:
          "The AI provider rate limit or quota was reached right now. Please wait a minute and try again.",
        code: "QUOTA_EXCEEDED",
      },
      429,
      corsHeaders,
    );
  }

  if (sawModelNotFound && lastStatus === 404) {
    return jsonResponse(
      {
        error:
          "None of the configured Gemini models were enabled for your AI_API_KEY. Verify your key permissions or set AI_MODEL in Supabase Secrets.",
        code: "MODEL_NOT_FOUND",
      },
      502,
      corsHeaders,
    );
  }

  return jsonResponse(
    {
      error: HIGH_DEMAND_MESSAGE,
      code: "UPSTREAM_UNAVAILABLE",
    },
    503,
    corsHeaders,
  );
});
