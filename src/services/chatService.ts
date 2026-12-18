import type { RealtimeChannel } from '@supabase/supabase-js';
import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { supabase } from '../supabaseClient';
import {
  type WorldChatMessage,
  WORLD_CHAT_MESSAGE_MAX,
} from '../types/chat';
import type { FeedMediaItem } from '../types/feed';
import { FEED_MEDIA_BUCKET } from './feedService';

export const WORLD_CHAT_SETUP_SQL = `create table if not exists public.world_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  author_is_owner boolean not null default false,
  author_is_verified boolean not null default false,
  is_anonymous boolean not null default false,
  body text not null default '',
  media jsonb not null default '[]'::jsonb,
  reply_to_id uuid null,
  reply_to_author text not null default '',
  reply_to_preview text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists world_chat_messages_created_at_idx
  on public.world_chat_messages (created_at desc);

create table if not exists public.user_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_verified boolean not null default false,
  is_owner boolean not null default false,
  fb_page_url text not null default '',
  fb_name text not null default '',
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, delete on table public.world_chat_messages to authenticated;
grant select, insert, update on table public.user_verifications to authenticated;

alter table public.world_chat_messages enable row level security;
alter table public.user_verifications enable row level security;

drop policy if exists "Authenticated users view world chat" on public.world_chat_messages;
create policy "Authenticated users view world chat"
  on public.world_chat_messages for select to authenticated using (true);

drop policy if exists "Users send own world chat messages" on public.world_chat_messages;
create policy "Users send own world chat messages"
  on public.world_chat_messages for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users delete own world chat messages" on public.world_chat_messages;
create policy "Users delete own world chat messages"
  on public.world_chat_messages for delete to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Authenticated users view verifications" on public.user_verifications;
create policy "Authenticated users view verifications"
  on public.user_verifications for select to authenticated using (true);

drop policy if exists "Users manage own verification" on public.user_verifications;
create policy "Users manage own verification"
  on public.user_verifications for insert to authenticated
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users update own verification" on public.user_verifications;
create policy "Users update own verification"
  on public.user_verifications for update to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('feed-media', 'feed-media', true, 5368709120)
on conflict (id) do update set public = true, file_size_limit = 5368709120;

drop policy if exists "Public read feed media" on storage.objects;
create policy "Public read feed media"
  on storage.objects for select to public using (bucket_id = 'feed-media');

drop policy if exists "Authenticated users upload own feed media" on storage.objects;
create policy "Authenticated users upload own feed media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'feed-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own feed media" on storage.objects;
create policy "Users delete own feed media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'feed-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.world_chat_messages;
exception when duplicate_object then null; end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_verifications;
exception when duplicate_object then null; end $$;`;

export type ChatSetupReason = 'missing_table' | 'permission_denied';

export class ChatSetupError extends Error {
  public readonly reason: ChatSetupReason;

  constructor(reason: ChatSetupReason, message: string) {
    super(message);
    this.name = 'ChatSetupError';
    this.reason = reason;
  }
}

function classifyChatError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';
  const lower = msg.toLowerCase();

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes("Could not find the table 'public.world_chat_messages'")
  ) {
    return new ChatSetupError(
      'missing_table',
      'The public.world_chat_messages table has not been created in Supabase yet.',
    );
  }

  if (
    error.code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security')
  ) {
    return new ChatSetupError(
      'permission_denied',
      'Permission denied for world_chat_messages. Run the setup SQL in Supabase.',
    );
  }

  return new Error(msg || fallbackMessage);
}

function normalizeMedia(raw: unknown): FeedMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const items: FeedMediaItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const url = typeof obj.url === 'string' ? obj.url : '';
    if (!url) continue;
    items.push({
      url,
      path: typeof obj.path === 'string' ? obj.path : '',
      type:
        obj.type === 'video'
          ? 'video'
          : obj.type === 'document'
            ? 'document'
            : obj.type === 'audio'
              ? 'audio'
              : 'image',
      name: typeof obj.name === 'string' ? obj.name : 'attachment',
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
      ext: typeof obj.ext === 'string' ? obj.ext : undefined,
      mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
      durationSec: typeof obj.durationSec === 'number' ? obj.durationSec : undefined,
    });
  }
  return items;
}

