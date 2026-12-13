export const HOSTING_SETUP_SQL = `-- ONEWALL Website Hosting & Deployment Platform Schema (Supabase Storage Primary)
-- Run in Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

create or replace function public.onewall_is_hosting_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com';
$$;

create or replace function public.onewall_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. hosted_projects
create table if not exists public.hosted_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  owner_email text,
  owner_name text,
  name text not null,
  slug text not null unique,
  subdomain text not null unique,
  description text not null default '',
  framework text not null default 'static',
  build_command text not null default '',
  output_directory text not null default '.',
  status text not null default 'active'
    check (status in ('active', 'suspended', 'pending_review', 'archived')),
  is_published boolean not null default false,
  production_url text,
  preview_url text,
  active_deployment_id uuid,
  storage_bytes bigint not null default 0,
  env_vars_encrypted text,
  moderation_reason text,
  last_deployed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.hosted_projects
  add column if not exists is_published boolean not null default false;

create index if not exists idx_hosted_projects_user_id on public.hosted_projects (user_id);
create index if not exists idx_hosted_projects_slug on public.hosted_projects (slug);
create index if not exists idx_hosted_projects_subdomain on public.hosted_projects (subdomain);
create index if not exists idx_hosted_projects_status on public.hosted_projects (status);

drop trigger if exists trg_hosted_projects_updated_at on public.hosted_projects;
create trigger trg_hosted_projects_updated_at
before update on public.hosted_projects
for each row execute function public.onewall_set_updated_at();

alter table public.hosted_projects enable row level security;

drop policy if exists "hosted_projects_owner_select" on public.hosted_projects;
create policy "hosted_projects_owner_select"
on public.hosted_projects for select
using (auth.uid() = user_id or public.onewall_is_hosting_admin());

drop policy if exists "hosted_projects_owner_insert" on public.hosted_projects;
create policy "hosted_projects_owner_insert"
on public.hosted_projects for insert
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

drop policy if exists "hosted_projects_owner_update" on public.hosted_projects;
create policy "hosted_projects_owner_update"
on public.hosted_projects for update
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (
  public.onewall_is_hosting_admin()
  or (auth.uid() = user_id and status <> 'suspended')
);

drop policy if exists "hosted_projects_owner_delete" on public.hosted_projects;
create policy "hosted_projects_owner_delete"
on public.hosted_projects for delete
using (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 2. hosted_deployments
create table if not exists public.hosted_deployments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hosted_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null default 'production' check (environment in ('production', 'preview')),
  status text not null default 'queued'
    check (status in ('queued', 'validating', 'scanning', 'building', 'deploying', 'live', 'failed', 'rolled_back', 'deleted')),
  provider text not null default 'supabase-hosting',
  provider_deployment_id text,
  deployment_url text,
  preview_url text,
  framework text not null default 'static',
  build_command text not null default '',
  output_directory text not null default '.',
  file_count integer not null default 0,
  total_size_bytes bigint not null default 0,
  duration_ms integer,
  error_message text,
  is_rollback boolean not null default false,
  rollback_from_deployment_id uuid references public.hosted_deployments(id) on delete set null,
  deployed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.hosted_deployments
  alter column provider set default 'supabase-hosting';

create index if not exists idx_hosted_deployments_project_id on public.hosted_deployments (project_id, created_at desc);
create index if not exists idx_hosted_deployments_user_id on public.hosted_deployments (user_id, created_at desc);
create index if not exists idx_hosted_deployments_status on public.hosted_deployments (status);

drop trigger if exists trg_hosted_deployments_updated_at on public.hosted_deployments;
create trigger trg_hosted_deployments_updated_at
before update on public.hosted_deployments
for each row execute function public.onewall_set_updated_at();

alter table public.hosted_deployments enable row level security;

drop policy if exists "hosted_deployments_owner_all" on public.hosted_deployments;
create policy "hosted_deployments_owner_all"
on public.hosted_deployments for all
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 3. hosted_project_files
create table if not exists public.hosted_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hosted_projects(id) on delete cascade,
  deployment_id uuid references public.hosted_deployments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  file_path text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  sha256 text not null,
  is_output boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_hosted_project_files_project_id on public.hosted_project_files (project_id);
create index if not exists idx_hosted_project_files_deployment_id on public.hosted_project_files (deployment_id);

alter table public.hosted_project_files enable row level security;

drop policy if exists "hosted_project_files_owner_all" on public.hosted_project_files;
create policy "hosted_project_files_owner_all"
on public.hosted_project_files for all
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 4. hosted_domains
create table if not exists public.hosted_domains (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hosted_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  domain text not null unique,
  domain_type text not null default 'subdomain' check (domain_type in ('subdomain', 'custom')),
  verified boolean not null default false,
  verification_token text not null,
  dns_target text not null default '',
  ssl_status text not null default 'pending' check (ssl_status in ('pending', 'active', 'error')),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_hosted_domains_project_id on public.hosted_domains (project_id);
create index if not exists idx_hosted_domains_user_id on public.hosted_domains (user_id);

drop trigger if exists trg_hosted_domains_updated_at on public.hosted_domains;
create trigger trg_hosted_domains_updated_at
before update on public.hosted_domains
for each row execute function public.onewall_set_updated_at();

alter table public.hosted_domains enable row level security;

drop policy if exists "hosted_domains_owner_all" on public.hosted_domains;
create policy "hosted_domains_owner_all"
on public.hosted_domains for all
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 5. hosted_usage
create table if not exists public.hosted_usage (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.hosted_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_bytes bigint not null default 0,
  bandwidth_bytes bigint not null default 0,
  deployment_count integer not null default 0,
  daily_deployments integer not null default 0,
  last_deploy_date text,
  requests_count bigint not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_hosted_usage_user_id on public.hosted_usage (user_id);

drop trigger if exists trg_hosted_usage_updated_at on public.hosted_usage;
create trigger trg_hosted_usage_updated_at
before update on public.hosted_usage
for each row execute function public.onewall_set_updated_at();

alter table public.hosted_usage enable row level security;

drop policy if exists "hosted_usage_owner_all" on public.hosted_usage;
create policy "hosted_usage_owner_all"
on public.hosted_usage for all
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 6. hosted_deployment_logs
create table if not exists public.hosted_deployment_logs (
  id uuid primary key default gen_random_uuid(),
  deployment_id uuid not null references public.hosted_deployments(id) on delete cascade,
  project_id uuid not null references public.hosted_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  step_number integer not null default 1,
  step_name text not null,
  level text not null default 'info' check (level in ('info', 'warn', 'error', 'success')),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_hosted_deployment_logs_deployment_id on public.hosted_deployment_logs (deployment_id, step_number asc);
create index if not exists idx_hosted_deployment_logs_project_id on public.hosted_deployment_logs (project_id, created_at desc);

alter table public.hosted_deployment_logs enable row level security;

drop policy if exists "hosted_deployment_logs_owner_all" on public.hosted_deployment_logs;
create policy "hosted_deployment_logs_owner_all"
on public.hosted_deployment_logs for all
using (auth.uid() = user_id or public.onewall_is_hosting_admin())
with check (auth.uid() = user_id or public.onewall_is_hosting_admin());

-- 7. hosting_settings (STRICTLY ADMIN-ONLY: never exposed to non-admin clients)
create table if not exists public.hosting_settings (
  id text primary key default 'global',
  active_provider text not null default 'supabase-hosting',
  base_domain text not null default 'onewall.online',
  max_upload_size_mb integer not null default 35,
  default_storage_quota_mb integer not null default 250,
  max_projects_per_user integer not null default 10,
  max_deployments_per_day integer not null default 25,
  auto_approve_websites boolean not null default true,
  allow_custom_domains boolean not null default true,
  build_timeout_seconds integer not null default 90,
  provider_credentials_encrypted text,
  has_provider_credentials boolean not null default true,
  has_cloudflare_dns boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.hosting_settings
  alter column active_provider set default 'supabase-hosting',
  alter column has_provider_credentials set default true;

drop trigger if exists trg_hosting_settings_updated_at on public.hosting_settings;
create trigger trg_hosting_settings_updated_at
before update on public.hosting_settings
for each row execute function public.onewall_set_updated_at();

alter table public.hosting_settings enable row level security;

drop policy if exists "hosting_settings_admin_only" on public.hosting_settings;
create policy "hosting_settings_admin_only"
on public.hosting_settings for all
using (public.onewall_is_hosting_admin())
with check (public.onewall_is_hosting_admin());

insert into public.hosting_settings (id, active_provider, has_provider_credentials)
values ('global', 'supabase-hosting', true)
on conflict (id) do nothing;

-- Migrate unconfigured Cloudflare Pages default to zero-config Supabase Hosting
update public.hosting_settings
set active_provider = 'supabase-hosting',
    has_provider_credentials = true
where id = 'global'
  and active_provider = 'cloudflare-pages'
  and has_provider_credentials = false;

create or replace function public.onewall_public_hosting_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'active_provider', active_provider,
    'base_domain', base_domain,
    'max_upload_size_mb', max_upload_size_mb,
    'default_storage_quota_mb', default_storage_quota_mb,
    'max_projects_per_user', max_projects_per_user,
    'max_deployments_per_day', max_deployments_per_day,
    'auto_approve_websites', auto_approve_websites,
    'allow_custom_domains', allow_custom_domains,
    'build_timeout_seconds', build_timeout_seconds,
    'has_provider_credentials', case when active_provider = 'supabase-hosting' then true else has_provider_credentials end,
    'has_cloudflare_dns', has_cloudflare_dns
  )
  from public.hosting_settings
  where id = 'global';
$$;

grant usage on schema public to anon, authenticated;

revoke all on table
  public.hosted_projects,
  public.hosted_deployments,
  public.hosted_project_files,
  public.hosted_domains,
  public.hosted_usage,
  public.hosted_deployment_logs,
  public.hosting_settings
from anon;

grant select, insert, update, delete on table public.hosted_projects to authenticated;
grant select, insert, update, delete on table public.hosted_deployments to authenticated;
grant select, insert, update, delete on table public.hosted_project_files to authenticated;
grant select, insert, update, delete on table public.hosted_domains to authenticated;
grant select, insert, update, delete on table public.hosted_usage to authenticated;
grant select, insert, update, delete on table public.hosted_deployment_logs to authenticated;
grant select, insert, update on table public.hosting_settings to authenticated;

grant execute on function public.onewall_is_hosting_admin() to authenticated;
grant execute on function public.onewall_public_hosting_config() to authenticated;

create or replace function public.onewall_check_subdomain_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.hosted_projects
    where slug = lower(trim(p_slug))
  );
$$;

grant execute on function public.onewall_check_subdomain_available(text) to authenticated;

-- 8. Supabase Storage Bucket for Static Websites ("hosted-websites")
insert into storage.buckets (id, name, public, file_size_limit)
values ('hosted-websites', 'hosted-websites', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "Public read hosted websites" on storage.objects;
create policy "Public read hosted websites"
  on storage.objects for select
  to public
  using (bucket_id = 'hosted-websites');

drop policy if exists "Users upload own hosted website files" on storage.objects;
create policy "Users upload own hosted website files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'hosted-websites'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own hosted website files" on storage.objects;
create policy "Users update own hosted website files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'hosted-websites'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.onewall_is_hosting_admin()
    )
  )
  with check (
    bucket_id = 'hosted-websites'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.onewall_is_hosting_admin()
    )
  );

drop policy if exists "Users delete own hosted website files" on storage.objects;
create policy "Users delete own hosted website files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'hosted-websites'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.onewall_is_hosting_admin()
    )
  );
`;
