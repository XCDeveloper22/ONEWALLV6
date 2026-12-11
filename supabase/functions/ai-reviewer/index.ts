import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const Type = {
  OBJECT: "OBJECT",
  ARRAY: "ARRAY",
  STRING: "STRING",
  INTEGER: "INTEGER",
  NUMBER: "NUMBER",
  BOOLEAN: "BOOLEAN",
} as const;

type StudyMaterialType =
  | "reviewer"
  | "quiz"
  | "flashcards"
  | "practice-exam"
  | "summary";

interface SourceInputPayload {
  fileName: string;
  fileType: string;
  mimeType: string;
  storagePath?: string;
  extractedText?: string;
  needsVisionOcr?: boolean;
  pageOrSlideCount?: number;
}

interface ConfigInputPayload {
  materialType?: StudyMaterialType;
  quizType?: string;
  questionCount?: number;
  difficulty?: string;
  topicScope?: "all" | "selected";
  selectedTopics?: string[];
  includeExplanations?: boolean;
  feedbackMode?: string;
  summaryStyle?: string;
  language?: string;
  timedMode?: boolean;
  timeLimitMinutes?: number;
}

interface ReviewerRequestPayload {
  action?: "analyze" | "generate";
  sources?: SourceInputPayload[];
  config?: ConfigInputPayload;
  existingQuestionPrompts?: string[];
}

const DEFAULT_MODEL_CANDIDATES = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const PER_ATTEMPT_TIMEOUT_MS = 50_000;
const TRANSIENT_RETRY_DELAY_MS = 650;

const HIGH_DEMAND_MESSAGE =
  "AI Reviewer is temporarily unavailable right now. Please try again in a moment.";

const STORAGE_BUCKET = "ai-reviewer-files";
const MAX_SOURCES_PER_REQUEST = 6;
const MAX_EXTRACTED_CHARS_PER_SOURCE = 55_000;
const MAX_TOTAL_BINARY_BYTES = 16 * 1024 * 1024; // 16 MB inline binary cap for vision/scanned PDFs

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const RATE_LIMIT_IP_MAX_REQUESTS = 35;
const MAX_BODY_BYTES = 2_500_000;
const rateLimitBuckets = new Map<string, number[]>();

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
  return redacted.slice(0, 260);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          sourceHint: { type: Type.STRING },
        },
        required: ["id", "title", "summary", "sourceHint"],
      },
    },
    combinedSummaryNote: { type: Type.STRING },
    unreadableWarnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    detectedLanguage: { type: Type.STRING },
  },
  required: ["topics", "combinedSummaryNote", "unreadableWarnings", "detectedLanguage"],
};

const REVIEWER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING },
    title: { type: Type.STRING },
    introduction: { type: Type.STRING },
    sourceCoverageNote: { type: Type.STRING },
    unclearOrMissingNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    mainTopics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topicTitle: { type: Type.STRING },
          sourceReference: { type: Type.STRING },
          keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
          definitions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ["term", "definition"],
            },
          },
          detailedExplanation: { type: Type.STRING },
          classificationsOrLists: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                items: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["title", "items"],
            },
          },
          examplesFromMaterial: { type: Type.ARRAY, items: { type: Type.STRING } },
          importantFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
          tables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                rows: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
              required: ["title", "headers", "rows"],
            },
          },
          keyPointsToRemember: { type: Type.ARRAY, items: { type: Type.STRING } },
          shortSummary: { type: Type.STRING },
        },
        required: [
          "topicTitle",
          "sourceReference",
          "keyConcepts",
          "definitions",
          "detailedExplanation",
          "classificationsOrLists",
          "examplesFromMaterial",
          "importantFacts",
          "tables",
          "keyPointsToRemember",
          "shortSummary",
        ],
      },
    },
    overallKeyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "kind",
    "title",
    "introduction",
    "sourceCoverageNote",
    "unclearOrMissingNotes",
    "mainTopics",
    "overallKeyTakeaways",
  ],
};

const QUESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    format: { type: Type.STRING },
    question: { type: Type.STRING },
    topic: { type: Type.STRING },
    sourceReference: { type: Type.STRING },
    choices: { type: Type.ARRAY, items: { type: Type.STRING } },
    correctAnswer: { type: Type.STRING },
    correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
    acceptedAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
    matchingPairs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING },
          match: { type: Type.STRING },
        },
        required: ["prompt", "match"],
      },
    },
    explanation: { type: Type.STRING },
    difficulty: { type: Type.STRING },
  },
  required: ["id", "format", "question", "explanation", "difficulty"],
};

const QUIZ_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING },
    title: { type: Type.STRING },
    sourceCoverageNote: { type: Type.STRING },
    unclearOrMissingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    instructions: { type: Type.STRING },
    questions: { type: Type.ARRAY, items: QUESTION_SCHEMA },
  },
  required: [
    "kind",
    "title",
    "sourceCoverageNote",
    "unclearOrMissingNotes",
    "instructions",
    "questions",
  ],
};

const PRACTICE_EXAM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING },
    title: { type: Type.STRING },
    sourceCoverageNote: { type: Type.STRING },
    unclearOrMissingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    instructions: { type: Type.STRING },
    recommendedMinutes: { type: Type.INTEGER },
    passingScorePercent: { type: Type.INTEGER },
    questions: { type: Type.ARRAY, items: QUESTION_SCHEMA },
  },
  required: [
    "kind",
    "title",
    "sourceCoverageNote",
    "unclearOrMissingNotes",
    "instructions",
    "recommendedMinutes",
    "passingScorePercent",
    "questions",
  ],
};

const FLASHCARDS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING },
    title: { type: Type.STRING },
    sourceCoverageNote: { type: Type.STRING },
    unclearOrMissingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    cards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          topic: { type: Type.STRING },
          sourceReference: { type: Type.STRING },
          front: { type: Type.STRING },
          back: { type: Type.STRING },
          hint: { type: Type.STRING },
          difficulty: { type: Type.STRING },
        },
        required: ["id", "front", "back", "difficulty"],
      },
    },
  },
  required: ["kind", "title", "sourceCoverageNote", "unclearOrMissingNotes", "cards"],
};

const SUMMARY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING },
    style: { type: Type.STRING },
    title: { type: Type.STRING },
    sourceCoverageNote: { type: Type.STRING },
    unclearOrMissingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    overview: { type: Type.STRING },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING },
          sourceReference: { type: Type.STRING },
          summary: { type: Type.STRING },
          bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
          keyTerms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ["term", "definition"],
            },
          },
        },
        required: ["heading", "summary", "bullets"],
      },
    },
    keyTermsGlossary: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          definition: { type: Type.STRING },
        },
        required: ["term", "definition"],
      },
    },
    importantFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "kind",
    "style",
    "title",
    "sourceCoverageNote",
    "unclearOrMissingNotes",
    "overview",
    "sections",
    "keyTermsGlossary",
    "importantFacts",
  ],
};

function resolveSchemaForMaterialType(type: StudyMaterialType) {
  switch (type) {
    case "reviewer":
      return REVIEWER_SCHEMA;
    case "quiz":
      return QUIZ_SCHEMA;
    case "practice-exam":
      return PRACTICE_EXAM_SCHEMA;
    case "flashcards":
      return FLASHCARDS_SCHEMA;
    case "summary":
      return SUMMARY_SCHEMA;
  }
}

