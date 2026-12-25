import {
  generateThumbnailFile,
  optimizeFeedImageForUpload,
  validatePhotoUploadFile,
} from '../lib/imageProcessing';
import { sanitizeWebsiteAvatarUrl, sanitizeWebsiteCoverUrl } from '../lib/identity';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';
import {
  ALBUM_DESC_MAX,
  ALBUM_NAME_MAX,
  PHOTO_CAPTION_MAX,
  type PhotoAlbumRecord,
  type PhotoCommentRecord,
  type PhotoPrivacy,
  type PhotoReactionRecord,
  type PhotoSourceKind,
  type ProfileMediaRecord,
  type UserPhotoRecord,
} from '../types/photos';
import type { FeedReactionType } from '../types/social';
import { FEED_MEDIA_BUCKET } from './feedService';

export const USER_PHOTOS_BUCKET = 'user-photos';

const PHOTOS_FALLBACK_KEY = 'onewall_user_photos_fallback_v1';
const ALBUMS_FALLBACK_KEY = 'onewall_photo_albums_fallback_v1';
const PROFILE_MEDIA_TABLE_FALLBACK_KEY = 'onewall_profile_media_records_v1';
const PHOTO_REACTIONS_FALLBACK_KEY = 'onewall_photo_reactions_fallback_v1';
const PHOTO_COMMENTS_FALLBACK_KEY = 'onewall_photo_comments_fallback_v1';

export const PHOTOS_ALBUMS_SETUP_SQL = `-- ONEWALL Photos, Albums, Cover Positioning & Privacy Setup SQL
create or replace function public.are_mutual_friends(uid_a uuid, uid_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid_a = uid_b
    or exists (
      select 1
      from public.user_follows f1
      join public.user_follows f2
        on f1.follower_id = f2.following_id
       and f1.following_id = f2.follower_id
      where f1.follower_id = uid_a
        and f1.following_id = uid_b
    );
$$;

create table if not exists public.photo_albums (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  cover_photo_id uuid null,
  privacy text not null default 'public' check (privacy in ('public', 'friends', 'only_me')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists photo_albums_user_idx
  on public.photo_albums (user_id, created_at desc);

create table if not exists public.user_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_url text not null,
  thumbnail_url text not null default '',
  storage_path text not null default '',
  thumbnail_path text not null default '',
  caption text not null default '',
  album_id uuid null references public.photo_albums(id) on delete set null,
  privacy text not null default 'public' check (privacy in ('public', 'friends', 'only_me')),
  source text not null default 'gallery',
  feed_post_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_photos_user_created_idx
  on public.user_photos (user_id, created_at desc);

create index if not exists user_photos_album_idx
  on public.user_photos (album_id, created_at desc);

do $$ begin
  alter table public.photo_albums
    add constraint photo_albums_cover_photo_fk
    foreign key (cover_photo_id) references public.user_photos(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.profile_media (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile_picture_url text not null default '',
  cover_photo_url text not null default '',
  cover_position text not null default '50% 50%',
  updated_at timestamptz not null default now()
);

create table if not exists public.photo_reactions (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.user_photos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_name text not null default '',
  user_avatar text not null default '',
  reaction text not null default 'love',
  created_at timestamptz not null default now(),
  unique (photo_id, user_id)
);

create index if not exists photo_reactions_photo_idx on public.photo_reactions (photo_id);

create table if not exists public.photo_comments (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.user_photos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  author_is_owner boolean not null default false,
  author_is_verified boolean not null default false,
  body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists photo_comments_photo_idx on public.photo_comments (photo_id, created_at asc);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.photo_albums to authenticated;
grant select, insert, update, delete on table public.user_photos to authenticated;
grant select, insert, update on table public.profile_media to authenticated;
grant select, insert, update, delete on table public.photo_reactions to authenticated;
grant select, insert, delete on table public.photo_comments to authenticated;

alter table public.photo_albums enable row level security;
alter table public.user_photos enable row level security;
alter table public.profile_media enable row level security;
alter table public.photo_reactions enable row level security;
alter table public.photo_comments enable row level security;

drop policy if exists "View allowed albums" on public.photo_albums;
create policy "View allowed albums"
  on public.photo_albums for select to authenticated
  using (
    auth.uid() = user_id
    or privacy = 'public'
    or (privacy = 'friends' and public.are_mutual_friends(auth.uid(), user_id))
  );

drop policy if exists "Manage own albums" on public.photo_albums;
create policy "Manage own albums"
  on public.photo_albums for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "View allowed photos" on public.user_photos;
create policy "View allowed photos"
  on public.user_photos for select to authenticated
  using (
    auth.uid() = user_id
    or privacy = 'public'
    or (privacy = 'friends' and public.are_mutual_friends(auth.uid(), user_id))
  );

drop policy if exists "Manage own photos" on public.user_photos;
create policy "Manage own photos"
  on public.user_photos for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "View profile media" on public.profile_media;
create policy "View profile media"
  on public.profile_media for select to authenticated using (true);

drop policy if exists "Manage own profile media" on public.profile_media;
create policy "Manage own profile media"
  on public.profile_media for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "View photo reactions" on public.photo_reactions;
create policy "View photo reactions"
  on public.photo_reactions for select to authenticated
  using (
    exists (
      select 1 from public.user_photos p
      where p.id = photo_id
        and (
          p.user_id = auth.uid()
          or p.privacy = 'public'
          or (p.privacy = 'friends' and public.are_mutual_friends(auth.uid(), p.user_id))
        )
    )
  );

drop policy if exists "Manage own photo reactions" on public.photo_reactions;
create policy "Manage own photo reactions"
  on public.photo_reactions for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "View photo comments" on public.photo_comments;
create policy "View photo comments"
  on public.photo_comments for select to authenticated
  using (
    exists (
      select 1 from public.user_photos p
      where p.id = photo_id
        and (
          p.user_id = auth.uid()
          or p.privacy = 'public'
          or (p.privacy = 'friends' and public.are_mutual_friends(auth.uid(), p.user_id))
        )
    )
  );

drop policy if exists "Insert own photo comments" on public.photo_comments;
create policy "Insert own photo comments"
  on public.photo_comments for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Delete own photo comments" on public.photo_comments;
create policy "Delete own photo comments"
  on public.photo_comments for delete to authenticated
  using (auth.uid() = user_id);

-- Private user-photos storage bucket (20 MB limit per photo)
insert into storage.buckets (id, name, public, file_size_limit)
values ('user-photos', 'user-photos', false, 20971520)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520;

drop policy if exists "Read authorized user photos storage" on storage.objects;
create policy "Read authorized user photos storage"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'user-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.user_photos p
        where (p.storage_path = name or p.thumbnail_path = name)
          and (
            p.privacy = 'public'
            or (p.privacy = 'friends' and public.are_mutual_friends(auth.uid(), p.user_id))
          )
      )
    )
  );

drop policy if exists "Upload own user photos storage" on storage.objects;
create policy "Upload own user photos storage"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'user-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Update own user photos storage" on storage.objects;
create policy "Update own user photos storage"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'user-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Delete own user photos storage" on storage.objects;
create policy "Delete own user photos storage"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'user-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

do $$ begin alter publication supabase_realtime add table public.photo_albums; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.user_photos; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.profile_media; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.photo_reactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.photo_comments; exception when duplicate_object then null; end $$;`;

