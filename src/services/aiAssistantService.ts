import { supabase } from '../supabaseClient';

export interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiAssistantReply {
  reply: string;
  model: string;
  remainingRequests?: number;
}

export const ONEWALL_AI_HIGH_DEMAND_MESSAGE =
  'ONEWALL AI is experiencing high demand right now. Please try again in a moment.';
export const OPENLINE_HIGH_DEMAND_MESSAGE = ONEWALL_AI_HIGH_DEMAND_MESSAGE;

export class AiAssistantError extends Error {
  status: number;
  notDeployed: boolean;
  retryable: boolean;

  constructor(
    message: string,
    status = 500,
    notDeployed = false,
    retryable = false,
  ) {
    super(message);
    this.name = 'AiAssistantError';
    this.status = status;
    this.notDeployed = notDeployed;
    this.retryable = retryable;
  }
}

function deduplicateConsecutiveTurns(turns: AiChatTurn[]): AiChatTurn[] {
  const sanitized: AiChatTurn[] = [];
  for (const turn of turns.slice(-10)) {
    const cleanText = turn.text.trim().slice(0, 1500);
    if (!cleanText) continue;
    const prev = sanitized[sanitized.length - 1];
    if (prev && prev.role === turn.role && prev.text === cleanText) {
      continue;
    }
    sanitized.push({
      role: turn.role,
      text: cleanText,
    });
  }
  return sanitized;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeAiErrorMessage(raw: string): string {
  return raw.replace(/\bOpenline AI\b/gi, 'ONEWALL AI');
}

async function tryLocalServerAiChat(params: {
  accessToken: string;
  message: string;
  history: AiChatTurn[];
  includeProfileContext: boolean;
}): Promise<
  | { ok: true; data: AiAssistantReply }
  | { ok: false; shouldFallbackToEdge: boolean; error?: AiAssistantError }
> {
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        includeProfileContext: params.includeProfileContext,
      }),
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return { ok: false, shouldFallbackToEdge: true };
    }

    const payload = (await res.json()) as Partial<AiAssistantReply> & {
      error?: unknown;
      code?: unknown;
    };

    if (res.ok && payload.reply) {
      return {
        ok: true,
        data: {
          reply: payload.reply,
          model: payload.model ?? 'gemini-4-hydrogen',
          remainingRequests: payload.remainingRequests,
        },
      };
    }

    const code = typeof payload.code === 'string' ? payload.code : '';
    const msg =
      typeof payload.error === 'string' && payload.error.trim()
        ? normalizeAiErrorMessage(payload.error.trim())
        : ONEWALL_AI_HIGH_DEMAND_MESSAGE;

    if (code === 'MISSING_API_KEY' || res.status === 404) {
      return { ok: false, shouldFallbackToEdge: true };
    }

    if (
      res.status === 401 ||
      res.status === 400 ||
      res.status === 403 ||
      code === 'API_KEY_INVALID' ||
      code === 'PERMISSION_DENIED'
    ) {
      return {
        ok: false,
        shouldFallbackToEdge: false,
        error: new AiAssistantError(msg, res.status, false, false),
      };
    }

    return {
      ok: false,
      shouldFallbackToEdge: false,
      error: new AiAssistantError(
        msg,
        res.status,
        false,
        res.status === 503 || res.status === 429 || res.status >= 500,
      ),
    };
  } catch {
    return { ok: false, shouldFallbackToEdge: true };
  }
}

export async function askOneWallAiAssistant(params: {
  message: string;
  history?: AiChatTurn[];
  includeProfileContext?: boolean;
}): Promise<AiAssistantReply> {
  const cleanMessage = params.message.trim();
  if (!cleanMessage) {
    throw new AiAssistantError('Please type a message first.', 400, false, false);
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new AiAssistantError('Please sign in to use ONEWALL AI.', 401, false, false);
  }

  const history = deduplicateConsecutiveTurns(params.history ?? []);
  const truncatedMessage = cleanMessage.slice(0, 2000);
  const includeProfileContext = params.includeProfileContext ?? true;

  // 1. Prefer server-side /api/ai/chat when GEMINI_API_KEY is configured in the app environment
  const localAttempt = await tryLocalServerAiChat({
    accessToken: session.access_token,
    message: truncatedMessage,
    history,
    includeProfileContext,
  });

  if (localAttempt.ok) {
    return localAttempt.data;
  }

  if (!localAttempt.shouldFallbackToEdge && localAttempt.error) {
    throw localAttempt.error;
  }

  // 2. Fall back to Supabase Edge Function with automatic transient retries
  const maxEdgeAttempts = 3;
  let lastThrownError: AiAssistantError | null = null;

  for (let attempt = 0; attempt < maxEdgeAttempts; attempt += 1) {
    if (attempt > 0) {
      await sleep(350 * attempt);
    }

    const { data, error } = await supabase.functions.invoke('ai-assistant', {
      body: {
        message: truncatedMessage,
        history,
        includeProfileContext,
      },
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });

    if (error) {
      const context = (error as { context?: Response }).context;
      const status = context?.status ?? 500;
      let backendMessage = '';

      if (context && typeof context.json === 'function') {
        try {
          const body = (await context.clone().json()) as { error?: unknown };
          if (typeof body?.error === 'string' && body.error.trim()) {
            backendMessage = normalizeAiErrorMessage(body.error.trim());
          }
        } catch {
          // Ignore unparseable non-JSON error payloads
        }
      }

      const rawInvokeMessage = (error.message || '').toLowerCase();
      const notDeployed =
        status === 404 && !backendMessage
          ? true
          : rawInvokeMessage.includes('not found');

      if (notDeployed) {
        throw new AiAssistantError(
          'ONEWALL AI is temporarily unavailable right now. Please try again in a moment.',
          404,
          true,
          false,
        );
      }

      const isTransientStatus =
        status === 503 || status === 429 || status === 500 || status === 502 || status === 504;

      if (status === 401) {
        throw new AiAssistantError(
          'Your session expired. Please sign in again.',
          401,
          false,
          false,
        );
      }

      lastThrownError = new AiAssistantError(
        backendMessage || ONEWALL_AI_HIGH_DEMAND_MESSAGE,
        status,
        false,
        isTransientStatus,
      );

      if (isTransientStatus && attempt < maxEdgeAttempts - 1) {
        continue;
      }

      throw lastThrownError;
    }

    const payload = data as (Partial<AiAssistantReply> & { error?: unknown }) | null;
    if (typeof payload?.error === 'string' && payload.error.trim()) {
      throw new AiAssistantError(
        normalizeAiErrorMessage(payload.error.trim()),
        400,
        false,
        false,
      );
    }

    if (!payload?.reply) {
      lastThrownError = new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true);
      if (attempt < maxEdgeAttempts - 1) {
        continue;
      }
      throw lastThrownError;
    }

    return {
      reply: payload.reply,
      model: payload.model ?? 'gemini-4-hydrogen',
      remainingRequests: payload.remainingRequests,
    };
  }

  throw lastThrownError ?? new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true);
}

