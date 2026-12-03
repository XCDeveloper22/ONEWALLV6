import { supabase } from '../supabaseClient';
import type { FeedMediaItem } from '../types/feed';
import {
  COLLECTION_DESC_MAX,
  COLLECTION_NAME_MAX,
  CONFESSION_CATEGORIES,
  type ConfessionCategory,
  type ConfessionCommentRecord,
  type ConfessionReactionRecord,
  type ConfessionReactionType,
  type ConfessionRecord,
  POLL_CATEGORIES,
  POLL_MAX_OPTIONS,
  POLL_OPTION_MAX,
  POLL_QUESTION_MAX,
  type PollCategory,
  type PollOption,
  type PollRecord,
  type PollVoteRecord,
  SAVED_FOLDER_COLORS,
  type SavedCollectionRecord,
  type SavedFolderColor,
  type SavedItemRecord,
  type SavedItemType,
  type SaveItemInput,
} from '../types/features';

export const FEATURES_SETUP_SQL = `-- ONEWALL Confessions, Polls & Votes, and Private Saved Posts
create table if not exists public.confessions (
  id uuid primary key default gen_random_uuid(),
  confession_number integer not null default 1,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'Thoughts',
  content text not null default '',
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.assign_confession_number()
returns trigger
language plpgsql
security definer
as $$
begin
  if new.confession_number is null or new.confession_number <= 0 then
    select coalesce(max(confession_number), 0) + 1
      into new.confession_number
      from public.confessions;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_confession_number on public.confessions;
create trigger trg_assign_confession_number
  before insert on public.confessions
  for each row
  execute function public.assign_confession_number();

create table if not exists public.confession_reactions (
  id uuid primary key default gen_random_uuid(),
  confession_id uuid not null references public.confessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null default 'relate',
  created_at timestamptz not null default now(),
  unique (confession_id, user_id)
);

create table if not exists public.confession_comments (
  id uuid primary key default gen_random_uuid(),
  confession_id uuid not null references public.confessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_label text not null default 'Anonymous Student',
  is_anonymous boolean not null default true,
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  creator_name text not null default '',
  creator_avatar text not null default '',
  creator_is_owner boolean not null default false,
  creator_is_verified boolean not null default false,
  question text not null default '',
  description text not null default '',
  category text not null default 'Campus Opinion',
  allow_multiple boolean not null default false,
  options jsonb not null default '[]'::jsonb,
  closes_at timestamptz null,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_id text not null,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id, option_id)
);

create table if not exists public.saved_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Saved',
  description text not null default '',
  color text not null default 'maroon',
  is_private boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_id uuid null references public.saved_collections(id) on delete set null,
  item_type text not null default 'feed',
  source_id text not null,
  title text not null default '',
  excerpt text not null default '',
  author_label text not null default '',
  thumbnail_url text not null default '',
  source_url text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, item_type, source_id)
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.confessions to authenticated;
grant select, insert, update, delete on table public.confession_reactions to authenticated;
grant select, insert, delete on table public.confession_comments to authenticated;
grant select, insert, update, delete on table public.polls to authenticated;
grant select, insert, delete on table public.poll_votes to authenticated;
grant select, insert, update, delete on table public.saved_collections to authenticated;
grant select, insert, update, delete on table public.saved_items to authenticated;

alter table public.confessions enable row level security;
alter table public.confession_reactions enable row level security;
alter table public.confession_comments enable row level security;
alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
alter table public.saved_collections enable row level security;
alter table public.saved_items enable row level security;

drop policy if exists "Authenticated view confessions" on public.confessions;
create policy "Authenticated view confessions" on public.confessions for select to authenticated using (true);
drop policy if exists "Users create own confessions" on public.confessions;
create policy "Users create own confessions" on public.confessions for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users delete own confessions" on public.confessions;
create policy "Users delete own confessions" on public.confessions for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view confession reactions" on public.confession_reactions;
create policy "Authenticated view confession reactions" on public.confession_reactions for select to authenticated using (true);
drop policy if exists "Users manage own confession reactions" on public.confession_reactions;
create policy "Users manage own confession reactions" on public.confession_reactions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Authenticated view confession comments" on public.confession_comments;
create policy "Authenticated view confession comments" on public.confession_comments for select to authenticated using (true);
drop policy if exists "Users create confession comments" on public.confession_comments;
create policy "Users create confession comments" on public.confession_comments for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users delete own confession comments" on public.confession_comments;
create policy "Users delete own confession comments" on public.confession_comments for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view polls" on public.polls;
create policy "Authenticated view polls" on public.polls for select to authenticated using (true);
drop policy if exists "Users create own polls" on public.polls;
create policy "Users create own polls" on public.polls for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own polls" on public.polls;
create policy "Users update own polls" on public.polls for update to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');
drop policy if exists "Users delete own polls" on public.polls;
create policy "Users delete own polls" on public.polls for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view poll votes" on public.poll_votes;
create policy "Authenticated view poll votes" on public.poll_votes for select to authenticated using (true);
drop policy if exists "Users cast own poll votes" on public.poll_votes;
create policy "Users cast own poll votes" on public.poll_votes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users remove own poll votes" on public.poll_votes;
create policy "Users remove own poll votes" on public.poll_votes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Users manage private saved collections" on public.saved_collections;
create policy "Users manage private saved collections" on public.saved_collections for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage private saved items" on public.saved_items;
create policy "Users manage private saved items" on public.saved_items for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

do $$ begin alter publication supabase_realtime add table public.confessions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.confession_reactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.confession_comments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.polls; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.poll_votes; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.saved_collections; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.saved_items; exception when duplicate_object then null; end $$;`;

