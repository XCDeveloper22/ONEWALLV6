import type { BannerTone } from './social';

export type WorkspaceSection =
  | 'chat'
  | 'messages'
  | 'online'
  | 'feed'
  | 'groups'
  | 'events'
  | 'tutoring'
  | 'confessions'
  | 'polls'
  | 'saved'
  | 'marketplace'
  | 'suggestions'
  | 'lost-found'
  | 'live'
  | 'reviewer'
  | 'ai'
  | 'games'
  | 'websites'
  | 'profile';

export type OnlineUsersFilterMode = 'online' | 'offline';

export interface OnlineUserPresence {
  user_id: string;
  display_name: string;
  email: string;
  avatar_url: string | null;
  cover_url?: string;
  banner_tone?: BannerTone;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
  active_section: WorkspaceSection;
  device: 'Mobile' | 'Desktop';
  online_at: string;
  last_seen_at: string;
  session_count: number;
}
