import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';

export interface AdminVoiceTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  toolsUsed?: string[];
}

export interface PendingAdminAction {
  confirmationId: string;
  actionType:
    | 'publish_announcement'
    | 'delete_content'
    | 'resolve_report'
    | 'restrict_user'
    | 'toggle_site_mode'
    | 'broadcast_alert';
  permission: string;
  riskLevel: 'medium' | 'high';
  title: string;
  summary: string;
  targetLabel: string;
  payload: Record<string, unknown>;
  createdAt: string;
  expiresAtMs: number;
}

export interface AdminAiAuditEntry {
  id: string;
  adminUserId: string;
  adminEmail: string;
  action: string;
  permission: string;
  target: string;
  outcome: 'executed' | 'pending_confirmation' | 'cancelled' | 'denied';
  details: string;
  createdAt: string;
}

export interface AdminWorkspaceSnapshotPayload {
  onlineUsers: Array<{
    userId: string;
    displayName: string;
    username?: string;
    isVerified?: boolean;
    isOwner?: boolean;
  }>;
  pendingReports: Array<{
    id: string;
    targetType: string;
    targetId: string;
    targetAuthorId: string;
    targetAuthorName: string;
    targetExcerpt: string;
    reason: string;
    reporterName: string;
    status: string;
    createdAt: string;
  }>;
  spamSignals: Array<{
    id: string;
    source: string;
    authorName: string;
    reason: string;
    sample: string;
  }>;
  governance: {
    maintenanceEnabled: boolean;
    maintenanceMessage: string;
    readOnlyEnabled: boolean;
    readOnlyMessage: string;
    chatSlowModeSeconds: number;
    restrictedCount: number;
    blockedWordsCount: number;
    featureFlags: Record<string, boolean>;
  };
  activeAdminTab: string;
}

export interface AdminClientDirective {
  type: string;
  [key: string]: unknown;
}

export interface AdminVoiceSessionResponse {
  admin: {
    userId: string;
    email: string;
    displayName: string;
  };
  geminiConfigured: boolean;
  history: AdminVoiceTurn[];
  pendingActions: PendingAdminAction[];
  recentAuditLogs: AdminAiAuditEntry[];
}

export interface AdminVoiceTurnResponse {
  reply: string;
  model: string;
  toolsUsed: string[];
  createdPendingActions: PendingAdminAction[];
  pendingActions: PendingAdminAction[];
  clientDirectives: AdminClientDirective[];
  remainingRequests?: number;
}

export interface AdminConfirmActionResponse {
  status: 'executed' | 'cancelled';
  confirmationId: string;
  actionType?: PendingAdminAction['actionType'];
  message: string;
  clientDirective?: AdminClientDirective;
}

export class AdminVoiceAiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = 'AdminVoiceAiError';
    this.status = status;
    this.code = code;
  }
}

const ADMIN_VOICE_EDGE_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/admin-voice-ai`;

async function getAdminAccessToken(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new AdminVoiceAiError('Administrator sign-in required.', 401, 'UNAUTHENTICATED');
  }
  return session.access_token;
}

async function invokeAdminVoiceEdge<T>(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const token = await getAdminAccessToken();
  const res = await fetch(ADMIN_VOICE_EDGE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLIC_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  const sbErrorCode = (res.headers.get('sb-error-code') || '').toUpperCase();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (res.status === 404 && sbErrorCode === 'NOT_FOUND') {
    throw new AdminVoiceAiError(
      'The "admin-voice-ai" Edge Function is not deployed yet in your Supabase Dashboard.',
      404,
      'NOT_DEPLOYED',
    );
  }

  if (!contentType.includes('application/json')) {
    throw new AdminVoiceAiError('Unexpected server response.', res.status);
  }

  const payload = (await res.json()) as T & {
    error?: string;
    message?: string;
    code?: string;
  };

  if (!res.ok) {
    const rawMsg = (payload?.error || payload?.message || '').trim();
    const isNotFound =
      res.status === 404 &&
      (sbErrorCode === 'NOT_FOUND' || rawMsg.toLowerCase().includes('not found'));
    throw new AdminVoiceAiError(
      isNotFound
        ? 'The "admin-voice-ai" Edge Function is not deployed yet in your Supabase Dashboard.'
        : rawMsg || `Request failed (${res.status}).`,
      res.status,
      isNotFound ? 'NOT_DEPLOYED' : payload?.code,
    );
  }

  return payload;
}

export async function fetchAdminVoiceSession(): Promise<AdminVoiceSessionResponse> {
  return invokeAdminVoiceEdge<AdminVoiceSessionResponse>({ action: 'session_get' });
}

export async function clearAdminVoiceSession(): Promise<void> {
  await invokeAdminVoiceEdge<{ success: boolean }>({ action: 'session_clear' });
}

export async function sendAdminVoiceCommand(params: {
  message: string;
  workspaceSnapshot: AdminWorkspaceSnapshotPayload;
  signal?: AbortSignal;
}): Promise<AdminVoiceTurnResponse> {
  return invokeAdminVoiceEdge<AdminVoiceTurnResponse>(
    {
      action: 'voice',
      message: params.message,
      workspaceSnapshot: params.workspaceSnapshot,
    },
    params.signal,
  );
}

export async function resolveAdminPendingAction(params: {
  confirmationId: string;
  decision: 'confirm' | 'cancel';
}): Promise<AdminConfirmActionResponse> {
  return invokeAdminVoiceEdge<AdminConfirmActionResponse>({
    action: 'confirm',
    confirmationId: params.confirmationId,
    decision: params.decision,
  });
}

export async function transcribeAdminAudio(params: {
  audioBase64: string;
  mimeType: string;
  signal?: AbortSignal;
}): Promise<{ transcript: string }> {
  return invokeAdminVoiceEdge<{ transcript: string }>(
    {
      action: 'transcribe',
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
    },
    params.signal,
  );
}

export async function synthesizeAdminSpeech(params: {
  text: string;
  voiceName?: 'Kore' | 'Fenrir' | 'Zephyr' | 'Puck' | 'Charon';
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string; model: string }> {
  return invokeAdminVoiceEdge<{ audioBase64: string; mimeType: string; model: string }>(
    {
      action: 'tts',
      text: params.text,
      voiceName: params.voiceName ?? 'Kore',
    },
    params.signal,
  );
}
