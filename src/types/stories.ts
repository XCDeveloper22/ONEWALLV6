export const STORY_TTL_HOURS = 24;
export const STORY_CAPTION_MAX = 140;

export type StoryBackdropTone = 'obsidian' | 'crimson' | 'cobalt' | 'emerald' | 'plum';

export type StoryMediaType = 'image' | 'video';

const VIDEO_EXT_REGEX = /\.(mp4|webm|mov|m4v|ogv|ogg|3gp|mkv)$/i;

export function isVideoMediaUrl(url?: string | null, path?: string | null): boolean {
  const candidates = [url, path];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    if (/^data:video\//i.test(trimmed)) return true;
    const clean = trimmed.split('#')[0].split('?')[0];
    if (VIDEO_EXT_REGEX.test(clean)) return true;
  }
  return false;
}

export interface UserStoryRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  media_url: string;
  media_path: string;
  media_type?: StoryMediaType;
  caption: string;
  bg_tone: StoryBackdropTone;
  created_at: string;
  expires_at: string;
}

export function isVideoStory(
  story?: Pick<UserStoryRecord, 'media_url' | 'media_path' | 'media_type'> | null,
): boolean {
  if (!story) return false;
  if (story.media_type === 'video') return true;
  return isVideoMediaUrl(story.media_url, story.media_path);
}

export interface StoryViewRecord {
  story_id: string;
  viewer_id: string;
  viewer_name: string;
  viewer_avatar: string;
  viewer_is_owner: boolean;
  viewer_is_verified: boolean;
  viewed_at: string;
}

export interface StoryAuthorGroup {
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  stories: UserStoryRecord[];
  latest_at: string;
}