function buildInstructionForAction(
  action: "analyze" | "generate",
  config: ConfigInputPayload,
  existingQuestionPrompts: string[],
): string {
  const groundingRules = [
    "STRICT GROUNDING RULES:",
    "1. Use ONLY facts, definitions, formulas, slides, examples, lists, and tables present in the uploaded source materials.",
    "2. NEVER invent outside claims, statistics, or missing curriculum content. Do not guess what a file might contain from its filename alone.",
    "3. When multiple source files are uploaded, synthesize cleanly and attribute each topic/question/card via sourceReference (for example, 'Lecture2.pptx — Slide 4' or 'Chapter3.docx — Section 2').",
    "4. If any portion of an image or scanned PDF is blurry, cut off, or unreadable, state that clearly in unclearOrMissingNotes (or unreadableWarnings).",
  ].join("\n");

  if (action === "analyze") {
    return `${groundingRules}

TASK: Analyze all uploaded study materials carefully and extract the main learning topics actually covered in them.
- Preserve presentation slide ranges or document section names in sourceHint.
- Produce between 2 and 12 clean, specific, non-overlapping topics so the student can choose to study all topics or select specific topics.`;
  }

  const materialType = config.materialType ?? "reviewer";
  const language = (config.language ?? "English").trim() || "English";
  const difficulty = config.difficulty ?? "medium";
  const quizType = config.quizType ?? "multiple-choice";
  const questionCount = Math.min(40, Math.max(3, Number(config.questionCount) || 10));
  const includeExplanations = config.includeExplanations !== false;
  const summaryStyle = config.summaryStyle ?? "topic-by-topic";

  const topicConstraint =
    config.topicScope === "selected" &&
    Array.isArray(config.selectedTopics) &&
    config.selectedTopics.length > 0
      ? `FOCUS TOPICS ONLY: Generate content strictly focused on these selected topics from the materials: ${config.selectedTopics.join(", ")}.`
      : "TOPIC COVERAGE: Cover all major topics proportionally across the uploaded materials.";

  const duplicateAvoidance =
    existingQuestionPrompts.length > 0
      ? `AVOID DUPLICATES: Do NOT repeat or paraphrase these already-generated questions:\n${existingQuestionPrompts
          .slice(0, 35)
          .map((q, idx) => `${idx + 1}. ${q}`)
          .join("\n")}`
      : "";

  const languageLine =
    language === "Auto (Match Material)"
      ? "LANGUAGE: Write in the same primary language used in the uploaded source materials."
      : `LANGUAGE: Write all generated study content clearly in ${language}. Keep technical terms faithful to the source material.`;

  if (materialType === "reviewer") {
    return `${groundingRules}

${topicConstraint}
${languageLine}

TASK: Build a comprehensive, student-ready Study Reviewer structured after the actual source document(s).
Set "kind" to "reviewer".
For EVERY topic in mainTopics:
- topicTitle: clear topic heading matching the material
- sourceReference: file name + slide/page/section range
- keyConcepts: crisp core takeaways
- definitions: key terms and exact definitions grounded in the material
- detailedExplanation: thorough, crystal-clear explanation faithful to the material
- classificationsOrLists: categorized lists, steps, types, or enumerations from the material (can be empty array if none)
- examplesFromMaterial: concrete examples or cases drawn directly from the material (empty array if none)
- importantFacts: dates, formulas, laws, rules, numbers, or high-yield facts
- tables: structured comparison tables when appropriate (empty array if none)
- keyPointsToRemember: exam-critical reminders
- shortSummary: 2-3 sentence recap of the topic.`;
  }

  if (materialType === "flashcards") {
    return `${groundingRules}

${topicConstraint}
${languageLine}
DIFFICULTY TARGET: ${difficulty}.
COUNT: Generate exactly ${questionCount} distinct high-value flashcards (or fewer only if the material genuinely contains less testable content, noting why in unclearOrMissingNotes).
${duplicateAvoidance}

TASK: Set "kind" to "flashcards".
Each card must have unique id (fc-1, fc-2...), front (clear question, prompt, or concept), back (concise accurate answer/definition from source), optional hint, topic, sourceReference, and difficulty ('easy'|'medium'|'hard').`;
  }

  if (materialType === "summary") {
    return `${groundingRules}

${topicConstraint}
${languageLine}
SUMMARY STYLE: ${summaryStyle}.
Style guidance:
- 'short': tight executive overview + high-yield sections + top key terms/facts.
- 'detailed': thorough section-by-section breakdown preserving nuances and examples.
- 'bullet-point': crisp scannable bullet lists per heading.
- 'topic-by-topic': organized clearly by each detected topic with sourceReference.
- 'key-terms': emphasize comprehensive keyTermsGlossary and term definitions inside sections.
- 'important-facts': emphasize key data, dates, laws, principles, formulas, and facts.

TASK: Set "kind" to "summary" and "style" to "${summaryStyle}".`;
  }

  const formatRules = `QUESTION FORMAT RULES (quizType = "${quizType}"):
- Valid values for each question's "format" field: "multiple-choice" | "true-false" | "identification" | "fill-in-blank" | "matching" | "multiple-select".
${quizType === "mixed" ? "- Mix multiple formats evenly across the questions." : `- Every question MUST use format "${quizType}".`}
- For "multiple-choice": provide 4 plausible choices in "choices", and set "correctAnswer" to the EXACT string matching one of "choices". Never leave choices empty.
- For "true-false": provide "choices": ["True", "False"], and set "correctAnswer" to exactly "True" or "False".
- For "identification": ask for a specific term/name/concept from the material, set "correctAnswer" to the primary canonical answer, and put acceptable equivalent forms/casing/abbreviations in "acceptedAnswers".
- For "fill-in-blank": include "_____" inside "question" where the key term belongs, set "correctAnswer" to the missing phrase, and list acceptable minor variations in "acceptedAnswers".
- For "matching": provide 4 to 5 paired items in "matchingPairs" ({ prompt, match }) with 1-to-1 unique matches from the material.
- For "multiple-select": provide 4 to 6 options in "choices", and put ALL correct option strings (exact match to elements in "choices", at least 2) in "correctAnswers".
- Explanation rule: ${includeExplanations ? "Always provide a clear source-backed explanation for every question." : "Provide a very brief 1-sentence source reference in explanation."}
- Each question needs unique id (q-1, q-2...), topic, sourceReference, and difficulty ('easy' | 'medium' | 'hard').`;

  if (materialType === "practice-exam") {
    return `${groundingRules}

${topicConstraint}
${languageLine}
DIFFICULTY TARGET: ${difficulty}.
QUESTION COUNT: Generate ${questionCount} rigorous exam questions.
${duplicateAvoidance}

${formatRules}

TASK: Set "kind" to "practice-exam". Recommend realistic recommendedMinutes (based on difficulty and ${questionCount} items) and passingScorePercent (e.g. 75).`;
  }

  return `${groundingRules}

${topicConstraint}
${languageLine}
DIFFICULTY TARGET: ${difficulty}.
QUESTION COUNT: Generate ${questionCount} well-crafted quiz questions.
${duplicateAvoidance}

${formatRules}

TASK: Set "kind" to "quiz".`;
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

class InvalidModelJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidModelJsonError";
  }
}

function stripMarkdownJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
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

async function callStructuredProviderRest(params: {
  kind: ProviderKind;
  baseUrl?: string;
  apiKey: string;
  model: string;
  parts: Array<Record<string, unknown>>;
  systemInstruction: string;
  schema: Record<string, unknown>;
  siteOrigin: string | null;
}): Promise<string> {
  if (params.kind === "gemini") {
    const base = params.baseUrl || GEMINI_API_BASE;
    const url = `${base}/models/${encodeURIComponent(params.model)}:generateContent`;
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      responseSchema: params.schema,
    };
    if (params.model === "gemini-4-hydrogen" || params.model === "gemini-4-neon") {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const response = await fetchGeminiWithRefererRetry(
      url,
      params.apiKey,
      JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemInstruction }] },
        contents: [{ role: "user", parts: params.parts }],
        generationConfig,
      }),
      params.siteOrigin,
    );

    const rawBody = await response.text();
    let parsed: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
      error?: { code?: unknown; message?: unknown; status?: unknown };
    } | null = null;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const apiMessage =
        typeof parsed?.error?.message === "string" ? parsed.error.message : rawBody.slice(0, 240);
      const apiStatus =
        typeof parsed?.error?.status === "string" ? parsed.error.status : "";
      throw new GeminiRestError(apiMessage || `HTTP ${response.status}`, response.status, apiStatus);
    }

    const candidateParts = parsed?.candidates?.[0]?.content?.parts ?? [];
    const rawText = candidateParts
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();

    if (!rawText) {
      throw new Error("Empty model response.");
    }
    return rawText;
  }

  const schemaInstruction = `${params.systemInstruction}\n\nRespond ONLY with valid JSON strictly matching this schema:\n${JSON.stringify(params.schema)}`;

  if (params.kind === "anthropic") {
    const anthropicContent: Array<Record<string, unknown>> = [];
    for (const part of params.parts) {
      if (typeof part.text === "string") {
        anthropicContent.push({ type: "text", text: part.text });
      } else if (part.inlineData && typeof part.inlineData === "object") {
        const inline = part.inlineData as { mimeType?: string; data?: string };
        if (inline.data && inline.mimeType?.startsWith("image/")) {
          anthropicContent.push({
            type: "image",
            source: { type: "base64", media_type: inline.mimeType, data: inline.data },
          });
        } else if (inline.data && inline.mimeType === "application/pdf") {
          anthropicContent.push({
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data: inline.data },
          });
        }
      }
    }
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
        max_tokens: 4096,
        system: schemaInstruction,
        messages: [{ role: "user", content: anthropicContent }],
      }),
      signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
    });
    const rawBody = await response.text();
    let parsed: {
      content?: Array<{ text?: unknown }>;
      error?: { type?: unknown; message?: unknown };
    } | null = null;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      const msg = typeof parsed?.error?.message === "string" ? parsed.error.message : rawBody.slice(0, 240);
      const st = typeof parsed?.error?.type === "string" ? parsed.error.type : "";
      throw new GeminiRestError(msg || `HTTP ${response.status}`, response.status, st);
    }
    const rawText = (parsed?.content ?? [])
      .map((b) => (typeof b.text === "string" ? b.text : ""))
      .join("")
      .trim();
    if (!rawText) throw new Error("Empty model response.");
    return rawText;
  }

  const openAiContent: Array<Record<string, unknown>> = [];
  for (const part of params.parts) {
    if (typeof part.text === "string") {
      openAiContent.push({ type: "text", text: part.text });
    } else if (part.inlineData && typeof part.inlineData === "object") {
      const inline = part.inlineData as { mimeType?: string; data?: string };
      if (inline.data && inline.mimeType?.startsWith("image/")) {
        openAiContent.push({
          type: "image_url",
          image_url: { url: `data:${inline.mimeType};base64,${inline.data}` },
        });
      }
    }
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
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: schemaInstruction },
        { role: "user", content: openAiContent },
      ],
    }),
    signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
  });
  const rawBody = await response.text();
  let parsed: {
    choices?: Array<{ message?: { content?: unknown } }>;
    error?: { code?: unknown; message?: unknown; type?: unknown };
  } | null = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const msg = typeof parsed?.error?.message === "string" ? parsed.error.message : rawBody.slice(0, 240);
    const st = typeof parsed?.error?.code === "string"
      ? parsed.error.code
      : typeof parsed?.error?.type === "string"
        ? parsed.error.type
        : "";
    throw new GeminiRestError(msg || `HTTP ${response.status}`, response.status, st);
  }
  const content = parsed?.choices?.[0]?.message?.content;
  const rawText = typeof content === "string" ? content.trim() : "";
  if (!rawText) throw new Error("Empty model response.");
  return rawText;
}

