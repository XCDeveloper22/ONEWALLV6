export const STORY_TTL_HOURS = 24;
export const STORY_CAPTION_MAX = 140;

export type StoryBackdropTone = 'obsidian' | 'crimson' | 'cobalt' | 'emerald' | 'plum';

export interface UserStoryRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  media_url: string;
  media_path: string;
  caption: string;
  bg_tone: StoryBackdropTone;
  created_at: string;
  expires_at: string;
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
