import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';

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
  'ONEWALL AI is temporarily unavailable right now. Please try again in a moment.';
export const OPENLINE_HIGH_DEMAND_MESSAGE = ONEWALL_AI_HIGH_DEMAND_MESSAGE;

export class AiAssistantError extends Error {
  status: number;
  notDeployed: boolean;
  retryable: boolean;
  code?: string;

  constructor(
    message: string,
    status = 500,
    notDeployed = false,
    retryable = false,
    code?: string,
  ) {
    super(message);
    this.name = 'AiAssistantError';
    this.status = status;
    this.notDeployed = notDeployed;
    this.retryable = retryable;
    this.code = code;
  }
}

const AI_ASSISTANT_EDGE_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/ai-assistant`;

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

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function normalizeAiErrorMessage(raw: string): string {
  return raw.replace(/\bOpenline AI\b/gi, 'ONEWALL AI');
}

async function invokeAiAssistantEdge(params: {
  accessToken: string;
  message: string;
  history: AiChatTurn[];
  includeProfileContext: boolean;
  signal?: AbortSignal;
}): Promise<AiAssistantReply> {
  const maxEdgeAttempts = 3;
  let lastThrownError: AiAssistantError | null = null;

  for (let attempt = 0; attempt < maxEdgeAttempts; attempt += 1) {
    if (attempt > 0) {
      await sleep(350 * attempt, params.signal);
    }

    let res: Response;
    try {
      res = await fetch(AI_ASSISTANT_EDGE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_PUBLIC_KEY,
          Authorization: `Bearer ${params.accessToken}`,
        },
        body: JSON.stringify({
          message: params.message,
          history: params.history,
          includeProfileContext: params.includeProfileContext,
        }),
        signal: params.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastThrownError = new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true);
      if (attempt < maxEdgeAttempts - 1) {
        continue;
      }
      throw lastThrownError;
    }

    const sbErrorCode = (res.headers.get('sb-error-code') || '').toUpperCase();
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    let payload:
      | (Partial<AiAssistantReply> & { error?: unknown; message?: unknown; code?: unknown })
      | null = null;
    if (contentType.includes('application/json')) {
      try {
        payload = (await res.json()) as Partial<AiAssistantReply> & {
          error?: unknown;
          message?: unknown;
          code?: unknown;
        };
      } catch {
        payload = null;
      }
    }

    if (!res.ok) {
      const rawError =
        typeof payload?.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : typeof payload?.message === 'string' && payload.message.trim()
            ? payload.message.trim()
            : '';
      const backendMessage = rawError ? normalizeAiErrorMessage(rawError) : '';
      const backendCode =
        typeof payload?.code === 'string' && payload.code.trim() ? payload.code.trim() : undefined;
      const notDeployed =
        res.status === 404 &&
        (sbErrorCode === 'NOT_FOUND' || !backendMessage || rawError.toLowerCase().includes('not found'));

      if (notDeployed) {
        throw new AiAssistantError(
          'The ONEWALL AI Edge Function ("ai-assistant") is not deployed yet in your Supabase Dashboard.',
          404,
          true,
          false,
          'NOT_DEPLOYED',
        );
      }

      if (res.status === 401) {
        throw new AiAssistantError(
          backendMessage || 'Your session expired. Please sign in again.',
          401,
          false,
          false,
          backendCode || 'UNAUTHENTICATED',
        );
      }

      if (res.status === 400 || res.status === 403) {
        throw new AiAssistantError(
          backendMessage || 'You do not have permission to access ONEWALL AI right now.',
          res.status,
          false,
          false,
          backendCode,
        );
      }

      if (res.status === 429) {
        throw new AiAssistantError(
          backendMessage || 'Too many requests. Please wait a moment before trying again.',
          429,
          false,
          true,
          backendCode || 'RATE_LIMITED',
        );
      }

      const isNonRetryableConfigError =
        backendCode === 'AI_API_KEY_NOT_CONFIGURED' ||
        backendCode === 'AI_PROVIDER_AUTH_ERROR' ||
        backendCode === 'MODEL_NOT_FOUND';

      const isTransientStatus =
        !isNonRetryableConfigError &&
        (res.status === 503 || res.status === 500 || res.status === 502 || res.status === 504);

      lastThrownError = new AiAssistantError(
        backendMessage || ONEWALL_AI_HIGH_DEMAND_MESSAGE,
        res.status,
        false,
        isTransientStatus,
        backendCode || sbErrorCode || 'UPSTREAM_UNAVAILABLE',
      );

      if (isTransientStatus && attempt < maxEdgeAttempts - 1) {
        continue;
      }

      throw lastThrownError;
    }

    if (!payload?.reply) {
      lastThrownError = new AiAssistantError(ONEWALL_AI_HIGH_DEMAND_MESSAGE, 503, false, true, 'EMPTY_REPLY');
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

export async function askOneWallAiAssistant(params: {
  message: string;
  history?: AiChatTurn[];
  includeProfileContext?: boolean;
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

  return invokeAiAssistantEdge({
    accessToken: session.access_token,
    message: truncatedMessage,
    history,
    includeProfileContext,
    signal: params.signal,
  });
}

export async function askOneWallAiAssistantStream(params: {
  message: string;
  history?: AiChatTurn[];
  includeProfileContext?: boolean;
  onDelta?: (accumulatedText: string, delta: string) => void;
  signal?: AbortSignal;
}): Promise<AiAssistantReply> {
  const result = await askOneWallAiAssistant({
    message: params.message,
    history: params.history,
    includeProfileContext: params.includeProfileContext,
    signal: params.signal,
  });

  if (params.onDelta && result.reply) {
    const tokens = result.reply.match(/\S+\s*/g) ?? [result.reply];
    if (tokens.length <= 12 || params.signal?.aborted) {
      params.onDelta(result.reply, result.reply);
    } else {
      const batchSize = Math.max(2, Math.ceil(tokens.length / 18));
      let accumulated = '';
      for (let i = 0; i < tokens.length; i += batchSize) {
        if (params.signal?.aborted) break;
        const delta = tokens.slice(i, i + batchSize).join('');
        accumulated += delta;
        params.onDelta(accumulated, delta);
        if (i + batchSize < tokens.length) {
          await sleep(14, params.signal);
        }
      }
      if (accumulated !== result.reply && !params.signal?.aborted) {
        params.onDelta(result.reply, result.reply.slice(accumulated.length));
      }
    }
  }

  return result;
}