async function generateStructuredWithRetry(params: {
  apiKey: string;
  parts: Array<Record<string, unknown>>;
  systemInstruction: string;
  schema: Record<string, unknown>;
  siteOrigin: string | null;
}) {
  let lastErr: unknown = null;
  let sawQuotaLimit = false;
  let sawModelNotFound = false;
  let sawInvalidJson = false;
  const provider = detectProviderFromKey(params.apiKey);
  const models = resolveProviderModels(provider.kind);

  for (const modelName of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
      }

      try {
        const rawText = await callStructuredProviderRest({
          kind: provider.kind,
          baseUrl: provider.baseUrl,
          apiKey: params.apiKey,
          model: modelName,
          parts: params.parts,
          systemInstruction: params.systemInstruction,
          schema: params.schema,
          siteOrigin: params.siteOrigin,
        });

        try {
          const parsed = JSON.parse(stripMarkdownJsonFence(rawText));
          return { parsed, modelUsed: modelName };
        } catch (parseErr) {
          sawInvalidJson = true;
          lastErr = new InvalidModelJsonError(
            parseErr instanceof Error ? parseErr.message : "Invalid JSON returned by model.",
          );
          break;
        }
      } catch (err) {
        lastErr = err;
        const status = err instanceof GeminiRestError ? err.status : extractErrorStatus(err);
        console.warn(
          `[ai-reviewer] Provider (${provider.kind}:${modelName}, attempt ${attempt + 1}) error (status=${status ?? "unknown"}):`,
          sanitizeServerLogMessage(err),
        );

        if (isModelNotFoundError(err)) {
          sawModelNotFound = true;
          break;
        }

        if (isPermanentAuthOrConfigError(err)) {
          throw err;
        }

        if (status === 429) {
          sawQuotaLimit = true;
          break;
        }

        if (isTransientRetryableError(err) && attempt === 0) {
          continue;
        }

        break;
      }
    }
  }

  const finalError = new Error(
    lastErr instanceof Error ? lastErr.message : "All AI Reviewer model attempts failed.",
  ) as Error & {
    sawQuotaLimit?: boolean;
    sawModelNotFound?: boolean;
    sawInvalidJson?: boolean;
    lastStatus?: number | null;
  };
  finalError.sawQuotaLimit = sawQuotaLimit;
  finalError.sawModelNotFound = sawModelNotFound;
  finalError.sawInvalidJson = sawInvalidJson;
  finalError.lastStatus =
    lastErr instanceof GeminiRestError ? lastErr.status : extractErrorStatus(lastErr);
  throw finalError;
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
    return jsonResponse({ error: HIGH_DEMAND_MESSAGE, code: "SUPABASE_ENV_MISSING" }, 503, corsHeaders);
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
    return jsonResponse(
      { error: "Please sign in to OneWall to use AI Reviewer." },
      401,
      corsHeaders,
    );
  }

  const accessToken = authHeader.slice(7).trim();
  const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseUserClient.auth.getUser(accessToken);

  if (authError || !user) {
    return jsonResponse(
      { error: "Your OneWall session has expired. Please sign in again." },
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

  const aiApiKey = readConfiguredAiApiKey();
  if (!aiApiKey) {
    return jsonResponse(
      {
        error:
          "AI_API_KEY is not configured in Supabase Edge Function Secrets. Add AI_API_KEY under Edge Functions → Secrets.",
        code: "AI_API_KEY_NOT_CONFIGURED",
        retryable: false,
      },
      503,
      corsHeaders,
    );
  }

  const rateStatus = checkRateLimit(user.id, extractClientIp(req));
  if (!rateStatus.allowed) {
    return jsonResponse(
      {
        error: `Too many AI Reviewer requests. Please wait ${rateStatus.retryAfterSeconds}s and try again.`,
        retryAfterSeconds: rateStatus.retryAfterSeconds,
        code: "RATE_LIMITED",
      },
      429,
      corsHeaders,
      {
        "Retry-After": String(rateStatus.retryAfterSeconds),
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
    return jsonResponse(
      { error: "Request payload exceeds the maximum allowed size." },
      413,
      corsHeaders,
    );
  }

  let body: ReviewerRequestPayload;
  try {
    body = JSON.parse(rawBodyText) as ReviewerRequestPayload;
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400, corsHeaders);
  }

  if (body.action !== undefined && body.action !== "analyze" && body.action !== "generate") {
    return jsonResponse(
      { error: "Invalid action. Expected 'analyze' or 'generate'." },
      400,
      corsHeaders,
    );
  }

  const action = body.action === "analyze" ? "analyze" : "generate";
  const rawSources = Array.isArray(body.sources) ? body.sources : [];
  if (rawSources.length === 0 || rawSources.length > MAX_SOURCES_PER_REQUEST) {
    return jsonResponse(
      {
        error: `Please include between 1 and ${MAX_SOURCES_PER_REQUEST} study files.`,
      },
      400,
      corsHeaders,
    );
  }

  const contentParts: Array<Record<string, unknown>> = [];
  let totalBinaryBytes = 0;

  for (let i = 0; i < rawSources.length; i += 1) {
    const src = rawSources[i];
    if (!src || typeof src.fileName !== "string") continue;

    const cleanName = src.fileName.trim().slice(0, 180) || `Document_${i + 1}`;
    const extractedText =
      typeof src.extractedText === "string"
        ? src.extractedText.trim().slice(0, MAX_EXTRACTED_CHARS_PER_SOURCE)
        : "";

    const storagePath =
      typeof src.storagePath === "string" ? src.storagePath.trim() : "";

    // Security check: only allow fetching Storage objects inside the authenticated user's own folder
    const canFetchFromStorage =
      storagePath.length > 0 &&
      storagePath.startsWith(`${user.id}/`) &&
      !storagePath.includes("..");

    const needsVision = Boolean(src.needsVisionOcr);

    if (extractedText) {
      contentParts.push({
        text: `=== SOURCE FILE ${i + 1}: "${cleanName}" (${src.fileType || "document"}) ===\n${extractedText}`,
      });
    }

    if (needsVision && canFetchFromStorage) {
      const { data: blobData, error: dlError } = await supabaseUserClient.storage
        .from(STORAGE_BUCKET)
        .download(storagePath);

      if (dlError || !blobData) {
        console.warn(
          `Could not download vision source "${cleanName}" for user:`,
          sanitizeServerLogMessage(dlError),
        );
        if (!extractedText) {
          contentParts.push({
            text: `=== SOURCE FILE ${i + 1}: "${cleanName}" ===\n[Warning: Visual file could not be read from storage. Note this in unclearOrMissingNotes.]`,
          });
        }
        continue;
      }

      const buf = new Uint8Array(await blobData.arrayBuffer());
      if (buf.byteLength > 0 && totalBinaryBytes + buf.byteLength <= MAX_TOTAL_BINARY_BYTES) {
        totalBinaryBytes += buf.byteLength;
        const allowedMime =
          src.mimeType === "application/pdf" ||
          src.mimeType === "image/png" ||
          src.mimeType === "image/jpeg" ||
          src.mimeType === "image/webp"
            ? src.mimeType
            : "application/octet-stream";

        contentParts.push({
          text: `=== VISUAL SOURCE FILE ${i + 1}: "${cleanName}" (${allowedMime}) ===`,
        });
        contentParts.push({
          inlineData: {
            mimeType: allowedMime,
            data: uint8ArrayToBase64(buf),
          },
        });
      } else if (!extractedText) {
        contentParts.push({
          text: `=== SOURCE FILE ${i + 1}: "${cleanName}" ===\n[Notice: File exceeded combined visual processing limit. Report this limitation cleanly without inventing facts.]`,
        });
      }
    }
  }

  if (contentParts.length === 0) {
    return jsonResponse(
      {
        error:
          "No readable document text or visual pages were available to analyze.",
      },
      400,
      corsHeaders,
    );
  }

  const config = body.config ?? {};
  const existingPrompts = Array.isArray(body.existingQuestionPrompts)
    ? body.existingQuestionPrompts
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .slice(0, 40)
    : [];

  const materialType: StudyMaterialType =
    config.materialType === "quiz" ||
    config.materialType === "flashcards" ||
    config.materialType === "practice-exam" ||
    config.materialType === "summary"
      ? config.materialType
      : "reviewer";

  const systemInstruction =
    "You are ONEWALL AI Reviewer, a strict academic study assistant. " +
    "You read actual uploaded lecture slides, PDFs, Word documents, notes, and study photos, " +
    "and produce accurate, well-organized study materials strictly grounded in those sources. Never fabricate facts outside the uploaded files.";

  const taskInstruction = buildInstructionForAction(action, config, existingPrompts);
  contentParts.push({ text: taskInstruction });

  const schema =
    action === "analyze"
      ? ANALYSIS_SCHEMA
      : resolveSchemaForMaterialType(materialType);

  try {
    const { parsed, modelUsed } = await generateStructuredWithRetry({
      apiKey: aiApiKey,
      parts: contentParts,
      systemInstruction,
      schema,
      siteOrigin: origin,
    });

    return jsonResponse(
      {
        action,
        data: parsed,
        model: modelUsed,
        remainingRequests: rateStatus.remaining,
      },
      200,
      corsHeaders,
      { "X-RateLimit-Remaining": String(rateStatus.remaining) },
    );
  } catch (err) {
    const safeDetail = sanitizeServerLogMessage(err);
    console.error("AI Reviewer generation failed:", safeDetail);

    if (isPermanentAuthOrConfigError(err)) {
      const status = err instanceof GeminiRestError ? err.status : extractErrorStatus(err);
      const detailSuffix = safeDetail ? ` (${status ?? "error"}: ${safeDetail})` : "";
      return jsonResponse(
        {
          error: `AI provider rejected AI_API_KEY${detailSuffix}. Verify AI_API_KEY in Supabase Edge Functions → Secrets.`,
          code: "AI_PROVIDER_AUTH_ERROR",
          retryable: false,
        },
        502,
        corsHeaders,
      );
    }

    const meta = err as {
      sawQuotaLimit?: boolean;
      sawModelNotFound?: boolean;
      sawInvalidJson?: boolean;
      lastStatus?: number | null;
    };

    if (meta.sawQuotaLimit) {
      return jsonResponse(
        {
          error:
            "The AI provider rate limit or quota was reached right now. Please wait a minute and try again.",
          code: "QUOTA_EXCEEDED",
          retryable: true,
        },
        429,
        corsHeaders,
      );
    }

    if (meta.sawModelNotFound && meta.lastStatus === 404) {
      return jsonResponse(
        {
          error:
            "None of the configured Gemini models were enabled for your AI_API_KEY. Verify your key permissions or set AI_MODEL in Supabase Secrets.",
          code: "MODEL_NOT_FOUND",
          retryable: false,
        },
        502,
        corsHeaders,
      );
    }

    if (meta.sawInvalidJson) {
      return jsonResponse(
        {
          error:
            "AI Reviewer received an incomplete response for this file size. Try fewer pages or a shorter selection.",
          code: "INVALID_MODEL_OUTPUT",
          retryable: true,
        },
        502,
        corsHeaders,
      );
    }

    const status = extractErrorStatus(err);
    return jsonResponse(
      {
        error: HIGH_DEMAND_MESSAGE,
        code: "UPSTREAM_UNAVAILABLE",
        retryable: true,
      },
      status === 429 ? 429 : 503,
      corsHeaders,
    );
  }
});