const LOCAL_CONFESSIONS_KEY = 'onewall_local_confessions_v1';
const LOCAL_CONFESSION_REACTIONS_KEY = 'onewall_local_confession_reactions_v1';
const LOCAL_CONFESSION_COMMENTS_KEY = 'onewall_local_confession_comments_v1';
const LOCAL_POLLS_KEY = 'onewall_local_polls_v1';
const LOCAL_POLL_VOTES_KEY = 'onewall_local_poll_votes_v1';
const LOCAL_SAVED_COLLECTIONS_PREFIX = 'onewall_local_saved_collections_v1_';
const LOCAL_SAVED_ITEMS_PREFIX = 'onewall_local_saved_items_v1_';

function makeLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingOrDeniedTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    error.code === '42501' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('permission denied')
  );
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
      type: obj.type === 'video' ? 'video' : obj.type === 'document' ? 'document' : 'image',
      name: typeof obj.name === 'string' ? obj.name : 'attachment',
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
      ext: typeof obj.ext === 'string' ? obj.ext : undefined,
      mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
    });
  }
  return items;
}

// ==========================================
// 1. CONFESSIONS API
// ==========================================

function normalizeConfessionCategory(raw: unknown): ConfessionCategory {
  if (typeof raw === 'string' && (CONFESSION_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as ConfessionCategory;
  }
  return 'Thoughts';
}

function normalizeConfessionRow(raw: Record<string, unknown>, fallbackNumber: number): ConfessionRecord {
  const num = Number(raw.confession_number);
  return {
    id: String(raw.id ?? ''),
    confession_number: Number.isFinite(num) && num > 0 ? num : fallbackNumber,
    user_id: String(raw.user_id ?? ''),
    category: normalizeConfessionCategory(raw.category),
    content: String(raw.content ?? ''),
    media: normalizeMedia(raw.media),
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? raw.created_at ?? ''),
  };
}

export async function fetchConfessions(): Promise<{
  items: ConfessionRecord[];
  cloudReady: boolean;
}> {
  const { data, error } = await supabase
    .from('confessions')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(250);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const local = readLocalJson<ConfessionRecord[]>(LOCAL_CONFESSIONS_KEY, []);
      const sorted = [...local].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
      return {
        items: sorted.map((c, idx) => ({
          ...c,
          confession_number: c.confession_number > 0 ? c.confession_number : idx + 1,
        })),
        cloudReady: false,
      };
    }
    throw new Error(error.message || 'Failed to load confessions.');
  }

  const normalized = ((data ?? []) as Record<string, unknown>[]).map((row, idx) =>
    normalizeConfessionRow(row, idx + 1),
  );
  return { items: normalized, cloudReady: true };
}