export function normalizeChatMessage(raw: Record<string, unknown>): WorldChatMessage {
  const authorName = typeof raw.author_name === 'string' ? raw.author_name : '';
  const isAnonymous = Boolean(raw.is_anonymous) || authorName === 'Anonymous';

  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: isAnonymous ? (authorName.trim() || 'Anonymous') : authorName,
    author_avatar: isAnonymous
      ? ''
      : typeof raw.author_avatar === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.author_avatar)
        : '',
    author_is_owner: isAnonymous ? false : Boolean(raw.author_is_owner),
    author_is_verified: isAnonymous ? false : Boolean(raw.author_is_verified),
    is_anonymous: isAnonymous,
    body: typeof raw.body === 'string' ? raw.body : '',
    media: normalizeMedia(raw.media),
    reply_to_id: typeof raw.reply_to_id === 'string' && raw.reply_to_id ? raw.reply_to_id : null,
    reply_to_author: typeof raw.reply_to_author === 'string' ? raw.reply_to_author : '',
    reply_to_preview: typeof raw.reply_to_preview === 'string' ? raw.reply_to_preview : '',
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

export async function fetchWorldChatMessages(): Promise<WorldChatMessage[]> {
  const { data, error } = await supabase
    .from('world_chat_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    throw classifyChatError(error, 'Failed to load world chat messages.');
  }

  const normalized = ((data ?? []) as Record<string, unknown>[]).map(normalizeChatMessage);
  normalized.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  return normalized;
}

export function subscribeToWorldChatMessages(
  onMessages: (messages: WorldChatMessage[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  let currentList: WorldChatMessage[] = [];
  let hasInitialLoad = false;

  const load = async () => {
    try {
      const items = await fetchWorldChatMessages();
      if (!active) return;
      currentList = items;
      hasInitialLoad = true;
      onMessages(currentList);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void load();

  const channel = supabase
    .channel('onewall-world-chat-db')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'world_chat_messages' },
      (payload) => {
        if (!active) return;
        if (!hasInitialLoad) {
          void load();
          return;
        }

        if (payload.eventType === 'INSERT' && payload.new) {
          const item = normalizeChatMessage(payload.new as Record<string, unknown>);
          if (!item.id) return;
          if (currentList.some((m) => m.id === item.id)) return;
          const next = [...currentList, item];
          if (next.length > 200) {
            next.splice(0, next.length - 200);
          }
          currentList = next;
          onMessages(currentList);
          return;
        }

        if (payload.eventType === 'UPDATE' && payload.new) {
          const item = normalizeChatMessage(payload.new as Record<string, unknown>);
          if (!item.id) return;
          let replaced = false;
          const next = currentList.map((m) => {
            if (m.id === item.id) {
              replaced = true;
              return item;
            }
            return m;
          });
          currentList = replaced ? next : [...next, item].slice(-200);
          onMessages(currentList);
          return;
        }

        if (payload.eventType === 'DELETE' && payload.old) {
          const deletedId = String((payload.old as Record<string, unknown>).id ?? '');
          if (!deletedId) return;
          const next = currentList.filter((m) => m.id !== deletedId);
          if (next.length !== currentList.length) {
            currentList = next;
            onMessages(currentList);
          }
          return;
        }

        void load();
      },
    )
    .on('broadcast', { event: 'world_chat_wiped' }, () => {
      if (!active) return;
      currentList = [];
      hasInitialLoad = true;
      onMessages([]);
    })
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export interface WorldChatTypingController {
  sendTyping: (isTyping: boolean) => void;
  cleanup: () => Promise<void>;
}

export function subscribeToWorldChatTyping(
  userId: string,
  displayName: string,
  onTypingChanged: (users: Array<{ userId: string; displayName: string }>) => void,
  channelName = 'onewall-world-chat-typing',
): WorldChatTypingController {
  let disposed = false;
  let isSubscribed = false;
  const typingMap = new Map<string, { displayName: string; expiresAt: number }>();

  const emit = () => {
    if (disposed) return;
    const now = Date.now();
    const list: Array<{ userId: string; displayName: string }> = [];
    for (const [uid, info] of typingMap.entries()) {
      if (info.expiresAt <= now) {
        typingMap.delete(uid);
      } else if (uid !== userId) {
        list.push({ userId: uid, displayName: info.displayName });
      }
    }
    onTypingChanged(list);
  };

  const channel: RealtimeChannel = supabase
    .channel(channelName)
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (disposed || !payload || typeof payload !== 'object') return;
      const data = payload as { userId?: string; displayName?: string; isTyping?: boolean };
      if (!data.userId || data.userId === userId) return;

      if (data.isTyping) {
        typingMap.set(data.userId, {
          displayName: data.displayName?.trim() || 'Someone',
          expiresAt: Date.now() + 3600,
        });
      } else {
        typingMap.delete(data.userId);
      }
      emit();
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        isSubscribed = true;
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        isSubscribed = false;
      }
    });

  const sweepTimer = window.setInterval(emit, 1200);

  return {
    sendTyping(isTyping) {
      if (disposed || !isSubscribed) return;
      void channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          userId,
          displayName,
          isTyping,
        },
      });
    },
    async cleanup() {
      if (disposed) return;
      disposed = true;
      window.clearInterval(sweepTimer);
      await supabase.removeChannel(channel);
    },
  };
}

