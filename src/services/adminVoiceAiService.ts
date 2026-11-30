import { supabase } from '../supabaseClient';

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

async function getAdminAccessToken(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new AdminVoiceAiError('Administrator sign-in required.', 401, 'UNAUTHENTICATED');
  }
  return session.access_token;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new AdminVoiceAiError('Unexpected server response.', res.status);
  }
  const payload = (await res.json()) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new AdminVoiceAiError(
      payload?.error || `Request failed (${res.status}).`,
      res.status,
      payload?.code,
    );
  }
  return payload;
}

export async function fetchAdminVoiceSession(): Promise<AdminVoiceSessionResponse> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/session', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonOrThrow<AdminVoiceSessionResponse>(res);
}

export async function clearAdminVoiceSession(): Promise<void> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/session', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  await parseJsonOrThrow<{ success: boolean }>(res);
}

export async function sendAdminVoiceCommand(params: {
  message: string;
  workspaceSnapshot: AdminWorkspaceSnapshotPayload;
  signal?: AbortSignal;
}): Promise<AdminVoiceTurnResponse> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/voice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      message: params.message,
      workspaceSnapshot: params.workspaceSnapshot,
    }),
    signal: params.signal,
  });
  return parseJsonOrThrow<AdminVoiceTurnResponse>(res);
}

export async function resolveAdminPendingAction(params: {
  confirmationId: string;
  decision: 'confirm' | 'cancel';
}): Promise<AdminConfirmActionResponse> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/confirm', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      confirmationId: params.confirmationId,
      decision: params.decision,
    }),
  });
  return parseJsonOrThrow<AdminConfirmActionResponse>(res);
}

export async function transcribeAdminAudio(params: {
  audioBase64: string;
  mimeType: string;
  signal?: AbortSignal;
}): Promise<{ transcript: string }> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/transcribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
    }),
    signal: params.signal,
  });
  return parseJsonOrThrow<{ transcript: string }>(res);
}

export async function synthesizeAdminSpeech(params: {
  text: string;
  voiceName?: 'Kore' | 'Fenrir' | 'Zephyr' | 'Puck' | 'Charon';
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string; model: string }> {
  const token = await getAdminAccessToken();
  const res = await fetch('/api/ai/admin/tts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      text: params.text,
      voiceName: params.voiceName ?? 'Kore',
    }),
    signal: params.signal,
  });
  return parseJsonOrThrow<{ audioBase64: string; mimeType: string; model: string }>(res);
}
