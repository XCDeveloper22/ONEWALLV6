import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { optimizeFeedImageForUpload } from '../lib/imageProcessing';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';
import {
  MAX_AUDIO_BYTES,
  MAX_DOCUMENT_BYTES,
  MAX_FEED_MEDIA_COUNT,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  type FeedMediaItem,
  type FeedMediaType,
  type FeedPostRecord,
} from '../types/feed';

const RESUMABLE_UPLOAD_THRESHOLD_BYTES = 40 * 1024 * 1024; // 40 MB
const TUS_CHUNK_BYTES = 6 * 1024 * 1024; // 6 MB chunks required by Supabase Storage TUS

export const FEED_MEDIA_BUCKET = 'feed-media';

export const DOCUMENT_ACCEPT_ATTR =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.rtf,.md,.zip,.rar,.7z,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/csv,text/plain,application/zip,application/x-zip-compressed';

export const AUDIO_ACCEPT_ATTR =
  'audio/*,.mp3,.wav,.m4a,.ogg,.oga,.aac,.opus,.flac,.webm';

export const CHAT_ATTACHMENT_ACCEPT_ATTR = `image/*,video/*,${DOCUMENT_ACCEPT_ATTR},${AUDIO_ACCEPT_ATTR}`;

const DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
  'txt',
  'rtf',
  'md',
  'json',
  'zip',
  'rar',
  '7z',
  'odt',
  'ods',
  'odp',
]);

const DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv',
  'text/plain',
  'text/markdown',
  'application/rtf',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
]);

const UNAMBIGUOUS_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'm4a',
  'aac',
  'oga',
  'opus',
  'flac',
  'weba',
]);

const AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/opus',
  'audio/flac',
]);

export const FEED_SETUP_SQL = `-- ONEWALL Feed + 5 GB Media Bucket + Admin Controls (xandercamarin@gmail.com)
create table if not exists public.feed_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  is_anonymous boolean not null default false,
  author_is_owner boolean not null default false,
  author_is_verified boolean not null default false,
  caption text not null default '',
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.feed_posts add column if not exists is_anonymous boolean not null default false;
alter table public.feed_posts add column if not exists author_is_owner boolean not null default false;
alter table public.feed_posts add column if not exists author_is_verified boolean not null default false;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.feed_posts to authenticated;

alter table public.feed_posts enable row level security;

drop policy if exists "Authenticated users can view feed posts" on public.feed_posts;
create policy "Authenticated users can view feed posts"
  on public.feed_posts for select
  to authenticated
  using (true);

drop policy if exists "Users can create own feed posts" on public.feed_posts;
create policy "Users can create own feed posts"
  on public.feed_posts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own feed posts" on public.feed_posts;
create policy "Users can update own feed posts"
  on public.feed_posts for update
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

drop policy if exists "Users can delete own feed posts" on public.feed_posts;
create policy "Users can delete own feed posts"
  on public.feed_posts for delete
  to authenticated
  using (
    auth.uid() = user_id
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
  );

-- 5 GB (5,368,709,120 bytes) storage bucket for pictures, videos, and documents
insert into storage.buckets (id, name, public, file_size_limit)
values ('feed-media', 'feed-media', true, 5368709120)
on conflict (id) do update set public = true, file_size_limit = 5368709120;

drop policy if exists "Public read feed media" on storage.objects;
create policy "Public read feed media"
  on storage.objects for select
  to public
  using (bucket_id = 'feed-media');

drop policy if exists "Authenticated users upload own feed media" on storage.objects;
create policy "Authenticated users upload own feed media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'feed-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own feed media" on storage.objects;
create policy "Users delete own feed media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'feed-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com'
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.feed_posts;
exception
  when duplicate_object then null;
end $$;`;

export type FeedSetupReason = 'missing_table' | 'missing_bucket' | 'permission_denied';

export class FeedSetupError extends Error {
  public readonly reason: FeedSetupReason;

  constructor(reason: FeedSetupReason, message: string) {
    super(message);
    this.name = 'FeedSetupError';
    this.reason = reason;
  }
}