export async function createConfession(input: {
  userId: string;
  category: ConfessionCategory;
  content: string;
  media: FeedMediaItem[];
  expectedNextNumber: number;
}): Promise<{ item: ConfessionRecord; cloudReady: boolean }> {
  const cleanContent = input.content.trim();
  if (!cleanContent && input.media.length === 0) {
    throw new Error('Write your confession or attach a photo before posting.');
  }

  const { data, error } = await supabase
    .from('confessions')
    .insert({
      confession_number: 0,
      user_id: input.userId,
      category: normalizeConfessionCategory(input.category),
      content: cleanContent,
      media: input.media,
    })
    .select()
    .single();

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<ConfessionRecord[]>(LOCAL_CONFESSIONS_KEY, []);
      const maxNum = current.reduce((max, c) => Math.max(max, c.confession_number || 0), 0);
      const nextNum = Math.max(maxNum + 1, input.expectedNextNumber);
      const now = new Date().toISOString();
      const created: ConfessionRecord = {
        id: makeLocalId(),
        confession_number: nextNum,
        user_id: input.userId,
        category: normalizeConfessionCategory(input.category),
        content: cleanContent,
        media: input.media,
        created_at: now,
        updated_at: now,
      };
      writeLocalJson(LOCAL_CONFESSIONS_KEY, [...current, created]);
      return { item: created, cloudReady: false };
    }
    throw new Error(error.message || 'Failed to publish confession.');
  }

  return {
    item: normalizeConfessionRow(data as Record<string, unknown>, input.expectedNextNumber),
    cloudReady: true,
  };
}

export async function deleteConfession(
  id: string,
  userId: string,
  isAdmin = false,
): Promise<void> {
  let query = supabase.from('confessions').delete().eq('id', id);
  if (!isAdmin) {
    query = query.eq('user_id', userId);
  }
  const { error } = await query;

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<ConfessionRecord[]>(LOCAL_CONFESSIONS_KEY, []);
      writeLocalJson(
        LOCAL_CONFESSIONS_KEY,
        current.filter((c) => (isAdmin ? c.id !== id : !(c.id === id && c.user_id === userId))),
      );
      return;
    }
    throw new Error(error.message || 'Failed to delete confession.');
  }
}

export async function fetchConfessionReactions(): Promise<ConfessionReactionRecord[]> {
  const { data, error } = await supabase.from('confession_reactions').select('*').limit(1000);
  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      return readLocalJson<ConfessionReactionRecord[]>(LOCAL_CONFESSION_REACTIONS_KEY, []);
    }
    throw new Error(error.message || 'Failed to load confession reactions.');
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id ?? ''),
    confession_id: String(r.confession_id ?? ''),
    user_id: String(r.user_id ?? ''),
    reaction: (String(r.reaction ?? 'relate') as ConfessionReactionType) || 'relate',
    created_at: String(r.created_at ?? ''),
  }));
}

export async function toggleConfessionReaction(input: {
  confessionId: string;
  userId: string;
  reaction: ConfessionReactionType;
  existing: ConfessionReactionRecord | null;
}): Promise<void> {
  const { error: probeError } = await supabase
    .from('confession_reactions')
    .select('id')
    .limit(1);

  if (probeError && isMissingOrDeniedTableError(probeError)) {
    const current = readLocalJson<ConfessionReactionRecord[]>(LOCAL_CONFESSION_REACTIONS_KEY, []);
    if (input.existing && input.existing.reaction === input.reaction) {
      writeLocalJson(
        LOCAL_CONFESSION_REACTIONS_KEY,
        current.filter((r) => !(r.confession_id === input.confessionId && r.user_id === input.userId)),
      );
    } else {
      const filtered = current.filter(
        (r) => !(r.confession_id === input.confessionId && r.user_id === input.userId),
      );
      filtered.push({
        id: makeLocalId(),
        confession_id: input.confessionId,
        user_id: input.userId,
        reaction: input.reaction,
        created_at: new Date().toISOString(),
      });
      writeLocalJson(LOCAL_CONFESSION_REACTIONS_KEY, filtered);
    }
    return;
  }

  if (input.existing && input.existing.reaction === input.reaction) {
    const { error } = await supabase
      .from('confession_reactions')
      .delete()
      .eq('confession_id', input.confessionId)
      .eq('user_id', input.userId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('confession_reactions').upsert(
      {
        confession_id: input.confessionId,
        user_id: input.userId,
        reaction: input.reaction,
      },
      { onConflict: 'confession_id,user_id' },
    );
    if (error) throw new Error(error.message);
  }
}

export async function fetchConfessionComments(): Promise<ConfessionCommentRecord[]> {
  const { data, error } = await supabase
    .from('confession_comments')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(1000);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      return readLocalJson<ConfessionCommentRecord[]>(LOCAL_CONFESSION_COMMENTS_KEY, []);
    }
    throw new Error(error.message || 'Failed to load confession comments.');
  }

  return ((data ?? []) as Record<string, unknown>[]).map((c) => ({
    id: String(c.id ?? ''),
    confession_id: String(c.confession_id ?? ''),
    user_id: String(c.user_id ?? ''),
    author_label: String(c.author_label ?? 'Anonymous Student'),
    is_anonymous: Boolean(c.is_anonymous),
    body: String(c.body ?? ''),
    created_at: String(c.created_at ?? ''),
  }));
}

