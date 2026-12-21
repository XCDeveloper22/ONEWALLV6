import { supabase, SUPABASE_PUBLIC_KEY, SUPABASE_URL } from '../supabaseClient';

import type { PersistedAttachmentMeta } from './aiFileProcessor';

export type AssistantMode = 'general' | 'study' | 'writing' | 'code';

export interface AssistantInlineAttachment {
  name: string;
  mimeType: string;
  kind: 'document' | 'image';
  base64: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  mode?: AssistantMode;
  attachmentName?: string;
  attachments?: PersistedAttachmentMeta[];
  feedback?: 'up' | 'down';
}

export interface AssistantConversation {
  id: string;
  title: string;
  mode: AssistantMode;
  messages: AssistantMessage[];
  updatedAt: string;
}

export interface AssistantRequestResult {
  reply: string;
  model: string;
  source: 'supabase-edge' | 'server-proxy';
}

export class AssistantServiceError extends Error {
  needsEdgeDeploy: boolean;
  status?: number;

  constructor(message: string, options?: { needsEdgeDeploy?: boolean; status?: number }) {
    super(message);
    this.name = 'AssistantServiceError';
    this.needsEdgeDeploy = Boolean(options?.needsEdgeDeploy);
    this.status = options?.status;
  }
}

const EDGE_FUNCTION_NAME = 'onewall-ai';
const MAX_STORED_CONVERSATIONS = 40;
const MAX_STORED_MESSAGES_PER_THREAD = 80;

function getStorageKey(userId: string): string {
  return `onewall_ai_threads_v1_${userId}`;
}

export function createConversationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function deriveConversationTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New conversation';
  if (cleaned.length <= 48) return cleaned;
  return `${cleaned.slice(0, 45).trimEnd()}...`;
}

