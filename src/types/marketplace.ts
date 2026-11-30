import type { FeedMediaItem } from './feed';

export const MARKETPLACE_TITLE_MAX = 120;
export const MARKETPLACE_DESC_MAX = 2000;
export const MARKETPLACE_LOCATION_MAX = 140;
export const MARKETPLACE_CONTACT_MAX = 140;

export const MARKETPLACE_CATEGORIES = [
  'Textbooks',
  'Electronics',
  'Dorm & Home',
  'Apparel',
  'Food & Drinks',
  'Services',
  'Other',
] as const;

export const MARKETPLACE_CONDITIONS = [
  'New',
  'Like New',
  'Good',
  'Fair',
  'Service',
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];
export type MarketplaceCondition = (typeof MARKETPLACE_CONDITIONS)[number];
export type MarketplaceStatus = 'available' | 'reserved' | 'sold';
export type MarketplaceFilterMode = 'all' | 'available' | 'sold' | 'saved' | 'mine';

export interface MarketplaceItemRecord {
  id: string;
  user_id: string;
  seller_name: string;
  seller_avatar: string;
  seller_is_owner: boolean;
  seller_is_verified: boolean;
  title: string;
  price: number;
  currency: 'PHP' | 'USD';
  category: MarketplaceCategory;
  condition: MarketplaceCondition;
  description: string;
  pickup_location: string;
  contact_info: string;
  status: MarketplaceStatus;
  media: FeedMediaItem[];
  created_at: string;
  updated_at: string;
}