function classifyFeedError(
  error: { code?: string; message?: string; statusCode?: string | number } | null,
  fallbackMessage: string,
): Error {
  if (!error) return new Error(fallbackMessage);
  const msg = error.message ?? '';
  const lower = msg.toLowerCase();

  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes("Could not find the table 'public.feed_posts'")
  ) {
    return new FeedSetupError(
      'missing_table',
      'The public.feed_posts table has not been created in Supabase yet.',
    );
  }

  if (lower.includes('bucket not found') || lower.includes('the resource was not found')) {
    return new FeedSetupError(
      'missing_bucket',
      'The feed-media storage bucket has not been created in Supabase yet.',
    );
  }

  if (
    error.code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security') ||
    lower.includes('unauthorized')
  ) {
    return new FeedSetupError(
      'permission_denied',
      'Permission denied for feed_posts or feed-media storage. Run the Supabase setup SQL to grant policies.',
    );
  }

  if (
    lower.includes('payload too large') ||
    lower.includes('entity too large') ||
    lower.includes('exceeded the maximum allowed size') ||
    error.statusCode === 413 ||
    error.statusCode === '413'
  ) {
    return new Error(
      'This video exceeds your Supabase Storage bucket size limit. Run the updated Feed SQL or raise the feed-media bucket file size limit (up to 5 GB) in Supabase Storage settings.',
    );
  }

  return new Error(msg || fallbackMessage);
}

function normalizeMediaItem(raw: unknown): FeedMediaItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const url = typeof obj.url === 'string' ? obj.url : '';
  if (!url) return null;

  const type: FeedMediaType =
    obj.type === 'video'
      ? 'video'
      : obj.type === 'document'
        ? 'document'
        : obj.type === 'audio'
          ? 'audio'
          : 'image';

  return {
    url,
    path: typeof obj.path === 'string' ? obj.path : '',
    type,
    name: typeof obj.name === 'string' ? obj.name : 'attachment',
    sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
    ext: typeof obj.ext === 'string' ? obj.ext : undefined,
    mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
    durationSec: typeof obj.durationSec === 'number' ? obj.durationSec : undefined,
  };
}

function normalizePost(raw: Record<string, unknown>): FeedPostRecord {
  const rawMedia = Array.isArray(raw.media) ? raw.media : [];
  const media = rawMedia
    .map(normalizeMediaItem)
    .filter((item): item is FeedMediaItem => item !== null);
  const authorName = typeof raw.author_name === 'string' ? raw.author_name : '';
  const isAnonymous = Boolean(raw.is_anonymous) || authorName === 'Anonymous';

  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    author_name: isAnonymous ? (authorName.trim() || 'Anonymous') : authorName,
    author_avatar: isAnonymous
      ? ''
      : typeof raw.author_avatar === 'string'
        ? sanitizeWebsiteAvatarUrl(raw.author_avatar)
        : '',
    is_anonymous: isAnonymous,
    author_is_owner: isAnonymous ? false : Boolean(raw.author_is_owner),
    author_is_verified: isAnonymous ? false : Boolean(raw.author_is_verified),
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    media,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : new Date().toISOString(),
  };
}

export function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

export function getDocumentMeta(name: string, extOverride?: string): {
  label: string;
  kind: 'pdf' | 'excel' | 'ppt' | 'word' | 'file';
  badgeBg: string;
  badgeText: string;
} {
  const ext = (extOverride || getFileExtension(name)).toLowerCase();
  if (ext === 'pdf') {
    return {
      label: 'PDF',
      kind: 'pdf',
      badgeBg: 'bg-[#881337]/10 border-[#881337]/20',
      badgeText: 'text-[#881337]',
    };
  }
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') {
    return {
      label: ext.toUpperCase(),
      kind: 'excel',
      badgeBg: 'bg-emerald-50 border-emerald-200',
      badgeText: 'text-emerald-800',
    };
  }
  if (ext === 'ppt' || ext === 'pptx') {
    return {
      label: ext.toUpperCase(),
      kind: 'ppt',
      badgeBg: 'bg-amber-50 border-amber-200',
      badgeText: 'text-amber-800',
    };
  }
  if (ext === 'doc' || ext === 'docx' || ext === 'odt' || ext === 'rtf') {
    return {
      label: ext.toUpperCase(),
      kind: 'word',
      badgeBg: 'bg-sky-50 border-sky-200',
      badgeText: 'text-sky-800',
    };
  }
  return {
    label: ext ? ext.toUpperCase() : 'FILE',
    kind: 'file',
    badgeBg: 'bg-zinc-100 border-zinc-200',
    badgeText: 'text-zinc-700',
  };
}