export async function createConfessionComment(input: {
  confessionId: string;
  userId: string;
  authorName: string;
  isAnonymous: boolean;
  body: string;
}): Promise<ConfessionCommentRecord> {
  const cleanBody = input.body.trim();
  if (!cleanBody) {
    throw new Error('Write a comment before posting.');
  }
  const authorLabel = input.isAnonymous
    ? input.authorName.trim().slice(0, 40) || 'Anonymous'
    : input.authorName || 'Student';

  const { data, error } = await supabase
    .from('confession_comments')
    .insert({
      confession_id: input.confessionId,
      user_id: input.userId,
      author_label: authorLabel,
      is_anonymous: input.isAnonymous,
      body: cleanBody,
    })
    .select()
    .single();

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<ConfessionCommentRecord[]>(LOCAL_CONFESSION_COMMENTS_KEY, []);
      const created: ConfessionCommentRecord = {
        id: makeLocalId(),
        confession_id: input.confessionId,
        user_id: input.userId,
        author_label: authorLabel,
        is_anonymous: input.isAnonymous,
        body: cleanBody,
        created_at: new Date().toISOString(),
      };
      writeLocalJson(LOCAL_CONFESSION_COMMENTS_KEY, [...current, created]);
      return created;
    }
    throw new Error(error.message || 'Failed to post comment.');
  }

  const raw = data as Record<string, unknown>;
  return {
    id: String(raw.id ?? ''),
    confession_id: String(raw.confession_id ?? input.confessionId),
    user_id: String(raw.user_id ?? input.userId),
    author_label: String(raw.author_label ?? authorLabel),
    is_anonymous: Boolean(raw.is_anonymous),
    body: String(raw.body ?? cleanBody),
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

export async function deleteConfessionComment(
  id: string,
  userId: string,
  isAdmin = false,
): Promise<void> {
  let query = supabase.from('confession_comments').delete().eq('id', id);
  if (!isAdmin) {
    query = query.eq('user_id', userId);
  }
  const { error } = await query;

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<ConfessionCommentRecord[]>(LOCAL_CONFESSION_COMMENTS_KEY, []);
      writeLocalJson(
        LOCAL_CONFESSION_COMMENTS_KEY,
        current.filter((c) => (isAdmin ? c.id !== id : !(c.id === id && c.user_id === userId))),
      );
      return;
    }
    throw new Error(error.message || 'Failed to delete comment.');
  }
}

