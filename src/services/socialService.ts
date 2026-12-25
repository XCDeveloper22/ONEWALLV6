import type { RealtimeChannel, User } from '@supabase/supabase-js';
import {
  DEVELOPER_EMAIL,
  getSafeDisplayName,
  getWebsiteAvatarUrl,
  getWebsiteBannerTone,
  getWebsiteCoverUrl,
  isDeveloperEmail,
  isGoogleOAuthAvatarUrl,
  isOwnerEmail,
  isUsableProfileMediaUrl,
  sanitizeWebsiteAvatarUrl,
  sanitizeWebsiteCoverUrl,
} from '../lib/identity';
import { supabase } from '../supabaseClient';
import type { FeedMediaItem } from '../types/feed';
import {
  type BannerTone,
  type DirectMessageRecord,
  DM_BODY_MAX,
  type FeedCommentRecord,
  type FeedReactionRecord,
  type FeedReactionType,
  NAME_CHANGE_COOLDOWN_DAYS,
  type NotificationRecord,
  type NotificationType,
  PROFILE_BIO_MAX,
  PROFILE_DISPLAY_NAME_MAX,
  PROFILE_LOCATION_MAX,
  PROFILE_USERNAME_MAX,
  type UserFollowRecord,
  type UserProfileRecord,
} from '../types/social';
import { FEED_MEDIA_BUCKET, summarizeMediaAttachments } from './feedService';
import { syncPublicProfileAcrossPastContent } from './identitySyncService';
import { ensurePermanentPublicProfileMediaUrl } from './photosService';

export const PROFILE_MEDIA_SETUP_SQL = `-- ONEWALL Profile Photo & Cover Photo Setup SQL
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  username text not null default '',
  bio text not null default '',
  location text not null default '',
  avatar_url text not null default '',
  cover_url text not null default '',
  banner_tone text not null default 'maroon',
  name_changed_at timestamptz null,
  is_owner boolean not null default false,
  is_developer boolean not null default false,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles add column if not exists avatar_url text not null default '';
alter table public.user_profiles add column if not exists cover_url text not null default '';
alter table public.user_profiles add column if not exists banner_tone text not null default 'maroon';
alter table public.user_profiles add column if not exists name_changed_at timestamptz null;
alter table public.user_profiles add column if not exists is_developer boolean not null default false;
alter table public.user_profiles add column if not exists updated_at timestamptz not null default now();

grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.user_profiles to authenticated;

alter table public.user_profiles enable row level security;

drop policy if exists "Authenticated users view profiles" on public.user_profiles;
create policy "Authenticated users view profiles"
  on public.user_profiles for select to authenticated using (true);

drop policy if exists "Users insert own profile" on public.user_profiles;
create policy "Users insert own profile"
  on public.user_profiles for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own profile" on public.user_profiles;
create policy "Users update own profile"
  on public.user_profiles for update to authenticated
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
on conflict (id) do update
set public = true,
    file_size_limit = 5368709120;

drop policy if exists "Public read feed media" on storage.objects;
create policy "Public read feed media"
  on storage.objects for select to public
  using (bucket_id = 'feed-media');

drop policy if exists "Authenticated users upload own feed media" on storage.objects;
create policy "Authenticated users upload own feed media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'feed-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own feed media" on storage.objects;
create policy "Users update own feed media"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'feed-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
    )
  )
  with check (
    bucket_id = 'feed-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
    )
  );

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

do $$ begin alter publication supabase_realtime add table public.user_profiles; exception when duplicate_object then null; end $$;`;

export const SOCIAL_SETUP_SQL = `create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  username text not null default '',
  bio text not null default '',
  location text not null default '',
  avatar_url text not null default '',
  cover_url text not null default '',
  banner_tone text not null default 'maroon',
  name_changed_at timestamptz null,
  is_owner boolean not null default false,
  is_developer boolean not null default false,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles add column if not exists cover_url text not null default '';
alter table public.user_profiles add column if not exists name_changed_at timestamptz null;
alter table public.user_profiles add column if not exists is_developer boolean not null default false;

do $$
declare
  dev_uid uuid;
begin
  select id into dev_uid
  from auth.users
  where lower(email) = '${DEVELOPER_EMAIL}'
  limit 1;

  if dev_uid is not null then
    update public.user_profiles
    set is_developer = true,
        updated_at = now()
    where user_id = dev_uid;
  end if;
exception when others then null;
end $$;

do $$ begin
  create unique index if not exists user_profiles_username_unique_idx
    on public.user_profiles (lower(username))
    where username <> '';
exception when others then null; end $$;

create table if not exists public.user_follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists user_follows_follower_idx on public.user_follows (follower_id);
create index if not exists user_follows_following_idx on public.user_follows (following_id);

do $$
declare
  owner_uid uuid;
begin
  select id into owner_uid
  from auth.users
  where lower(email) = 'xandercamarin@gmail.com'
  limit 1;

  if owner_uid is not null then
    insert into public.user_follows (follower_id, following_id)
    select id, owner_uid
    from auth.users
    where id <> owner_uid
    on conflict (follower_id, following_id) do nothing;
  end if;
exception when others then null;
end $$;

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  sender_avatar text not null default '',
  body text not null default '',
  media jsonb not null default '[]'::jsonb,
  reply_to_id uuid null,
  reply_to_preview text not null default '',
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index if not exists direct_messages_pair_idx
  on public.direct_messages (sender_id, recipient_id, created_at desc);
create index if not exists direct_messages_recipient_idx
  on public.direct_messages (recipient_id, created_at desc);

create table if not exists public.feed_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_name text not null default '',
  user_avatar text not null default '',
  reaction text not null default 'love',
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists feed_reactions_post_idx on public.feed_reactions (post_id);

create table if not exists public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  author_is_owner boolean not null default false,
  author_is_verified boolean not null default false,
  is_anonymous boolean not null default false,
  body text not null default '',
  parent_id uuid null references public.feed_comments(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.feed_comments add column if not exists parent_id uuid null;

create index if not exists feed_comments_post_idx
  on public.feed_comments (post_id, created_at asc);

create index if not exists feed_comments_parent_idx
  on public.feed_comments (parent_id, created_at asc);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_name text not null default '',
  actor_avatar text not null default '',
  is_anonymous boolean not null default false,
  type text not null default 'follow',
  entity_id text not null default '',
  title text not null default '',
  body text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  check (recipient_id <> actor_id)
);

create index if not exists user_notifications_recipient_idx
  on public.user_notifications (recipient_id, created_at desc);

grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.user_profiles to authenticated;
grant select, insert, delete on table public.user_follows to authenticated;
grant select, insert, update, delete on table public.direct_messages to authenticated;
grant select, insert, update, delete on table public.feed_reactions to authenticated;
grant select, insert, delete on table public.feed_comments to authenticated;
grant select, insert, update, delete on table public.user_notifications to authenticated;

alter table public.user_profiles enable row level security;
alter table public.user_follows enable row level security;
alter table public.direct_messages enable row level security;
alter table public.feed_reactions enable row level security;
alter table public.feed_comments enable row level security;
alter table public.user_notifications enable row level security;

drop policy if exists "Authenticated users view profiles" on public.user_profiles;
create policy "Authenticated users view profiles"
  on public.user_profiles for select to authenticated using (true);

drop policy if exists "Users insert own profile" on public.user_profiles;
create policy "Users insert own profile"
  on public.user_profiles for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own profile" on public.user_profiles;
create policy "Users update own profile"
  on public.user_profiles for update to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Authenticated users view follows" on public.user_follows;
create policy "Authenticated users view follows"
  on public.user_follows for select to authenticated using (true);

drop policy if exists "Users follow others" on public.user_follows;
create policy "Users follow others"
  on public.user_follows for insert to authenticated
  with check (auth.uid() = follower_id and follower_id <> following_id);

drop policy if exists "Users unfollow others" on public.user_follows;
create policy "Users unfollow others"
  on public.user_follows for delete to authenticated
  using (auth.uid() = follower_id);

drop policy if exists "Users read own direct messages" on public.direct_messages;
create policy "Users read own direct messages"
  on public.direct_messages for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Users send own direct messages" on public.direct_messages;
create policy "Users send own direct messages"
  on public.direct_messages for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> recipient_id);

drop policy if exists "Recipients mark direct messages read" on public.direct_messages;
create policy "Recipients mark direct messages read"
  on public.direct_messages for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

drop policy if exists "Senders delete own direct messages" on public.direct_messages;
create policy "Senders delete own direct messages"
  on public.direct_messages for delete to authenticated
  using (auth.uid() = sender_id);

drop policy if exists "Authenticated users view reactions" on public.feed_reactions;
create policy "Authenticated users view reactions"
  on public.feed_reactions for select to authenticated using (true);

drop policy if exists "Users add own reactions" on public.feed_reactions;
create policy "Users add own reactions"
  on public.feed_reactions for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own reactions" on public.feed_reactions;
create policy "Users update own reactions"
  on public.feed_reactions for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own reactions" on public.feed_reactions;
create policy "Users delete own reactions"
  on public.feed_reactions for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Authenticated users view comments" on public.feed_comments;
create policy "Authenticated users view comments"
  on public.feed_comments for select to authenticated using (true);

drop policy if exists "Users add own comments" on public.feed_comments;
create policy "Users add own comments"
  on public.feed_comments for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own comments" on public.feed_comments;
create policy "Users delete own comments"
  on public.feed_comments for delete to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users view own notifications" on public.user_notifications;
create policy "Users view own notifications"
  on public.user_notifications for select to authenticated
  using (auth.uid() = recipient_id);

drop policy if exists "Users send activity notifications" on public.user_notifications;
create policy "Users send activity notifications"
  on public.user_notifications for insert to authenticated
  with check (auth.uid() = actor_id and recipient_id <> actor_id);

drop policy if exists "Users update own notifications" on public.user_notifications;
create policy "Users update own notifications"
  on public.user_notifications for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

drop policy if exists "Users delete own notifications" on public.user_notifications;
create policy "Users delete own notifications"
  on public.user_notifications for delete to authenticated
  using (auth.uid() = recipient_id);

do $$ begin alter publication supabase_realtime add table public.user_profiles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.user_follows; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.direct_messages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.feed_reactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.feed_comments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.user_notifications; exception when duplicate_object then null; end $$;`;

