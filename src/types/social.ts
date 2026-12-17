import type { FeedMediaItem } from './feed';

export const PROFILE_DISPLAY_NAME_MAX = 60;
export const PROFILE_USERNAME_MAX = 32;
export const PROFILE_BIO_MAX = 280;
export const PROFILE_LOCATION_MAX = 80;
export const DM_BODY_MAX = 2000;
export const FEED_COMMENT_MAX = 800;
export const NAME_CHANGE_COOLDOWN_DAYS = 30;

export type BannerTone = 'maroon' | 'rosewood' | 'obsidian' | 'crimson';

export interface UserProfileRecord {
  user_id: string;
  display_name: string;
  username: string;
  bio: string;
  location: string;
  avatar_url: string;
  cover_url: string;
  banner_tone: BannerTone;
  name_changed_at: string | null;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserFollowRecord {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface DirectMessageRecord {
  id: string;
  sender_id: string;
  recipient_id: string;
  sender_name: string;
  sender_avatar: string;
  body: string;
  media: FeedMediaItem[];
  reply_to_id: string | null;
  reply_to_preview: string;
  read_at: string | null;
  created_at: string;
}

export type FeedReactionType = 'like' | 'love' | 'haha' | 'wow' | 'fire' | 'sad';

export const REACTION_OPTIONS: ReadonlyArray<{
  id: FeedReactionType;
  label: string;
  symbol: string;
  activeClass: string;
}> = [
  {
    id: 'love',
    label: 'Love',
    symbol: '❤️',
    activeClass: 'bg-rose-50 border-rose-200 text-[#9F1239]',
  },
  {
    id: 'like',
    label: 'Like',
    symbol: '👍',
    activeClass: 'bg-sky-50 border-sky-200 text-sky-700',
  },
  {
    id: 'fire',
    label: 'Fire',
    symbol: '🔥',
    activeClass: 'bg-amber-50 border-amber-200 text-amber-700',
  },
  {
    id: 'haha',
    label: 'Haha',
    symbol: '😂',
    activeClass: 'bg-yellow-50 border-yellow-200 text-amber-800',
  },
  {
    id: 'wow',
    label: 'Wow',
    symbol: '😮',
    activeClass: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  },
  {
    id: 'sad',
    label: 'Sad',
    symbol: '😢',
    activeClass: 'bg-slate-100 border-slate-300 text-slate-700',
  },
];

export interface FeedReactionRecord {
  id: string;
  post_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string;
  reaction: FeedReactionType;
  created_at: string;
}

export interface FeedCommentRecord {
  id: string;
  post_id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_verified: boolean;
  is_anonymous: boolean;
  body: string;
  parent_id?: string | null;
  created_at: string;
}

export type NotificationType =
  | 'follow'
  | 'dm'
  | 'reaction'
  | 'comment'
  | 'owner_post'
  | 'announcement'
  | 'call'
  | 'event_reminder'
  | 'wall_post'
  | 'ama_question'
  | 'group_activity'
  | 'research_activity';

export interface NotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string;
  actor_name: string;
  actor_avatar: string;
  is_anonymous: boolean;
  type: NotificationType;
  entity_id: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface PinnedAnnouncementBanner {
  id: string;
  title: string;
  body: string;
  author_id: string;
  author_name: string;
  post_id?: string;
  created_at: string;
}

export interface PrivateCallRingPayload {
  type: 'incoming-call' | 'call-declined' | 'call-accepted' | 'call-cancelled' | 'call-ended';
  call_id: string;
  room_code: string;
  passcode: string;
  caller_id: string;
  caller_name: string;
  caller_avatar: string;
  caller_is_owner: boolean;
  caller_is_developer?: boolean;
  caller_is_verified: boolean;
  recipient_id: string;
  with_video: boolean;
  created_at: string;
}
