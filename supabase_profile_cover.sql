-- ONEWALL Profile Photo & Cover Photo Setup SQL (Supabase PostgreSQL + Storage)
-- Run once in Supabase -> SQL Editor

-- 1. Ensure user_profiles table & media columns exist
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
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles add column if not exists avatar_url text not null default '';
alter table public.user_profiles add column if not exists cover_url text not null default '';
alter table public.user_profiles add column if not exists banner_tone text not null default 'maroon';
alter table public.user_profiles add column if not exists name_changed_at timestamptz null;
alter table public.user_profiles add column if not exists updated_at timestamptz not null default now();

grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.user_profiles to authenticated;

alter table public.user_profiles enable row level security;

drop policy if exists "Authenticated users view profiles" on public.user_profiles;
create policy "Authenticated users view profiles"
  on public.user_profiles for select to authenticated
  using (true);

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

-- 2. Storage bucket & RLS policies for profile photos, cover photos, and animated GIFs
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

-- 3. Enable Realtime sync on profile photo & cover photo updates across devices
do $$ begin
  alter publication supabase_realtime add table public.user_profiles;
exception when duplicate_object then null;
end $$;
