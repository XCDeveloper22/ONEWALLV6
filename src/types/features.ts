import type { FeedMediaItem } from './feed';

// ==========================================
// 1. CONFESSIONS TYPES
// ==========================================

export const CONFESSION_CONTENT_MAX = 3000;
export const CONFESSION_COMMENT_MAX = 600;

export const CONFESSION_CATEGORIES = [
  'Thoughts',
  'Stories',
  'Experiences',
  'Campus Life',
  'Love & Crush',
  'Academics',
  'Rants',
  'Advice',
] as const;

export type ConfessionCategory = (typeof CONFESSION_CATEGORIES)[number];
export type ConfessionFilterMode = 'all' | ConfessionCategory | 'mine';
export type ConfessionSortMode = 'newest' | 'oldest' | 'top';

export type ConfessionReactionType = 'relate' | 'love' | 'hug' | 'laugh' | 'whoa';

export const CONFESSION_REACTION_OPTIONS: Array<{
  id: ConfessionReactionType;
  label: string;
  symbol: string;
}> = [
  { id: 'relate', label: 'Relate', symbol: '🫂' },
  { id: 'love', label: 'Love', symbol: '❤️' },
  { id: 'hug', label: 'Support', symbol: '🤍' },
  { id: 'laugh', label: 'Haha', symbol: '😂' },
  { id: 'whoa', label: 'Whoa', symbol: '😮' },
];

export interface ConfessionRecord {
  id: string;
  confession_number: number;
  user_id: string;
  category: ConfessionCategory;
  content: string;
  media: FeedMediaItem[];
  created_at: string;
  updated_at: string;
}

export interface ConfessionReactionRecord {
  id: string;
  confession_id: string;
  user_id: string;
  reaction: ConfessionReactionType;
  created_at: string;
}

export interface ConfessionCommentRecord {
  id: string;
  confession_id: string;
  user_id: string;
  author_label: string;
  is_anonymous: boolean;
  body: string;
  created_at: string;
}

// ==========================================
// 2. POLLS & VOTES TYPES
// ==========================================

export const POLL_QUESTION_MAX = 220;
export const POLL_DESCRIPTION_MAX = 800;
export const POLL_OPTION_MAX = 120;
export const POLL_MAX_OPTIONS = 8;

export const POLL_CATEGORIES = [
  'Campus Opinion',
  'Quick Survey',
  'Academics',
  'Events',
  'Food & Hangouts',
  'General',
] as const;

export type PollCategory = (typeof POLL_CATEGORIES)[number];
export type PollFilterMode = 'all' | 'open' | 'multiple' | 'closed' | 'mine' | 'voted';

export interface PollOption {
  id: string;
  text: string;
}

export interface PollRecord {
  id: string;
  user_id: string;
  creator_name: string;
  creator_avatar: string;
  creator_is_owner: boolean;
  creator_is_verified: boolean;
  question: string;
  description: string;
  category: PollCategory;
  allow_multiple: boolean;
  options: PollOption[];
  closes_at: string | null;
  is_closed: boolean;
  created_at: string;
  updated_at: string;
}

export interface PollVoteRecord {
  id: string;
  poll_id: string;
  user_id: string;
  option_id: string;
  created_at: string;
}

// ==========================================
// 3. SAVED POSTS & PRIVATE COLLECTIONS TYPES
// ==========================================

export const COLLECTION_NAME_MAX = 60;
export const COLLECTION_DESC_MAX = 200;

export type SavedItemType =
  | 'feed'
  | 'announcement'
  | 'idea'
  | 'market'
  | 'confession'
  | 'poll'
  | 'lost-found'
  | 'note';

export type SavedFolderColor = 'maroon' | 'slate' | 'emerald' | 'amber' | 'sky';

export const SAVED_FOLDER_COLORS: Array<{
  id: SavedFolderColor;
  label: string;
  dotClass: string;
  badgeClass: string;
}> = [
  {
    id: 'maroon',
    label: 'Maroon',
    dotClass: 'bg-[#881337]',
    badgeClass: 'bg-[#FFF1F2] text-[#881337] border-[#FECDD3]',
  },
  {
    id: 'slate',
    label: 'Slate',
    dotClass: 'bg-zinc-700',
    badgeClass: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  },
  {
    id: 'emerald',
    label: 'Forest',
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    id: 'amber',
    label: 'Amber',
    dotClass: 'bg-amber-600',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'sky',
    label: 'Ocean',
    dotClass: 'bg-sky-600',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
];

export interface SavedCollectionRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  color: SavedFolderColor;
  is_private: boolean;
  created_at: string;
  updated_at: string;
}

export interface SavedItemRecord {
  id: string;
  user_id: string;
  collection_id: string | null;
  item_type: SavedItemType;
  source_id: string;
  title: string;
  excerpt: string;
  author_label: string;
  thumbnail_url: string;
  source_url: string;
  created_at: string;
}

export interface SaveItemInput {
  item_type: SavedItemType;
  source_id: string;
  title: string;
  excerpt: string;
  author_label: string;
  thumbnail_url?: string;
  source_url?: string;
  collection_id?: string | null;
}
