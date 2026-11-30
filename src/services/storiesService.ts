import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { supabase } from '../supabaseClient';
import {
  STORY_CAPTION_MAX,
  STORY_TTL_HOURS,
  type StoryBackdropTone,
  type UserStoryRecord,
} from '../types/stories';
import { FEED_MEDIA_BUCKET } from './feedService';

const STORIES_FALLBACK_KEY = 'onewall_user_stories_fallback_v1';

export const STORIES_SETUP_SQL = `-- ONEWALL Stories (My Story 24h) Setup SQL
create table if not exists public.user_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  author_is_owner boolean not null default false,
  author_is_verified boolean not null default false,
  media_url text not null default '',
  media_path text not null default '',
  caption text not null default '',
  bg_tone text not null default 'obsidian',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists user_stories_expires_idx
  on public.user_stories (expires_at desc, created_at desc);

grant usage on schema public to anon, authenticated;
grant select, insert, delete on table public.user_stories to authenticated;

alter table public.user_stories enable row level security;

drop policy if exists "Authenticated users view active stories" on public.user_stories;
create policy "Authenticated users view active stories"
  on public.user_stories for select to authenticated using (true);

drop policy if exists "Users create own stories" on public.user_stories;
create policy "Users create own stories"
  on public.user_stories for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own stories" on public.user_stories;
create policy "Users delete own stories"
  on public.user_stories for delete to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

do $$ begin
  alter publication supabase_realtime add table public.user_stories;
exception when duplicate_object then null; end $$;`;

function isMissingStoriesTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    error.code === '42501' ||
    msg.includes('user_stories') ||
    msg.includes('permission denied')
  );
}

function normalizeTone(raw: unknown): StoryBackdropTone {
  if (
    raw === 'crimson' ||
    raw === 'cobalt' ||
    raw === 'emerald' ||
    raw === 'plum' ||
    raw === 'obsidian'
  ) {
    return raw;
  }
  return 'obsidian';
}

export function normalizeStoryRecord(raw: Record<string, unknown>): UserStoryRecord {
  const createdAt =
    typeof raw.created_at === 'string' && raw.created_at
      ? raw.created_at
      : new Date().toISOString();
  const defaultExpires = new Date(
    new Date(createdAt).getTime() + STORY_TTL_HOURS * 60 * 60 * 1000,
  ).toISOString();
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: typeof raw.author_name === 'string' && raw.author_name ? raw.author_name : 'Member',
    author_avatar:
      typeof raw.author_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.author_avatar) : '',
    author_is_owner: Boolean(raw.author_is_owner),
    author_is_verified: Boolean(raw.author_is_verified),
    media_url: typeof raw.media_url === 'string' ? raw.media_url : '',
    media_path: typeof raw.media_path === 'string' ? raw.media_path : '',
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    bg_tone: normalizeTone(raw.bg_tone),
    created_at: createdAt,
    expires_at:
      typeof raw.expires_at === 'string' && raw.expires_at ? raw.expires_at : defaultExpires,
  };
}

function readLocalFallbackStories(): UserStoryRecord[] {
  try {
    const raw = window.localStorage.getItem(STORIES_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const nowMs = Date.now();
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeStoryRecord)
      .filter((item) => item.media_url && new Date(item.expires_at).getTime() > nowMs);
  } catch {
    return [];
  }
}

