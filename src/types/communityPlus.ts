export type GroupVisibility = 'public' | 'private';

export const GROUP_TOPICS = [
  'Study & Courses',
  'Tech & Coding',
  'Arts & Media',
  'Campus Life',
  'Gaming & Clubs',
] as const;

export type GroupTopic = (typeof GROUP_TOPICS)[number];

export interface StudyGroupRecord {
  id: string;
  creator_id: string;
  creator_name: string;
  name: string;
  topic: GroupTopic | string;
  description: string;
  visibility: GroupVisibility;
  banner_tone: 'maroon' | 'emerald' | 'indigo' | 'amber';
  cover_url?: string | null;
  cover_position?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyGroupMemberRecord {
  id: string;
  group_id: string;
  user_id: string;
  member_name: string;
  member_avatar: string;
  role: 'admin' | 'member';
  joined_at: string;
}

export interface GroupPostRecord {
  id: string;
  group_id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  body: string;
  attachment_title: string;
  attachment_url: string;
  created_at: string;
}

export interface GroupSharedMaterialRecord {
  id: string;
  group_id: string;
  user_id: string;
  sharer_name: string;
  material_type: 'reviewer' | 'notes' | 'slides' | 'link';
  title: string;
  summary: string;
  material_url: string;
  created_at: string;
}

export interface GroupChatMessageRecord {
  id: string;
  group_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar: string;
  body: string;
  created_at: string;
}

export const EVENT_CATEGORIES = [
  'Academic & Study',
  'Social & Club',
  'Sports & Gaming',
  'Workshop & Tech',
  'Campus Announcement',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export type EventRsvpStatus = 'going' | 'interested';

export interface CampusEventRecord {
  id: string;
  creator_id: string;
  creator_name: string;
  creator_avatar: string;
  title: string;
  description: string;
  category: EventCategory | string;
  starts_at: string;
  ends_at: string | null;
  location: string;
  is_online: boolean;
  banner_tone: 'maroon' | 'emerald' | 'indigo' | 'amber';
  photo_url?: string;
  created_at: string;
  updated_at: string;
}

export interface EventRsvpRecord {
  id: string;
  event_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string;
  status: EventRsvpStatus;
  created_at: string;
}

export interface ProfileWallPostRecord {
  id: string;
  target_user_id: string;
  author_id: string;
  author_name: string;
  author_avatar: string;
  body: string;
  created_at: string;
}

export const TUTORING_SUBJECTS = [
  'Math & Statistics',
  'Computer Science',
  'Sciences',
  'Languages & Writing',
  'Business & Econ',
  'Exam Prep',
] as const;

export type TutoringSubject = (typeof TUTORING_SUBJECTS)[number];
export type TutoringListingType = 'offer' | 'request' | 'notes';

export interface TutoringListingRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  listing_type: TutoringListingType;
  subject: TutoringSubject | string;
  title: string;
  description: string;
  availability: string;
  note_url: string;
  is_verified_notes: boolean;
  created_at: string;
  updated_at: string;
}

export interface TutoringReviewRecord {
  id: string;
  listing_id: string;
  reviewer_id: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export const RESEARCH_FIELDS = [
  'STEM & Engineering',
  'Computer Science & AI',
  'Medicine & Health',
  'Social Sciences',
  'Business & Economics',
  'Arts & Humanities',
  'Education & Campus',
] as const;

export type ResearchField = (typeof RESEARCH_FIELDS)[number];
export type ResearchPostType = 'volunteer' | 'help' | 'paper';
export type ResearchStatus = 'open' | 'closed';

export interface ResearchMediaItem {
  url: string;
  path?: string;
  type: 'image' | 'video' | 'document';
  name: string;
  sizeBytes?: number;
  ext?: string;
  mimeType?: string;
}

export interface ResearchPostRecord {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  post_type: ResearchPostType;
  field: ResearchField | string;
  title: string;
  description: string;
  target_participants: string;
  compensation_note: string;
  external_link: string;
  media: ResearchMediaItem[];
  status: ResearchStatus;
  created_at: string;
  updated_at: string;
}

export interface ResearchResponseRecord {
  id: string;
  research_id: string;
  user_id: string;
  responder_name: string;
  responder_avatar: string;
  response_type: 'volunteer' | 'feedback';
  message: string;
  created_at: string;
}

export interface ProfileQaSettingsRecord {
  user_id: string;
  ama_enabled: boolean;
  ama_prompt: string;
  updated_at: string;
}

export interface ProfileQaQuestionRecord {
  id: string;
  target_user_id: string;
  sender_id: string;
  question_text: string;
  answer_text: string;
  published_to: 'feed' | 'story' | 'profile' | null;
  answered_at: string | null;
  created_at: string;
}

export type AchievementBadgeCategory =
  | 'Community'
  | 'Social'
  | 'Study'
  | 'Market'
  | 'Streak';

export type AchievementBadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export type AchievementBadgeIconKey =
  | 'award'
  | 'flame'
  | 'message'
  | 'users'
  | 'heart'
  | 'book'
  | 'gamepad'
  | 'trophy'
  | 'bag'
  | 'calendar'
  | 'megaphone'
  | 'bulb'
  | 'cards'
  | 'compass'
  | 'help'
  | 'camera'
  | 'crown'
  | 'pen';

export interface AchievementBadgeItem {
  id: string;
  title: string;
  description: string;
  category: AchievementBadgeCategory;
  tier: AchievementBadgeTier;
  xp: number;
  iconKey: AchievementBadgeIconKey;
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
  unitLabel: string;
}

export interface UserBadgeMetrics {
  lostFoundCount: number;
  worldChatCount: number;
  suggestionsCount: number;
  pollsCount: number;
  confessionsCount: number;
  marketplaceCount: number;
  notesCount: number;
  wallPostsWrittenCount: number;
  amaAnsweredCount: number;
  groupsCount: number;
  eventsCount: number;
  tutoringCount: number;
  feedPostsCount?: number;
  followersCount?: number;
  followingCount?: number;
  commentsCount?: number;
  reactionsCount?: number;
  storiesCount?: number;
  updatedAt: string;
}

export interface MilestoneLevelSummary {
  level: number;
  rankTitle: string;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
  unlockedCount: number;
  totalCount: number;
}
