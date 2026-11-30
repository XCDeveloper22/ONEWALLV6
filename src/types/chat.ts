import type { FeedMediaItem } from './feed';

export const WORLD_CHAT_MESSAGE_MAX = 1500;

export type ChatFilterMode = 'all' | 'media' | 'mine';

export interface WorldChatMessage {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  is_anonymous: boolean;
  body: string;
  media: FeedMediaItem[];
  reply_to_id: string | null;
  reply_to_author: string;
  reply_to_preview: string;
  created_at: string;
}

export interface ChatTypingUser {
  userId: string;
  displayName: string;
  updatedAt: number;
}