function writeLocalFallbackStories(stories: UserStoryRecord[]): void {
  try {
    const nowMs = Date.now();
    const activeOnly = stories.filter((s) => new Date(s.expires_at).getTime() > nowMs).slice(0, 80);
    window.localStorage.setItem(STORIES_FALLBACK_KEY, JSON.stringify(activeOnly));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchActiveStories(): Promise<UserStoryRecord[]> {
  const nowIso = new Date().toISOString();
  const localStories = readLocalFallbackStories();

  try {
    const { data, error } = await supabase
      .from('user_stories')
      .select('*')
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(120);

    if (error) {
      if (isMissingStoriesTableError(error)) {
        return localStories;
      }
      return localStories;
    }

    const remote = ((data ?? []) as Record<string, unknown>[])
      .map(normalizeStoryRecord)
      .filter((s) => Boolean(s.media_url));

    const mergedMap = new Map<string, UserStoryRecord>();
    for (const item of remote) {
      mergedMap.set(item.id, item);
    }
    for (const item of localStories) {
      if (!mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  } catch {
    return localStories;
  }
}

export async function createUserStory(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  authorIsOwner: boolean;
  authorIsVerified: boolean;
  mediaUrl: string;
  mediaPath: string;
  caption?: string;
  bgTone?: StoryBackdropTone;
}): Promise<UserStoryRecord> {
  if (!input.mediaUrl.trim()) {
    throw new Error('Choose a photo from your gallery to post to My Story.');
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + STORY_TTL_HOURS * 60 * 60 * 1000).toISOString();
  const cleanCaption = (input.caption ?? '').trim().slice(0, STORY_CAPTION_MAX);
  const tone = input.bgTone ?? 'obsidian';

  const rowPayload = {
    user_id: input.userId,
    author_name: input.authorName.trim().slice(0, 80) || 'Member',
    author_avatar: input.authorAvatar.slice(0, 500),
    author_is_owner: input.authorIsOwner,
    author_is_verified: input.authorIsVerified,
    media_url: input.mediaUrl.trim(),
    media_path: input.mediaPath.trim(),
    caption: cleanCaption,
    bg_tone: tone,
    created_at: now.toISOString(),
    expires_at: expiresAt,
  };

  try {
    const { data, error } = await supabase
      .from('user_stories')
      .insert(rowPayload)
      .select()
      .single();

    if (!error && data) {
      const created = normalizeStoryRecord(data as Record<string, unknown>);
      void broadcastStoriesSync(created);
      return created;
    }
  } catch {
    // Fall back to local + broadcast persistence if table is not created yet
  }

  const fallbackRecord: UserStoryRecord = normalizeStoryRecord({
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `story-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...rowPayload,
  });

  const existing = readLocalFallbackStories();
  writeLocalFallbackStories([fallbackRecord, ...existing]);
  void broadcastStoriesSync(fallbackRecord);
  return fallbackRecord;
}

export async function deleteUserStory(
  story: UserStoryRecord,
  currentUserId: string,
  isAdmin = false,
): Promise<void> {
  if (!isAdmin && (!currentUserId || story.user_id !== currentUserId)) {
    throw new Error('You can only delete your own story.');
  }

  const existingLocal = readLocalFallbackStories();
  if (existingLocal.some((s) => s.id === story.id)) {
    writeLocalFallbackStories(existingLocal.filter((s) => s.id !== story.id));
  }

  try {
    let query = supabase.from('user_stories').delete().eq('id', story.id);
    if (!isAdmin) {
      query = query.eq('user_id', currentUserId);
    }
    await query;
  } catch {
    // Ignore if table not provisioned yet
  }

  if (story.media_path) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove([story.media_path]);
  }
  void broadcastStoriesSync();
}

async function broadcastStoriesSync(story?: UserStoryRecord): Promise<void> {
  try {
    const ch = supabase.channel('onewall-stories-sync');
    await ch.send({
      type: 'broadcast',
      event: 'stories-changed',
      payload: { ts: Date.now(), story },
    });
  } catch {
    // Ignore transient broadcast failures
  }
}

export function subscribeToStories(onStories: (stories: UserStoryRecord[]) => void): () => void {
  let active = true;

  const load = async () => {
    const list = await fetchActiveStories();
    if (active) onStories(list);
  };

  void load();

  const dbChannel = supabase
    .channel('onewall-user-stories-db')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_stories' },
      () => void load(),
    )
    .subscribe();

  const syncChannel = supabase
    .channel('onewall-stories-sync')
    .on('broadcast', { event: 'stories-changed' }, (payload) => {
      const data = payload.payload as { story?: UserStoryRecord };
      if (data && data.story) {
        const existing = readLocalFallbackStories();
        if (!existing.some((s) => s.id === data.story?.id)) {
          writeLocalFallbackStories([data.story, ...existing]);
        }
      }
      void load();
    })
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(dbChannel);
    void supabase.removeChannel(syncChannel);
  };
}
