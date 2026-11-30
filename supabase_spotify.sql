-- ONEWALL Spotify Listening Activity Setup SQL (Supabase PostgreSQL)
-- Run once in Supabase -> SQL Editor

create table if not exists public.spotify_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  spotify_user_id text not null default '',
  spotify_display_name text not null default '',
  encrypted_access_token text not null default '',
  encrypted_refresh_token text not null default '',
  token_expires_at timestamptz null,
  connection_status text not null default 'disconnected'
    check (connection_status in ('connected', 'disconnected', 'revoked', 'expired', 'error')),
  show_listening_activity boolean not null default true,
  display_on_profile boolean not null default true,
  display_in_online_list boolean not null default true,
  display_in_messenger boolean not null default true,
  current_track_id text not null default '',
  current_track_name text not null default '',
  current_artist_name text not null default '',
  current_album_name text not null default '',
  current_artwork_url text not null default '',
  current_track_url text not null default '',
  current_duration_ms integer not null default 0,
  current_progress_ms integer not null default 0,
  current_is_playing boolean not null default false,
  current_item_type text not null default 'track'
    check (current_item_type in ('track', 'episode')),
  activity_updated_at timestamptz null,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists spotify_connections_active_idx
  on public.spotify_connections (connection_status, show_listening_activity, current_is_playing)
  where connection_status = 'connected' and show_listening_activity = true;

-- Auto-update updated_at timestamp
create or replace function public.set_spotify_connections_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_spotify_connections_updated_at on public.spotify_connections;
create trigger trg_spotify_connections_updated_at
  before update on public.spotify_connections
  for each row
  execute function public.set_spotify_connections_updated_at();

-- Strict backend-only token access:
-- Encrypted access & refresh tokens are NEVER selectable by anon or authenticated clients.
revoke all on table public.spotify_connections from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant all on table public.spotify_connections to service_role;

grant select (
  user_id,
  spotify_user_id,
  spotify_display_name,
  connection_status,
  show_listening_activity,
  display_on_profile,
  display_in_online_list,
  display_in_messenger,
  current_track_id,
  current_track_name,
  current_artist_name,
  current_album_name,
  current_artwork_url,
  current_track_url,
  current_duration_ms,
  current_progress_ms,
  current_is_playing,
  current_item_type,
  activity_updated_at,
  updated_at
) on table public.spotify_connections to authenticated;

alter table public.spotify_connections enable row level security;

drop policy if exists "Users read own spotify metadata" on public.spotify_connections;
create policy "Users read own spotify metadata"
  on public.spotify_connections
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Members read shared active spotify listening" on public.spotify_connections;
create policy "Members read shared active spotify listening"
  on public.spotify_connections
  for select
  to authenticated
  using (
    connection_status = 'connected'
    and show_listening_activity = true
    and current_is_playing = true
  );

do $$ begin
  alter publication supabase_realtime add table public.spotify_connections;
exception when duplicate_object then null;
end $$;
