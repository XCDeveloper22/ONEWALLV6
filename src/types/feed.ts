export const FEED_CAPTION_MAX_LENGTH = 2000;
export const MAX_FEED_MEDIA_COUNT = 100;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB

export type FeedMediaType = 'image' | 'video' | 'document' | 'audio';

export interface FeedMediaItem {
  url: string;
  path: string;
  type: FeedMediaType;
  name: string;
  sizeBytes?: number;
  ext?: string;
  mimeType?: string;
  durationSec?: number;
}

export interface FeedPostRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  is_anonymous?: boolean;
  author_is_owner?: boolean;
  author_is_verified?: boolean;
  caption: string;
  media: FeedMediaItem[];
  created_at: string;
  updated_at: string;
}

export type FeedFilterMode = 'all' | 'photos' | 'videos' | 'files' | 'mine';

export const STORY_CAPTION_PREFIX = '[[ONEWALL_STORY]]::';

export function isStoryPost(post: Pick<FeedPostRecord, 'caption'>): boolean {
  return typeof post.caption === 'string' && post.caption.startsWith(STORY_CAPTION_PREFIX);
}

export function parseStoryCaption(caption: string): string {
  if (!caption.startsWith(STORY_CAPTION_PREFIX)) return caption;
  return caption.slice(STORY_CAPTION_PREFIX.length).trim();
}
