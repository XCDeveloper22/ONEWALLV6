import { supabase } from '../supabaseClient';
import {
  LOST_FOUND_CONTACT_MAX,
  LOST_FOUND_LOCATION_MAX,
  LOST_FOUND_TITLE_MAX,
  type LostFoundRecord,
  type LostFoundStatus,
  type LostFoundType,
  SUGGESTION_CATEGORIES,
  SUGGESTION_TITLE_MAX,
  type SuggestionCategory,
  type SuggestionRecord,
  type SuggestionStatus,
} from '../types/community';
import type { FeedMediaItem } from '../types/feed';
import { FEED_MEDIA_BUCKET } from './feedService';

export const COMMUNITY_SETUP_SQL = `create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  is_anonymous boolean not null default false,
  category text not null default 'General',
  title text not null default '',
  details text not null default '',
  status text not null default 'open',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.suggestion_votes (
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);

create table if not exists public.lost_found_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  report_type text not null default 'lost',
  title text not null default '',
  description text not null default '',
  location text not null default '',
  contact_info text not null default '',
  item_date text not null default '',
  status text not null default 'active',
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.suggestions to authenticated;
grant select, insert, delete on table public.suggestion_votes to authenticated;
grant select, insert, update, delete on table public.lost_found_items to authenticated;

alter table public.suggestions enable row level security;
alter table public.suggestion_votes enable row level security;
alter table public.lost_found_items enable row level security;

drop policy if exists "Authenticated users view suggestions" on public.suggestions;
create policy "Authenticated users view suggestions"
  on public.suggestions for select to authenticated using (true);

drop policy if exists "Users create own suggestions" on public.suggestions;
create policy "Users create own suggestions"
  on public.suggestions for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users update own suggestions" on public.suggestions;
create policy "Users update own suggestions"
  on public.suggestions for update to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users delete own suggestions" on public.suggestions;
create policy "Users delete own suggestions"
  on public.suggestions for delete to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Authenticated users view suggestion votes" on public.suggestion_votes;
create policy "Authenticated users view suggestion votes"
  on public.suggestion_votes for select to authenticated using (true);

drop policy if exists "Users cast own suggestion votes" on public.suggestion_votes;
create policy "Users cast own suggestion votes"
  on public.suggestion_votes for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users remove own suggestion votes" on public.suggestion_votes;
create policy "Users remove own suggestion votes"
  on public.suggestion_votes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Authenticated users view lost and found" on public.lost_found_items;
create policy "Authenticated users view lost and found"
  on public.lost_found_items for select to authenticated using (true);

drop policy if exists "Users create own lost and found" on public.lost_found_items;
create policy "Users create own lost and found"
  on public.lost_found_items for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users update own lost and found" on public.lost_found_items;
create policy "Users update own lost and found"
  on public.lost_found_items for update to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users delete own lost and found" on public.lost_found_items;
create policy "Users delete own lost and found"
  on public.lost_found_items for delete to authenticated
  using (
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
  alter publication supabase_realtime add table public.suggestions;
exception when duplicate_object then null; end $$;

do $$
begin
  alter publication supabase_realtime add table public.suggestion_votes;
exception when duplicate_object then null; end $$;

do $$
begin
  alter publication supabase_realtime add table public.lost_found_items;
exception when duplicate_object then null; end $$;`;

export type CommunitySetupReason = 'missing_tables' | 'permission_denied';

export class CommunitySetupError extends Error {
  public readonly reason: CommunitySetupReason;

  constructor(reason: CommunitySetupReason, message: string) {
    super(message);
    this.name = 'CommunitySetupError';
    this.reason = reason;
  }
}

function classifyCommunityError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';
  const lower = msg.toLowerCase();

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes('suggestions') ||
    msg.includes('lost_found_items')
  ) {
    if (lower.includes('could not find the table') || error.code === '42P01' || error.code === 'PGRST205') {
      return new CommunitySetupError(
        'missing_tables',
        'The ONEWALL community tables have not been created in Supabase yet.',
      );
    }
  }

  if (
    error.code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security')
  ) {
    return new CommunitySetupError(
      'permission_denied',
      'Permission denied for ONEWALL community tables. Run the setup SQL in Supabase.',
    );
  }

  return new Error(msg || fallbackMessage);
}