export async function askOneWallAiAssistantStream(params: {
  message: string;
  history?: AiChatTurn[];
  includeProfileContext?: boolean;
  onDelta?: (accumulatedText: string, delta: string) => void;
  signal?: AbortSignal;
}): Promise<AiAssistantReply> {
  const cleanMessage = params.message.trim();
  if (!cleanMessage) {
    throw new AiAssistantError('Please type a message first.', 400, false, false);
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new AiAssistantError('Please sign in to use ONEWALL AI.', 401, false, false);
  }

  const history = deduplicateConsecutiveTurns(params.history ?? []);
  const truncatedMessage = cleanMessage.slice(0, 2000);
  const includeProfileContext = params.includeProfileContext ?? true;

  let shouldFallbackToStandard = false;

  try {
    const res = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        message: truncatedMessage,
        history,
        includeProfileContext,
      }),
      signal: params.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as { error?: unknown; code?: unknown };
      const code = typeof payload.code === 'string' ? payload.code : '';
      const msg =
        typeof payload.error === 'string' && payload.error.trim()
          ? normalizeAiErrorMessage(payload.error.trim())
          : ONEWALL_AI_HIGH_DEMAND_MESSAGE;

      if (code === 'MISSING_API_KEY' || res.status === 404) {
        shouldFallbackToStandard = true;
      } else {
        const retryable = res.status === 503 || res.status === 429 || res.status >= 500;
        throw new AiAssistantError(msg, res.status, false, retryable);
      }
    } else if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
      shouldFallbackToStandard = true;
    } else {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let accumulated = '';
      let finalReply: AiAssistantReply | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split('\n\n');
        sseBuffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const dataLines = rawEvent
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart());

          if (dataLines.length === 0) continue;
          const jsonText = dataLines.join('\n');
          let parsed: {
            delta?: unknown;
            done?: unknown;
            reply?: unknown;
            model?: unknown;
            remainingRequests?: unknown;
            error?: unknown;
            status?: unknown;
          };
          try {
            parsed = JSON.parse(jsonText);
          } catch {
            continue;
          }

          if (typeof parsed.error === 'string' && parsed.error.trim()) {
            const status = typeof parsed.status === 'number' ? parsed.status : 503;
            throw new AiAssistantError(
              normalizeAiErrorMessage(parsed.error.trim()),
              status,
              false,
              status === 503 || status === 429 || status >= 500,
            );
          }

          if (typeof parsed.delta === 'string' && parsed.delta.length > 0) {
            accumulated += parsed.delta;
            params.onDelta?.(accumulated, parsed.delta);
          }

          if (parsed.done === true) {
            const replyText =
              typeof parsed.reply === 'string' && parsed.reply.trim()
                ? parsed.reply.trim()
                : accumulated.trim();
            finalReply = {
              reply: replyText,
              model: typeof parsed.model === 'string' ? parsed.model : 'gemini-4-hydrogen',
              remainingRequests:
                typeof parsed.remainingRequests === 'number'
                  ? parsed.remainingRequests
                  : undefined,
            };
          }
        }
      }

      if (finalReply && finalReply.reply) {
        return finalReply;
      }
      if (accumulated.trim()) {
        return {
          reply: accumulated.trim(),
          model: 'gemini-4-hydrogen',
        };
      }
      throw new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true);
    }
  } catch (err) {
    if (err instanceof AiAssistantError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    shouldFallbackToStandard = true;
  }

  if (shouldFallbackToStandard) {
    const fallbackResult = await askOneWallAiAssistant({
      message: truncatedMessage,
      history,
      includeProfileContext,
    });
    params.onDelta?.(fallbackResult.reply, fallbackResult.reply);
    return fallbackResult;
  }

  throw new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true);
}
