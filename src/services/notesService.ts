import { supabase } from '../supabaseClient';
import {
  AUTHOR_NAME_MAX_LENGTH,
  NOTE_CONTENT_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  type NoteRecord,
} from '../types/note';

export const NOTES_TABLE_SQL = `create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  content text not null default '',
  is_pinned boolean not null default false,
  is_public boolean not null default false,
  author_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notes add column if not exists is_public boolean not null default false;
alter table public.notes add column if not exists author_name text not null default '';

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;

alter table public.notes enable row level security;

drop policy if exists "Users can view their own notes" on public.notes;
drop policy if exists "Users can view own or public notes" on public.notes;
create policy "Users can view own or public notes"
  on public.notes for select
  to authenticated
  using (auth.uid() = user_id or is_public = true);

drop policy if exists "Users can create their own notes" on public.notes;
create policy "Users can create their own notes"
  on public.notes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own notes" on public.notes;
create policy "Users can update their own notes"
  on public.notes for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own notes" on public.notes;
create policy "Users can delete their own notes"
  on public.notes for delete
  to authenticated
  using (auth.uid() = user_id);`;

export const NOTES_UPGRADE_SQL = `alter table public.notes add column if not exists is_public boolean not null default false;
alter table public.notes add column if not exists author_name text not null default '';

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;

alter table public.notes enable row level security;

drop policy if exists "Users can view their own notes" on public.notes;
drop policy if exists "Users can view own or public notes" on public.notes;
create policy "Users can view own or public notes"
  on public.notes for select
  to authenticated
  using (auth.uid() = user_id or is_public = true);

drop policy if exists "Users can create their own notes" on public.notes;
create policy "Users can create their own notes"
  on public.notes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own notes" on public.notes;
create policy "Users can update their own notes"
  on public.notes for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own notes" on public.notes;
create policy "Users can delete their own notes"
  on public.notes for delete
  to authenticated
  using (auth.uid() = user_id);`;

export type NotesSetupReason = 'missing_table' | 'permission_denied' | 'upgrade_schema';

export class NotesSetupError extends Error {
  public readonly reason: NotesSetupReason;

  constructor(reason: NotesSetupReason, message: string) {
    super(message);
    this.name = 'NotesSetupError';
    this.reason = reason;
  }
}

function classifySupabaseError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes("Could not find the table 'public.notes'")
  ) {
    return new NotesSetupError(
      'missing_table',
      'The public.notes table has not been created in Supabase yet.',
    );
  }

  if (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('is_public') ||
    msg.includes('author_name')
  ) {
    return new NotesSetupError(
      'upgrade_schema',
      'Your notes table needs the is_public and author_name columns for online sharing.',
    );
  }

  if (error.code === '42501' || msg.toLowerCase().includes('permission denied')) {
    return new NotesSetupError(
      'permission_denied',
      'Permission denied for table notes. Grant table privileges and RLS policies for authenticated users.',
    );
  }

  return new Error(msg || fallbackMessage);
}

function sanitizeTitle(title: string): string {
  return title.slice(0, NOTE_TITLE_MAX_LENGTH);
}

function sanitizeContent(content: string): string {
  return content.slice(0, NOTE_CONTENT_MAX_LENGTH);
}

function sanitizeAuthorName(name: string): string {
  return name.trim().slice(0, AUTHOR_NAME_MAX_LENGTH);
}

function normalizeNote(raw: Record<string, unknown>): NoteRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    title: typeof raw.title === 'string' ? raw.title : '',
    content: typeof raw.content === 'string' ? raw.content : '',
    is_pinned: Boolean(raw.is_pinned),
    is_public: Boolean(raw.is_public),
    author_name: typeof raw.author_name === 'string' ? raw.author_name : '',
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

function sortPersonalNotes(items: NoteRecord[]): NoteRecord[] {
  return [...items].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) {
      return a.is_pinned ? -1 : 1;
    }
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

function sortPublicNotes(items: NoteRecord[]): NoteRecord[] {
  return [...items].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );
}

export async function fetchUserNotes(userId: string): Promise<NoteRecord[]> {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('user_id', userId)
    .order('is_pinned', { ascending: false })
    .order('updated_at', { ascending: false });

  if (error) {
    throw classifySupabaseError(error, 'Failed to load notes from Supabase.');
  }

  return sortPersonalNotes(((data ?? []) as Record<string, unknown>[]).map(normalizeNote));
}

export async function fetchPublicNotes(): Promise<NoteRecord[]> {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('is_public', true)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) {
    throw classifySupabaseError(error, 'Failed to load online notes from Supabase.');
  }

  return sortPublicNotes(((data ?? []) as Record<string, unknown>[]).map(normalizeNote));
}

export function subscribeToUserNotes(
  userId: string,
  onNotes: (notes: NoteRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchUserNotes(userId);
      if (active) {
        onNotes(items);
      }
    } catch (err) {
      if (active) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  void load();

  const channel = supabase
    .channel(`notes-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        void load();
      },
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export function subscribeToPublicNotes(
  onNotes: (notes: NoteRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchPublicNotes();
      if (active) {
        onNotes(items);
      }
    } catch (err) {
      if (active) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  void load();

  const channel = supabase
    .channel('public-notes-feed')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
      },
      () => {
        void load();
      },
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function createNote(
  userId: string,
  initial?: {
    title?: string;
    content?: string;
    is_pinned?: boolean;
    is_public?: boolean;
    author_name?: string;
  },
): Promise<NoteRecord> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('notes')
    .insert({
      user_id: userId,
      title: sanitizeTitle(initial?.title ?? ''),
      content: sanitizeContent(initial?.content ?? ''),
      is_pinned: Boolean(initial?.is_pinned ?? false),
      is_public: Boolean(initial?.is_public ?? false),
      author_name: sanitizeAuthorName(initial?.author_name ?? ''),
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) {
    throw classifySupabaseError(error, 'Failed to create note.');
  }

  return normalizeNote(data as Record<string, unknown>);
}

export async function updateNoteContent(
  noteId: string,
  title: string,
  content: string,
  authorName?: string,
): Promise<void> {
  const payload: Record<string, unknown> = {
    title: sanitizeTitle(title),
    content: sanitizeContent(content),
    updated_at: new Date().toISOString(),
  };
  if (typeof authorName === 'string') {
    payload.author_name = sanitizeAuthorName(authorName);
  }

  const { error } = await supabase.from('notes').update(payload).eq('id', noteId);

  if (error) {
    throw classifySupabaseError(error, 'Failed to save note.');
  }
}

export async function toggleNotePin(noteId: string, isPinned: boolean): Promise<void> {
  const { error } = await supabase
    .from('notes')
    .update({
      is_pinned: isPinned,
      updated_at: new Date().toISOString(),
    })
    .eq('id', noteId);

  if (error) {
    throw classifySupabaseError(error, 'Failed to update pin state.');
  }
}

export async function toggleNotePublic(
  noteId: string,
  isPublic: boolean,
  authorName: string,
): Promise<void> {
  const { error } = await supabase
    .from('notes')
    .update({
      is_public: isPublic,
      author_name: sanitizeAuthorName(authorName),
      updated_at: new Date().toISOString(),
    })
    .eq('id', noteId);

  if (error) {
    throw classifySupabaseError(error, 'Failed to update sharing status.');
  }
}

export async function deleteNote(noteId: string): Promise<void> {
  const { error } = await supabase.from('notes').delete().eq('id', noteId);

  if (error) {
    throw classifySupabaseError(error, 'Failed to delete note.');
  }
}
