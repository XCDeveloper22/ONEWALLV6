import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { supabase } from '../supabaseClient';
import {
  isVideoMediaUrl,
  STORY_CAPTION_MAX,
  STORY_TTL_HOURS,
  type StoryBackdropTone,
  type StoryViewRecord,
  type UserStoryRecord,
} from '../types/stories';
import { FEED_MEDIA_BUCKET } from './feedService';

const STORIES_FALLBACK_KEY = 'onewall_user_stories_fallback_v1';
const STORY_VIEWS_FALLBACK_KEY = 'onewall_story_views_fallback_v1';

export const STORIES_SETUP_SQL = `-- ONEWALL Stories (My Story 24h, Viewers List & Archives) Setup SQL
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

create index if not exists user_stories_author_archive_idx
  on public.user_stories (user_id, created_at desc);

grant usage on schema public to anon, authenticated;
grant select, insert, delete on table public.user_stories to authenticated;

alter table public.user_stories enable row level security;

drop policy if exists "Authenticated users view active stories" on public.user_stories;
create policy "Authenticated users view active stories"
  on public.user_stories for select to authenticated
  using (expires_at > now() or auth.uid() = user_id);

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

create table if not exists public.story_views (
  story_id uuid not null references public.user_stories(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewer_name text not null default '',
  viewer_avatar text not null default '',
  viewer_is_owner boolean not null default false,
  viewer_is_verified boolean not null default false,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create index if not exists story_views_story_viewed_idx
  on public.story_views (story_id, viewed_at desc);

grant select, insert, update on table public.story_views to authenticated;

alter table public.story_views enable row level security;

drop policy if exists "Story owners inspect story views" on public.story_views;
create policy "Story owners inspect story views"
  on public.story_views for select to authenticated
  using (
    auth.uid() = viewer_id
    or exists (
      select 1 from public.user_stories s
      where s.id = story_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "Users record own story views" on public.story_views;
create policy "Users record own story views"
  on public.story_views for insert to authenticated
  with check (auth.uid() = viewer_id);

drop policy if exists "Users update own story views" on public.story_views;
create policy "Users update own story views"
  on public.story_views for update to authenticated
  using (auth.uid() = viewer_id)
  with check (auth.uid() = viewer_id);

do $$ begin
  alter publication supabase_realtime add table public.user_stories;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.story_views;
exception when duplicate_object then null; end $$;`;

function isMissingStoriesTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    error.code === '42501' ||
    msg.includes('user_stories') ||
    msg.includes('story_views') ||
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
  const mediaUrl = typeof raw.media_url === 'string' ? raw.media_url : '';
  const mediaPath = typeof raw.media_path === 'string' ? raw.media_path : '';
  const mediaType =
    raw.media_type === 'video' || isVideoMediaUrl(mediaUrl, mediaPath) ? 'video' : 'image';
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: typeof raw.author_name === 'string' && raw.author_name ? raw.author_name : 'Member',
    author_avatar:
      typeof raw.author_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.author_avatar) : '',
    author_is_owner: Boolean(raw.author_is_owner),
    author_is_verified: Boolean(raw.author_is_verified),
    media_url: mediaUrl,
    media_path: mediaPath,
    media_type: mediaType,
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    bg_tone: normalizeTone(raw.bg_tone),
    created_at: createdAt,
    expires_at:
      typeof raw.expires_at === 'string' && raw.expires_at ? raw.expires_at : defaultExpires,
  };
}

export function normalizeStoryViewRecord(raw: Record<string, unknown>): StoryViewRecord {
  const viewedAt =
    typeof raw.viewed_at === 'string' && raw.viewed_at
      ? raw.viewed_at
      : new Date().toISOString();
  return {
    story_id: String(raw.story_id ?? ''),
    viewer_id: String(raw.viewer_id ?? ''),
    viewer_name: typeof raw.viewer_name === 'string' && raw.viewer_name ? raw.viewer_name : 'Member',
    viewer_avatar:
      typeof raw.viewer_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.viewer_avatar) : '',
    viewer_is_owner: Boolean(raw.viewer_is_owner),
    viewer_is_verified: Boolean(raw.viewer_is_verified),
    viewed_at: viewedAt,
  };
}

function readAllLocalFallbackStories(): UserStoryRecord[] {
  try {
    const raw = window.localStorage.getItem(STORIES_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeStoryRecord)
      .filter((item) => Boolean(item.id && item.media_url));
  } catch {
    return [];
  }
}

function readLocalFallbackStories(): UserStoryRecord[] {
  const nowMs = Date.now();
  return readAllLocalFallbackStories().filter(
    (item) => new Date(item.expires_at).getTime() > nowMs,
  );
}

