import { supabase } from '../supabaseClient';
import type { FeedMediaItem } from '../types/feed';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_CONTACT_MAX,
  MARKETPLACE_LOCATION_MAX,
  MARKETPLACE_TITLE_MAX,
  type MarketplaceCategory,
  type MarketplaceCondition,
  type MarketplaceItemRecord,
  type MarketplaceStatus,
} from '../types/marketplace';
import { FEED_MEDIA_BUCKET } from './feedService';

export const MARKETPLACE_SETUP_SQL = `create table if not exists public.marketplace_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  seller_name text not null default '',
  seller_avatar text not null default '',
  seller_is_owner boolean not null default false,
  seller_is_verified boolean not null default false,
  title text not null default '',
  price numeric not null default 0,
  currency text not null default 'PHP',
  category text not null default 'Other',
  condition text not null default 'Good',
  description text not null default '',
  pickup_location text not null default '',
  contact_info text not null default '',
  status text not null default 'available',
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_verified boolean not null default false,
  is_owner boolean not null default false,
  fb_page_url text not null default '',
  fb_name text not null default '',
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.marketplace_items to authenticated;
grant select, insert, update on table public.user_verifications to authenticated;

alter table public.marketplace_items enable row level security;
alter table public.user_verifications enable row level security;

drop policy if exists "Authenticated users view marketplace" on public.marketplace_items;
create policy "Authenticated users view marketplace"
  on public.marketplace_items for select to authenticated using (true);

drop policy if exists "Users create own marketplace items" on public.marketplace_items;
create policy "Users create own marketplace items"
  on public.marketplace_items for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users update own marketplace items" on public.marketplace_items;
create policy "Users update own marketplace items"
  on public.marketplace_items for update to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users delete own marketplace items" on public.marketplace_items;
create policy "Users delete own marketplace items"
  on public.marketplace_items for delete to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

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
  alter publication supabase_realtime add table public.marketplace_items;
exception when duplicate_object then null; end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_verifications;
exception when duplicate_object then null; end $$;`;

export type MarketplaceSetupReason = 'missing_table' | 'permission_denied';

export class MarketplaceSetupError extends Error {
  public readonly reason: MarketplaceSetupReason;

  constructor(reason: MarketplaceSetupReason, message: string) {
    super(message);
    this.name = 'MarketplaceSetupError';
    this.reason = reason;
  }
}

function classifyMarketplaceError(
  error: { code?: string; message?: string } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';
  const lower = msg.toLowerCase();

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes("Could not find the table 'public.marketplace_items'")
  ) {
    return new MarketplaceSetupError(
      'missing_table',
      'The public.marketplace_items table has not been created in Supabase yet.',
    );
  }

  if (
    error.code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security')
  ) {
    return new MarketplaceSetupError(
      'permission_denied',
      'Permission denied for marketplace_items. Run the setup SQL in Supabase.',
    );
  }

  return new Error(msg || fallbackMessage);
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
      name: typeof obj.name === 'string' ? obj.name : 'photo',
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
      ext: typeof obj.ext === 'string' ? obj.ext : undefined,
      mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
    });
  }
  return items;
}

function normalizeCategory(raw: unknown): MarketplaceCategory {
  if (typeof raw === 'string' && (MARKETPLACE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as MarketplaceCategory;
  }
  return 'Other';
}

function normalizeCondition(raw: unknown): MarketplaceCondition {
  if (typeof raw === 'string' && (MARKETPLACE_CONDITIONS as readonly string[]).includes(raw)) {
    return raw as MarketplaceCondition;
  }
  return 'Good';
}

function normalizeStatus(raw: unknown): MarketplaceStatus {
  if (raw === 'sold' || raw === 'reserved') return raw;
  return 'available';
}

function normalizeMarketplaceItem(raw: Record<string, unknown>): MarketplaceItemRecord {
  const parsedPrice = Number(raw.price ?? 0);
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    seller_name: typeof raw.seller_name === 'string' ? raw.seller_name : '',
    seller_avatar: typeof raw.seller_avatar === 'string' ? raw.seller_avatar : '',
    seller_is_owner: Boolean(raw.seller_is_owner),
    seller_is_verified: Boolean(raw.seller_is_verified),
    title: typeof raw.title === 'string' ? raw.title : '',
    price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
    currency: raw.currency === 'USD' ? 'USD' : 'PHP',
    category: normalizeCategory(raw.category),
    condition: normalizeCondition(raw.condition),
    description: typeof raw.description === 'string' ? raw.description : '',
    pickup_location: typeof raw.pickup_location === 'string' ? raw.pickup_location : '',
    contact_info: typeof raw.contact_info === 'string' ? raw.contact_info : '',
    status: normalizeStatus(raw.status),
    media: normalizeMedia(raw.media),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export async function fetchMarketplaceItems(): Promise<MarketplaceItemRecord[]> {
  const { data, error } = await supabase
    .from('marketplace_items')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(120);

  if (error) {
    throw classifyMarketplaceError(error, 'Failed to load marketplace listings.');
  }

  return ((data ?? []) as Record<string, unknown>[]).map(normalizeMarketplaceItem);
}

export function subscribeToMarketplaceItems(
  onItems: (items: MarketplaceItemRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchMarketplaceItems();
      if (active) onItems(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void load();

  const channel = supabase
    .channel('onewall-marketplace')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'marketplace_items' },
      () => void load(),
    )
    .subscribe();

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function createMarketplaceItem(input: {
  userId: string;
  sellerName: string;
  sellerAvatar: string;
  sellerIsOwner: boolean;
  sellerIsVerified: boolean;
  title: string;
  price: number;
  currency: 'PHP' | 'USD';
  category: MarketplaceCategory;
  condition: MarketplaceCondition;
  description: string;
  pickupLocation: string;
  contactInfo: string;
  media: FeedMediaItem[];
}): Promise<MarketplaceItemRecord> {
  const cleanTitle = input.title.trim().slice(0, MARKETPLACE_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error('Please enter an item title.');
  }

  const cleanPrice = Number.isFinite(input.price) && input.price >= 0 ? input.price : 0;
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('marketplace_items')
    .insert({
      user_id: input.userId,
      seller_name: input.sellerName.trim().slice(0, 80),
      seller_avatar: input.sellerAvatar.slice(0, 2000),
      seller_is_owner: input.sellerIsOwner,
      seller_is_verified: input.sellerIsVerified,
      title: cleanTitle,
      price: cleanPrice,
      currency: input.currency,
      category: input.category,
      condition: input.condition,
      description: input.description.trim(),
      pickup_location: input.pickupLocation.trim().slice(0, MARKETPLACE_LOCATION_MAX),
      contact_info: input.contactInfo.trim().slice(0, MARKETPLACE_CONTACT_MAX),
      status: 'available',
      media: input.media,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) {
    throw classifyMarketplaceError(error, 'Failed to publish marketplace listing.');
  }

  return normalizeMarketplaceItem(data as Record<string, unknown>);
}

export async function updateMarketplaceStatus(
  itemId: string,
  status: MarketplaceStatus,
): Promise<void> {
  const { error } = await supabase
    .from('marketplace_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', itemId);

  if (error) {
    throw classifyMarketplaceError(error, 'Could not update listing status.');
  }
}

export async function deleteMarketplaceItem(item: MarketplaceItemRecord): Promise<void> {
  const { error } = await supabase.from('marketplace_items').delete().eq('id', item.id);
  if (error) {
    throw classifyMarketplaceError(error, 'Could not delete marketplace listing.');
  }

  const paths = item.media.map((m) => m.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}
