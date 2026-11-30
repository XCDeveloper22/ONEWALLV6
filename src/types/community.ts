import type { FeedMediaItem } from './feed';

export const SUGGESTION_TITLE_MAX = 140;
export const SUGGESTION_DETAILS_MAX = 2000;

export const SUGGESTION_CATEGORIES = [
  'General',
  'Facilities',
  'Academics',
  'Events',
  'Tech & App',
  'Other',
] as const;

export type SuggestionCategory = (typeof SUGGESTION_CATEGORIES)[number];
export type SuggestionStatus = 'open' | 'done';
export type SuggestionFilterMode = 'all' | 'open' | 'done' | 'mine';

export interface SuggestionRecord {
  id: string;
  user_id: string;
  author_name: string;
  is_anonymous: boolean;
  category: SuggestionCategory;
  title: string;
  details: string;
  status: SuggestionStatus;
  attachments: FeedMediaItem[];
  vote_count: number;
  viewer_has_voted: boolean;
  created_at: string;
  updated_at: string;
}

export const LOST_FOUND_TITLE_MAX = 140;
export const LOST_FOUND_DESC_MAX = 2000;
export const LOST_FOUND_LOCATION_MAX = 140;
export const LOST_FOUND_CONTACT_MAX = 140;

export type LostFoundType = 'lost' | 'found';
export type LostFoundStatus = 'active' | 'resolved';
export type LostFoundFilterMode = 'all' | 'lost' | 'found' | 'resolved' | 'mine';

export interface LostFoundRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  report_type: LostFoundType;
  title: string;
  description: string;
  location: string;
  contact_info: string;
  item_date: string;
  status: LostFoundStatus;
  media: FeedMediaItem[];
  created_at: string;
  updated_at: string;
}