export function subscribeToConfessions(onChange: () => void): () => void {
  const channel = supabase
    .channel(`onewall-confessions-${Date.now()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'confessions' }, onChange)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'confession_reactions' },
      onChange,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'confession_comments' },
      onChange,
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

// ==========================================
// 2. POLLS & VOTES API
// ==========================================

function normalizePollCategory(raw: unknown): PollCategory {
  if (typeof raw === 'string' && (POLL_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as PollCategory;
  }
  return 'Campus Opinion';
}

function normalizePollOptions(raw: unknown): PollOption[] {
  if (!Array.isArray(raw)) return [];
  const options: PollOption[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id ? obj.id : makeLocalId();
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    if (!text) continue;
    options.push({ id, text });
  }
  return options;
}

function normalizePollRow(raw: Record<string, unknown>): PollRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    creator_name: String(raw.creator_name ?? 'Member'),
    creator_avatar: String(raw.creator_avatar ?? ''),
    creator_is_owner: Boolean(raw.creator_is_owner),
    creator_is_verified: Boolean(raw.creator_is_verified),
    question: String(raw.question ?? ''),
    description: String(raw.description ?? ''),
    category: normalizePollCategory(raw.category),
    allow_multiple: Boolean(raw.allow_multiple),
    options: normalizePollOptions(raw.options),
    closes_at: typeof raw.closes_at === 'string' && raw.closes_at ? raw.closes_at : null,
    is_closed: Boolean(raw.is_closed),
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? raw.created_at ?? ''),
  };
}

export async function fetchPolls(): Promise<{
  polls: PollRecord[];
  votes: PollVoteRecord[];
  cloudReady: boolean;
}> {
  const [pollsRes, votesRes] = await Promise.all([
    supabase.from('polls').select('*').order('created_at', { ascending: false }).limit(150),
    supabase.from('poll_votes').select('*').limit(3000),
  ]);

  if (pollsRes.error || votesRes.error) {
    const err = pollsRes.error || votesRes.error;
    if (isMissingOrDeniedTableError(err)) {
      return {
        polls: readLocalJson<PollRecord[]>(LOCAL_POLLS_KEY, []),
        votes: readLocalJson<PollVoteRecord[]>(LOCAL_POLL_VOTES_KEY, []),
        cloudReady: false,
      };
    }
    throw new Error(err?.message || 'Failed to load polls.');
  }

  return {
    polls: ((pollsRes.data ?? []) as Record<string, unknown>[]).map(normalizePollRow),
    votes: ((votesRes.data ?? []) as Record<string, unknown>[]).map((v) => ({
      id: String(v.id ?? ''),
      poll_id: String(v.poll_id ?? ''),
      user_id: String(v.user_id ?? ''),
      option_id: String(v.option_id ?? ''),
      created_at: String(v.created_at ?? ''),
    })),
    cloudReady: true,
  };
}

export async function createPoll(input: {
  userId: string;
  creatorName: string;
  creatorAvatar: string;
  creatorIsOwner: boolean;
  creatorIsVerified: boolean;
  question: string;
  description: string;
  category: PollCategory;
  allowMultiple: boolean;
  optionTexts: string[];
  closesAt: string | null;
}): Promise<{ poll: PollRecord; cloudReady: boolean }> {
  const cleanQuestion = input.question.trim().slice(0, POLL_QUESTION_MAX);
  if (!cleanQuestion) {
    throw new Error('Enter a poll question first.');
  }

  const cleanOptions: PollOption[] = input.optionTexts
    .map((t) => t.trim().slice(0, POLL_OPTION_MAX))
    .filter(Boolean)
    .slice(0, POLL_MAX_OPTIONS)
    .map((text, idx) => ({ id: `opt_${idx + 1}_${makeLocalId().slice(0, 6)}`, text }));

  if (cleanOptions.length < 2) {
    throw new Error('Add at least 2 answer choices.');
  }

  const cleanDescription = input.description.trim();
  const category = normalizePollCategory(input.category);

  const { data, error } = await supabase
    .from('polls')
    .insert({
      user_id: input.userId,
      creator_name: input.creatorName,
      creator_avatar: input.creatorAvatar,
      creator_is_owner: input.creatorIsOwner,
      creator_is_verified: input.creatorIsVerified,
      question: cleanQuestion,
      description: cleanDescription,
      category,
      allow_multiple: input.allowMultiple,
      options: cleanOptions,
      closes_at: input.closesAt,
      is_closed: false,
    })
    .select()
    .single();

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const now = new Date().toISOString();
      const created: PollRecord = {
        id: makeLocalId(),
        user_id: input.userId,
        creator_name: input.creatorName,
        creator_avatar: input.creatorAvatar,
        creator_is_owner: input.creatorIsOwner,
        creator_is_verified: input.creatorIsVerified,
        question: cleanQuestion,
        description: cleanDescription,
        category,
        allow_multiple: input.allowMultiple,
        options: cleanOptions,
        closes_at: input.closesAt,
        is_closed: false,
        created_at: now,
        updated_at: now,
      };
      const existing = readLocalJson<PollRecord[]>(LOCAL_POLLS_KEY, []);
      writeLocalJson(LOCAL_POLLS_KEY, [created, ...existing]);
      return { poll: created, cloudReady: false };
    }
    throw new Error(error.message || 'Failed to create poll.');
  }

  return { poll: normalizePollRow(data as Record<string, unknown>), cloudReady: true };
}

export async function castPollVote(input: {
  poll: PollRecord;
  userId: string;
  optionId: string;
  currentVotesForPollByUser: PollVoteRecord[];
}): Promise<void> {
  const alreadySelected = input.currentVotesForPollByUser.some(
    (v) => v.option_id === input.optionId,
  );

  const { error: probeError } = await supabase.from('poll_votes').select('id').limit(1);
  if (probeError && isMissingOrDeniedTableError(probeError)) {
    const allVotes = readLocalJson<PollVoteRecord[]>(LOCAL_POLL_VOTES_KEY, []);
    let nextVotes = [...allVotes];
    if (input.poll.allow_multiple) {
      if (alreadySelected) {
        nextVotes = nextVotes.filter(
          (v) =>
            !(
              v.poll_id === input.poll.id &&
              v.user_id === input.userId &&
              v.option_id === input.optionId
            ),
        );
      } else {
        nextVotes.push({
          id: makeLocalId(),
          poll_id: input.poll.id,
          user_id: input.userId,
          option_id: input.optionId,
          created_at: new Date().toISOString(),
        });
      }
    } else {
      nextVotes = nextVotes.filter(
        (v) => !(v.poll_id === input.poll.id && v.user_id === input.userId),
      );
      if (!alreadySelected) {
        nextVotes.push({
          id: makeLocalId(),
          poll_id: input.poll.id,
          user_id: input.userId,
          option_id: input.optionId,
          created_at: new Date().toISOString(),
        });
      }
    }
    writeLocalJson(LOCAL_POLL_VOTES_KEY, nextVotes);
    return;
  }

  if (input.poll.allow_multiple) {
    if (alreadySelected) {
      const { error } = await supabase
        .from('poll_votes')
        .delete()
        .eq('poll_id', input.poll.id)
        .eq('user_id', input.userId)
        .eq('option_id', input.optionId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('poll_votes').insert({
        poll_id: input.poll.id,
        user_id: input.userId,
        option_id: input.optionId,
      });
      if (error) throw new Error(error.message);
    }
  } else {
    const { error: clearErr } = await supabase
      .from('poll_votes')
      .delete()
      .eq('poll_id', input.poll.id)
      .eq('user_id', input.userId);
    if (clearErr) throw new Error(clearErr.message);

    if (!alreadySelected) {
      const { error: insErr } = await supabase.from('poll_votes').insert({
        poll_id: input.poll.id,
        user_id: input.userId,
        option_id: input.optionId,
      });
      if (insErr) throw new Error(insErr.message);
    }
  }
}

export async function togglePollClosed(
  pollId: string,
  userId: string,
  nextClosed: boolean,
  isAdmin = false,
): Promise<void> {
  let query = supabase
    .from('polls')
    .update({ is_closed: nextClosed, updated_at: new Date().toISOString() })
    .eq('id', pollId);
  if (!isAdmin) {
    query = query.eq('user_id', userId);
  }
  const { error } = await query;

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const all = readLocalJson<PollRecord[]>(LOCAL_POLLS_KEY, []);
      writeLocalJson(
        LOCAL_POLLS_KEY,
        all.map((p) =>
          p.id === pollId && (isAdmin || p.user_id === userId) ? { ...p, is_closed: nextClosed } : p,
        ),
      );
      return;
    }
    throw new Error(error.message || 'Failed to update poll status.');
  }
}

export async function deletePoll(
  pollId: string,
  userId: string,
  isAdmin = false,
): Promise<void> {
  let query = supabase.from('polls').delete().eq('id', pollId);
  if (!isAdmin) {
    query = query.eq('user_id', userId);
  }
  const { error } = await query;

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const all = readLocalJson<PollRecord[]>(LOCAL_POLLS_KEY, []);
      writeLocalJson(
        LOCAL_POLLS_KEY,
        all.filter((p) => (isAdmin ? p.id !== pollId : !(p.id === pollId && p.user_id === userId))),
      );
      const votes = readLocalJson<PollVoteRecord[]>(LOCAL_POLL_VOTES_KEY, []);
      writeLocalJson(
        LOCAL_POLL_VOTES_KEY,
        votes.filter((v) => v.poll_id !== pollId),
      );
      return;
    }
    throw new Error(error.message || 'Failed to delete poll.');
  }
}

export function subscribeToPolls(onChange: () => void): () => void {
  const channel = supabase
    .channel(`onewall-polls-${Date.now()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'polls' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'poll_votes' }, onChange)
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

// ==========================================
// 3. SAVED POSTS & PRIVATE COLLECTIONS API
// ==========================================

function normalizeFolderColor(raw: unknown): SavedFolderColor {
  if (typeof raw === 'string' && SAVED_FOLDER_COLORS.some((c) => c.id === raw)) {
    return raw as SavedFolderColor;
  }
  return 'maroon';
}

function normalizeCollectionRow(raw: Record<string, unknown>): SavedCollectionRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    name: String(raw.name ?? 'Untitled Collection'),
    description: String(raw.description ?? ''),
    color: normalizeFolderColor(raw.color),
    is_private: raw.is_private !== false,
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? raw.created_at ?? ''),
  };
}