export async function sendWorldChatMessage(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  authorIsOwner: boolean;
  authorIsVerified: boolean;
  isAnonymous: boolean;
  body: string;
  media: FeedMediaItem[];
  replyTo?: {
    id: string;
    author: string;
    preview: string;
  } | null;
}): Promise<WorldChatMessage> {
  const cleanBody = input.body.trim();
  if (!cleanBody && input.media.length === 0) {
    throw new Error('Type a message, record a voice message, or attach a file first.');
  }

  const now = new Date().toISOString();
  const payload = {
    user_id: input.userId,
    author_name: input.isAnonymous
      ? input.authorName.trim().slice(0, 40) || 'Anonymous'
      : input.authorName.trim().slice(0, 80),
    author_avatar: input.isAnonymous ? '' : input.authorAvatar.slice(0, 2000),
    author_is_owner: input.isAnonymous ? false : input.authorIsOwner,
    author_is_verified: input.isAnonymous ? false : input.authorIsVerified,
    is_anonymous: input.isAnonymous,
    body: cleanBody,
    media: input.media,
    reply_to_id: input.replyTo?.id ?? null,
    reply_to_author: input.replyTo?.author.slice(0, 80) ?? '',
    reply_to_preview: input.replyTo?.preview.slice(0, 140) ?? '',
    created_at: now,
  };

  const { data, error } = await supabase
    .from('world_chat_messages')
    .insert(payload)
    .select()
    .single();

  if (error) {
    throw classifyChatError(error, 'Failed to send message.');
  }

  return normalizeChatMessage(data as Record<string, unknown>);
}

export async function deleteWorldChatMessage(
  message: WorldChatMessage,
  currentUserId: string,
  isAdmin = false,
): Promise<void> {
  if (!isAdmin && (!currentUserId || message.user_id !== currentUserId)) {
    throw new Error('You can only delete your own chat messages.');
  }

  let query = supabase.from('world_chat_messages').delete().eq('id', message.id);
  if (!isAdmin) {
    query = query.eq('user_id', currentUserId);
  }
  const { data, error } = await query.select('id');

  if (error) {
    throw classifyChatError(error, 'Could not delete message.');
  }

  if (!data || data.length === 0) {
    throw new Error(
      isAdmin
        ? 'Could not delete message. Run the Admin SQL once in Supabase.'
        : 'You can only delete your own chat messages.',
    );
  }

  const paths = message.media.map((m) => m.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}

export async function clearAllWorldChatMessages(isAdmin = false): Promise<number> {
  if (!isAdmin) {
    throw new Error('Only the platform administrator can wipe all World Chat history.');
  }

  const { data: rows, error: fetchError } = await supabase
    .from('world_chat_messages')
    .select('id, media')
    .limit(2000);

  if (fetchError) {
    throw classifyChatError(fetchError, 'Could not inspect World Chat messages before wiping.');
  }

  const mediaPaths: string[] = [];
  for (const row of (rows ?? []) as Array<{ id?: unknown; media?: unknown }>) {
    for (const item of normalizeMedia(row.media)) {
      if (item.path) mediaPaths.push(item.path);
    }
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from('world_chat_messages')
    .delete()
    .not('id', 'is', null)
    .select('id');

  if (deleteError) {
    throw classifyChatError(deleteError, 'Could not wipe World Chat history. Run the Admin SQL once in System & SQL.');
  }

  if (mediaPaths.length > 0) {
    for (let i = 0; i < mediaPaths.length; i += 100) {
      const chunk = mediaPaths.slice(i, i + 100);
      void supabase.storage.from(FEED_MEDIA_BUCKET).remove(chunk);
    }
  }

  try {
    const notifyChannel = supabase.channel('onewall-world-chat-db');
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 600);
      notifyChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(timeout);
          void notifyChannel
            .send({ type: 'broadcast', event: 'world_chat_wiped', payload: { clearedAt: Date.now() } })
            .finally(resolve);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    });
    void supabase.removeChannel(notifyChannel);
  } catch {
    // Non-blocking broadcast notification
  }

  return (deletedRows ?? []).length;
}