export type SocialSetupReason = 'missing_table' | 'permission_denied';

export class SocialSetupError extends Error {
  public readonly reason: SocialSetupReason;

  constructor(reason: SocialSetupReason, message: string) {
    super(message);
    this.name = 'SocialSetupError';
    this.reason = reason;
  }
}

function classifySocialError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';
  const lower = msg.toLowerCase();

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist')
  ) {
    return new SocialSetupError(
      'missing_table',
      'ONEWALL social tables have not been created in Supabase yet.',
    );
  }

  if (
    error.code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security')
  ) {
    return new SocialSetupError(
      'permission_denied',
      'Permission denied for ONEWALL social tables. Run the Social SQL setup in Supabase.',
    );
  }

  return new Error(msg || fallbackMessage);
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const lower = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist')
  );
}

function normalizeBannerTone(raw: unknown): BannerTone {
  if (raw === 'rosewood' || raw === 'obsidian' || raw === 'crimson') return raw;
  return 'maroon';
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

const PROFILE_MEDIA_FALLBACK_PREFIX = 'onewall_profile_media_fallback_';

interface ProfileMediaFallback {
  cover_url?: string;
  name_changed_at?: string | null;
}

function readProfileMediaFallback(userId: string): ProfileMediaFallback | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${PROFILE_MEDIA_FALLBACK_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileMediaFallback | null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeProfileMediaFallback(userId: string, patch: ProfileMediaFallback): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const existing = readProfileMediaFallback(userId) ?? {};
    window.localStorage.setItem(
      `${PROFILE_MEDIA_FALLBACK_PREFIX}${userId}`,
      JSON.stringify({ ...existing, ...patch }),
    );
  } catch {
    // Ignore storage issues
  }
}