function normalizeSavedItemRow(raw: Record<string, unknown>): SavedItemRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    collection_id: typeof raw.collection_id === 'string' && raw.collection_id ? raw.collection_id : null,
    item_type: (String(raw.item_type ?? 'feed') as SavedItemType) || 'feed',
    source_id: String(raw.source_id ?? ''),
    title: String(raw.title ?? ''),
    excerpt: String(raw.excerpt ?? ''),
    author_label: String(raw.author_label ?? ''),
    thumbnail_url: String(raw.thumbnail_url ?? ''),
    source_url: String(raw.source_url ?? ''),
    created_at: String(raw.created_at ?? ''),
  };
}

export async function fetchSavedState(userId: string): Promise<{
  collections: SavedCollectionRecord[];
  items: SavedItemRecord[];
  cloudReady: boolean;
}> {
  const [colsRes, itemsRes] = await Promise.all([
    supabase
      .from('saved_collections')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
    supabase
      .from('saved_items')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (colsRes.error || itemsRes.error) {
    const err = colsRes.error || itemsRes.error;
    if (isMissingOrDeniedTableError(err)) {
      return {
        collections: readLocalJson<SavedCollectionRecord[]>(
          `${LOCAL_SAVED_COLLECTIONS_PREFIX}${userId}`,
          [],
        ),
        items: readLocalJson<SavedItemRecord[]>(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, []),
        cloudReady: false,
      };
    }
    throw new Error(err?.message || 'Failed to load saved posts.');
  }

  return {
    collections: ((colsRes.data ?? []) as Record<string, unknown>[]).map(normalizeCollectionRow),
    items: ((itemsRes.data ?? []) as Record<string, unknown>[]).map(normalizeSavedItemRow),
    cloudReady: true,
  };
}

export async function createSavedCollection(input: {
  userId: string;
  name: string;
  description?: string;
  color?: SavedFolderColor;
}): Promise<SavedCollectionRecord> {
  const cleanName = input.name.trim().slice(0, COLLECTION_NAME_MAX);
  if (!cleanName) throw new Error('Enter a folder or collection name.');
  const cleanDesc = (input.description ?? '').trim().slice(0, COLLECTION_DESC_MAX);
  const color = normalizeFolderColor(input.color);

  const { data, error } = await supabase
    .from('saved_collections')
    .insert({
      user_id: input.userId,
      name: cleanName,
      description: cleanDesc,
      color,
      is_private: true,
    })
    .select()
    .single();

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const now = new Date().toISOString();
      const created: SavedCollectionRecord = {
        id: makeLocalId(),
        user_id: input.userId,
        name: cleanName,
        description: cleanDesc,
        color,
        is_private: true,
        created_at: now,
        updated_at: now,
      };
      const existing = readLocalJson<SavedCollectionRecord[]>(
        `${LOCAL_SAVED_COLLECTIONS_PREFIX}${input.userId}`,
        [],
      );
      writeLocalJson(`${LOCAL_SAVED_COLLECTIONS_PREFIX}${input.userId}`, [...existing, created]);
      return created;
    }
    throw new Error(error.message || 'Failed to create collection.');
  }

  return normalizeCollectionRow(data as Record<string, unknown>);
}