function normalizePrivacy(raw: unknown): PhotoPrivacy {
  if (raw === 'friends' || raw === 'only_me') return raw;
  return 'public';
}

function normalizeSource(raw: unknown): PhotoSourceKind {
  if (raw === 'avatar' || raw === 'cover' || raw === 'feed') return raw;
  return 'gallery';
}

function normalizeReaction(raw: unknown): FeedReactionType {
  if (
    raw === 'like' ||
    raw === 'love' ||
    raw === 'haha' ||
    raw === 'wow' ||
    raw === 'fire' ||
    raw === 'sad'
  ) {
    return raw;
  }
  return 'love';
}

export function normalizeUserPhoto(raw: Record<string, unknown>): UserPhotoRecord {
  const imageUrl = typeof raw.image_url === 'string' ? raw.image_url : '';
  const thumbUrl = typeof raw.thumbnail_url === 'string' && raw.thumbnail_url ? raw.thumbnail_url : imageUrl;
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    image_url: imageUrl,
    thumbnail_url: thumbUrl,
    storage_path: typeof raw.storage_path === 'string' ? raw.storage_path : '',
    thumbnail_path: typeof raw.thumbnail_path === 'string' ? raw.thumbnail_path : '',
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    album_id: typeof raw.album_id === 'string' && raw.album_id ? raw.album_id : null,
    privacy: normalizePrivacy(raw.privacy),
    source: normalizeSource(raw.source),
    feed_post_id: typeof raw.feed_post_id === 'string' && raw.feed_post_id ? raw.feed_post_id : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export function normalizePhotoAlbum(raw: Record<string, unknown>): PhotoAlbumRecord {
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Untitled Album',
    description: typeof raw.description === 'string' ? raw.description : '',
    cover_photo_id:
      typeof raw.cover_photo_id === 'string' && raw.cover_photo_id ? raw.cover_photo_id : null,
    privacy: normalizePrivacy(raw.privacy),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export function normalizeProfileMedia(raw: Record<string, unknown>): ProfileMediaRecord {
  return {
    user_id: String(raw.user_id ?? ''),
    profile_picture_url:
      typeof raw.profile_picture_url === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.profile_picture_url)
        : '',
    cover_photo_url:
      typeof raw.cover_photo_url === 'string'
        ? sanitizeWebsiteCoverUrl(raw.cover_photo_url)
        : '',
    cover_position:
      typeof raw.cover_position === 'string' && raw.cover_position.trim()
        ? raw.cover_position.trim()
        : '50% 50%',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

function readLocalList<T>(key: string, mapFn: (raw: Record<string, unknown>) => T): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(mapFn);
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[], max = 400): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, max)));
  } catch {
    // Ignore storage quota errors
  }
}

export function canViewerSeePrivacy(
  privacy: PhotoPrivacy,
  ownerId: string,
  viewerId: string,
  isMutualFriend: boolean,
): boolean {
  if (ownerId === viewerId) return true;
  if (privacy === 'public') return true;
  if (privacy === 'friends') return isMutualFriend;
  return false;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeSafeFilename(originalName: string): string {
  const cleaned = originalName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(-64) || 'photo.jpg';
}

function broadcastPhotosSync(userId: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('onewall-photos-sync');
      bc.postMessage({ userId, ts: Date.now() });
      bc.close();
    }
  } catch {
    // Ignore
  }
}