function writeLocalFallbackStories(stories: UserStoryRecord[]): void {
  try {
    const dedupedMap = new Map<string, UserStoryRecord>();
    for (const item of stories) {
      if (item.id && item.media_url && !dedupedMap.has(item.id)) {
        dedupedMap.set(item.id, item);
      }
    }
    const sorted = Array.from(dedupedMap.values())
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 150);
    window.localStorage.setItem(STORIES_FALLBACK_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalStoryViews(): StoryViewRecord[] {
  try {
    const raw = window.localStorage.getItem(STORY_VIEWS_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeStoryViewRecord)
      .filter((item) => Boolean(item.story_id && item.viewer_id));
  } catch {
    return [];
  }
}

function writeLocalStoryViews(views: StoryViewRecord[]): void {
  try {
    const map = new Map<string, StoryViewRecord>();
    for (const v of views) {
      if (!v.story_id || !v.viewer_id) continue;
      const key = `${v.story_id}::${v.viewer_id}`;
      const prev = map.get(key);
      if (!prev || new Date(v.viewed_at).getTime() >= new Date(prev.viewed_at).getTime()) {
        map.set(key, v);
      }
    }
    const trimmed = Array.from(map.values())
      .sort((a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime())
      .slice(0, 1200);
    window.localStorage.setItem(STORY_VIEWS_FALLBACK_KEY, JSON.stringify(trimmed));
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

export async function fetchArchivedStories(userId: string): Promise<UserStoryRecord[]> {
  if (!userId) return [];
  const localArchive = readAllLocalFallbackStories().filter((s) => s.user_id === userId);

  try {
    const { data, error } = await supabase
      .from('user_stories')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      return localArchive.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    }

    const remote = ((data ?? []) as Record<string, unknown>[])
      .map(normalizeStoryRecord)
      .filter((s) => Boolean(s.media_url) && s.user_id === userId);

    const mergedMap = new Map<string, UserStoryRecord>();
    for (const item of remote) {
      mergedMap.set(item.id, item);
    }
    for (const item of localArchive) {
      if (!mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  } catch {
    return localArchive.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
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
    throw new Error('Choose a photo or video from your gallery to post to My Story.');
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + STORY_TTL_HOURS * 60 * 60 * 1000).toISOString();
  const cleanCaption = (input.caption ?? '').trim().slice(0, STORY_CAPTION_MAX);
  const tone = input.bgTone ?? 'obsidian';

  const rowPayload = {
    user_id: input.userId,
    author_name: input.authorName.trim().slice(0, 80) || 'Member',
    author_avatar: input.authorAvatar.slice(0, 2000),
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
      const existingAll = readAllLocalFallbackStories();
      writeLocalFallbackStories([created, ...existingAll]);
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

  const existing = readAllLocalFallbackStories();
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

  const existingAll = readAllLocalFallbackStories();
  if (existingAll.some((s) => s.id === story.id)) {
    writeLocalFallbackStories(existingAll.filter((s) => s.id !== story.id));
  }

  const existingViews = readLocalStoryViews();
  if (existingViews.some((v) => v.story_id === story.id)) {
    writeLocalStoryViews(existingViews.filter((v) => v.story_id !== story.id));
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
    // Avoid deleting shared storage media if another archived/reshared copy still points to it
    const remainingStillUsesPath = readAllLocalFallbackStories().some(
      (s) => s.id !== story.id && s.media_path === story.media_path,
    );
    if (!remainingStillUsesPath) {
      void supabase.storage.from(FEED_MEDIA_BUCKET).remove([story.media_path]);
    }
  }
  void broadcastStoriesSync();
}

export async function recordStoryView(input: {
  story: UserStoryRecord;
  viewerId: string;
  viewerName: string;
  viewerAvatar: string;
  viewerIsOwner: boolean;
  viewerIsVerified: boolean;
}): Promise<void> {
  const { story, viewerId } = input;
  if (!story.id || !viewerId || story.user_id === viewerId) {
    return;
  }

  const record: StoryViewRecord = normalizeStoryViewRecord({
    story_id: story.id,
    viewer_id: viewerId,
    viewer_name: input.viewerName.trim().slice(0, 80) || 'Member',
    viewer_avatar: sanitizeWebsiteAvatarUrl(input.viewerAvatar).slice(0, 2000),
    viewer_is_owner: input.viewerIsOwner,
    viewer_is_verified: input.viewerIsVerified,
    viewed_at: new Date().toISOString(),
  });

  const localViews = readLocalStoryViews();
  writeLocalStoryViews([record, ...localViews]);

  try {
    await supabase.from('story_views').upsert(
      {
        story_id: record.story_id,
        viewer_id: record.viewer_id,
        viewer_name: record.viewer_name,
        viewer_avatar: record.viewer_avatar,
        viewer_is_owner: record.viewer_is_owner,
        viewer_is_verified: record.viewer_is_verified,
        viewed_at: record.viewed_at,
      },
      { onConflict: 'story_id,viewer_id' },
    );
  } catch {
    // Ignore if story_views table is not provisioned yet; local + broadcast still works
  }

  void broadcastStoryViewSync(record);
}

export async function fetchStoryViewers(
  storyId: string,
  ownerUserId: string,
  currentUserId: string,
): Promise<StoryViewRecord[]> {
  if (!storyId || !ownerUserId || !currentUserId || ownerUserId !== currentUserId) {
    return [];
  }

  const localMatches = readLocalStoryViews().filter(
    (v) => v.story_id === storyId && v.viewer_id !== ownerUserId,
  );

  try {
    const { data, error } = await supabase
      .from('story_views')
      .select('*')
      .eq('story_id', storyId)
      .order('viewed_at', { ascending: false })
      .limit(300);

    if (error) {
      return localMatches.sort(
        (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime(),
      );
    }

    const remoteMatches = ((data ?? []) as Record<string, unknown>[])
      .map(normalizeStoryViewRecord)
      .filter((v) => v.story_id === storyId && v.viewer_id && v.viewer_id !== ownerUserId);

    const byViewer = new Map<string, StoryViewRecord>();
    for (const item of [...remoteMatches, ...localMatches]) {
      const prev = byViewer.get(item.viewer_id);
      if (!prev || new Date(item.viewed_at).getTime() >= new Date(prev.viewed_at).getTime()) {
        byViewer.set(item.viewer_id, item);
      }
    }

    return Array.from(byViewer.values()).sort(
      (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime(),
    );
  } catch {
    return localMatches.sort(
      (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime(),
    );
  }
}

export async function fetchMyStoryViewsSummary(
  stories: UserStoryRecord[],
  currentUserId: string,
): Promise<Record<string, StoryViewRecord[]>> {
  const ownStoryIds = stories
    .filter((s) => s.user_id === currentUserId && Boolean(s.id))
    .map((s) => s.id);
  const result: Record<string, StoryViewRecord[]> = {};
  if (!currentUserId || ownStoryIds.length === 0) return result;

  const ownSet = new Set(ownStoryIds);
  const localViews = readLocalStoryViews().filter(
    (v) => ownSet.has(v.story_id) && v.viewer_id !== currentUserId,
  );

  let remoteViews: StoryViewRecord[] = [];
  try {
    const { data, error } = await supabase
      .from('story_views')
      .select('*')
      .in('story_id', ownStoryIds.slice(0, 100))
      .order('viewed_at', { ascending: false })
      .limit(1000);

    if (!error && data) {
      remoteViews = (data as Record<string, unknown>[])
        .map(normalizeStoryViewRecord)
        .filter((v) => ownSet.has(v.story_id) && v.viewer_id && v.viewer_id !== currentUserId);
    }
  } catch {
    // Ignore if table not provisioned yet
  }

  const perStoryMap = new Map<string, Map<string, StoryViewRecord>>();
  for (const item of [...remoteViews, ...localViews]) {
    if (!perStoryMap.has(item.story_id)) {
      perStoryMap.set(item.story_id, new Map());
    }
    const viewers = perStoryMap.get(item.story_id)!;
    const prev = viewers.get(item.viewer_id);
    if (!prev || new Date(item.viewed_at).getTime() >= new Date(prev.viewed_at).getTime()) {
      viewers.set(item.viewer_id, item);
    }
  }

  for (const storyId of ownStoryIds) {
    const map = perStoryMap.get(storyId);
    result[storyId] = map
      ? Array.from(map.values()).sort(
          (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime(),
        )
      : [];
  }

  return result;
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

async function broadcastStoryViewSync(view: StoryViewRecord): Promise<void> {
  try {
    const ch = supabase.channel('onewall-stories-sync');
    await ch.send({
      type: 'broadcast',
      event: 'story-views-changed',
      payload: { ts: Date.now(), view },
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
        const existing = readAllLocalFallbackStories();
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

export function subscribeToStoryViews(onViewsChanged: (storyId?: string) => void): () => void {
  let active = true;

  const dbChannel = supabase
    .channel('onewall-story-views-db')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'story_views' },
      (payload) => {
        if (!active) return;
        const row = (payload.new || payload.old) as { story_id?: string } | undefined;
        onViewsChanged(row?.story_id);
      },
    )
    .subscribe();

  const syncChannel = supabase
    .channel('onewall-story-views-sync')
    .on('broadcast', { event: 'story-views-changed' }, (payload) => {
      if (!active) return;
      const data = payload.payload as { view?: StoryViewRecord } | undefined;
      if (data?.view?.story_id && data?.view?.viewer_id) {
        const existing = readLocalStoryViews();
        writeLocalStoryViews([data.view, ...existing]);
      }
      onViewsChanged(data?.view?.story_id);
    })
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(dbChannel);
    void supabase.removeChannel(syncChannel);
  };
}