export async function renameSavedCollection(
  collectionId: string,
  userId: string,
  nextName: string,
): Promise<void> {
  const cleanName = nextName.trim().slice(0, COLLECTION_NAME_MAX);
  if (!cleanName) throw new Error('Collection name cannot be empty.');

  const { error } = await supabase
    .from('saved_collections')
    .update({ name: cleanName, updated_at: new Date().toISOString() })
    .eq('id', collectionId)
    .eq('user_id', userId);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const cols = readLocalJson<SavedCollectionRecord[]>(
        `${LOCAL_SAVED_COLLECTIONS_PREFIX}${userId}`,
        [],
      );
      writeLocalJson(
        `${LOCAL_SAVED_COLLECTIONS_PREFIX}${userId}`,
        cols.map((c) => (c.id === collectionId ? { ...c, name: cleanName } : c)),
      );
      return;
    }
    throw new Error(error.message || 'Failed to rename collection.');
  }
}

export async function deleteSavedCollection(collectionId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('saved_collections')
    .delete()
    .eq('id', collectionId)
    .eq('user_id', userId);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const cols = readLocalJson<SavedCollectionRecord[]>(
        `${LOCAL_SAVED_COLLECTIONS_PREFIX}${userId}`,
        [],
      );
      writeLocalJson(
        `${LOCAL_SAVED_COLLECTIONS_PREFIX}${userId}`,
        cols.filter((c) => c.id !== collectionId),
      );
      const items = readLocalJson<SavedItemRecord[]>(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, []);
      writeLocalJson(
        `${LOCAL_SAVED_ITEMS_PREFIX}${userId}`,
        items.map((item) =>
          item.collection_id === collectionId ? { ...item, collection_id: null } : item,
        ),
      );
      return;
    }
    throw new Error(error.message || 'Failed to delete collection.');
  }
}

