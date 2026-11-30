import type { User } from '@supabase/supabase-js';
import {
  DEVELOPER_EMAIL,
  FACEBOOK_PAGE_URL,
  isDeveloperEmail,
  isOwnerEmail,
} from '../lib/identity';
import { supabase } from '../supabaseClient';

export interface UserVerificationStatus {
  user_id: string;
  is_verified: boolean;
  is_owner: boolean;
  is_developer: boolean;
  verified_at?: string;
}

export type VerificationMap = Record<string, UserVerificationStatus>;

export const VERIFICATION_SETUP_SQL = `create table if not exists public.user_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_verified boolean not null default false,
  is_owner boolean not null default false,
  is_developer boolean not null default false,
  fb_page_url text not null default '',
  fb_name text not null default '',
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_verifications add column if not exists is_developer boolean not null default false;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.user_verifications to authenticated;

alter table public.user_verifications enable row level security;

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

do $$
declare
  dev_uid uuid;
begin
  select id into dev_uid
  from auth.users
  where lower(email) = '${DEVELOPER_EMAIL}'
  limit 1;

  if dev_uid is not null then
    insert into public.user_verifications (user_id, is_developer, updated_at)
    values (dev_uid, true, now())
    on conflict (user_id) do update
    set is_developer = true,
        updated_at = now();
  end if;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_verifications;
exception when duplicate_object then null; end $$;`;

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('user_verifications') ||
    msg.includes('could not find the table')
  );
}

function isMissingDeveloperColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('is_developer');
}

export async function fetchVerificationMap(): Promise<VerificationMap> {
  let { data, error } = await supabase
    .from('user_verifications')
    .select('user_id, is_verified, is_owner, is_developer, verified_at');

  if (error && isMissingDeveloperColumnError(error)) {
    const fallback = await supabase
      .from('user_verifications')
      .select('user_id, is_verified, is_owner, verified_at');
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) {
    if (isMissingTableError(error)) {
      return {};
    }
    return {};
  }

  const map: VerificationMap = {};
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const uid = String(row.user_id ?? '');
    if (!uid) continue;
    map[uid] = {
      user_id: uid,
      is_verified: Boolean(row.is_verified),
      is_owner: Boolean(row.is_owner),
      is_developer: Boolean(row.is_developer),
      verified_at: typeof row.verified_at === 'string' ? row.verified_at : undefined,
    };
  }
  return map;
}

export function subscribeToVerifications(
  onUpdate: (map: VerificationMap) => void,
): () => void {
  let active = true;

  const load = async () => {
    const map = await fetchVerificationMap();
    if (active) onUpdate(map);
  };

  void load();

  const channel = supabase
    .channel('onewall-user-verifications')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_verifications' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function syncCurrentUserOwnerRow(user: User): Promise<void> {
  const isOwner = isOwnerEmail(user.email);
  const isDevEmail = isDeveloperEmail(user.email);
  const metaVerified = Boolean((user.user_metadata as Record<string, unknown> | undefined)?.is_verified);
  if (!isOwner && !isDevEmail && !metaVerified) return;

  try {
    const payload: Record<string, unknown> = {
      user_id: user.id,
      is_verified: metaVerified,
      is_owner: isOwner,
      fb_page_url: metaVerified ? FACEBOOK_PAGE_URL : '',
      updated_at: new Date().toISOString(),
    };
    if (isDevEmail) {
      payload.is_developer = true;
    }

    const { error } = await supabase
      .from('user_verifications')
      .upsert(payload, { onConflict: 'user_id' });

    if (error && isMissingDeveloperColumnError(error)) {
      delete payload.is_developer;
      await supabase.from('user_verifications').upsert(payload, { onConflict: 'user_id' });
    }
  } catch {
    // Graceful no-op if user_verifications table is not created yet
  }
}

export async function claimFacebookVerification(
  user: User,
  fbName?: string,
): Promise<void> {
  const now = new Date().toISOString();
  const cleanFbName = (fbName ?? '').trim().slice(0, 100);
  const isOwner = isOwnerEmail(user.email);
  const isDevEmail = isDeveloperEmail(user.email);

  const { error: authErr } = await supabase.auth.updateUser({
    data: {
      is_verified: true,
      verified_via: 'facebook_page',
      verified_page: FACEBOOK_PAGE_URL,
      verified_at: now,
      verified_fb_name: cleanFbName,
    },
  });

  if (authErr) {
    throw new Error(authErr.message || 'Could not update your verified status.');
  }

  try {
    const payload: Record<string, unknown> = {
      user_id: user.id,
      is_verified: true,
      is_owner: isOwner,
      fb_page_url: FACEBOOK_PAGE_URL,
      fb_name: cleanFbName,
      verified_at: now,
      updated_at: now,
    };
    if (isDevEmail) {
      payload.is_developer = true;
    }

    const { error } = await supabase
      .from('user_verifications')
      .upsert(payload, { onConflict: 'user_id' });

    if (error && isMissingDeveloperColumnError(error)) {
      delete payload.is_developer;
      await supabase.from('user_verifications').upsert(payload, { onConflict: 'user_id' });
    }
  } catch {
    // Graceful no-op if user_verifications table has not been created yet
  }
}

export async function adminSetUserVerification(
  adminEmail: string | undefined,
  targetUserId: string,
  nextVerified: boolean,
  isTargetOwner = false,
): Promise<void> {
  if (!isOwnerEmail(adminEmail)) {
    throw new Error('Only the administrator (xandercamarin@gmail.com) can manage verification.');
  }
  const now = new Date().toISOString();
  const { error } = await supabase.from('user_verifications').upsert(
    {
      user_id: targetUserId,
      is_verified: nextVerified,
      is_owner: isTargetOwner,
      fb_page_url: nextVerified ? FACEBOOK_PAGE_URL : '',
      fb_name: nextVerified ? 'Admin Verified' : '',
      verified_at: now,
      updated_at: now,
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    throw new Error(
      error.message ||
        'Could not update verification. Run the Admin SQL once in Supabase SQL Editor.',
    );
  }

  try {
    await supabase
      .from('user_profiles')
      .update({ is_verified: nextVerified, updated_at: now })
      .eq('user_id', targetUserId);
  } catch {
    // Non-blocking profile sync
  }
}

export async function adminSetUserDeveloper(
  adminEmail: string | undefined,
  targetUserId: string,
  nextDeveloper: boolean,
  isTargetOwner = false,
  isTargetVerified = false,
): Promise<{ persistedToDb: boolean }> {
  if (!isOwnerEmail(adminEmail)) {
    throw new Error('Only the administrator (xandercamarin@gmail.com) can manage developer badges.');
  }
  const now = new Date().toISOString();
  let persistedToDb = false;

  const { error } = await supabase.from('user_verifications').upsert(
    {
      user_id: targetUserId,
      is_developer: nextDeveloper,
      is_owner: isTargetOwner,
      is_verified: isTargetVerified,
      updated_at: now,
    },
    { onConflict: 'user_id' },
  );

  if (!error) {
    persistedToDb = true;
  } else if (!isMissingDeveloperColumnError(error) && !isMissingTableError(error)) {
    throw new Error(
      error.message ||
        'Could not update developer badge. Run the Admin SQL once in Supabase SQL Editor.',
    );
  }

  try {
    const { error: profErr } = await supabase
      .from('user_profiles')
      .update({ is_developer: nextDeveloper, updated_at: now })
      .eq('user_id', targetUserId);
    if (!profErr) persistedToDb = true;
  } catch {
    // Non-blocking profile sync
  }

  return { persistedToDb };
}