function normalizeAttachments(raw: unknown): FeedMediaItem[] {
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
      type: obj.type === 'video' ? 'video' : obj.type === 'document' ? 'document' : 'image',
      name: typeof obj.name === 'string' ? obj.name : 'attachment',
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
      ext: typeof obj.ext === 'string' ? obj.ext : undefined,
      mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
    });
  }
  return items;
}

function normalizeCategory(raw: unknown): SuggestionCategory {
  if (typeof raw === 'string' && (SUGGESTION_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as SuggestionCategory;
  }
  return 'General';
}

export async function fetchSuggestions(viewerUserId: string): Promise<SuggestionRecord[]> {
  const [suggRes, votesRes] = await Promise.all([
    supabase
      .from('suggestions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase.from('suggestion_votes').select('suggestion_id, user_id'),
  ]);

  if (suggRes.error) {
    throw classifyCommunityError(suggRes.error, 'Failed to load suggestions.');
  }
  if (votesRes.error) {
    throw classifyCommunityError(votesRes.error, 'Failed to load suggestion votes.');
  }

  const voteCountMap = new Map<string, number>();
  const viewerVotedSet = new Set<string>();

  for (const row of (votesRes.data ?? []) as { suggestion_id: string; user_id: string }[]) {
    voteCountMap.set(row.suggestion_id, (voteCountMap.get(row.suggestion_id) ?? 0) + 1);
    if (row.user_id === viewerUserId) {
      viewerVotedSet.add(row.suggestion_id);
    }
  }

  return ((suggRes.data ?? []) as Record<string, unknown>[]).map((raw) => {
    const id = String(raw.id ?? '');
    return {
      id,
      user_id: String(raw.user_id ?? ''),
      author_name: typeof raw.author_name === 'string' ? raw.author_name : '',
      is_anonymous: Boolean(raw.is_anonymous),
      category: normalizeCategory(raw.category),
      title: typeof raw.title === 'string' ? raw.title : '',
      details: typeof raw.details === 'string' ? raw.details : '',
      status: raw.status === 'done' ? 'done' : 'open',
      attachments: normalizeAttachments(raw.attachments),
      vote_count: voteCountMap.get(id) ?? 0,
      viewer_has_voted: viewerVotedSet.has(id),
      created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
      updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
    };
  });
}

export function subscribeToSuggestions(
  viewerUserId: string,
  onSuggestions: (items: SuggestionRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchSuggestions(viewerUserId);
      if (active) onSuggestions(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void load();

  const channel = supabase
    .channel('onewall-suggestions')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'suggestions' },
      () => void load(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'suggestion_votes' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function createSuggestion(input: {
  userId: string;
  authorName: string;
  isAnonymous: boolean;
  category: SuggestionCategory;
  title: string;
  details: string;
  attachments: FeedMediaItem[];
}): Promise<SuggestionRecord> {
  const cleanTitle = input.title.trim().slice(0, SUGGESTION_TITLE_MAX);
  const cleanDetails = input.details.trim();
  if (!cleanTitle) {
    throw new Error('Please enter a suggestion title.');
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('suggestions')
    .insert({
      user_id: input.userId,
      author_name: input.isAnonymous
        ? input.authorName.trim().slice(0, 40) || 'Anonymous'
        : input.authorName.trim().slice(0, 80),
      is_anonymous: input.isAnonymous,
      category: input.category,
      title: cleanTitle,
      details: cleanDetails,
      status: 'open',
      attachments: input.attachments,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) {
    throw classifyCommunityError(error, 'Failed to submit suggestion.');
  }

  const raw = data as Record<string, unknown>;
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: typeof raw.author_name === 'string' ? raw.author_name : '',
    is_anonymous: Boolean(raw.is_anonymous),
    category: normalizeCategory(raw.category),
    title: typeof raw.title === 'string' ? raw.title : '',
    details: typeof raw.details === 'string' ? raw.details : '',
    status: raw.status === 'done' ? 'done' : 'open',
    attachments: normalizeAttachments(raw.attachments),
    vote_count: 0,
    viewer_has_voted: false,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : now,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : now,
  };
}

export async function toggleSuggestionVote(
  suggestionId: string,
  userId: string,
  currentlyVoted: boolean,
): Promise<void> {
  if (currentlyVoted) {
    const { error } = await supabase
      .from('suggestion_votes')
      .delete()
      .eq('suggestion_id', suggestionId)
      .eq('user_id', userId);
    if (error) {
      throw classifyCommunityError(error, 'Could not remove vote.');
    }
  } else {
    const { error } = await supabase.from('suggestion_votes').insert({
      suggestion_id: suggestionId,
      user_id: userId,
    });
    if (error) {
      throw classifyCommunityError(error, 'Could not record vote.');
    }
  }
}

export async function updateSuggestionStatus(
  suggestionId: string,
  status: SuggestionStatus,
): Promise<void> {
  const { error } = await supabase
    .from('suggestions')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', suggestionId);
  if (error) {
    throw classifyCommunityError(error, 'Could not update suggestion status.');
  }
}

export async function deleteSuggestion(item: SuggestionRecord): Promise<void> {
  const { error } = await supabase.from('suggestions').delete().eq('id', item.id);
  if (error) {
    throw classifyCommunityError(error, 'Could not delete suggestion.');
  }
  const paths = item.attachments.map((m) => m.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}

function normalizeLostFound(raw: Record<string, unknown>): LostFoundRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: typeof raw.author_name === 'string' ? raw.author_name : '',
    author_avatar: typeof raw.author_avatar === 'string' ? raw.author_avatar : '',
    report_type: raw.report_type === 'found' ? 'found' : 'lost',
    title: typeof raw.title === 'string' ? raw.title : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    location: typeof raw.location === 'string' ? raw.location : '',
    contact_info: typeof raw.contact_info === 'string' ? raw.contact_info : '',
    item_date: typeof raw.item_date === 'string' ? raw.item_date : '',
    status: raw.status === 'resolved' ? 'resolved' : 'active',
    media: normalizeAttachments(raw.media),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export async function fetchLostFoundItems(): Promise<LostFoundRecord[]> {
  const { data, error } = await supabase
    .from('lost_found_items')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw classifyCommunityError(error, 'Failed to load Lost & Found items.');
  }

  return ((data ?? []) as Record<string, unknown>[]).map(normalizeLostFound);
}

export function subscribeToLostFoundItems(
  onItems: (items: LostFoundRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchLostFoundItems();
      if (active) onItems(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void load();

  const channel = supabase
    .channel('onewall-lost-found')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lost_found_items' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function createLostFoundItem(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  reportType: LostFoundType;
  title: string;
  description: string;
  location: string;
  contactInfo: string;
  itemDate: string;
  media: FeedMediaItem[];
}): Promise<LostFoundRecord> {
  const cleanTitle = input.title.trim().slice(0, LOST_FOUND_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error('Please enter the item name.');
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('lost_found_items')
    .insert({
      user_id: input.userId,
      author_name: input.authorName.trim().slice(0, 80),
      author_avatar: input.authorAvatar.slice(0, 2000),
      report_type: input.reportType,
      title: cleanTitle,
      description: input.description.trim(),
      location: input.location.trim().slice(0, LOST_FOUND_LOCATION_MAX),
      contact_info: input.contactInfo.trim().slice(0, LOST_FOUND_CONTACT_MAX),
      item_date: input.itemDate.trim().slice(0, 40),
      status: 'active',
      media: input.media,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) {
    throw classifyCommunityError(error, 'Failed to post Lost & Found report.');
  }

  return normalizeLostFound(data as Record<string, unknown>);
}

export async function updateLostFoundStatus(
  itemId: string,
  status: LostFoundStatus,
): Promise<void> {
  const { error } = await supabase
    .from('lost_found_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', itemId);

  if (error) {
    throw classifyCommunityError(error, 'Could not update item status.');
  }
}

export async function deleteLostFoundItem(item: LostFoundRecord): Promise<void> {
  const { error } = await supabase.from('lost_found_items').delete().eq('id', item.id);
  if (error) {
    throw classifyCommunityError(error, 'Could not delete item.');
  }
  const paths = item.media.map((m) => m.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}