async function resolveSignedPrivateUrls(photos: UserPhotoRecord[]): Promise<UserPhotoRecord[]> {
  const privatePaths = new Set<string>();
  for (const p of photos) {
    if (p.storage_path && p.storage_path.startsWith('private:')) {
      privatePaths.add(p.storage_path.slice('private:'.length));
    }
    if (p.thumbnail_path && p.thumbnail_path.startsWith('private:')) {
      privatePaths.add(p.thumbnail_path.slice('private:'.length));
    }
  }
  if (privatePaths.size === 0) return photos;

  try {
    const pathArray = Array.from(privatePaths);
    const { data, error } = await supabase.storage
      .from(USER_PHOTOS_BUCKET)
      .createSignedUrls(pathArray, 3600);
    if (error || !data) return photos;

    const urlByPath = new Map<string, string>();
    for (const entry of data) {
      if (entry.path && entry.signedUrl) {
        urlByPath.set(entry.path, entry.signedUrl);
      }
    }

    return photos.map((p) => {
      const fullKey = p.storage_path.startsWith('private:')
        ? p.storage_path.slice('private:'.length)
        : '';
      const thumbKey = p.thumbnail_path.startsWith('private:')
        ? p.thumbnail_path.slice('private:'.length)
        : '';
      const resolvedFull = (fullKey && urlByPath.get(fullKey)) || p.image_url;
      const resolvedThumb = (thumbKey && urlByPath.get(thumbKey)) || p.thumbnail_url || resolvedFull;
      return {
        ...p,
        image_url: resolvedFull,
        thumbnail_url: resolvedThumb,
      };
    });
  } catch {
    return photos;
  }
}