export function loadAssistantConversations(userId: string): AssistantConversation[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is AssistantConversation => {
        if (!item || typeof item !== 'object') return false;
        const c = item as Partial<AssistantConversation>;
        return typeof c.id === 'string' && typeof c.title === 'string' && Array.isArray(c.messages);
      })
      .map((conv): AssistantConversation => {
        const safeMode: AssistantMode =
          conv.mode === 'study' || conv.mode === 'writing' || conv.mode === 'code'
            ? conv.mode
            : 'general';
        return {
          ...conv,
          mode: safeMode,
          messages: conv.messages.slice(-MAX_STORED_MESSAGES_PER_THREAD),
          updatedAt: typeof conv.updatedAt === 'string' ? conv.updatedAt : new Date().toISOString(),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, MAX_STORED_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function saveAssistantConversations(
  userId: string,
  conversations: AssistantConversation[],
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const trimmed = conversations
      .slice(0, MAX_STORED_CONVERSATIONS)
      .map((conv) => ({
        ...conv,
        messages: conv.messages.slice(-MAX_STORED_MESSAGES_PER_THREAD),
      }));
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearAssistantConversations(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(getStorageKey(userId));
  } catch {
    // Ignore storage access errors
  }
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token?.trim();
  if (!token) {
    throw new AssistantServiceError('Please sign in again to chat with the assistant.', {
      status: 401,
    });
  }
  return token;
}

export async function sendAssistantMessage(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  mode: AssistantMode;
  contextText?: string;
  attachments?: AssistantInlineAttachment[];
  signal?: AbortSignal;
}): Promise<AssistantRequestResult> {
  const accessToken = await getAccessToken();
  const payload = {
    messages: params.messages.slice(-24).map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 16000),
    })),
    mode: params.mode,
    contextText: params.contextText ? params.contextText.trim().slice(0, 48000) : undefined,
    attachments:
      params.attachments && params.attachments.length > 0
        ? params.attachments.slice(0, 4)
        : undefined,
  };

  // 1. Primary path: invoke the Supabase Edge Function (uses API_KEY stored in Supabase Secrets)
  const edgeUrl = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/${EDGE_FUNCTION_NAME}`;
  let edgeNeedsDeploy = false;
  let edgeErrorMessage = '';

  try {
    const edgeRes = await fetch(edgeUrl, {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_PUBLIC_KEY,
      },
      body: JSON.stringify(payload),
    });

    if (edgeRes.ok) {
      const json = (await edgeRes.json()) as { reply?: unknown; model?: unknown };
      if (typeof json.reply === 'string' && json.reply.trim()) {
        return {
          reply: json.reply.trim(),
          model: typeof json.model === 'string' ? json.model : 'gemini-helium',
          source: 'supabase-edge',
        };
      }
      throw new AssistantServiceError('Received an empty response from the assistant.', {
        status: 502,
      });
    }

    const errJson = (await edgeRes.json().catch(() => ({}))) as {
      error?: unknown;
      message?: unknown;
      code?: unknown;
    };
    const msg =
      typeof errJson.error === 'string'
        ? errJson.error
        : typeof errJson.message === 'string'
          ? errJson.message
          : '';

    if (edgeRes.status === 404 || errJson.code === 'NOT_FOUND') {
      edgeNeedsDeploy = true;
      edgeErrorMessage = 'The onewall-ai Supabase Edge Function is not deployed yet.';
    } else if (edgeRes.status === 503) {
      throw new AssistantServiceError(
        msg || 'API_KEY secret is not configured in Supabase Edge Functions.',
        { needsEdgeDeploy: false, status: 503 },
      );
    } else if (edgeRes.status === 401 || edgeRes.status === 403 || edgeRes.status === 429) {
      throw new AssistantServiceError(msg || 'Request could not be completed.', {
        status: edgeRes.status,
      });
    } else if (edgeRes.status >= 500) {
      throw new AssistantServiceError(
        msg || `Assistant service returned HTTP ${edgeRes.status}.`,
        { status: edgeRes.status },
      );
    } else {
      throw new AssistantServiceError(msg || 'Unable to process your request.', {
        status: edgeRes.status,
      });
    }
  } catch (err) {
    if (err instanceof AssistantServiceError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Network / CORS failure typically means Edge Function hasn't been deployed yet
    edgeNeedsDeploy = true;
    edgeErrorMessage = 'The onewall-ai Supabase Edge Function is not deployed or reachable yet.';
  }

  // 2. Fallback path: server-side proxy (/api/ai/assistant) for preview / full-stack runtime
  try {
    const proxyRes = await fetch('/api/ai/assistant', {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (proxyRes.ok) {
      const json = (await proxyRes.json()) as { reply?: unknown; model?: unknown };
      if (typeof json.reply === 'string' && json.reply.trim()) {
        return {
          reply: json.reply.trim(),
          model: typeof json.model === 'string' ? json.model : 'gemini-helium',
          source: 'server-proxy',
        };
      }
    }

    const proxyErr = (await proxyRes.json().catch(() => ({}))) as {
      error?: unknown;
      code?: unknown;
    };
    const msg = typeof proxyErr.error === 'string' ? proxyErr.error : '';
    const needsDeploy = proxyErr.code === 'edge_function_not_deployed' || edgeNeedsDeploy;

    throw new AssistantServiceError(
      msg ||
        edgeErrorMessage ||
        'Deploy the onewall-ai Edge Function in Supabase to connect your API_KEY secret.',
      { needsEdgeDeploy: needsDeploy, status: proxyRes.status },
    );
  } catch (err) {
    if (err instanceof AssistantServiceError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new AssistantServiceError(
      edgeErrorMessage ||
        'Deploy the onewall-ai Edge Function in Supabase to connect your API_KEY secret.',
      { needsEdgeDeploy: edgeNeedsDeploy },
    );
  }
}

export async function sendPublicAssistantMessage(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
}): Promise<{ reply: string; model: string }> {
  const payload = {
    messages: params.messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 1200),
    })),
  };

  const res = await fetch('/api/ai/public', {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    reply?: unknown;
    model?: unknown;
    error?: unknown;
  };

  if (!res.ok) {
    throw new AssistantServiceError(
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'ONEWALL AI could not respond right now. Please try again.',
      { status: res.status },
    );
  }

  if (typeof data.reply !== 'string' || !data.reply.trim()) {
    throw new AssistantServiceError('Received an empty response. Please try again.', {
      status: 502,
    });
  }

  return {
    reply: data.reply.trim(),
    model: typeof data.model === 'string' ? data.model : 'gemini-helium',
  };
}