export function normalizeProfile(raw: Record<string, unknown>): UserProfileRecord {
  const userId = String(raw.user_id ?? '');
  const hasCoverColumn = 'cover_url' in raw;
  const hasNameChangedColumn = 'name_changed_at' in raw;
  const fallback = !hasCoverColumn || !hasNameChangedColumn ? readProfileMediaFallback(userId) : null;

  const resolvedCover = hasCoverColumn
    ? typeof raw.cover_url === 'string'
      ? sanitizeWebsiteCoverUrl(raw.cover_url)
      : ''
    : typeof fallback?.cover_url === 'string'
      ? sanitizeWebsiteCoverUrl(fallback.cover_url)
      : '';

  const resolvedNameChangedAt = hasNameChangedColumn
    ? typeof raw.name_changed_at === 'string' && raw.name_changed_at
      ? raw.name_changed_at
      : null
    : typeof fallback?.name_changed_at === 'string' && fallback.name_changed_at
      ? fallback.name_changed_at
      : null;

  return {
    user_id: userId,
    display_name: typeof raw.display_name === 'string' ? raw.display_name : 'ONEWALL Member',
    username: typeof raw.username === 'string' ? raw.username : '',
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    location: typeof raw.location === 'string' ? raw.location : '',
    avatar_url:
      typeof raw.avatar_url === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.avatar_url)
        : '',
    cover_url: resolvedCover,
    banner_tone: normalizeBannerTone(raw.banner_tone),
    name_changed_at: resolvedNameChangedAt,
    is_owner: Boolean(raw.is_owner),
    is_developer: Boolean(raw.is_developer),
    is_verified: Boolean(raw.is_verified),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export function normalizeFollow(raw: Record<string, unknown>): UserFollowRecord {
  return {
    id: String(raw.id ?? ''),
    follower_id: String(raw.follower_id ?? ''),
    following_id: String(raw.following_id ?? ''),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

export function normalizeDirectMessage(raw: Record<string, unknown>): DirectMessageRecord {
  return {
    id: String(raw.id ?? ''),
    sender_id: String(raw.sender_id ?? ''),
    recipient_id: String(raw.recipient_id ?? ''),
    sender_name: typeof raw.sender_name === 'string' ? raw.sender_name : '',
    sender_avatar:
      typeof raw.sender_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.sender_avatar) : '',
    body: typeof raw.body === 'string' ? raw.body : '',
    media: normalizeMedia(raw.media),
    reply_to_id: typeof raw.reply_to_id === 'string' && raw.reply_to_id ? raw.reply_to_id : null,
    reply_to_preview: typeof raw.reply_to_preview === 'string' ? raw.reply_to_preview : '',
    read_at: typeof raw.read_at === 'string' && raw.read_at ? raw.read_at : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function normalizeReactionType(raw: unknown): FeedReactionType {
  if (
    raw === 'like' ||
    raw === 'love' ||
    raw === 'haha' ||
    raw === 'wow' ||
    raw === 'fire' ||
    raw === 'sad'
  ) {
    return raw;
  }
  return 'love';
}

export function normalizeFeedReaction(raw: Record<string, unknown>): FeedReactionRecord {
  return {
    id: String(raw.id ?? ''),
    post_id: String(raw.post_id ?? ''),
    user_id: String(raw.user_id ?? ''),
    user_name: typeof raw.user_name === 'string' ? raw.user_name : 'Member',
    user_avatar:
      typeof raw.user_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.user_avatar) : '',
    reaction: normalizeReactionType(raw.reaction),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

const REPLY_PREFIX_RE = /^\[\[reply:([^\]]+)\]\]\s*/i;

export function normalizeFeedComment(raw: Record<string, unknown>): FeedCommentRecord {
  const authorName = typeof raw.author_name === 'string' ? raw.author_name : '';
  const isAnon = Boolean(raw.is_anonymous) || authorName === 'Anonymous';
  const rawBody = typeof raw.body === 'string' ? raw.body : '';
  const match = rawBody.match(REPLY_PREFIX_RE);
  const parsedParentFromBody = match?.[1]?.trim() || null;
  const cleanBody = match ? rawBody.slice(match[0].length) : rawBody;
  const rawParentId =
    typeof raw.parent_id === 'string' && raw.parent_id.trim() ? raw.parent_id.trim() : null;
  return {
    id: String(raw.id ?? ''),
    post_id: String(raw.post_id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: isAnon ? (authorName.trim() || 'Anonymous') : authorName,
    author_avatar: isAnon
      ? ''
      : typeof raw.author_avatar === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.author_avatar)
        : '',
    author_is_owner: isAnon ? false : Boolean(raw.author_is_owner),
    author_is_verified: isAnon ? false : Boolean(raw.author_is_verified),
    is_anonymous: isAnon,
    body: cleanBody,
    parent_id: rawParentId ?? parsedParentFromBody,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function normalizeNotificationType(raw: unknown): NotificationType {
  if (
    raw === 'dm' ||
    raw === 'reaction' ||
    raw === 'comment' ||
    raw === 'owner_post' ||
    raw === 'announcement' ||
    raw === 'call'
  ) {
    return raw;
  }
  return 'follow';
}

export function normalizeNotification(raw: Record<string, unknown>): NotificationRecord {
  const actorName = typeof raw.actor_name === 'string' ? raw.actor_name : '';
  const isAnon = Boolean(raw.is_anonymous) || actorName === 'Anonymous';
  return {
    id: String(raw.id ?? ''),
    recipient_id: String(raw.recipient_id ?? ''),
    actor_id: String(raw.actor_id ?? ''),
    actor_name: isAnon ? (actorName.trim() || 'Anonymous') : actorName || 'ONEWALL Member',
    actor_avatar: isAnon
      ? ''
      : typeof raw.actor_avatar === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.actor_avatar)
        : '',
    is_anonymous: isAnon,
    type: normalizeNotificationType(raw.type),
    entity_id: typeof raw.entity_id === 'string' ? raw.entity_id : '',
    title: typeof raw.title === 'string' ? raw.title : '',
    body: typeof raw.body === 'string' ? raw.body : '',
    is_read: Boolean(raw.is_read),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

/* ===========================
   Notifications Helper
   =========================== */

export async function createNotification(input: {
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  isAnonymous?: boolean;
  type: NotificationType;
  entityId: string;
  title: string;
  body: string;
}): Promise<void> {
  if (!input.recipientId || !input.actorId || input.recipientId === input.actorId) return;
  const isAnon = Boolean(input.isAnonymous);

  try {
    await supabase.from('user_notifications').insert({
      recipient_id: input.recipientId,
      actor_id: input.actorId,
      actor_name: isAnon
        ? input.actorName.trim().slice(0, 40) || 'Anonymous'
        : input.actorName.trim().slice(0, 80),
      actor_avatar: isAnon ? '' : sanitizeWebsiteAvatarUrl(input.actorAvatar).slice(0, 2000),
      is_anonymous: isAnon,
      type: input.type,
      entity_id: input.entityId.slice(0, 120),
      title: input.title.trim().slice(0, 120),
      body: input.body.trim().slice(0, 220),
      is_read: false,
      created_at: new Date().toISOString(),
    });
  } catch {
    // Non-blocking notification insert
  }
}

export async function notifyAllUsersOfOwnerPost(input: {
  actorId: string;
  actorName: string;
  actorAvatar: string;
  postId: string;
  caption: string;
  knownMemberIds?: string[];
  isAnnouncement?: boolean;
  customTitle?: string;
}): Promise<void> {
  if (!input.actorId) return;
  const type: NotificationType = input.isAnnouncement ? 'announcement' : 'owner_post';
  const cleanName = input.actorName.trim() || 'ONEWALL Official';
  const title = (
    input.customTitle ||
    (input.isAnnouncement
      ? `📢 Official Announcement from ${cleanName}`
      : `👑 New Official Post from ${cleanName}`)
  ).slice(0, 120);
  const body = (input.caption.trim() || 'Shared an update on ONEWALL Feed.').slice(0, 220);
  const now = new Date().toISOString();

  const recipientSet = new Set<string>(input.knownMemberIds ?? []);
  try {
    const { data } = await supabase.from('user_profiles').select('user_id').limit(1000);
    if (Array.isArray(data)) {
      for (const row of data) {
        const uid = typeof (row as { user_id?: unknown }).user_id === 'string'
          ? (row as { user_id: string }).user_id
          : '';
        if (uid) recipientSet.add(uid);
      }
    }
  } catch {
    // Fallback to knownMemberIds
  }

  recipientSet.delete(input.actorId);
  const recipients = Array.from(recipientSet);

  for (let i = 0; i < recipients.length; i += 50) {
    const chunk = recipients.slice(i, i + 50).map((recipientId) => ({
      recipient_id: recipientId,
      actor_id: input.actorId,
      actor_name: cleanName.slice(0, 80),
      actor_avatar: sanitizeWebsiteAvatarUrl(input.actorAvatar).slice(0, 2000),
      is_anonymous: false,
      type,
      entity_id: input.postId.slice(0, 120),
      title,
      body,
      is_read: false,
      created_at: now,
    }));
    try {
      await supabase.from('user_notifications').insert(chunk);
    } catch {
      // Continue trying remaining batches
    }
  }

  // Real-time broadcast fallback so active users get an immediate alert
  try {
    const ch = supabase.channel('onewall-owner-broadcast');
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const timer = window.setTimeout(done, 1500);
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(timer);
          void ch
            .send({
              type: 'broadcast',
              event: 'owner-post',
              payload: {
                id: `owner-${input.postId}-${Date.now()}`,
                actor_id: input.actorId,
                actor_name: cleanName,
                actor_avatar: input.actorAvatar,
                type,
                entity_id: input.postId,
                title,
                body,
                created_at: now,
              },
            })
            .finally(() => {
              window.setTimeout(() => {
                void supabase.removeChannel(ch);
                done();
              }, 250);
            });
        }
      });
    });
  } catch {
    // Non-blocking broadcast
  }
}

export async function fetchUserNotifications(userId: string): Promise<NotificationRecord[]> {
  const { data, error } = await supabase
    .from('user_notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw classifySocialError(error, 'Failed to load notifications.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeNotification);
}

export function subscribeToUserNotifications(
  userId: string,
  onNotifications: (items: NotificationRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchUserNotifications(userId);
      if (active) onNotifications(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel(`onewall-notifications-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'user_notifications',
        filter: `recipient_id=eq.${userId}`,
      },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function markNotificationRead(id: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('id', id)
    .eq('recipient_id', userId);
  if (error && !isMissingTable(error)) {
    throw classifySocialError(error, 'Failed to mark notification as read.');
  }
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('recipient_id', userId)
    .neq('type', 'dm')
    .eq('is_read', false);
  if (error && !isMissingTable(error)) {
    throw classifySocialError(error, 'Failed to mark notifications as read.');
  }
}

export async function markDmNotificationsFromActorRead(
  recipientId: string,
  actorId: string,
): Promise<void> {
  if (!recipientId || !actorId) return;
  const { error } = await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('recipient_id', recipientId)
    .eq('actor_id', actorId)
    .eq('type', 'dm')
    .eq('is_read', false);
  if (error && !isMissingTable(error)) {
    throw classifySocialError(error, 'Failed to mark message notifications as read.');
  }
}

export async function deleteNotification(id: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_notifications')
    .delete()
    .eq('id', id)
    .eq('recipient_id', userId);
  if (error && !isMissingTable(error)) {
    throw classifySocialError(error, 'Failed to delete notification.');
  }
}

/* ===========================
   User Profiles
   =========================== */

export interface NameChangeCooldownInfo {
  canChange: boolean;
  daysRemaining: number;
  nextAllowedDate: Date | null;
}

export function getNameChangeCooldownInfo(
  lastChangedAt: string | null | undefined,
): NameChangeCooldownInfo {
  if (!lastChangedAt) {
    return { canChange: true, daysRemaining: 0, nextAllowedDate: null };
  }
  const changedMs = new Date(lastChangedAt).getTime();
  if (Number.isNaN(changedMs)) {
    return { canChange: true, daysRemaining: 0, nextAllowedDate: null };
  }
  const cooldownMs = NAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const unlockMs = changedMs + cooldownMs;
  const remainingMs = unlockMs - Date.now();
  if (remainingMs <= 0) {
    return { canChange: true, daysRemaining: 0, nextAllowedDate: null };
  }
  return {
    canChange: false,
    daysRemaining: Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
    nextAllowedDate: new Date(unlockMs),
  };
}

function isMissingOptionalProfileColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('cover_url') ||
    msg.includes('name_changed_at') ||
    msg.includes('is_developer')
  );
}

export async function syncCurrentUserProfile(user: User, isVerified: boolean): Promise<void> {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const websiteAvatarUrl = getWebsiteAvatarUrl(user) ?? '';
  const metaCoverUrl = getWebsiteCoverUrl(user);
  const metaBannerTone = getWebsiteBannerTone(user);
  const metaNameChangedAt =
    typeof meta?.name_changed_at === 'string' && meta.name_changed_at
      ? meta.name_changed_at
      : null;
  const displayName = getSafeDisplayName(user);
  const isOwner = isOwnerEmail(user.email);
  const isDevEmail = isDeveloperEmail(user.email);
  const now = new Date().toISOString();

  try {
    let existing: Record<string, unknown> | null = null;
    let fullQuery = await supabase
      .from('user_profiles')
      .select('user_id, display_name, username, avatar_url, is_owner, is_developer, is_verified')
      .eq('user_id', user.id)
      .maybeSingle();

    if (fullQuery.error && isMissingOptionalProfileColumn(fullQuery.error)) {
      const retry = await supabase
        .from('user_profiles')
        .select('user_id, display_name, username, avatar_url, is_owner, is_verified')
        .eq('user_id', user.id)
        .maybeSingle();
      fullQuery = retry as typeof fullQuery;
    }

    if (fullQuery.error) {
      return;
    }
    existing = (fullQuery.data as Record<string, unknown> | null) ?? null;

    if (existing) {
      const existingRawAvatar = typeof existing.avatar_url === 'string' ? existing.avatar_url.trim() : '';
      const hasGoogleAvatarLeak = isGoogleOAuthAvatarUrl(existingRawAvatar, user);
      const hasSignedUserPhotoAvatar = /\/storage\/v1\/object\/sign\/user-photos\//i.test(existingRawAvatar);
      const hasBrokenLocalUrl = Boolean(existingRawAvatar) && !isUsableProfileMediaUrl(existingRawAvatar);
      const existingDisplayName =
        typeof existing.display_name === 'string' ? existing.display_name.trim() : '';
      const existingOwner = Boolean(existing.is_owner);
      const existingVerified = Boolean(existing.is_verified);
      const existingDev = Boolean(existing.is_developer);

      const updatePayload: Record<string, unknown> = {};
      if (hasGoogleAvatarLeak) {
        updatePayload.avatar_url = '';
      } else if (hasSignedUserPhotoAvatar) {
        const promoted = await ensurePermanentPublicProfileMediaUrl({
          userId: user.id,
          url: existingRawAvatar,
          kind: 'avatar',
        });
        if (promoted && promoted !== existingRawAvatar && !/\/storage\/v1\/object\/sign\/user-photos\//i.test(promoted)) {
          updatePayload.avatar_url = promoted;
          void supabase.auth.updateUser({
            data: { avatar_url: promoted, onewall_avatar_url: promoted },
          });
        } else if (hasBrokenLocalUrl) {
          updatePayload.avatar_url = '';
        }
      } else if (hasBrokenLocalUrl) {
        updatePayload.avatar_url = '';
      }
      if (!existingDisplayName) {
        updatePayload.display_name = displayName.slice(0, PROFILE_DISPLAY_NAME_MAX);
      }
      if (existingOwner !== isOwner) {
        updatePayload.is_owner = isOwner;
      }
      if (isDevEmail && !existingDev && 'is_developer' in existing) {
        updatePayload.is_developer = true;
      }
      if (existingVerified !== isVerified) {
        updatePayload.is_verified = isVerified;
      }

      if (Object.keys(updatePayload).length === 0) {
        return;
      }

      updatePayload.updated_at = now;
      const { error: upErr } = await supabase
        .from('user_profiles')
        .update(updatePayload)
        .eq('user_id', user.id);
      if (upErr && isMissingOptionalProfileColumn(upErr) && 'is_developer' in updatePayload) {
        delete updatePayload.is_developer;
        if (Object.keys(updatePayload).length > 1) {
          await supabase.from('user_profiles').update(updatePayload).eq('user_id', user.id);
        }
      }
    } else {
      const defaultUsername = displayName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 18);
      const insertPayload: Record<string, unknown> = {
        user_id: user.id,
        display_name: displayName.slice(0, PROFILE_DISPLAY_NAME_MAX),
        username: defaultUsername || `member${user.id.slice(0, 6)}`,
        bio: '',
        location: '',
        avatar_url: websiteAvatarUrl.trim(),
        cover_url: metaCoverUrl.trim(),
        banner_tone: metaBannerTone,
        name_changed_at: metaNameChangedAt,
        is_owner: isOwner,
        is_developer: isDevEmail,
        is_verified: isVerified,
        created_at: now,
        updated_at: now,
      };
      const { error: insErr } = await supabase.from('user_profiles').insert(insertPayload);
      if (insErr && isMissingOptionalProfileColumn(insErr)) {
        delete insertPayload.cover_url;
        delete insertPayload.name_changed_at;
        delete insertPayload.is_developer;
        await supabase.from('user_profiles').insert(insertPayload);
      }
    }
  } catch {
    // Graceful no-op until user_profiles table is created
  }
}

export async function adminClearMemberProfileMedia(
  adminEmail: string | undefined,
  targetUserId: string,
): Promise<void> {
  if (!isOwnerEmail(adminEmail)) {
    throw new Error('Only the administrator (xandercamarin@gmail.com) can moderate member profiles.');
  }
  if (!targetUserId) return;
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    bio: '',
    avatar_url: '',
    cover_url: '',
    updated_at: now,
  };
  let { error } = await supabase
    .from('user_profiles')
    .update(payload)
    .eq('user_id', targetUserId);
  if (error && isMissingOptionalProfileColumn(error)) {
    delete payload.cover_url;
    const retry = await supabase
      .from('user_profiles')
      .update(payload)
      .eq('user_id', targetUserId);
    error = retry.error;
  }
  if (error) {
    throw classifySocialError(
      error,
      'Could not clear member bio/media. Run the Admin SQL once in Supabase.',
    );
  }
}

export async function fetchUserProfiles(): Promise<UserProfileRecord[]> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(200);

  if (error) {
    throw classifySocialError(error, 'Failed to load user profiles.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeProfile);
}

const PROFILES_CACHE_KEY_PREFIX = 'onewall_user_profiles_cache_v1_';
const PROFILES_CACHE_MAX_ITEMS = 200;
const preloadedProfileImageUrls = new Set<string>();

export function readCachedUserProfiles(userId: string): UserProfileRecord[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${PROFILES_CACHE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => normalizeProfile(item))
      .filter((p) => Boolean(p.user_id));
  } catch {
    return [];
  }
}

export function writeCachedUserProfiles(userId: string, profiles: UserProfileRecord[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const snapshot = profiles.slice(0, PROFILES_CACHE_MAX_ITEMS);
    window.localStorage.setItem(`${PROFILES_CACHE_KEY_PREFIX}${userId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function warmSingleProfileImage(url: string, highPriority: boolean): void {
  const clean = url.trim();
  if (!clean || preloadedProfileImageUrls.has(clean)) return;
  if (preloadedProfileImageUrls.size > 300) {
    preloadedProfileImageUrls.clear();
  }
  preloadedProfileImageUrls.add(clean);
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  if (highPriority && 'fetchPriority' in img) {
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
  }
  img.src = clean;
}

export function preloadProfileMedia(
  profiles: UserProfileRecord[],
  priorityUserId?: string,
  options?: { maxAvatars?: number; maxCovers?: number },
): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const maxAvatars = options?.maxAvatars ?? 24;
  const maxCovers = options?.maxCovers ?? 8;

  if (priorityUserId) {
    const self = profiles.find((p) => p.user_id === priorityUserId);
    if (self) {
      if (self.avatar_url) warmSingleProfileImage(self.avatar_url, true);
      if (self.cover_url) warmSingleProfileImage(self.cover_url, true);
    }
  }

  let avatarsWarmed = 0;
  let coversWarmed = 0;
  for (const profile of profiles) {
    if (avatarsWarmed < maxAvatars && profile.avatar_url) {
      warmSingleProfileImage(profile.avatar_url, false);
      avatarsWarmed += 1;
    }
    if (coversWarmed < maxCovers && profile.cover_url) {
      warmSingleProfileImage(profile.cover_url, false);
      coversWarmed += 1;
    }
    if (avatarsWarmed >= maxAvatars && coversWarmed >= maxCovers) break;
  }
}

export function subscribeToUserProfiles(
  onProfiles: (profiles: UserProfileRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchUserProfiles();
      if (active) onProfiles(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel('onewall-user-profiles')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_profiles' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function updateOwnProfile(input: {
  userId: string;
  displayName: string;
  previousDisplayName: string;
  previousNameChangedAt: string | null;
  username: string;
  bio: string;
  location: string;
  avatarUrl: string;
  coverUrl: string;
  bannerTone: BannerTone;
  isOwner: boolean;
  isVerified: boolean;
}): Promise<{ profile: UserProfileRecord; updatedUser: User | null }> {
  const cleanName = input.displayName.trim().slice(0, PROFILE_DISPLAY_NAME_MAX);
  if (!cleanName) {
    throw new Error('Display name cannot be empty.');
  }

  const nameDidChange = cleanName !== input.previousDisplayName.trim();
  let nextNameChangedAt = input.previousNameChangedAt;

  if (nameDidChange) {
    const cooldown = getNameChangeCooldownInfo(input.previousNameChangedAt);
    if (!cooldown.canChange) {
      const dateStr = cooldown.nextAllowedDate
        ? new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).format(cooldown.nextAllowedDate)
        : '';
      throw new Error(
        `Display name can only be changed once every ${NAME_CHANGE_COOLDOWN_DAYS} days. You can change it again in ${cooldown.daysRemaining} day${cooldown.daysRemaining === 1 ? '' : 's'}${dateStr ? ` (${dateStr})` : ''}.`,
      );
    }
    nextNameChangedAt = new Date().toISOString();
  }

  const cleanHandle = input.username
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, PROFILE_USERNAME_MAX);

  if (cleanHandle) {
    const { data: existingHandles, error: handleCheckError } = await supabase
      .from('user_profiles')
      .select('user_id')
      .ilike('username', cleanHandle)
      .neq('user_id', input.userId)
      .limit(1);

    if (!handleCheckError && existingHandles && existingHandles.length > 0) {
      throw new Error('Sorry, this username is already taken.');
    }
  }

  const cleanAvatarUrl = input.avatarUrl.trim();
  const cleanCoverUrl = input.coverUrl.trim();
  const now = new Date().toISOString();

  const fullPayload: Record<string, unknown> = {
    user_id: input.userId,
    display_name: cleanName,
    username: cleanHandle,
    bio: input.bio.trim().slice(0, PROFILE_BIO_MAX),
    location: input.location.trim().slice(0, PROFILE_LOCATION_MAX),
    avatar_url: cleanAvatarUrl,
    cover_url: cleanCoverUrl,
    banner_tone: input.bannerTone,
    name_changed_at: nextNameChangedAt,
    is_owner: input.isOwner,
    is_verified: input.isVerified,
    updated_at: now,
  };

  let { data, error } = await supabase
    .from('user_profiles')
    .upsert(fullPayload, { onConflict: 'user_id' })
    .select()
    .single();

  if (error && isMissingOptionalProfileColumn(error)) {
    const fallbackPayload = { ...fullPayload };
    delete fallbackPayload.cover_url;
    delete fallbackPayload.name_changed_at;
    const retry = await supabase
      .from('user_profiles')
      .upsert(fallbackPayload, { onConflict: 'user_id' })
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    const errMsg = (error.message ?? '').toLowerCase();
    if (error.code === '23505' && errMsg.includes('username')) {
      throw new Error('Sorry, this username is already taken.');
    }
    throw classifySocialError(error, 'Failed to save profile.');
  }

  writeProfileMediaFallback(input.userId, {
    cover_url: cleanCoverUrl,
    name_changed_at: nextNameChangedAt,
  });

  const { data: authData } = await supabase.auth.updateUser({
    data: {
      full_name: cleanName,
      display_name: cleanName,
      name: cleanName,
      avatar_url: cleanAvatarUrl,
      onewall_avatar_url: cleanAvatarUrl,
      cover_url: cleanCoverUrl,
      onewall_cover_url: cleanCoverUrl,
      onewall_banner_tone: input.bannerTone,
      name_changed_at: nextNameChangedAt,
    },
  });

  const normalized = normalizeProfile((data ?? {}) as Record<string, unknown>);
  const resolvedDisplayName = normalized.display_name || cleanName;

  await syncPublicProfileAcrossPastContent({
    userId: input.userId,
    displayName: resolvedDisplayName,
    avatarUrl: cleanAvatarUrl,
  });

  return {
    profile: {
      ...normalized,
      avatar_url: cleanAvatarUrl,
      cover_url: cleanCoverUrl,
      banner_tone: input.bannerTone,
      name_changed_at: normalized.name_changed_at || nextNameChangedAt,
    },
    updatedUser: authData?.user ?? null,
  };
}

export async function updateOwnProfileMedia(input: {
  userId: string;
  currentProfile: {
    display_name: string;
    username: string;
    bio: string;
    location: string;
    avatar_url: string;
    cover_url: string;
    banner_tone: BannerTone;
    name_changed_at?: string | null;
    is_owner: boolean;
    is_verified: boolean;
  };
  avatarUrl?: string;
  coverUrl?: string;
  bannerTone?: BannerTone;
}): Promise<{ profile: UserProfileRecord; updatedUser: User | null }> {
  const nextAvatar =
    input.avatarUrl !== undefined
      ? input.avatarUrl.trim()
      : input.currentProfile.avatar_url.trim();
  const nextCover =
    input.coverUrl !== undefined
      ? input.coverUrl.trim()
      : input.currentProfile.cover_url.trim();
  const nextBannerTone = input.bannerTone ?? input.currentProfile.banner_tone;
  const now = new Date().toISOString();

  const fullPayload: Record<string, unknown> = {
    user_id: input.userId,
    display_name: input.currentProfile.display_name || 'ONEWALL Member',
    username: input.currentProfile.username || '',
    bio: input.currentProfile.bio || '',
    location: input.currentProfile.location || '',
    avatar_url: nextAvatar,
    cover_url: nextCover,
    banner_tone: nextBannerTone,
    name_changed_at: input.currentProfile.name_changed_at ?? null,
    is_owner: input.currentProfile.is_owner,
    is_verified: input.currentProfile.is_verified,
    updated_at: now,
  };

  let { data, error } = await supabase
    .from('user_profiles')
    .upsert(fullPayload, { onConflict: 'user_id' })
    .select()
    .single();

  if (error && isMissingOptionalProfileColumn(error)) {
    const fallbackPayload = { ...fullPayload };
    delete fallbackPayload.cover_url;
    delete fallbackPayload.name_changed_at;
    const retry = await supabase
      .from('user_profiles')
      .upsert(fallbackPayload, { onConflict: 'user_id' })
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw classifySocialError(error, 'Failed to update profile photo.');
  }

  writeProfileMediaFallback(input.userId, {
    cover_url: nextCover,
    name_changed_at: input.currentProfile.name_changed_at ?? null,
  });

  const { data: authData } = await supabase.auth.updateUser({
    data: {
      avatar_url: nextAvatar,
      onewall_avatar_url: nextAvatar,
      cover_url: nextCover,
      onewall_cover_url: nextCover,
      onewall_banner_tone: nextBannerTone,
    },
  });

  const normalized = normalizeProfile((data ?? {}) as Record<string, unknown>);
  const resolvedDisplayName =
    normalized.display_name || input.currentProfile.display_name || 'ONEWALL Member';

  await syncPublicProfileAcrossPastContent({
    userId: input.userId,
    displayName: resolvedDisplayName,
    avatarUrl: nextAvatar,
  });

  return {
    profile: {
      ...normalized,
      avatar_url: nextAvatar,
      cover_url: nextCover,
      banner_tone: nextBannerTone,
    },
    updatedUser: authData?.user ?? null,
  };
}

/* ===========================
   Follow / Friend System
   =========================== */

export async function fetchUserFollows(): Promise<UserFollowRecord[]> {
  const { data, error } = await supabase
    .from('user_follows')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1000);

  if (error) {
    throw classifySocialError(error, 'Failed to load connections.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeFollow);
}

export function subscribeToUserFollows(
  onFollows: (follows: UserFollowRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchUserFollows();
      if (active) onFollows(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel('onewall-user-follows')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_follows' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function followUser(input: {
  followerId: string;
  followingId: string;
  followerName: string;
  followerAvatar: string;
  isTargetAlreadyFollowingBack: boolean;
}): Promise<UserFollowRecord> {
  if (!input.followerId || !input.followingId || input.followerId === input.followingId) {
    throw new Error('Cannot follow yourself.');
  }

  const { data, error } = await supabase
    .from('user_follows')
    .insert({
      follower_id: input.followerId,
      following_id: input.followingId,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    throw classifySocialError(error, 'Could not follow member.');
  }

  void createNotification({
    recipientId: input.followingId,
    actorId: input.followerId,
    actorName: input.followerName,
    actorAvatar: input.followerAvatar,
    type: 'follow',
    entityId: input.followerId,
    title: input.isTargetAlreadyFollowingBack ? 'You are now friends' : 'New follower',
    body: input.isTargetAlreadyFollowingBack
      ? `${input.followerName} followed you back — you are now mutual friends.`
      : `${input.followerName} started following you on ONEWALL.`,
  });

  return normalizeFollow(data as Record<string, unknown>);
}

export async function ensureAutoFollowOwner(
  followerId: string,
  ownerUserId: string,
): Promise<UserFollowRecord | null> {
  if (!followerId || !ownerUserId || followerId === ownerUserId) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_follows')
    .upsert(
      {
        follower_id: followerId,
        following_id: ownerUserId,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'follower_id,following_id', ignoreDuplicates: true },
    )
    .select()
    .maybeSingle();

  if (error) {
    return null;
  }

  return data ? normalizeFollow(data as Record<string, unknown>) : null;
}

export async function unfollowUser(followerId: string, followingId: string): Promise<void> {
  const { error } = await supabase
    .from('user_follows')
    .delete()
    .eq('follower_id', followerId)
    .eq('following_id', followingId);

  if (error) {
    throw classifySocialError(error, 'Could not unfollow member.');
  }
}

/* ===========================
   Private Messaging (DMs)
   =========================== */

export async function fetchDirectMessages(userId: string): Promise<DirectMessageRecord[]> {
  const { data, error } = await supabase
    .from('direct_messages')
    .select('*')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(400);

  if (error) {
    throw classifySocialError(error, 'Failed to load private messages.');
  }

  const normalized = ((data ?? []) as Record<string, unknown>[]).map(normalizeDirectMessage);
  normalized.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  return normalized;
}

export function subscribeToDirectMessages(
  userId: string,
  onMessages: (messages: DirectMessageRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchDirectMessages(userId);
      if (active) onMessages(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel(`onewall-dm-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'direct_messages' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export interface DmTypingController {
  sendTyping: (partnerId: string, isTyping: boolean) => void;
  cleanup: () => Promise<void>;
}

export function subscribeToDmTyping(
  userId: string,
  displayName: string,
  onTypingChanged: (typingBySenderId: Record<string, string>) => void,
): DmTypingController {
  let disposed = false;
  let isSubscribed = false;
  const typingMap = new Map<string, { displayName: string; expiresAt: number }>();

  const emit = () => {
    if (disposed) return;
    const now = Date.now();
    const next: Record<string, string> = {};
    for (const [uid, info] of typingMap.entries()) {
      if (info.expiresAt <= now) {
        typingMap.delete(uid);
      } else {
        next[uid] = info.displayName;
      }
    }
    onTypingChanged(next);
  };

  const channel: RealtimeChannel = supabase
    .channel('onewall-dm-typing')
    .on('broadcast', { event: 'dm_typing' }, ({ payload }) => {
      if (disposed || !payload || typeof payload !== 'object') return;
      const data = payload as {
        senderId?: string;
        recipientId?: string;
        displayName?: string;
        isTyping?: boolean;
      };
      if (!data.senderId || data.recipientId !== userId || data.senderId === userId) return;

      if (data.isTyping) {
        typingMap.set(data.senderId, {
          displayName: data.displayName?.trim() || 'Member',
          expiresAt: Date.now() + 3600,
        });
      } else {
        typingMap.delete(data.senderId);
      }
      emit();
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') isSubscribed = true;
      else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        isSubscribed = false;
      }
    });

  const timer = window.setInterval(emit, 1200);

  return {
    sendTyping(partnerId, isTyping) {
      if (disposed || !isSubscribed || !partnerId) return;
      void channel.send({
        type: 'broadcast',
        event: 'dm_typing',
        payload: {
          senderId: userId,
          recipientId: partnerId,
          displayName,
          isTyping,
        },
      });
    },
    async cleanup() {
      if (disposed) return;
      disposed = true;
      window.clearInterval(timer);
      await supabase.removeChannel(channel);
    },
  };
}

export async function sendDirectMessage(input: {
  senderId: string;
  recipientId: string;
  senderName: string;
  senderAvatar: string;
  body: string;
  media: FeedMediaItem[];
  replyTo?: { id: string; preview: string } | null;
}): Promise<DirectMessageRecord> {
  if (!input.recipientId || input.recipientId === input.senderId) {
    throw new Error('Select another member to message.');
  }
  const cleanBody = input.body.trim();
  if (!cleanBody && input.media.length === 0) {
    throw new Error('Type a message, record a voice message, or attach a file first.');
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('direct_messages')
    .insert({
      sender_id: input.senderId,
      recipient_id: input.recipientId,
      sender_name: input.senderName.trim().slice(0, 80),
      sender_avatar: sanitizeWebsiteAvatarUrl(input.senderAvatar).slice(0, 2000),
      body: cleanBody,
      media: input.media,
      reply_to_id: input.replyTo?.id ?? null,
      reply_to_preview: input.replyTo?.preview.slice(0, 140) ?? '',
      read_at: null,
      created_at: now,
    })
    .select()
    .single();

  if (error) {
    throw classifySocialError(error, 'Failed to send private message.');
  }

  void createNotification({
    recipientId: input.recipientId,
    actorId: input.senderId,
    actorName: input.senderName,
    actorAvatar: input.senderAvatar,
    type: 'dm',
    entityId: input.senderId,
    title: 'New private message',
    body: cleanBody || summarizeMediaAttachments(input.media, 'sent') || 'Sent an attachment',
  });

  return normalizeDirectMessage(data as Record<string, unknown>);
}

export async function markConversationAsRead(
  currentUserId: string,
  partnerId: string,
): Promise<void> {
  if (!currentUserId || !partnerId) return;
  try {
    await supabase
      .from('direct_messages')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', currentUserId)
      .eq('sender_id', partnerId)
      .is('read_at', null);
  } catch {
    // Non-blocking read receipt
  }
}

export async function deleteDirectMessage(
  msg: DirectMessageRecord,
  currentUserId: string,
): Promise<void> {
  if (!currentUserId || msg.sender_id !== currentUserId) {
    throw new Error('You can only delete your own private messages.');
  }

  const { data, error } = await supabase
    .from('direct_messages')
    .delete()
    .eq('id', msg.id)
    .eq('sender_id', currentUserId)
    .select('id');

  if (error) {
    throw classifySocialError(error, 'Could not delete private message.');
  }

  if (!data || data.length === 0) {
    throw new Error('You can only delete your own private messages.');
  }

  const paths = msg.media.map((m) => m.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}

const DELETED_CHATS_STORAGE_PREFIX = 'onewall_deleted_chats_v1_';

export interface DeletedChatEntry {
  deletedAt: string;
  hiddenIds?: string[];
}

export type DeletedChatsMap = Record<string, DeletedChatEntry>;

function readLocalDeletedChats(userId: string): DeletedChatsMap {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(`${DELETED_CHATS_STORAGE_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: DeletedChatsMap = {};
    for (const [partnerId, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!partnerId || !val || typeof val !== 'object') continue;
      const entry = val as { deletedAt?: unknown; hiddenIds?: unknown };
      if (typeof entry.deletedAt !== 'string' || !entry.deletedAt) continue;
      const hiddenIds = Array.isArray(entry.hiddenIds)
        ? entry.hiddenIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : undefined;
      result[partnerId] = hiddenIds && hiddenIds.length > 0
        ? { deletedAt: entry.deletedAt, hiddenIds }
        : { deletedAt: entry.deletedAt };
    }
    return result;
  } catch {
    return {};
  }
}

function writeLocalDeletedChats(userId: string, map: DeletedChatsMap): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${DELETED_CHATS_STORAGE_PREFIX}${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function mergeDeletedChatsMaps(
  a: DeletedChatsMap,
  b: DeletedChatsMap,
): DeletedChatsMap {
  const merged: DeletedChatsMap = { ...a };
  for (const [partnerId, entryB] of Object.entries(b)) {
    const entryA = merged[partnerId];
    if (!entryA) {
      merged[partnerId] = entryB;
      continue;
    }
    const msA = new Date(entryA.deletedAt).getTime() || 0;
    const msB = new Date(entryB.deletedAt).getTime() || 0;
    const latestDeletedAt = msB >= msA ? entryB.deletedAt : entryA.deletedAt;
    const combinedIds = Array.from(
      new Set([...(entryA.hiddenIds ?? []), ...(entryB.hiddenIds ?? [])]),
    );
    merged[partnerId] =
      combinedIds.length > 0
        ? { deletedAt: latestDeletedAt, hiddenIds: combinedIds }
        : { deletedAt: latestDeletedAt };
  }
  return merged;
}

export function readDeletedChats(user: User): DeletedChatsMap {
  const localMap = readLocalDeletedChats(user.id);
  const metaRaw = (user.user_metadata as Record<string, unknown> | undefined)
    ?.onewall_deleted_chats;
  const remoteMap: DeletedChatsMap = {};
  if (metaRaw && typeof metaRaw === 'object') {
    for (const [partnerId, val] of Object.entries(metaRaw as Record<string, unknown>)) {
      if (typeof val === 'string' && val) {
        remoteMap[partnerId] = { deletedAt: val };
      } else if (val && typeof val === 'object') {
        const deletedAt = (val as { deletedAt?: unknown }).deletedAt;
        if (typeof deletedAt === 'string' && deletedAt) {
          remoteMap[partnerId] = { deletedAt };
        }
      }
    }
  }
  return mergeDeletedChatsMaps(localMap, remoteMap);
}

export function isDirectMessageVisible(
  msg: DirectMessageRecord,
  currentUserId: string,
  deletedChats: DeletedChatsMap,
): boolean {
  const partnerId = msg.sender_id === currentUserId ? msg.recipient_id : msg.sender_id;
  if (!partnerId) return true;
  const entry = deletedChats[partnerId];
  if (!entry) return true;
  if (entry.hiddenIds && entry.hiddenIds.includes(msg.id)) {
    return false;
  }
  const cutoffMs = new Date(entry.deletedAt).getTime();
  const msgMs = new Date(msg.created_at).getTime();
  if (Number.isNaN(cutoffMs) || Number.isNaN(msgMs)) return true;
  return msgMs > cutoffMs;
}

export function stageLocalDeletedChat(input: {
  user: User;
  partnerId: string;
  threadMessages: DirectMessageRecord[];
  currentDeletedChats?: DeletedChatsMap;
}): {
  nextDeletedChats: DeletedChatsMap;
  previousEntry: DeletedChatEntry | undefined;
} {
  const currentUserId = input.user.id;
  const existingMap = input.currentDeletedChats ?? readDeletedChats(input.user);
  const previousEntry = existingMap[input.partnerId];
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs).toISOString();

  const futureSkewedIds = input.threadMessages
    .filter((m) => {
      const msgMs = new Date(m.created_at).getTime();
      return !Number.isNaN(msgMs) && msgMs > nowMs;
    })
    .map((m) => m.id)
    .slice(-25);

  const mergedHiddenIds = Array.from(
    new Set([...(previousEntry?.hiddenIds ?? []), ...futureSkewedIds]),
  );

  const nextDeletedChats: DeletedChatsMap = {
    ...existingMap,
    [input.partnerId]:
      mergedHiddenIds.length > 0
        ? { deletedAt: cutoffIso, hiddenIds: mergedHiddenIds }
        : { deletedAt: cutoffIso },
  };

  writeLocalDeletedChats(currentUserId, nextDeletedChats);
  return { nextDeletedChats, previousEntry };
}

export function restoreLocalDeletedChat(input: {
  userId: string;
  partnerId: string;
  previousEntry: DeletedChatEntry | undefined;
  currentDeletedChats?: DeletedChatsMap;
}): DeletedChatsMap {
  const baseMap = input.currentDeletedChats ?? readLocalDeletedChats(input.userId);
  const restored: DeletedChatsMap = { ...baseMap };
  if (input.previousEntry) {
    restored[input.partnerId] = input.previousEntry;
  } else {
    delete restored[input.partnerId];
  }
  writeLocalDeletedChats(input.userId, restored);
  return restored;
}

export async function commitDeletedChatsMetadata(input: {
  user: User;
  partnerId: string;
  deletedChats: DeletedChatsMap;
}): Promise<User | null> {
  const metadataCutoffs: Record<string, string> = {};
  for (const [pid, entry] of Object.entries(input.deletedChats)) {
    if (entry.deletedAt) metadataCutoffs[pid] = entry.deletedAt;
  }

  let updatedUser: User | null = null;
  try {
    const { data: authData } = await supabase.auth.updateUser({
      data: {
        onewall_deleted_chats: metadataCutoffs,
      },
    });
    updatedUser = authData?.user ?? null;
  } catch {
    // Non-blocking metadata sync; local storage still persists immediately
  }

  await Promise.all([
    markConversationAsRead(input.user.id, input.partnerId),
    markDmNotificationsFromActorRead(input.user.id, input.partnerId).catch(() => undefined),
  ]);

  return updatedUser;
}

export async function deleteDirectConversation(input: {
  user: User;
  partnerId: string;
  threadMessages: DirectMessageRecord[];
  alsoDeleteSentMessages?: boolean;
}): Promise<{
  nextDeletedChats: DeletedChatsMap;
  deletedSentIds: string[];
  updatedUser: User | null;
}> {
  const currentUserId = input.user.id;
  if (!currentUserId || !input.partnerId) {
    throw new Error('Select a conversation to delete.');
  }

  const deletedSentIds: string[] = [];
  if (input.alsoDeleteSentMessages) {
    const ownSent = input.threadMessages.filter((m) => m.sender_id === currentUserId);
    const ownIds = ownSent.map((m) => m.id).filter(Boolean);
    for (let i = 0; i < ownIds.length; i += 100) {
      const chunk = ownIds.slice(i, i + 100);
      const { data, error } = await supabase
        .from('direct_messages')
        .delete()
        .in('id', chunk)
        .eq('sender_id', currentUserId)
        .select('id');
      if (error) {
        throw classifySocialError(error, 'Could not delete your sent messages.');
      }
      if (Array.isArray(data)) {
        for (const row of data) {
          const rid = (row as { id?: unknown }).id;
          if (typeof rid === 'string') deletedSentIds.push(rid);
        }
      }
    }
    const mediaPaths = ownSent
      .flatMap((m) => m.media.map((item) => item.path))
      .filter(Boolean);
    if (mediaPaths.length > 0) {
      void supabase.storage.from(FEED_MEDIA_BUCKET).remove(mediaPaths);
    }
  }

  const { nextDeletedChats } = stageLocalDeletedChat({
    user: input.user,
    partnerId: input.partnerId,
    threadMessages: input.threadMessages.filter((m) => !deletedSentIds.includes(m.id)),
  });

  const updatedUser = await commitDeletedChatsMetadata({
    user: input.user,
    partnerId: input.partnerId,
    deletedChats: nextDeletedChats,
  });

  return { nextDeletedChats, deletedSentIds, updatedUser };
}

/* ===========================
   Feed Reactions & Comments
   =========================== */

export async function fetchFeedReactions(): Promise<FeedReactionRecord[]> {
  const { data, error } = await supabase
    .from('feed_reactions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1500);

  if (error) {
    throw classifySocialError(error, 'Failed to load post reactions.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeFeedReaction);
}

export function subscribeToFeedReactions(
  onReactions: (items: FeedReactionRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchFeedReactions();
      if (active) onReactions(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel('onewall-feed-reactions')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'feed_reactions' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function toggleFeedReaction(input: {
  postId: string;
  postAuthorId: string;
  userId: string;
  userName: string;
  userAvatar: string;
  reaction: FeedReactionType;
  existingReaction?: FeedReactionRecord | null;
}): Promise<'added' | 'updated' | 'removed'> {
  if (input.existingReaction && input.existingReaction.reaction === input.reaction) {
    const { error } = await supabase
      .from('feed_reactions')
      .delete()
      .eq('post_id', input.postId)
      .eq('user_id', input.userId);
    if (error) {
      throw classifySocialError(error, 'Could not remove reaction.');
    }
    return 'removed';
  }

  const { error } = await supabase.from('feed_reactions').upsert(
    {
      post_id: input.postId,
      user_id: input.userId,
      user_name: input.userName.trim().slice(0, 80),
      user_avatar: sanitizeWebsiteAvatarUrl(input.userAvatar).slice(0, 2000),
      reaction: input.reaction,
      created_at: new Date().toISOString(),
    },
    { onConflict: 'post_id,user_id' },
  );

  if (error) {
    throw classifySocialError(error, 'Could not update reaction.');
  }

  if (input.postAuthorId && input.postAuthorId !== input.userId) {
    void createNotification({
      recipientId: input.postAuthorId,
      actorId: input.userId,
      actorName: input.userName,
      actorAvatar: input.userAvatar,
      type: 'reaction',
      entityId: input.postId,
      title: 'New reaction on your post',
      body: `${input.userName} reacted (${input.reaction}) to your post on ONEWALL Feed.`,
    });
  }

  return input.existingReaction ? 'updated' : 'added';
}

export async function fetchFeedComments(): Promise<FeedCommentRecord[]> {
  const { data, error } = await supabase
    .from('feed_comments')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(1500);

  if (error) {
    throw classifySocialError(error, 'Failed to load comments.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeFeedComment);
}

export function subscribeToFeedComments(
  onComments: (items: FeedCommentRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;
  const load = async () => {
    try {
      const items = await fetchFeedComments();
      if (active) onComments(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void load();

  const channel = supabase
    .channel('onewall-feed-comments')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'feed_comments' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function createFeedComment(input: {
  postId: string;
  postAuthorId: string;
  userId: string;
  authorName: string;
  authorAvatar: string;
  authorIsOwner: boolean;
  authorIsVerified: boolean;
  isAnonymous: boolean;
  body: string;
  parentId?: string | null;
  parentCommentAuthorId?: string | null;
}): Promise<FeedCommentRecord> {
  const cleanBody = input.body.trim();
  if (!cleanBody) {
    throw new Error('Write a comment before sending.');
  }

  const now = new Date().toISOString();
  const cleanParentId = input.parentId?.trim() || null;
  const cleanAnonName = input.authorName.trim().slice(0, 40) || 'Anonymous';
  const baseRow = {
    post_id: input.postId,
    user_id: input.userId,
    author_name: input.isAnonymous ? cleanAnonName : input.authorName.trim().slice(0, 80),
    author_avatar: input.isAnonymous ? '' : sanitizeWebsiteAvatarUrl(input.authorAvatar).slice(0, 2000),
    author_is_owner: input.isAnonymous ? false : input.authorIsOwner,
    author_is_verified: input.isAnonymous ? false : input.authorIsVerified,
    is_anonymous: input.isAnonymous,
    body: cleanBody,
    created_at: now,
  };

  let { data, error } = await supabase
    .from('feed_comments')
    .insert({
      ...baseRow,
      parent_id: cleanParentId,
    })
    .select()
    .single();

  if (
    error &&
    (error.code === '42703' ||
      error.code === 'PGRST204' ||
      /parent_id/i.test(error.message ?? ''))
  ) {
    const encodedBody = cleanParentId ? `[[reply:${cleanParentId}]] ${cleanBody}` : cleanBody;
    const retry = await supabase
      .from('feed_comments')
      .insert({
        ...baseRow,
        body: encodedBody,
      })
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw classifySocialError(error, 'Failed to post comment.');
  }

  const actorDisplay = input.isAnonymous ? cleanAnonName : input.authorName;

  if (input.postAuthorId && input.postAuthorId !== input.userId) {
    void createNotification({
      recipientId: input.postAuthorId,
      actorId: input.userId,
      actorName: actorDisplay,
      actorAvatar: input.authorAvatar,
      isAnonymous: input.isAnonymous,
      type: 'comment',
      entityId: input.postId,
      title: cleanParentId ? 'New reply on your post' : 'New comment on your post',
      body: `${actorDisplay}: ${cleanBody}`,
    });
  }

  if (
    cleanParentId &&
    input.parentCommentAuthorId &&
    input.parentCommentAuthorId !== input.userId &&
    input.parentCommentAuthorId !== input.postAuthorId
  ) {
    void createNotification({
      recipientId: input.parentCommentAuthorId,
      actorId: input.userId,
      actorName: actorDisplay,
      actorAvatar: input.authorAvatar,
      isAnonymous: input.isAnonymous,
      type: 'comment',
      entityId: input.postId,
      title: 'New reply to your comment',
      body: `${actorDisplay}: ${cleanBody}`,
    });
  }

  return normalizeFeedComment(data as Record<string, unknown>);
}

export async function deleteFeedComment(
  comment: FeedCommentRecord,
  currentUserId: string,
  isAdmin = false,
): Promise<void> {
  if (!isAdmin && (!currentUserId || comment.user_id !== currentUserId)) {
    throw new Error('You can only delete your own comments.');
  }

  let query = supabase.from('feed_comments').delete().eq('id', comment.id);
  if (!isAdmin) {
    query = query.eq('user_id', currentUserId);
  }
  const { data, error } = await query.select('id');

  if (error) {
    throw classifySocialError(error, 'Could not delete comment.');
  }
  if (!data || data.length === 0) {
    throw new Error(
      isAdmin
        ? 'Could not delete comment. Run the Admin SQL once in Supabase.'
        : 'You can only delete your own comments.',
    );
  }
}