async function uploadFileViaXhr(input: {
  bucket: string;
  objectPath: string;
  file: File;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ ok: true } | { missingBucket: boolean; message: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in again to upload photos.');
  }

  const baseUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  const encodedPath = input.objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const endpoint = `${baseUrl}/storage/v1/object/${encodeURIComponent(input.bucket)}/${encodedPath}`;

  return new Promise((resolve, reject) => {
    if (input.signal?.aborted) {
      reject(new DOMException('Upload cancelled.', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload cancelled.', 'AbortError'));
    };
    input.signal?.addEventListener('abort', onAbort, { once: true });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(98, Math.round((event.loaded / event.total) * 100));
        input.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      input.signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        input.onProgress?.(100);
        resolve({ ok: true });
        return;
      }
      const txt = (xhr.responseText || '').toLowerCase();
      const isMissingBucket =
        xhr.status === 404 ||
        txt.includes('bucket not found') ||
        txt.includes('the resource was not found');
      resolve({
        missingBucket: isMissingBucket,
        message: xhr.responseText || `Upload failed (${xhr.status})`,
      });
    };

    xhr.onerror = () => {
      input.signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Network error uploading "${input.file.name}".`));
    };

    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', SUPABASE_PUBLIC_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', '31536000');
    xhr.setRequestHeader('Content-Type', input.file.type || 'application/octet-stream');
    xhr.send(input.file);
  });
}

async function uploadPhotoPairToStorage(input: {
  userId: string;
  file: File;
  thumbnailFile: File | null;
  preferPrivateBucket: boolean;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{
  imageUrl: string;
  thumbnailUrl: string;
  storagePath: string;
  thumbnailPath: string;
}> {
  const uniqueId = makeUuid();
  const safeName = makeSafeFilename(input.file.name);
  const fullObjectPath = `${input.userId}/photos/${uniqueId}-${safeName}`;
  const thumbObjectPath = input.thumbnailFile
    ? `${input.userId}/thumbs/${uniqueId}-${makeSafeFilename(input.thumbnailFile.name)}`
    : '';

  const targetBucket = input.preferPrivateBucket ? USER_PHOTOS_BUCKET : FEED_MEDIA_BUCKET;
  let usedBucket = targetBucket;

  let uploadRes = await uploadFileViaXhr({
    bucket: targetBucket,
    objectPath: fullObjectPath,
    file: input.file,
    onProgress: (pct) => input.onProgress?.(Math.round(pct * 0.85)),
    signal: input.signal,
  });

  if (!('ok' in uploadRes) && uploadRes.missingBucket && targetBucket === USER_PHOTOS_BUCKET) {
    usedBucket = FEED_MEDIA_BUCKET;
    uploadRes = await uploadFileViaXhr({
      bucket: FEED_MEDIA_BUCKET,
      objectPath: fullObjectPath,
      file: input.file,
      onProgress: (pct) => input.onProgress?.(Math.round(pct * 0.85)),
      signal: input.signal,
    });
  }

  if (!('ok' in uploadRes)) {
    throw new Error(uploadRes.message || `Could not upload "${input.file.name}".`);
  }

  let uploadedThumb = false;
  if (input.thumbnailFile && thumbObjectPath) {
    const thumbRes = await uploadFileViaXhr({
      bucket: usedBucket,
      objectPath: thumbObjectPath,
      file: input.thumbnailFile,
      signal: input.signal,
    }).catch(() => ({ missingBucket: false, message: '' }));
    uploadedThumb = 'ok' in thumbRes;
  }

  input.onProgress?.(100);

  if (usedBucket === USER_PHOTOS_BUCKET) {
    const pathsToSign = uploadedThumb ? [fullObjectPath, thumbObjectPath] : [fullObjectPath];
    const { data: signed } = await supabase.storage
      .from(USER_PHOTOS_BUCKET)
      .createSignedUrls(pathsToSign, 3600);
    const fullSigned = signed?.find((s) => s.path === fullObjectPath)?.signedUrl || '';
    const thumbSigned = uploadedThumb
      ? signed?.find((s) => s.path === thumbObjectPath)?.signedUrl || fullSigned
      : fullSigned;

    return {
      imageUrl: fullSigned,
      thumbnailUrl: thumbSigned,
      storagePath: `private:${fullObjectPath}`,
      thumbnailPath: uploadedThumb ? `private:${thumbObjectPath}` : '',
    };
  }

  const { data: fullPub } = supabase.storage.from(FEED_MEDIA_BUCKET).getPublicUrl(fullObjectPath);
  const thumbPub = uploadedThumb
    ? supabase.storage.from(FEED_MEDIA_BUCKET).getPublicUrl(thumbObjectPath).data.publicUrl
    : fullPub.publicUrl;

  return {
    imageUrl: fullPub.publicUrl,
    thumbnailUrl: thumbPub,
    storagePath: fullObjectPath,
    thumbnailPath: uploadedThumb ? thumbObjectPath : '',
  };
}

/**
 * Ensures any profile picture or cover photo URL saved to public profiles is backed by
 * a non-expiring public URL rather than a 1-hour private signed URL.
 */
export async function ensurePermanentPublicProfileMediaUrl(input: {
  userId: string;
  url: string;
  kind: 'avatar' | 'cover';
  storagePath?: string;
}): Promise<string> {
  const cleanUrl = input.url.trim();
  if (!cleanUrl) return '';

  const privateMatch = cleanUrl.match(/\/storage\/v1\/object\/sign\/user-photos\/([^?#]+)/i);
  const rawStoragePath = (input.storagePath ?? '').trim();
  const privateObjectPath = rawStoragePath.startsWith('private:')
    ? rawStoragePath.slice('private:'.length)
    : privateMatch
      ? decodeURIComponent(privateMatch[1])
      : '';

  // Already a permanent public URL or external non-signed HTTPS URL
  if (!privateObjectPath) {
    return cleanUrl;
  }

  try {
    let fetchUrl = cleanUrl;
    const { data: signed } = await supabase.storage
      .from(USER_PHOTOS_BUCKET)
      .createSignedUrl(privateObjectPath, 300);
    if (signed?.signedUrl) {
      fetchUrl = signed.signedUrl;
    }

    const response = await fetch(fetchUrl);
    if (!response.ok) {
      return cleanUrl;
    }
    const blob = await response.blob();
    if (!blob || blob.size === 0) {
      return cleanUrl;
    }

    const mime = blob.type || 'image/jpeg';
    const ext = mime.includes('png')
      ? 'png'
      : mime.includes('webp')
        ? 'webp'
        : mime.includes('gif')
          ? 'gif'
          : 'jpg';
    const file = new File([blob], `profile-${input.kind}.${ext}`, { type: mime });
    const pubObjectPath = `${input.userId}/profile/${input.kind}-${makeUuid()}.${ext}`;
    const uploaded = await uploadFileViaXhr({
      bucket: FEED_MEDIA_BUCKET,
      objectPath: pubObjectPath,
      file,
    });
    if ('ok' in uploaded) {
      const { data: pubData } = supabase.storage.from(FEED_MEDIA_BUCKET).getPublicUrl(pubObjectPath);
      if (pubData.publicUrl) {
        return pubData.publicUrl;
      }
    }
  } catch {
    // Graceful fallback if copying fails
  }

  return cleanUrl;
}

export async function fetchUserPhotos(
  targetUserId: string,
  viewerUserId: string,
  isMutualFriend: boolean,
): Promise<UserPhotoRecord[]> {
  const local = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto).filter(
    (p) =>
      p.user_id === targetUserId &&
      Boolean(p.image_url) &&
      canViewerSeePrivacy(p.privacy, p.user_id, viewerUserId, isMutualFriend),
  );

  try {
    const { data, error } = await supabase
      .from('user_photos')
      .select('*')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      return resolveSignedPrivateUrls(
        local.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      );
    }

    const remote = ((data ?? []) as Record<string, unknown>[])
      .map(normalizeUserPhoto)
      .filter(
        (p) =>
          Boolean(p.image_url) &&
          canViewerSeePrivacy(p.privacy, p.user_id, viewerUserId, isMutualFriend),
      );

    const merged = new Map<string, UserPhotoRecord>();
    for (const item of remote) merged.set(item.id, item);
    for (const item of local) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }

    const sorted = Array.from(merged.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    return resolveSignedPrivateUrls(sorted);
  } catch {
    return resolveSignedPrivateUrls(
      local.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    );
  }
}

export async function uploadAndCreateUserPhoto(input: {
  userId: string;
  file: File;
  caption?: string;
  albumId?: string | null;
  privacy?: PhotoPrivacy;
  source?: PhotoSourceKind;
  feedPostId?: string | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<UserPhotoRecord> {
  const check = validatePhotoUploadFile(
    input.file,
    input.source === 'avatar' || input.source === 'cover',
  );
  if ('error' in check) {
    throw new Error(check.error);
  }

  const isPublicProfileAsset = input.source === 'avatar' || input.source === 'cover';
  const preparedFile = isPublicProfileAsset
    ? await optimizeFeedImageForUpload(input.file, {
        maxDimension: input.source === 'avatar' ? 1024 : 1920,
        quality: input.source === 'avatar' ? 0.88 : 0.85,
        skipIfUnderBytes: input.source === 'avatar' ? 150 * 1024 : 350 * 1024,
      })
    : input.file;

  const thumbnailFile = await generateThumbnailFile(preparedFile, 640);
  if (input.signal?.aborted) {
    throw new DOMException('Upload cancelled.', 'AbortError');
  }

  // Avatars/covers are public profile assets stored in public bucket so URLs never expire across chats/posts.
  const preferPrivateBucket = !isPublicProfileAsset;

  const uploaded = await uploadPhotoPairToStorage({
    userId: input.userId,
    file: preparedFile,
    thumbnailFile,
    preferPrivateBucket,
    onProgress: input.onProgress,
    signal: input.signal,
  });

  return recordExistingPhotoEntry({
    userId: input.userId,
    imageUrl: uploaded.imageUrl,
    thumbnailUrl: uploaded.thumbnailUrl,
    storagePath: uploaded.storagePath,
    thumbnailPath: uploaded.thumbnailPath,
    caption: input.caption ?? '',
    albumId: input.albumId ?? null,
    privacy: input.privacy ?? 'public',
    source: input.source ?? 'gallery',
    feedPostId: input.feedPostId ?? null,
  });
}

export async function recordExistingPhotoEntry(input: {
  userId: string;
  imageUrl: string;
  thumbnailUrl?: string;
  storagePath?: string;
  thumbnailPath?: string;
  caption?: string;
  albumId?: string | null;
  privacy?: PhotoPrivacy;
  source?: PhotoSourceKind;
  feedPostId?: string | null;
}): Promise<UserPhotoRecord> {
  const cleanUrl = input.imageUrl.trim();
  if (!cleanUrl) {
    throw new Error('Image URL is required.');
  }

  const now = new Date().toISOString();
  const rowPayload = {
    user_id: input.userId,
    image_url: cleanUrl,
    thumbnail_url: (input.thumbnailUrl ?? cleanUrl).trim(),
    storage_path: (input.storagePath ?? '').trim(),
    thumbnail_path: (input.thumbnailPath ?? '').trim(),
    caption: (input.caption ?? '').trim().slice(0, PHOTO_CAPTION_MAX),
    album_id: input.albumId ?? null,
    privacy: input.privacy ?? 'public',
    source: input.source ?? 'gallery',
    feed_post_id: input.feedPostId ?? null,
    created_at: now,
    updated_at: now,
  };

  try {
    const { data, error } = await supabase
      .from('user_photos')
      .insert(rowPayload)
      .select()
      .single();
    if (!error && data) {
      const normalized = normalizeUserPhoto(data as Record<string, unknown>);
      const allLocal = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto);
      writeLocalList(PHOTOS_FALLBACK_KEY, [normalized, ...allLocal.filter((p) => p.id !== normalized.id)]);
      broadcastPhotosSync(input.userId);
      const [resolved] = await resolveSignedPrivateUrls([normalized]);
      return resolved;
    }
  } catch {
    // Fall back to local storage until SQL table is provisioned
  }

  const localRecord = normalizeUserPhoto({
    id: makeUuid(),
    ...rowPayload,
  });
  const allLocal = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto);
  writeLocalList(PHOTOS_FALLBACK_KEY, [localRecord, ...allLocal]);
  broadcastPhotosSync(input.userId);
  return localRecord;
}

export async function updateUserPhoto(input: {
  photoId: string;
  userId: string;
  caption?: string;
  albumId?: string | null;
  privacy?: PhotoPrivacy;
}): Promise<UserPhotoRecord | null> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (input.caption !== undefined) {
    patch.caption = input.caption.trim().slice(0, PHOTO_CAPTION_MAX);
  }
  if (input.albumId !== undefined) {
    patch.album_id = input.albumId;
  }
  if (input.privacy !== undefined) {
    patch.privacy = input.privacy;
  }

  const allLocal = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto);
  const updatedLocal = allLocal.map((p) =>
    p.id === input.photoId && p.user_id === input.userId
      ? {
          ...p,
          caption: input.caption !== undefined ? (patch.caption as string) : p.caption,
          album_id: input.albumId !== undefined ? input.albumId : p.album_id,
          privacy: input.privacy !== undefined ? input.privacy : p.privacy,
          updated_at: now,
        }
      : p,
  );
  writeLocalList(PHOTOS_FALLBACK_KEY, updatedLocal);

  try {
    const { data, error } = await supabase
      .from('user_photos')
      .update(patch)
      .eq('id', input.photoId)
      .eq('user_id', input.userId)
      .select()
      .maybeSingle();
    if (!error && data) {
      broadcastPhotosSync(input.userId);
      const [resolved] = await resolveSignedPrivateUrls([
        normalizeUserPhoto(data as Record<string, unknown>),
      ]);
      return resolved;
    }
  } catch {
    // Local fallback already updated
  }

  broadcastPhotosSync(input.userId);
  return updatedLocal.find((p) => p.id === input.photoId) ?? null;
}

export async function deleteUserPhoto(photo: UserPhotoRecord, currentUserId: string): Promise<void> {
  if (!currentUserId || photo.user_id !== currentUserId) {
    throw new Error('You can only delete your own photos.');
  }

  const allLocal = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto);
  writeLocalList(
    PHOTOS_FALLBACK_KEY,
    allLocal.filter((p) => p.id !== photo.id),
  );

  // Clear album cover if it referenced this photo
  const albums = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum);
  writeLocalList(
    ALBUMS_FALLBACK_KEY,
    albums.map((a) => (a.cover_photo_id === photo.id ? { ...a, cover_photo_id: null } : a)),
  );

  try {
    await supabase
      .from('user_photos')
      .delete()
      .eq('id', photo.id)
      .eq('user_id', currentUserId);
  } catch {
    // Ignore if table not provisioned yet
  }

  const rawPaths = [photo.storage_path, photo.thumbnail_path].filter(Boolean);
  const privatePaths = rawPaths
    .filter((p) => p.startsWith('private:'))
    .map((p) => p.slice('private:'.length));
  const publicPaths = rawPaths.filter((p) => !p.startsWith('private:'));

  if (privatePaths.length > 0) {
    void supabase.storage.from(USER_PHOTOS_BUCKET).remove(privatePaths);
  }
  if (publicPaths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(publicPaths);
  }

  broadcastPhotosSync(currentUserId);
}

/* ===========================
   Photo Albums
   =========================== */

export async function fetchUserAlbums(
  targetUserId: string,
  viewerUserId: string,
  isMutualFriend: boolean,
): Promise<PhotoAlbumRecord[]> {
  const local = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum).filter(
    (a) =>
      a.user_id === targetUserId &&
      canViewerSeePrivacy(a.privacy, a.user_id, viewerUserId, isMutualFriend),
  );

  try {
    const { data, error } = await supabase
      .from('photo_albums')
      .select('*')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return local.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    }

    const remote = ((data ?? []) as Record<string, unknown>[])
      .map(normalizePhotoAlbum)
      .filter((a) => canViewerSeePrivacy(a.privacy, a.user_id, viewerUserId, isMutualFriend));

    const merged = new Map<string, PhotoAlbumRecord>();
    for (const item of remote) merged.set(item.id, item);
    for (const item of local) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }

    return Array.from(merged.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  } catch {
    return local.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }
}

export async function createPhotoAlbum(input: {
  userId: string;
  name: string;
  description?: string;
  privacy?: PhotoPrivacy;
}): Promise<PhotoAlbumRecord> {
  const cleanName = input.name.trim().slice(0, ALBUM_NAME_MAX);
  if (!cleanName) {
    throw new Error('Album name is required.');
  }
  const now = new Date().toISOString();
  const payload = {
    user_id: input.userId,
    name: cleanName,
    description: (input.description ?? '').trim().slice(0, ALBUM_DESC_MAX),
    cover_photo_id: null,
    privacy: input.privacy ?? 'public',
    created_at: now,
    updated_at: now,
  };

  try {
    const { data, error } = await supabase
      .from('photo_albums')
      .insert(payload)
      .select()
      .single();
    if (!error && data) {
      const created = normalizePhotoAlbum(data as Record<string, unknown>);
      const allLocal = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum);
      writeLocalList(ALBUMS_FALLBACK_KEY, [
        created,
        ...allLocal.filter((a) => a.id !== created.id),
      ]);
      broadcastPhotosSync(input.userId);
      return created;
    }
  } catch {
    // Fall back to local persistence
  }

  const localAlbum = normalizePhotoAlbum({
    id: makeUuid(),
    ...payload,
  });
  const allLocal = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum);
  writeLocalList(ALBUMS_FALLBACK_KEY, [localAlbum, ...allLocal]);
  broadcastPhotosSync(input.userId);
  return localAlbum;
}

export async function updatePhotoAlbum(input: {
  albumId: string;
  userId: string;
  name?: string;
  description?: string;
  privacy?: PhotoPrivacy;
  coverPhotoId?: string | null;
}): Promise<PhotoAlbumRecord | null> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (input.name !== undefined) {
    const clean = input.name.trim().slice(0, ALBUM_NAME_MAX);
    if (!clean) throw new Error('Album name cannot be empty.');
    patch.name = clean;
  }
  if (input.description !== undefined) {
    patch.description = input.description.trim().slice(0, ALBUM_DESC_MAX);
  }
  if (input.privacy !== undefined) {
    patch.privacy = input.privacy;
  }
  if (input.coverPhotoId !== undefined) {
    patch.cover_photo_id = input.coverPhotoId;
  }

  const allLocal = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum);
  const updatedLocal = allLocal.map((a) =>
    a.id === input.albumId && a.user_id === input.userId
      ? {
          ...a,
          name: (patch.name as string | undefined) ?? a.name,
          description: (patch.description as string | undefined) ?? a.description,
          privacy: input.privacy ?? a.privacy,
          cover_photo_id:
            input.coverPhotoId !== undefined ? input.coverPhotoId : a.cover_photo_id,
          updated_at: now,
        }
      : a,
  );
  writeLocalList(ALBUMS_FALLBACK_KEY, updatedLocal);

  try {
    const { data, error } = await supabase
      .from('photo_albums')
      .update(patch)
      .eq('id', input.albumId)
      .eq('user_id', input.userId)
      .select()
      .maybeSingle();
    if (!error && data) {
      broadcastPhotosSync(input.userId);
      return normalizePhotoAlbum(data as Record<string, unknown>);
    }
  } catch {
    // Local fallback updated
  }

  broadcastPhotosSync(input.userId);
  return updatedLocal.find((a) => a.id === input.albumId) ?? null;
}

export async function deletePhotoAlbum(albumId: string, userId: string): Promise<void> {
  const allLocal = readLocalList<PhotoAlbumRecord>(ALBUMS_FALLBACK_KEY, normalizePhotoAlbum);
  const target = allLocal.find((a) => a.id === albumId);
  if (target && target.user_id !== userId) {
    throw new Error('You can only delete your own album.');
  }
  writeLocalList(
    ALBUMS_FALLBACK_KEY,
    allLocal.filter((a) => a.id !== albumId),
  );

  // Detach photos in local cache
  const allPhotos = readLocalList<UserPhotoRecord>(PHOTOS_FALLBACK_KEY, normalizeUserPhoto);
  writeLocalList(
    PHOTOS_FALLBACK_KEY,
    allPhotos.map((p) => (p.album_id === albumId ? { ...p, album_id: null } : p)),
  );

  try {
    await supabase.from('photo_albums').delete().eq('id', albumId).eq('user_id', userId);
  } catch {
    // Ignore if table not provisioned
  }

  broadcastPhotosSync(userId);
}

/* ===========================
   Profile Media (Cover Position + Sync)
   =========================== */

export async function fetchProfileMediaRecord(userId: string): Promise<ProfileMediaRecord | null> {
  if (!userId) return null;
  const local = readLocalList<ProfileMediaRecord>(
    PROFILE_MEDIA_TABLE_FALLBACK_KEY,
    normalizeProfileMedia,
  ).find((r) => r.user_id === userId);

  try {
    const { data, error } = await supabase
      .from('profile_media')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) {
      const normalized = normalizeProfileMedia(data as Record<string, unknown>);
      return normalized;
    }
  } catch {
    // Fall back cleanly
  }

  return local ?? null;
}

export async function upsertProfileMediaRecord(input: {
  userId: string;
  profilePictureUrl: string;
  coverPhotoUrl: string;
  coverPosition: string;
}): Promise<ProfileMediaRecord> {
  const now = new Date().toISOString();
  const payload: ProfileMediaRecord = {
    user_id: input.userId,
    profile_picture_url: input.profilePictureUrl.trim(),
    cover_photo_url: input.coverPhotoUrl.trim(),
    cover_position: input.coverPosition.trim() || '50% 50%',
    updated_at: now,
  };

  const allLocal = readLocalList<ProfileMediaRecord>(
    PROFILE_MEDIA_TABLE_FALLBACK_KEY,
    normalizeProfileMedia,
  );
  writeLocalList(PROFILE_MEDIA_TABLE_FALLBACK_KEY, [
    payload,
    ...allLocal.filter((r) => r.user_id !== input.userId),
  ]);

  try {
    const { data, error } = await supabase
      .from('profile_media')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();
    if (!error && data) {
      broadcastPhotosSync(input.userId);
      return normalizeProfileMedia(data as Record<string, unknown>);
    }
  } catch {
    // Local fallback saved
  }

  broadcastPhotosSync(input.userId);
  return payload;
}

/* ===========================
   Photo Engagement (Reactions & Comments)
   =========================== */

function normalizePhotoReaction(raw: Record<string, unknown>): PhotoReactionRecord {
  return {
    id: String(raw.id ?? ''),
    photo_id: String(raw.photo_id ?? ''),
    user_id: String(raw.user_id ?? ''),
    user_name: typeof raw.user_name === 'string' && raw.user_name ? raw.user_name : 'Member',
    user_avatar:
      typeof raw.user_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.user_avatar) : '',
    reaction: normalizeReaction(raw.reaction),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

function normalizePhotoComment(raw: Record<string, unknown>): PhotoCommentRecord {
  return {
    id: String(raw.id ?? ''),
    photo_id: String(raw.photo_id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: typeof raw.author_name === 'string' && raw.author_name ? raw.author_name : 'Member',
    author_avatar:
      typeof raw.author_avatar === 'string' ? sanitizeWebsiteAvatarUrl(raw.author_avatar) : '',
    author_is_owner: Boolean(raw.author_is_owner),
    author_is_verified: Boolean(raw.author_is_verified),
    body: typeof raw.body === 'string' ? raw.body : '',
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

export async function fetchPhotoEngagement(photoIds: string[]): Promise<{
  reactions: PhotoReactionRecord[];
  comments: PhotoCommentRecord[];
}> {
  if (photoIds.length === 0) return { reactions: [], comments: [] };
  const idSet = new Set(photoIds);

  const localReactions = readLocalList<PhotoReactionRecord>(
    PHOTO_REACTIONS_FALLBACK_KEY,
    normalizePhotoReaction,
  ).filter((r) => idSet.has(r.photo_id));
  const localComments = readLocalList<PhotoCommentRecord>(
    PHOTO_COMMENTS_FALLBACK_KEY,
    normalizePhotoComment,
  ).filter((c) => idSet.has(c.photo_id));

  try {
    const [reactRes, commentRes] = await Promise.all([
      supabase
        .from('photo_reactions')
        .select('*')
        .in('photo_id', photoIds.slice(0, 150))
        .limit(1000),
      supabase
        .from('photo_comments')
        .select('*')
        .in('photo_id', photoIds.slice(0, 150))
        .order('created_at', { ascending: true })
        .limit(1000),
    ]);

    const remoteReactions =
      !reactRes.error && reactRes.data
        ? (reactRes.data as Record<string, unknown>[]).map(normalizePhotoReaction)
        : [];
    const remoteComments =
      !commentRes.error && commentRes.data
        ? (commentRes.data as Record<string, unknown>[]).map(normalizePhotoComment)
        : [];

    const reactionMap = new Map<string, PhotoReactionRecord>();
    for (const r of [...remoteReactions, ...localReactions]) {
      reactionMap.set(`${r.photo_id}:${r.user_id}`, r);
    }

    const commentMap = new Map<string, PhotoCommentRecord>();
    for (const c of [...remoteComments, ...localComments]) {
      commentMap.set(c.id, c);
    }

    return {
      reactions: Array.from(reactionMap.values()),
      comments: Array.from(commentMap.values()).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      ),
    };
  } catch {
    return {
      reactions: localReactions,
      comments: localComments.sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      ),
    };
  }
}

export async function togglePhotoReaction(input: {
  photoId: string;
  userId: string;
  userName: string;
  userAvatar: string;
  reaction: FeedReactionType;
  currentReaction?: FeedReactionType | null;
}): Promise<'added' | 'removed' | 'updated'> {
  const allLocal = readLocalList<PhotoReactionRecord>(
    PHOTO_REACTIONS_FALLBACK_KEY,
    normalizePhotoReaction,
  );
  const existingLocal = allLocal.find(
    (r) => r.photo_id === input.photoId && r.user_id === input.userId,
  );
  const activeExisting = input.currentReaction ?? existingLocal?.reaction ?? null;

  if (activeExisting === input.reaction) {
    writeLocalList(
      PHOTO_REACTIONS_FALLBACK_KEY,
      allLocal.filter((r) => !(r.photo_id === input.photoId && r.user_id === input.userId)),
    );
    try {
      await supabase
        .from('photo_reactions')
        .delete()
        .eq('photo_id', input.photoId)
        .eq('user_id', input.userId);
    } catch {
      // Fallback handled
    }
    return 'removed';
  }

  const nextRecord: PhotoReactionRecord = {
    id: existingLocal?.id || makeUuid(),
    photo_id: input.photoId,
    user_id: input.userId,
    user_name: input.userName.trim().slice(0, 80) || 'Member',
    user_avatar: sanitizeWebsiteAvatarUrl(input.userAvatar).slice(0, 2000),
    reaction: input.reaction,
    created_at: new Date().toISOString(),
  };

  writeLocalList(PHOTO_REACTIONS_FALLBACK_KEY, [
    nextRecord,
    ...allLocal.filter((r) => !(r.photo_id === input.photoId && r.user_id === input.userId)),
  ]);

  try {
    await supabase.from('photo_reactions').upsert(
      {
        photo_id: nextRecord.photo_id,
        user_id: nextRecord.user_id,
        user_name: nextRecord.user_name,
        user_avatar: nextRecord.user_avatar,
        reaction: nextRecord.reaction,
        created_at: nextRecord.created_at,
      },
      { onConflict: 'photo_id,user_id' },
    );
  } catch {
    // Fallback handled
  }

  return activeExisting ? 'updated' : 'added';
}

export async function createPhotoComment(input: {
  photoId: string;
  userId: string;
  authorName: string;
  authorAvatar: string;
  authorIsOwner: boolean;
  authorIsVerified: boolean;
  body: string;
}): Promise<PhotoCommentRecord> {
  const cleanBody = input.body.trim().slice(0, 800);
  if (!cleanBody) {
    throw new Error('Write a comment before posting.');
  }

  const now = new Date().toISOString();
  const payload = {
    photo_id: input.photoId,
    user_id: input.userId,
    author_name: input.authorName.trim().slice(0, 80) || 'Member',
    author_avatar: sanitizeWebsiteAvatarUrl(input.authorAvatar).slice(0, 2000),
    author_is_owner: input.authorIsOwner,
    author_is_verified: input.authorIsVerified,
    body: cleanBody,
    created_at: now,
  };

  try {
    const { data, error } = await supabase
      .from('photo_comments')
      .insert(payload)
      .select()
      .single();
    if (!error && data) {
      const created = normalizePhotoComment(data as Record<string, unknown>);
      const allLocal = readLocalList<PhotoCommentRecord>(
        PHOTO_COMMENTS_FALLBACK_KEY,
        normalizePhotoComment,
      );
      writeLocalList(PHOTO_COMMENTS_FALLBACK_KEY, [...allLocal, created]);
      return created;
    }
  } catch {
    // Fallback below
  }

  const localComment: PhotoCommentRecord = {
    id: makeUuid(),
    ...payload,
  };
  const allLocal = readLocalList<PhotoCommentRecord>(
    PHOTO_COMMENTS_FALLBACK_KEY,
    normalizePhotoComment,
  );
  writeLocalList(PHOTO_COMMENTS_FALLBACK_KEY, [...allLocal, localComment]);
  return localComment;
}

export async function deletePhotoComment(commentId: string, userId: string): Promise<void> {
  const allLocal = readLocalList<PhotoCommentRecord>(
    PHOTO_COMMENTS_FALLBACK_KEY,
    normalizePhotoComment,
  );
  writeLocalList(
    PHOTO_COMMENTS_FALLBACK_KEY,
    allLocal.filter((c) => !(c.id === commentId && c.user_id === userId)),
  );
  try {
    await supabase
      .from('photo_comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', userId);
  } catch {
    // Ignore if table not provisioned
  }
}

export function subscribeToPhotosAndAlbums(
  targetUserId: string,
  onChanged: () => void,
): () => void {
  let active = true;
  const trigger = () => {
    if (active) onChanged();
  };

  const dbChannel = supabase
    .channel(`onewall-photos-${targetUserId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_photos', filter: `user_id=eq.${targetUserId}` },
      trigger,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'photo_albums', filter: `user_id=eq.${targetUserId}` },
      trigger,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profile_media', filter: `user_id=eq.${targetUserId}` },
      trigger,
    )
    .subscribe();

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('onewall-photos-sync');
      bc.onmessage = (event) => {
        if ((event.data as { userId?: string })?.userId === targetUserId) {
          trigger();
        }
      };
    }
  } catch {
    // Ignore
  }

  return () => {
    active = false;
    void supabase.removeChannel(dbChannel);
    if (bc) bc.close();
  };
}