export function detectMediaType(file: File): FeedMediaType | null {
  const normalizedMime = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
  if (normalizedMime.startsWith('image/')) return 'image';
  if (normalizedMime.startsWith('audio/') || AUDIO_MIME_TYPES.has(normalizedMime)) return 'audio';
  if (normalizedMime.startsWith('video/')) return 'video';
  if (DOCUMENT_MIME_TYPES.has(normalizedMime)) return 'document';

  const ext = getFileExtension(file.name);
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic'].includes(ext)) return 'image';
  if (UNAMBIGUOUS_AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if ((ext === 'webm' || ext === 'ogg') && /^voice[-_]?/i.test(file.name)) return 'audio';
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg'].includes(ext)) return 'video';
  if (DOCUMENT_EXTENSIONS.has(ext)) return 'document';
  return null;
}

export function isAudioMediaItem(
  item?: Partial<Pick<FeedMediaItem, 'type' | 'mimeType' | 'url' | 'path' | 'name' | 'ext'>> | null,
): boolean {
  if (!item) return false;
  if (item.type === 'audio') return true;
  const mime = (item.mimeType ?? '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  const ext = (item.ext || getFileExtension(item.name || item.url || item.path || '')).toLowerCase();
  if (UNAMBIGUOUS_AUDIO_EXTENSIONS.has(ext)) return true;
  return false;
}

export function summarizeMediaAttachments(
  media: ReadonlyArray<FeedMediaItem>,
  verb: 'sent' | 'noun' = 'noun',
): string {
  if (!media || media.length === 0) return '';
  const first = media[0];
  if (isAudioMediaItem(first)) {
    return verb === 'sent' ? 'Sent a voice message' : 'Voice message';
  }
  if (first.type === 'document') {
    if (verb === 'sent') {
      return first.name ? `Sent a file: ${first.name}` : 'Sent a file';
    }
    return first.name || 'File attachment';
  }
  if (first.type === 'video') {
    return verb === 'sent' ? 'Sent a video' : 'Video attachment';
  }
  return verb === 'sent' ? 'Sent a photo' : 'Photo attachment';
}

export function validateFeedFile(file: File): { type: FeedMediaType } | { error: string } {
  const mediaType = detectMediaType(file);
  if (!mediaType) {
    return {
      error: `"${file.name}" is not supported. Upload pictures, videos, audio, PDF, Word, Excel, PowerPoint, text, or ZIP files.`,
    };
  }

  if (mediaType === 'image' && file.size > MAX_IMAGE_BYTES) {
    return { error: `"${file.name}" exceeds the 15 MB picture limit.` };
  }

  if (mediaType === 'audio' && file.size > MAX_AUDIO_BYTES) {
    return { error: `"${file.name}" exceeds the 25 MB audio limit.` };
  }

  if (mediaType === 'video' && file.size > MAX_VIDEO_BYTES) {
    return { error: `"${file.name}" exceeds the 5 GB video limit.` };
  }

  if (mediaType === 'document' && file.size > MAX_DOCUMENT_BYTES) {
    return { error: `"${file.name}" exceeds the 25 MB file limit.` };
  }

  return { type: mediaType };
}

function makeSafeStorageFilename(originalName: string): string {
  const cleaned = originalName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(-64) || 'upload';
}

export async function fetchFeedPosts(): Promise<FeedPostRecord[]> {
  const { data, error } = await supabase
    .from('feed_posts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(80);

  if (error) {
    throw classifyFeedError(error, 'Failed to load feed posts.');
  }

  return ((data ?? []) as Record<string, unknown>[]).map(normalizePost);
}

const FEED_CACHE_KEY_PREFIX = 'onewall_feed_posts_cache_v1_';
const FEED_CACHE_MAX_POSTS = 25;
const preloadedFeedImageUrls = new Set<string>();

export function readCachedFeedPosts(userId: string): FeedPostRecord[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${FEED_CACHE_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(normalizePost)
      .filter((post) => Boolean(post.id));
  } catch {
    return [];
  }
}

export function writeCachedFeedPosts(userId: string, posts: FeedPostRecord[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const snapshot = posts.slice(0, FEED_CACHE_MAX_POSTS);
    window.localStorage.setItem(`${FEED_CACHE_KEY_PREFIX}${userId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function preloadFeedImages(posts: FeedPostRecord[], maxPosts = 6): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const slice = posts.slice(0, maxPosts);
  slice.forEach((post, postIdx) => {
    const imageItems = post.media.filter((item) => item.type === 'image' && item.url);
    imageItems.slice(0, 4).forEach((item, imgIdx) => {
      if (preloadedFeedImageUrls.has(item.url)) return;
      if (preloadedFeedImageUrls.size > 200) {
        preloadedFeedImageUrls.clear();
      }
      preloadedFeedImageUrls.add(item.url);
      const img = new Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      if (postIdx < 2 && imgIdx === 0 && 'fetchPriority' in img) {
        (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
      }
      img.src = item.url;
    });
  });
}

export function subscribeToFeedPosts(
  onPosts: (posts: FeedPostRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  let active = true;

  const load = async () => {
    try {
      const items = await fetchFeedPosts();
      if (active) {
        onPosts(items);
      }
    } catch (err) {
      if (active) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  void load();

  const channel = supabase
    .channel('community-feed-posts')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'feed_posts',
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

function encodeTusMetadataValue(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function uploadViaTusResumable(
  storagePath: string,
  file: File,
  onChunkProgress?: (percent: number) => void,
): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new Error('Your session expired. Sign in again to upload large videos.');
  }

  const baseUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  const tusEndpoint = `${baseUrl}/storage/v1/upload/resumable`;
  const contentType = file.type || 'application/octet-stream';

  const metadata = [
    `bucketName ${encodeTusMetadataValue(FEED_MEDIA_BUCKET)}`,
    `objectName ${encodeTusMetadataValue(storagePath)}`,
    `contentType ${encodeTusMetadataValue(contentType)}`,
    `cacheControl ${encodeTusMetadataValue('31536000')}`,
  ].join(',');

  const createResp = await fetch(tusEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: SUPABASE_PUBLIC_KEY,
      'x-upsert': 'false',
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(file.size),
      'Upload-Metadata': metadata,
    },
  });

  if (!createResp.ok) {
    const errText = await createResp.text().catch(() => '');
    throw classifyFeedError(
      { message: errText || createResp.statusText, statusCode: createResp.status },
      `Failed to initialize upload for "${file.name}".`,
    );
  }

  const rawLocation = createResp.headers.get('location') || '';
  if (!rawLocation) {
    throw new Error(`Could not start resumable upload for "${file.name}".`);
  }

  const uploadUrl = rawLocation.startsWith('http')
    ? rawLocation
    : `${baseUrl}${rawLocation.startsWith('/') ? '' : '/'}${rawLocation}`;

  let offset = 0;
  onChunkProgress?.(0);

  while (offset < file.size) {
    const nextEnd = Math.min(offset + TUS_CHUNK_BYTES, file.size);
    const chunk = file.slice(offset, nextEnd);

    const patchResp = await fetch(uploadUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_PUBLIC_KEY,
        'Tus-Resumable': '1.0.0',
        'Upload-Offset': String(offset),
        'Content-Type': 'application/offset+octet-stream',
      },
      body: chunk,
    });

    if (!patchResp.ok) {
      const errText = await patchResp.text().catch(() => '');
      throw classifyFeedError(
        { message: errText || patchResp.statusText, statusCode: patchResp.status },
        `Upload interrupted for "${file.name}".`,
      );
    }

    const serverOffsetHeader = patchResp.headers.get('upload-offset');
    const parsedOffset = serverOffsetHeader ? Number(serverOffsetHeader) : nextEnd;
    offset = Number.isFinite(parsedOffset) && parsedOffset > offset ? parsedOffset : nextEnd;
    const percent = Math.min(100, Math.round((offset / file.size) * 100));
    onChunkProgress?.(percent);
  }
}

export async function uploadFeedMediaFiles(
  userId: string,
  files: File[],
  onProgress?: (completed: number, total: number, currentFilePercent?: number) => void,
): Promise<FeedMediaItem[]> {
  const bounded = files.slice(0, MAX_FEED_MEDIA_COUNT);
  const validated = bounded.map((file) => {
    const check = validateFeedFile(file);
    if ('error' in check) {
      throw new Error(check.error);
    }
    return { file, type: check.type };
  });

  const results: Array<FeedMediaItem | null> = Array.from({ length: validated.length }, () => null);
  const uploadedPaths: string[] = [];
  let completedCount = 0;
  let nextIndex = 0;
  const concurrency = validated.some((v) => v.file.size > RESUMABLE_UPLOAD_THRESHOLD_BYTES)
    ? 2
    : 4;

  async function worker() {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= validated.length) return;

      const { file: rawFile, type } = validated[idx];
      const file = type === 'image' ? await optimizeFeedImageForUpload(rawFile) : rawFile;
      const uniqueId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 9)}`;
      const storagePath = `${userId}/${uniqueId}-${makeSafeStorageFilename(file.name)}`;

      if (file.size > RESUMABLE_UPLOAD_THRESHOLD_BYTES) {
        await uploadViaTusResumable(storagePath, file, (percent) => {
          onProgress?.(completedCount, validated.length, percent);
        });
      } else {
        const { error: uploadError } = await supabase.storage
          .from(FEED_MEDIA_BUCKET)
          .upload(storagePath, file, {
            cacheControl: '31536000',
            contentType: file.type || 'application/octet-stream',
            upsert: false,
          });

        if (uploadError) {
          throw classifyFeedError(uploadError, `Failed to upload "${file.name}".`);
        }
      }

      uploadedPaths.push(storagePath);
      const { data: urlData } = supabase.storage
        .from(FEED_MEDIA_BUCKET)
        .getPublicUrl(storagePath);

      results[idx] = {
        url: urlData.publicUrl,
        path: storagePath,
        type,
        name: file.name,
        sizeBytes: file.size,
        ext: getFileExtension(file.name),
        mimeType: file.type || undefined,
      };

      completedCount += 1;
      onProgress?.(completedCount, validated.length, 100);
    }
  }

  try {
    const workerCount = Math.min(concurrency, Math.max(1, validated.length));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } catch (err) {
    if (uploadedPaths.length > 0) {
      void supabase.storage.from(FEED_MEDIA_BUCKET).remove(uploadedPaths);
    }
    throw err instanceof Error ? err : new Error('Failed to upload attachments.');
  }

  return results.filter((item): item is FeedMediaItem => item !== null);
}

export async function createFeedPost(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  isAnonymous?: boolean;
  authorIsOwner?: boolean;
  authorIsVerified?: boolean;
  caption: string;
  media: FeedMediaItem[];
}): Promise<FeedPostRecord> {
  const cleanCaption = input.caption.trim();
  if (!cleanCaption && input.media.length === 0) {
    throw new Error('Add a caption, picture, video, or file before posting.');
  }

  const isAnon = Boolean(input.isAnonymous);
  const now = new Date().toISOString();
  const basePayload = {
    user_id: input.userId,
    author_name: isAnon
      ? input.authorName.trim().slice(0, 40) || 'Anonymous'
      : input.authorName.trim().slice(0, 80),
    author_avatar: isAnon ? '' : input.authorAvatar.slice(0, 2000),
    caption: cleanCaption,
    media: input.media,
    created_at: now,
    updated_at: now,
  };

  const extendedRes = await supabase
    .from('feed_posts')
    .insert({
      ...basePayload,
      is_anonymous: isAnon,
      author_is_owner: isAnon ? false : Boolean(input.authorIsOwner),
      author_is_verified: isAnon ? false : Boolean(input.authorIsVerified),
    })
    .select()
    .single();

  if (!extendedRes.error && extendedRes.data) {
    const postRecord = normalizePost(extendedRes.data as Record<string, unknown>);
    void sendDiscordWebhookNotification({
      authorName: input.authorName,
      caption: cleanCaption,
      media: input.media,
      isAnonymous: isAnon,
    });
    return postRecord;
  }

  const errCode = extendedRes.error?.code;
  const errMsg = (extendedRes.error?.message ?? '').toLowerCase();
  const isMissingColumn =
    errCode === 'PGRST204' ||
    errCode === '42703' ||
    errMsg.includes('is_anonymous') ||
    errMsg.includes('author_is_owner') ||
    errMsg.includes('author_is_verified');

  if (isMissingColumn) {
    const fallbackRes = await supabase
      .from('feed_posts')
      .insert(basePayload)
      .select()
      .single();

    if (fallbackRes.error) {
      throw classifyFeedError(fallbackRes.error, 'Failed to publish post.');
    }
    const postRecord = normalizePost(fallbackRes.data as Record<string, unknown>);
    void sendDiscordWebhookNotification({
      authorName: input.authorName,
      caption: cleanCaption,
      media: input.media,
      isAnonymous: isAnon,
    });
    return postRecord;
  }

  throw classifyFeedError(extendedRes.error, 'Failed to publish post.');
}

export async function deleteFeedPost(post: FeedPostRecord): Promise<void> {
  const { error } = await supabase.from('feed_posts').delete().eq('id', post.id);
  if (error) {
    throw classifyFeedError(error, 'Failed to delete post.');
  }

  const paths = post.media.map((item) => item.path).filter(Boolean);
  if (paths.length > 0) {
    void supabase.storage.from(FEED_MEDIA_BUCKET).remove(paths);
  }
}

export const DISCORD_WEBHOOK_URL_KEY = 'onewall_discord_webhook_url_v1';

export function getStoredDiscordWebhookUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(DISCORD_WEBHOOK_URL_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setStoredDiscordWebhookUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISCORD_WEBHOOK_URL_KEY, url.trim());
  } catch {
    // Ignore
  }
}

export async function sendDiscordWebhookNotification(post: {
  authorName: string;
  caption: string;
  media?: Array<{ url: string; type?: string }>;
  isAnonymous?: boolean;
}): Promise<void> {
  const webhookUrl = getStoredDiscordWebhookUrl();
  if (!webhookUrl) return;

  try {
    const isAnon = Boolean(post.isAnonymous);
    const author = isAnon
      ? post.authorName.trim() || 'Anonymous Student'
      : post.authorName.trim() || 'ONEWALL Member';
    const textContent = post.caption.trim() || '[Media attachment]';
    const firstImage = post.media?.find((m) => m.type === 'image' || !m.type)?.url;

    await fetch('/api/discord-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookUrl,
        content: `📢 **New ONEWALL Feed Post** by **${author}**`,
        embeds: [
          {
            title: 'View on ONEWALL Feed',
            description: textContent.length > 300 ? `${textContent.slice(0, 297)}...` : textContent,
            color: 8912951, // Maroon #881337
            image: firstImage ? { url: firstImage } : undefined,
            footer: { text: 'ONEWALL Student Community Platform' },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
  } catch {
    // Non-blocking webhook error
  }
}