export async function saveItem(
  userId: string,
  input: SaveItemInput,
): Promise<SavedItemRecord> {
  const payload = {
    user_id: userId,
    collection_id: input.collection_id ?? null,
    item_type: input.item_type,
    source_id: input.source_id,
    title: input.title.trim().slice(0, 180) || 'Saved Item',
    excerpt: input.excerpt.trim().slice(0, 500),
    author_label: input.author_label.trim().slice(0, 100),
    thumbnail_url: input.thumbnail_url ?? '',
    source_url: input.source_url ?? '',
  };

  const { data, error } = await supabase
    .from('saved_items')
    .upsert(payload, { onConflict: 'user_id,item_type,source_id' })
    .select()
    .single();

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<SavedItemRecord[]>(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, []);
      const existing = current.find(
        (i) => i.item_type === payload.item_type && i.source_id === payload.source_id,
      );
      const record: SavedItemRecord = existing
        ? { ...existing, ...payload }
        : {
            id: makeLocalId(),
            ...payload,
            created_at: new Date().toISOString(),
          };
      const filtered = current.filter(
        (i) => !(i.item_type === payload.item_type && i.source_id === payload.source_id),
      );
      writeLocalJson(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, [record, ...filtered]);
      return record;
    }
    throw new Error(error.message || 'Failed to save item.');
  }

  return normalizeSavedItemRow(data as Record<string, unknown>);
}

export async function moveSavedItemToCollection(
  savedItemId: string,
  userId: string,
  collectionId: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('saved_items')
    .update({ collection_id: collectionId })
    .eq('id', savedItemId)
    .eq('user_id', userId);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<SavedItemRecord[]>(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, []);
      writeLocalJson(
        `${LOCAL_SAVED_ITEMS_PREFIX}${userId}`,
        current.map((item) =>
          item.id === savedItemId ? { ...item, collection_id: collectionId } : item,
        ),
      );
      return;
    }
    throw new Error(error.message || 'Failed to move item to folder.');
  }
}

export async function unsaveItemById(savedItemId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('saved_items')
    .delete()
    .eq('id', savedItemId)
    .eq('user_id', userId);

  if (error) {
    if (isMissingOrDeniedTableError(error)) {
      const current = readLocalJson<SavedItemRecord[]>(`${LOCAL_SAVED_ITEMS_PREFIX}${userId}`, []);
      writeLocalJson(
        `${LOCAL_SAVED_ITEMS_PREFIX}${userId}`,
        current.filter((item) => item.id !== savedItemId),
      );
      return;
    }
    throw new Error(error.message || 'Failed to remove saved item.');
  }
}

export function subscribeToSavedState(userId: string, onChange: () => void): () => void {
  const channel = supabase
    .channel(`onewall-saved-${userId}-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'saved_collections', filter: `user_id=eq.${userId}` },
      onChange,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'saved_items', filter: `user_id=eq.${userId}` },
      onChange,
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
