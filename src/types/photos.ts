import type { FeedReactionType } from './social';

export type PhotoPrivacy = 'public' | 'friends' | 'only_me';

export type PhotoSourceKind = 'gallery' | 'avatar' | 'cover' | 'feed';

export const PHOTO_ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const PHOTO_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_MAX_BYTES = 15 * 1024 * 1024; // 15 MB
export const PHOTO_CAPTION_MAX = 500;
export const ALBUM_NAME_MAX = 80;
export const ALBUM_DESC_MAX = 400;

export interface UserPhotoRecord {
  id: string;
  user_id: string;
  image_url: string;
  thumbnail_url: string;
  storage_path: string;
  thumbnail_path: string;
  caption: string;
  album_id: string | null;
  privacy: PhotoPrivacy;
  source: PhotoSourceKind;
  feed_post_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PhotoAlbumRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  cover_photo_id: string | null;
  privacy: PhotoPrivacy;
  created_at: string;
  updated_at: string;
}

export interface ProfileMediaRecord {
  user_id: string;
  profile_picture_url: string;
  cover_photo_url: string;
  cover_position: string;
  updated_at: string;
}

export interface PhotoReactionRecord {
  id: string;
  photo_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string;
  reaction: FeedReactionType;
  created_at: string;
}

export interface PhotoCommentRecord {
  id: string;
  photo_id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  body: string;
  created_at: string;
}
