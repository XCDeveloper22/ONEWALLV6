import { supabase } from '../supabaseClient';
import type {
  AchievementBadgeItem,
  CampusEventRecord,
  EventRsvpRecord,
  EventRsvpStatus,
  GroupChatMessageRecord,
  GroupPostRecord,
  GroupSharedMaterialRecord,
  GroupVisibility,
  MilestoneLevelSummary,
  ProfileQaQuestionRecord,
  ProfileQaSettingsRecord,
  ProfileWallPostRecord,
  ResearchMediaItem,
  ResearchPostRecord,
  ResearchPostType,
  ResearchResponseRecord,
  ResearchStatus,
  StudyGroupMemberRecord,
  StudyGroupRecord,
  TutoringListingRecord,
  TutoringListingType,
  TutoringReviewRecord,
  UserBadgeMetrics,
} from '../types/communityPlus';
import { createNotification } from './socialService';

export const RESEARCH_AND_EVENT_MEDIA_SQL = `-- ONEWALL Research Hub + Campus Events Photo Upgrade
alter table if exists public.campus_events add column if not exists photo_url text not null default '';

create table if not exists public.research_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  post_type text not null default 'volunteer',
  field text not null default 'STEM & Engineering',
  title text not null default '',
  description text not null default '',
  target_participants text not null default '',
  compensation_note text not null default '',
  external_link text not null default '',
  media jsonb not null default '[]'::jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists research_posts_created_at_idx on public.research_posts (created_at desc);

create table if not exists public.research_responses (
  id uuid primary key default gen_random_uuid(),
  research_id uuid not null references public.research_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  responder_name text not null default '',
  responder_avatar text not null default '',
  response_type text not null default 'volunteer',
  message text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists research_responses_research_id_idx on public.research_responses (research_id, created_at desc);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.research_posts to authenticated;
grant select, insert, update, delete on table public.research_responses to authenticated;

alter table public.research_posts enable row level security;
alter table public.research_responses enable row level security;

drop policy if exists "Authenticated view research posts" on public.research_posts;
create policy "Authenticated view research posts" on public.research_posts
  for select to authenticated using (true);

drop policy if exists "Users create research posts" on public.research_posts;
create policy "Users create research posts" on public.research_posts
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users update research posts" on public.research_posts;
create policy "Users update research posts" on public.research_posts
  for update to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Users delete research posts" on public.research_posts;
create policy "Users delete research posts" on public.research_posts
  for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view research responses" on public.research_responses;
create policy "Authenticated view research responses" on public.research_responses
  for select to authenticated using (true);

drop policy if exists "Users create research responses" on public.research_responses;
create policy "Users create research responses" on public.research_responses
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users delete research responses" on public.research_responses;
create policy "Users delete research responses" on public.research_responses
  for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

notify pgrst, 'reload schema';`;

export const COMMUNITY_PLUS_SETUP_SQL = `-- ONEWALL Community Plus: Groups, Events, Profile Wall, Tutoring, & Anonymous Q&A
create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  creator_name text not null default '',
  name text not null default '',
  topic text not null default 'Study & Courses',
  description text not null default '',
  visibility text not null default 'public',
  banner_tone text not null default 'maroon',
  cover_url text not null default '',
  cover_position text not null default '50% 50%',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.study_groups add column if not exists cover_url text not null default '';
alter table public.study_groups add column if not exists cover_position text not null default '50% 50%';

create table if not exists public.study_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_name text not null default '',
  member_avatar text not null default '',
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create table if not exists public.group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  body text not null default '',
  attachment_title text not null default '',
  attachment_url text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.group_shared_materials (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sharer_name text not null default '',
  material_type text not null default 'notes',
  title text not null default '',
  summary text not null default '',
  material_url text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.group_chat_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null default '',
  sender_avatar text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.campus_events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  creator_name text not null default '',
  creator_avatar text not null default '',
  title text not null default '',
  description text not null default '',
  category text not null default 'Academic & Study',
  starts_at timestamptz not null,
  ends_at timestamptz null,
  location text not null default '',
  is_online boolean not null default false,
  banner_tone text not null default 'maroon',
  photo_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.campus_events add column if not exists photo_url text not null default '';

create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.campus_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_name text not null default '',
  user_avatar text not null default '',
  status text not null default 'interested',
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table if not exists public.profile_wall_posts (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.tutoring_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  listing_type text not null default 'offer',
  subject text not null default 'Math & Statistics',
  title text not null default '',
  description text not null default '',
  availability text not null default '',
  note_url text not null default '',
  is_verified_notes boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tutoring_reviews (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.tutoring_listings(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewer_name text not null default '',
  rating integer not null default 5,
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.profile_qa_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ama_enabled boolean not null default true,
  ama_prompt text not null default 'Ask me anything anonymously!',
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_qa_questions (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  question_text text not null default '',
  answer_text text not null default '',
  published_to text null,
  answered_at timestamptz null,
  created_at timestamptz not null default now()
);

create table if not exists public.research_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  author_avatar text not null default '',
  post_type text not null default 'volunteer',
  field text not null default 'STEM & Engineering',
  title text not null default '',
  description text not null default '',
  target_participants text not null default '',
  compensation_note text not null default '',
  external_link text not null default '',
  media jsonb not null default '[]'::jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.research_responses (
  id uuid primary key default gen_random_uuid(),
  research_id uuid not null references public.research_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  responder_name text not null default '',
  responder_avatar text not null default '',
  response_type text not null default 'volunteer',
  message text not null default '',
  created_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.study_groups to authenticated;
grant select, insert, update, delete on table public.study_group_members to authenticated;
grant select, insert, update, delete on table public.group_posts to authenticated;
grant select, insert, update, delete on table public.group_shared_materials to authenticated;
grant select, insert, update, delete on table public.group_chat_messages to authenticated;
grant select, insert, update, delete on table public.campus_events to authenticated;
grant select, insert, update, delete on table public.event_rsvps to authenticated;
grant select, insert, update, delete on table public.profile_wall_posts to authenticated;
grant select, insert, update, delete on table public.tutoring_listings to authenticated;
grant select, insert, update, delete on table public.tutoring_reviews to authenticated;
grant select, insert, update, delete on table public.profile_qa_settings to authenticated;
grant select, insert, update, delete on table public.profile_qa_questions to authenticated;
grant select, insert, update, delete on table public.research_posts to authenticated;
grant select, insert, update, delete on table public.research_responses to authenticated;

alter table public.study_groups enable row level security;
alter table public.study_group_members enable row level security;
alter table public.group_posts enable row level security;
alter table public.group_shared_materials enable row level security;
alter table public.group_chat_messages enable row level security;
alter table public.campus_events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.profile_wall_posts enable row level security;
alter table public.tutoring_listings enable row level security;
alter table public.tutoring_reviews enable row level security;
alter table public.profile_qa_settings enable row level security;
alter table public.profile_qa_questions enable row level security;
alter table public.research_posts enable row level security;
alter table public.research_responses enable row level security;

drop policy if exists "Authenticated view groups" on public.study_groups;
create policy "Authenticated view groups" on public.study_groups for select to authenticated using (true);
drop policy if exists "Users create groups" on public.study_groups;
create policy "Users create groups" on public.study_groups for insert to authenticated with check (auth.uid() = creator_id);
drop policy if exists "Creators update groups" on public.study_groups;
create policy "Creators update groups" on public.study_groups for update to authenticated
  using (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');
drop policy if exists "Creators delete groups" on public.study_groups;
create policy "Creators delete groups" on public.study_groups for delete to authenticated
  using (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view group members" on public.study_group_members;
create policy "Authenticated view group members" on public.study_group_members for select to authenticated using (true);
drop policy if exists "Users join groups" on public.study_group_members;
create policy "Users join groups" on public.study_group_members for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users leave groups" on public.study_group_members;
create policy "Users leave groups" on public.study_group_members for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Authenticated view group posts" on public.group_posts;
create policy "Authenticated view group posts" on public.group_posts for select to authenticated using (true);
drop policy if exists "Users create group posts" on public.group_posts;
create policy "Users create group posts" on public.group_posts for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users delete own group posts" on public.group_posts;
create policy "Users delete own group posts" on public.group_posts for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view group materials" on public.group_shared_materials;
create policy "Authenticated view group materials" on public.group_shared_materials for select to authenticated using (true);
drop policy if exists "Users share group materials" on public.group_shared_materials;
create policy "Users share group materials" on public.group_shared_materials for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users delete own group materials" on public.group_shared_materials;
create policy "Users delete own group materials" on public.group_shared_materials for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view group chat" on public.group_chat_messages;
create policy "Authenticated view group chat" on public.group_chat_messages for select to authenticated using (true);
drop policy if exists "Users send group chat" on public.group_chat_messages;
create policy "Users send group chat" on public.group_chat_messages for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Authenticated view events" on public.campus_events;
create policy "Authenticated view events" on public.campus_events for select to authenticated using (true);
drop policy if exists "Users create events" on public.campus_events;
create policy "Users create events" on public.campus_events for insert to authenticated with check (auth.uid() = creator_id);
drop policy if exists "Creators update events" on public.campus_events;
create policy "Creators update events" on public.campus_events for update to authenticated
  using (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');
drop policy if exists "Users delete own events" on public.campus_events;
create policy "Users delete own events" on public.campus_events for delete to authenticated
  using (auth.uid() = creator_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view rsvps" on public.event_rsvps;
create policy "Authenticated view rsvps" on public.event_rsvps for select to authenticated using (true);
drop policy if exists "Users manage own rsvps" on public.event_rsvps;
create policy "Users manage own rsvps" on public.event_rsvps for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Authenticated view wall posts" on public.profile_wall_posts;
create policy "Authenticated view wall posts" on public.profile_wall_posts for select to authenticated using (true);
drop policy if exists "Users create wall posts" on public.profile_wall_posts;
create policy "Users create wall posts" on public.profile_wall_posts for insert to authenticated with check (auth.uid() = author_id);
drop policy if exists "Users delete wall posts" on public.profile_wall_posts;
create policy "Users delete wall posts" on public.profile_wall_posts for delete to authenticated
  using (auth.uid() = author_id or auth.uid() = target_user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view tutoring" on public.tutoring_listings;
create policy "Authenticated view tutoring" on public.tutoring_listings for select to authenticated using (true);
drop policy if exists "Users create tutoring" on public.tutoring_listings;
create policy "Users create tutoring" on public.tutoring_listings for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update tutoring" on public.tutoring_listings;
create policy "Users update tutoring" on public.tutoring_listings for update to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');
drop policy if exists "Users delete tutoring" on public.tutoring_listings;
create policy "Users delete tutoring" on public.tutoring_listings for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view tutoring reviews" on public.tutoring_reviews;
create policy "Authenticated view tutoring reviews" on public.tutoring_reviews for select to authenticated using (true);
drop policy if exists "Users post tutoring reviews" on public.tutoring_reviews;
create policy "Users post tutoring reviews" on public.tutoring_reviews for insert to authenticated with check (auth.uid() = reviewer_id);

drop policy if exists "Authenticated view qa settings" on public.profile_qa_settings;
create policy "Authenticated view qa settings" on public.profile_qa_settings for select to authenticated using (true);
drop policy if exists "Users manage own qa settings" on public.profile_qa_settings;
create policy "Users manage own qa settings" on public.profile_qa_settings for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "View answered or own qa questions" on public.profile_qa_questions;
create policy "View answered or own qa questions" on public.profile_qa_questions for select to authenticated
  using (auth.uid() = target_user_id or answered_at is not null);
drop policy if exists "Send anonymous qa questions" on public.profile_qa_questions;
create policy "Send anonymous qa questions" on public.profile_qa_questions for insert to authenticated with check (auth.uid() = sender_id);
drop policy if exists "Target answers or deletes qa questions" on public.profile_qa_questions;
create policy "Target answers or deletes qa questions" on public.profile_qa_questions for update to authenticated
  using (auth.uid() = target_user_id) with check (auth.uid() = target_user_id);
drop policy if exists "Target deletes qa questions" on public.profile_qa_questions;
create policy "Target deletes qa questions" on public.profile_qa_questions for delete to authenticated
  using (auth.uid() = target_user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view research posts" on public.research_posts;
create policy "Authenticated view research posts" on public.research_posts for select to authenticated using (true);
drop policy if exists "Users create research posts" on public.research_posts;
create policy "Users create research posts" on public.research_posts for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update research posts" on public.research_posts;
create policy "Users update research posts" on public.research_posts for update to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')
  with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');
drop policy if exists "Users delete research posts" on public.research_posts;
create policy "Users delete research posts" on public.research_posts for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

drop policy if exists "Authenticated view research responses" on public.research_responses;
create policy "Authenticated view research responses" on public.research_responses for select to authenticated using (true);
drop policy if exists "Users create research responses" on public.research_responses;
create policy "Users create research responses" on public.research_responses for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users delete research responses" on public.research_responses;
create policy "Users delete research responses" on public.research_responses for delete to authenticated
  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');

notify pgrst, 'reload schema';`;

const LOCAL_KEYS = {
  groups: 'onewall_local_study_groups_v1',
  groupMembers: 'onewall_local_study_group_members_v1',
  groupPosts: 'onewall_local_group_posts_v1',
  groupMaterials: 'onewall_local_group_materials_v1',
  groupChats: 'onewall_local_group_chats_v1',
  events: 'onewall_local_campus_events_v1',
  rsvps: 'onewall_local_event_rsvps_v1',
  wallPosts: 'onewall_local_profile_wall_posts_v1',
  tutoring: 'onewall_local_tutoring_listings_v1',
  tutoringReviews: 'onewall_local_tutoring_reviews_v1',
  researchPosts: 'onewall_local_research_posts_v1',
  researchResponses: 'onewall_local_research_responses_v1',
  qaSettings: 'onewall_local_qa_settings_v1',
  qaQuestions: 'onewall_local_qa_questions_v1',
  streakPrefix: 'onewall_activity_streak_v1_',
  eventReminderPrefix: 'onewall_event_reminded_v1_',
} as const;

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const BADGE_METRICS_UPDATED_EVENT = 'onewall:badge-metrics-updated';

export function emitBadgeMetricsUpdated(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(BADGE_METRICS_UPDATED_EVENT, {
        detail: { userId: userId || '' },
      }),
    );
  } catch {
    // Ignore event dispatch failure
  }
}

function writeLocal<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage limits
  }
}

function isMissingOrDeniedTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    error.code === '42501' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('permission denied')
  );
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null,
  columnName?: string,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  const hasColumnHint =
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the') ||
    (msg.includes('column') && msg.includes('does not exist'));
  if (!hasColumnHint) return false;
  return columnName ? msg.includes(columnName.toLowerCase()) : true;
}

// ============================================================================
// 1. Groups & Study Circles
// ============================================================================

export async function fetchStudyGroupsBundle(): Promise<{
  groups: StudyGroupRecord[];
  members: StudyGroupMemberRecord[];
}> {
  const { data: groupData, error: groupErr } = await supabase
    .from('study_groups')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (groupErr) {
    if (isMissingOrDeniedTable(groupErr)) {
      return {
        groups: readLocal<StudyGroupRecord[]>(LOCAL_KEYS.groups, []),
        members: readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []),
      };
    }
    throw new Error(groupErr.message);
  }

  const { data: memberData, error: memberErr } = await supabase
    .from('study_group_members')
    .select('*')
    .limit(1000);

  if (memberErr && !isMissingOrDeniedTable(memberErr)) {
    throw new Error(memberErr.message);
  }

  const localGroups = readLocal<StudyGroupRecord[]>(LOCAL_KEYS.groups, []);
  const localByGroupId = new Map(localGroups.map((g) => [g.id, g]));

  const groups = ((groupData ?? []) as StudyGroupRecord[]).map((row) => {
    const localMatch = localByGroupId.get(row.id);
    const hasCoverCol = typeof row.cover_url === 'string';
    const hasCoverPosCol = typeof row.cover_position === 'string';
    return {
      ...row,
      cover_url: hasCoverCol
        ? row.cover_url
        : localMatch?.cover_url ?? '',
      cover_position:
        hasCoverPosCol && row.cover_position?.trim()
          ? row.cover_position
          : localMatch?.cover_position || '50% 50%',
    };
  });
  const members = (memberData ?? []) as StudyGroupMemberRecord[];
  writeLocal(LOCAL_KEYS.groups, groups);
  writeLocal(LOCAL_KEYS.groupMembers, members);
  return { groups, members };
}

export async function createStudyGroup(input: {
  creatorId: string;
  creatorName: string;
  creatorAvatar: string;
  name: string;
  topic: string;
  description: string;
  visibility: GroupVisibility;
  bannerTone: StudyGroupRecord['banner_tone'];
}): Promise<{ group: StudyGroupRecord; member: StudyGroupMemberRecord }> {
  const now = new Date().toISOString();
  const payload = {
    creator_id: input.creatorId,
    creator_name: input.creatorName,
    name: input.name.trim().slice(0, 80),
    topic: input.topic,
    description: input.description.trim().slice(0, 500),
    visibility: input.visibility,
    banner_tone: input.bannerTone,
  };

  const { data, error } = await supabase
    .from('study_groups')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localGroup: StudyGroupRecord = {
        id: makeId(),
        ...payload,
        created_at: now,
        updated_at: now,
      };
      const localMember: StudyGroupMemberRecord = {
        id: makeId(),
        group_id: localGroup.id,
        user_id: input.creatorId,
        member_name: input.creatorName,
        member_avatar: input.creatorAvatar,
        role: 'admin',
        joined_at: now,
      };
      writeLocal(LOCAL_KEYS.groups, [
        localGroup,
        ...readLocal<StudyGroupRecord[]>(LOCAL_KEYS.groups, []),
      ]);
      writeLocal(LOCAL_KEYS.groupMembers, [
        localMember,
        ...readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []),
      ]);
      return { group: localGroup, member: localMember };
    }
    throw new Error(error.message);
  }

  const group = data as StudyGroupRecord;
  const member = await joinStudyGroup({
    groupId: group.id,
    userId: input.creatorId,
    memberName: input.creatorName,
    memberAvatar: input.creatorAvatar,
    role: 'admin',
  });
  return { group, member };
}

export async function joinStudyGroup(input: {
  groupId: string;
  userId: string;
  memberName: string;
  memberAvatar: string;
  role?: 'admin' | 'member';
}): Promise<StudyGroupMemberRecord> {
  const now = new Date().toISOString();
  const payload = {
    group_id: input.groupId,
    user_id: input.userId,
    member_name: input.memberName,
    member_avatar: input.memberAvatar,
    role: input.role ?? 'member',
  };

  const { data, error } = await supabase
    .from('study_group_members')
    .upsert(payload, { onConflict: 'group_id,user_id' })
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const prev = readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []);
      const existing = prev.find(
        (m) => m.group_id === input.groupId && m.user_id === input.userId,
      );
      if (existing) return existing;
      const localMember: StudyGroupMemberRecord = {
        id: makeId(),
        ...payload,
        joined_at: now,
      };
      writeLocal(LOCAL_KEYS.groupMembers, [localMember, ...prev]);
      emitBadgeMetricsUpdated(input.userId);
      return localMember;
    }
    throw new Error(error.message);
  }

  emitBadgeMetricsUpdated(input.userId);
  return data as StudyGroupMemberRecord;
}

export async function leaveStudyGroup(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('study_group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);

  if (error && !isMissingOrDeniedTable(error)) {
    throw new Error(error.message);
  }

  const prev = readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []);
  writeLocal(
    LOCAL_KEYS.groupMembers,
    prev.filter((m) => !(m.group_id === groupId && m.user_id === userId)),
  );
  emitBadgeMetricsUpdated(userId);
}

export async function deleteStudyGroup(groupId: string): Promise<void> {
  const { error } = await supabase.from('study_groups').delete().eq('id', groupId);
  if (error && !isMissingOrDeniedTable(error)) {
    throw new Error(error.message);
  }
  writeLocal(
    LOCAL_KEYS.groups,
    readLocal<StudyGroupRecord[]>(LOCAL_KEYS.groups, []).filter((g) => g.id !== groupId),
  );
  writeLocal(
    LOCAL_KEYS.groupMembers,
    readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []).filter(
      (m) => m.group_id !== groupId,
    ),
  );
}

export async function updateStudyGroupCover(
  groupId: string,
  coverUrl: string | null,
  coverPosition = '50% 50%',
): Promise<{ syncedToDatabase: boolean }> {
  const nextCover = coverUrl ? coverUrl.trim() : '';
  const nextPosition = coverPosition.trim() || '50% 50%';
  const now = new Date().toISOString();

  let syncedToDatabase = true;
  const { error } = await supabase
    .from('study_groups')
    .update({ cover_url: nextCover, cover_position: nextPosition, updated_at: now })
    .eq('id', groupId);

  if (error) {
    if (isMissingColumnError(error, 'cover_position')) {
      const fallbackRes = await supabase
        .from('study_groups')
        .update({ cover_url: nextCover, updated_at: now })
        .eq('id', groupId);
      syncedToDatabase = false;
      if (
        fallbackRes.error &&
        !isMissingOrDeniedTable(fallbackRes.error) &&
        !isMissingColumnError(fallbackRes.error, 'cover_url')
      ) {
        throw new Error(fallbackRes.error.message);
      }
    } else if (isMissingOrDeniedTable(error) || isMissingColumnError(error, 'cover_url')) {
      syncedToDatabase = false;
    } else {
      throw new Error(error.message);
    }
  }

  const groups = readLocal<StudyGroupRecord[]>(LOCAL_KEYS.groups, []);
  const updated = groups.map((g) =>
    g.id === groupId
      ? { ...g, cover_url: nextCover, cover_position: nextPosition, updated_at: now }
      : g,
  );
  writeLocal(LOCAL_KEYS.groups, updated);
  return { syncedToDatabase };
}

export async function fetchGroupWorkspaceDetails(groupId: string): Promise<{
  posts: GroupPostRecord[];
  materials: GroupSharedMaterialRecord[];
  chats: GroupChatMessageRecord[];
}> {
  const [postsRes, matsRes, chatsRes] = await Promise.all([
    supabase
      .from('group_posts')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(80),
    supabase
      .from('group_shared_materials')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(60),
    supabase
      .from('group_chat_messages')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: true })
      .limit(120),
  ]);

  if (postsRes.error) {
    if (isMissingOrDeniedTable(postsRes.error)) {
      return {
        posts: readLocal<GroupPostRecord[]>(LOCAL_KEYS.groupPosts, []).filter(
          (p) => p.group_id === groupId,
        ),
        materials: readLocal<GroupSharedMaterialRecord[]>(LOCAL_KEYS.groupMaterials, []).filter(
          (m) => m.group_id === groupId,
        ),
        chats: readLocal<GroupChatMessageRecord[]>(LOCAL_KEYS.groupChats, []).filter(
          (c) => c.group_id === groupId,
        ),
      };
    }
    throw new Error(postsRes.error.message);
  }

  return {
    posts: (postsRes.data ?? []) as GroupPostRecord[],
    materials: (matsRes.data ?? []) as GroupSharedMaterialRecord[],
    chats: (chatsRes.data ?? []) as GroupChatMessageRecord[],
  };
}

export async function createGroupPost(input: {
  groupId: string;
  userId: string;
  authorName: string;
  authorAvatar: string;
  body: string;
  attachmentTitle?: string;
  attachmentUrl?: string;
}): Promise<GroupPostRecord> {
  const now = new Date().toISOString();
  const payload = {
    group_id: input.groupId,
    user_id: input.userId,
    author_name: input.authorName,
    author_avatar: input.authorAvatar,
    body: input.body.trim().slice(0, 2000),
    attachment_title: (input.attachmentTitle || '').trim().slice(0, 120),
    attachment_url: (input.attachmentUrl || '').trim().slice(0, 500),
  };

  const { data, error } = await supabase
    .from('group_posts')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localItem: GroupPostRecord = { id: makeId(), ...payload, created_at: now };
      writeLocal(LOCAL_KEYS.groupPosts, [
        localItem,
        ...readLocal<GroupPostRecord[]>(LOCAL_KEYS.groupPosts, []),
      ]);
      return localItem;
    }
    throw new Error(error.message);
  }
  return data as GroupPostRecord;
}

export async function deleteGroupPost(postId: string): Promise<void> {
  const { error } = await supabase.from('group_posts').delete().eq('id', postId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.groupPosts,
    readLocal<GroupPostRecord[]>(LOCAL_KEYS.groupPosts, []).filter((p) => p.id !== postId),
  );
}

export async function shareGroupMaterial(input: {
  groupId: string;
  userId: string;
  sharerName: string;
  materialType: GroupSharedMaterialRecord['material_type'];
  title: string;
  summary: string;
  materialUrl?: string;
}): Promise<GroupSharedMaterialRecord> {
  const now = new Date().toISOString();
  const payload = {
    group_id: input.groupId,
    user_id: input.userId,
    sharer_name: input.sharerName,
    material_type: input.materialType,
    title: input.title.trim().slice(0, 120),
    summary: input.summary.trim().slice(0, 600),
    material_url: (input.materialUrl || '').trim().slice(0, 500),
  };

  const { data, error } = await supabase
    .from('group_shared_materials')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localItem: GroupSharedMaterialRecord = {
        id: makeId(),
        ...payload,
        created_at: now,
      };
      writeLocal(LOCAL_KEYS.groupMaterials, [
        localItem,
        ...readLocal<GroupSharedMaterialRecord[]>(LOCAL_KEYS.groupMaterials, []),
      ]);
      return localItem;
    }
    throw new Error(error.message);
  }
  return data as GroupSharedMaterialRecord;
}

export async function deleteGroupMaterial(materialId: string): Promise<void> {
  const { error } = await supabase
    .from('group_shared_materials')
    .delete()
    .eq('id', materialId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.groupMaterials,
    readLocal<GroupSharedMaterialRecord[]>(LOCAL_KEYS.groupMaterials, []).filter(
      (m) => m.id !== materialId,
    ),
  );
}

export async function sendGroupChatMessage(input: {
  groupId: string;
  userId: string;
  senderName: string;
  senderAvatar: string;
  body: string;
}): Promise<GroupChatMessageRecord> {
  const now = new Date().toISOString();
  const payload = {
    group_id: input.groupId,
    user_id: input.userId,
    sender_name: input.senderName,
    sender_avatar: input.senderAvatar,
    body: input.body.trim().slice(0, 1000),
  };

  const { data, error } = await supabase
    .from('group_chat_messages')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localItem: GroupChatMessageRecord = { id: makeId(), ...payload, created_at: now };
      writeLocal(LOCAL_KEYS.groupChats, [
        ...readLocal<GroupChatMessageRecord[]>(LOCAL_KEYS.groupChats, []),
        localItem,
      ]);
      return localItem;
    }
    throw new Error(error.message);
  }
  return data as GroupChatMessageRecord;
}

// ============================================================================
// 2. Events & Campus Calendar + Automatic Reminder Notifications
// ============================================================================

export async function fetchCampusEventsBundle(): Promise<{
  events: CampusEventRecord[];
  rsvps: EventRsvpRecord[];
}> {
  const { data: eventData, error: eventErr } = await supabase
    .from('campus_events')
    .select('*')
    .order('starts_at', { ascending: true })
    .limit(120);

  if (eventErr) {
    if (isMissingOrDeniedTable(eventErr)) {
      return {
        events: readLocal<CampusEventRecord[]>(LOCAL_KEYS.events, []),
        rsvps: readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []),
      };
    }
    throw new Error(eventErr.message);
  }

  const { data: rsvpData, error: rsvpErr } = await supabase
    .from('event_rsvps')
    .select('*')
    .limit(1500);

  if (rsvpErr && !isMissingOrDeniedTable(rsvpErr)) {
    throw new Error(rsvpErr.message);
  }

  const localEvents = readLocal<CampusEventRecord[]>(LOCAL_KEYS.events, []);
  const localByEventId = new Map(localEvents.map((e) => [e.id, e]));

  const events = ((eventData ?? []) as CampusEventRecord[]).map((row) => {
    const localMatch = localByEventId.get(row.id);
    const hasPhotoCol = typeof row.photo_url === 'string';
    return {
      ...row,
      photo_url: hasPhotoCol ? row.photo_url : localMatch?.photo_url ?? '',
    };
  });
  const rsvps = (rsvpData ?? []) as EventRsvpRecord[];
  writeLocal(LOCAL_KEYS.events, events);
  writeLocal(LOCAL_KEYS.rsvps, rsvps);
  return { events, rsvps };
}

export async function createCampusEvent(input: {
  creatorId: string;
  creatorName: string;
  creatorAvatar: string;
  title: string;
  description: string;
  category: string;
  startsAt: string;
  endsAt?: string | null;
  location: string;
  isOnline: boolean;
  bannerTone: CampusEventRecord['banner_tone'];
  photoUrl?: string;
}): Promise<CampusEventRecord> {
  const now = new Date().toISOString();
  const cleanPhotoUrl = (input.photoUrl || '').trim();
  const basePayload = {
    creator_id: input.creatorId,
    creator_name: input.creatorName,
    creator_avatar: input.creatorAvatar,
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 1200),
    category: input.category,
    starts_at: input.startsAt,
    ends_at: input.endsAt || null,
    location: input.location.trim().slice(0, 140),
    is_online: input.isOnline,
    banner_tone: input.bannerTone,
  };
  const payload = cleanPhotoUrl ? { ...basePayload, photo_url: cleanPhotoUrl } : basePayload;

  let { data, error } = await supabase
    .from('campus_events')
    .insert(payload)
    .select('*')
    .single();

  if (error && cleanPhotoUrl && isMissingColumnError(error, 'photo_url')) {
    const fallbackRes = await supabase
      .from('campus_events')
      .insert(basePayload)
      .select('*')
      .single();
    data = fallbackRes.data;
    error = fallbackRes.error;
  }

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localItem: CampusEventRecord = {
        id: makeId(),
        ...basePayload,
        photo_url: cleanPhotoUrl,
        created_at: now,
        updated_at: now,
      };
      writeLocal(LOCAL_KEYS.events, [
        ...readLocal<CampusEventRecord[]>(LOCAL_KEYS.events, []),
        localItem,
      ]);
      return localItem;
    }
    throw new Error(error.message);
  }
  const saved: CampusEventRecord = {
    ...(data as CampusEventRecord),
    photo_url:
      typeof (data as CampusEventRecord).photo_url === 'string'
        ? (data as CampusEventRecord).photo_url
        : cleanPhotoUrl,
  };
  writeLocal(LOCAL_KEYS.events, [
    ...readLocal<CampusEventRecord[]>(LOCAL_KEYS.events, []).filter((e) => e.id !== saved.id),
    saved,
  ]);
  return saved;
}

export async function deleteCampusEvent(eventId: string): Promise<void> {
  const { error } = await supabase.from('campus_events').delete().eq('id', eventId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.events,
    readLocal<CampusEventRecord[]>(LOCAL_KEYS.events, []).filter((e) => e.id !== eventId),
  );
  writeLocal(
    LOCAL_KEYS.rsvps,
    readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []).filter((r) => r.event_id !== eventId),
  );
}

export async function setEventRsvp(input: {
  eventId: string;
  eventTitle: string;
  eventStartsAt: string;
  userId: string;
  userName: string;
  userAvatar: string;
  status: EventRsvpStatus | null;
}): Promise<EventRsvpRecord | null> {
  if (!input.status) {
    const { error } = await supabase
      .from('event_rsvps')
      .delete()
      .eq('event_id', input.eventId)
      .eq('user_id', input.userId);
    if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
    writeLocal(
      LOCAL_KEYS.rsvps,
      readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []).filter(
        (r) => !(r.event_id === input.eventId && r.user_id === input.userId),
      ),
    );
    return null;
  }

  const now = new Date().toISOString();
  const payload = {
    event_id: input.eventId,
    user_id: input.userId,
    user_name: input.userName,
    user_avatar: input.userAvatar,
    status: input.status,
  };

  const { data, error } = await supabase
    .from('event_rsvps')
    .upsert(payload, { onConflict: 'event_id,user_id' })
    .select('*')
    .single();

  let saved: EventRsvpRecord;
  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const prev = readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []).filter(
      (r) => !(r.event_id === input.eventId && r.user_id === input.userId),
    );
    saved = { id: makeId(), ...payload, created_at: now };
    writeLocal(LOCAL_KEYS.rsvps, [saved, ...prev]);
  } else {
    saved = data as EventRsvpRecord;
  }

  // Automatic Event Reminder Notification check when user RSVPs
  const startMs = new Date(input.eventStartsAt).getTime();
  const hoursUntil = (startMs - Date.now()) / (1000 * 60 * 60);
  if (Number.isFinite(hoursUntil) && hoursUntil >= -1 && hoursUntil <= 48) {
    void triggerSingleEventReminderNotification(input.userId, input.userName, input.userAvatar, {
      id: input.eventId,
      title: input.eventTitle,
      startsAt: input.eventStartsAt,
    });
  }

  emitBadgeMetricsUpdated(input.userId);
  return saved;
}

export async function triggerSingleEventReminderNotification(
  userId: string,
  userName: string,
  userAvatar: string,
  event: { id: string; title: string; startsAt: string },
): Promise<boolean> {
  const dedupeKey = `${LOCAL_KEYS.eventReminderPrefix}${userId}_${event.id}`;
  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(dedupeKey)) return false;
      window.localStorage.setItem(dedupeKey, new Date().toISOString());
    } catch {
      // Continue
    }
  }
  const whenLabel = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(event.startsAt));

  await createNotification({
    recipientId: userId,
    actorId: userId,
    actorName: userName,
    actorAvatar: userAvatar,
    isAnonymous: false,
    type: 'event_reminder',
    entityId: event.id,
    title: `Upcoming Event: ${event.title}`,
    body: `Reminder for your RSVP — starts ${whenLabel}.`,
  });
  return true;
}

export async function syncUpcomingEventReminders(
  userId: string,
  userName: string,
  userAvatar: string,
): Promise<number> {
  const { events, rsvps } = await fetchCampusEventsBundle();
  const myEventIds = new Set(
    rsvps.filter((r) => r.user_id === userId).map((r) => r.event_id),
  );
  let sent = 0;
  for (const ev of events) {
    if (!myEventIds.has(ev.id)) continue;
    const hoursUntil = (new Date(ev.starts_at).getTime() - Date.now()) / (1000 * 60 * 60);
    if (hoursUntil >= -1 && hoursUntil <= 24) {
      const ok = await triggerSingleEventReminderNotification(userId, userName, userAvatar, {
        id: ev.id,
        title: ev.title,
        startsAt: ev.starts_at,
      });
      if (ok) sent += 1;
    }
  }
  return sent;
}

// ============================================================================
// 3. Profile Wall & Anonymous Q&A (AMA Inbox)
// ============================================================================

export async function fetchProfileWallPosts(
  targetUserId: string,
): Promise<ProfileWallPostRecord[]> {
  const { data, error } = await supabase
    .from('profile_wall_posts')
    .select('*')
    .eq('target_user_id', targetUserId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      return readLocal<ProfileWallPostRecord[]>(LOCAL_KEYS.wallPosts, []).filter(
        (w) => w.target_user_id === targetUserId,
      );
    }
    throw new Error(error.message);
  }
  return (data ?? []) as ProfileWallPostRecord[];
}

export async function createProfileWallPost(input: {
  targetUserId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  body: string;
}): Promise<ProfileWallPostRecord> {
  const now = new Date().toISOString();
  const payload = {
    target_user_id: input.targetUserId,
    author_id: input.authorId,
    author_name: input.authorName,
    author_avatar: input.authorAvatar,
    body: input.body.trim().slice(0, 1000),
  };

  const { data, error } = await supabase
    .from('profile_wall_posts')
    .insert(payload)
    .select('*')
    .single();

  let saved: ProfileWallPostRecord;
  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    saved = { id: makeId(), ...payload, created_at: now };
    writeLocal(LOCAL_KEYS.wallPosts, [
      saved,
      ...readLocal<ProfileWallPostRecord[]>(LOCAL_KEYS.wallPosts, []),
    ]);
  } else {
    saved = data as ProfileWallPostRecord;
  }

  if (input.targetUserId !== input.authorId) {
    void createNotification({
      recipientId: input.targetUserId,
      actorId: input.authorId,
      actorName: input.authorName,
      actorAvatar: input.authorAvatar,
      isAnonymous: false,
      type: 'wall_post',
      entityId: input.targetUserId,
      title: `${input.authorName} wrote on your Profile Wall`,
      body: payload.body.slice(0, 140),
    });
  }

  emitBadgeMetricsUpdated(input.authorId);
  return saved;
}

export async function deleteProfileWallPost(postId: string): Promise<void> {
  const { error } = await supabase.from('profile_wall_posts').delete().eq('id', postId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.wallPosts,
    readLocal<ProfileWallPostRecord[]>(LOCAL_KEYS.wallPosts, []).filter((p) => p.id !== postId),
  );
}

export async function fetchProfileQaData(
  targetUserId: string,
  viewerUserId: string,
): Promise<{
  settings: ProfileQaSettingsRecord;
  questions: ProfileQaQuestionRecord[];
}> {
  const defaultSettings: ProfileQaSettingsRecord = {
    user_id: targetUserId,
    ama_enabled: true,
    ama_prompt: 'Ask me anything anonymously!',
    updated_at: new Date().toISOString(),
  };

  const { data: settingsData, error: settingsErr } = await supabase
    .from('profile_qa_settings')
    .select('*')
    .eq('user_id', targetUserId)
    .maybeSingle();

  if (settingsErr && isMissingOrDeniedTable(settingsErr)) {
    const allSettings = readLocal<Record<string, ProfileQaSettingsRecord>>(
      LOCAL_KEYS.qaSettings,
      {},
    );
    const allQuestions = readLocal<ProfileQaQuestionRecord[]>(LOCAL_KEYS.qaQuestions, []).filter(
      (q) =>
        q.target_user_id === targetUserId &&
        (targetUserId === viewerUserId || Boolean(q.answered_at)),
    );
    return {
      settings: allSettings[targetUserId] ?? defaultSettings,
      questions: allQuestions,
    };
  }

  const { data: questionsData, error: qErr } = await supabase
    .from('profile_qa_questions')
    .select('*')
    .eq('target_user_id', targetUserId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (qErr && !isMissingOrDeniedTable(qErr)) {
    throw new Error(qErr.message);
  }

  const filteredQuestions = ((questionsData ?? []) as ProfileQaQuestionRecord[]).filter(
    (q) => targetUserId === viewerUserId || Boolean(q.answered_at),
  );

  return {
    settings: (settingsData as ProfileQaSettingsRecord | null) ?? defaultSettings,
    questions: filteredQuestions,
  };
}

export async function updateProfileQaSettings(input: {
  userId: string;
  amaEnabled: boolean;
  amaPrompt: string;
}): Promise<ProfileQaSettingsRecord> {
  const now = new Date().toISOString();
  const payload: ProfileQaSettingsRecord = {
    user_id: input.userId,
    ama_enabled: input.amaEnabled,
    ama_prompt: input.amaPrompt.trim().slice(0, 140) || 'Ask me anything anonymously!',
    updated_at: now,
  };

  const { data, error } = await supabase
    .from('profile_qa_settings')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const prev = readLocal<Record<string, ProfileQaSettingsRecord>>(LOCAL_KEYS.qaSettings, {});
    prev[input.userId] = payload;
    writeLocal(LOCAL_KEYS.qaSettings, prev);
    return payload;
  }

  return data as ProfileQaSettingsRecord;
}

export async function sendAnonymousQaQuestion(input: {
  targetUserId: string;
  senderId: string;
  questionText: string;
}): Promise<ProfileQaQuestionRecord> {
  const now = new Date().toISOString();
  const payload = {
    target_user_id: input.targetUserId,
    sender_id: input.senderId,
    question_text: input.questionText.trim().slice(0, 500),
    answer_text: '',
    published_to: null,
    answered_at: null,
  };

  const { data, error } = await supabase
    .from('profile_qa_questions')
    .insert(payload)
    .select('*')
    .single();

  let saved: ProfileQaQuestionRecord;
  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    saved = { id: makeId(), ...payload, created_at: now };
    writeLocal(LOCAL_KEYS.qaQuestions, [
      saved,
      ...readLocal<ProfileQaQuestionRecord[]>(LOCAL_KEYS.qaQuestions, []),
    ]);
  } else {
    saved = data as ProfileQaQuestionRecord;
  }

  if (input.targetUserId !== input.senderId) {
    void createNotification({
      recipientId: input.targetUserId,
      actorId: input.senderId,
      actorName: 'Anonymous',
      actorAvatar: '',
      isAnonymous: true,
      type: 'ama_question',
      entityId: input.targetUserId,
      title: 'New Anonymous Question in your AMA Inbox',
      body: payload.question_text.slice(0, 140),
    });
  }

  return saved;
}

export async function answerQaQuestion(input: {
  questionId: string;
  targetUserId: string;
  answerText: string;
  publishedTo: 'feed' | 'story' | 'profile';
}): Promise<ProfileQaQuestionRecord | null> {
  const now = new Date().toISOString();
  const cleanAnswer = input.answerText.trim().slice(0, 1200);

  const { data, error } = await supabase
    .from('profile_qa_questions')
    .update({
      answer_text: cleanAnswer,
      published_to: input.publishedTo,
      answered_at: now,
    })
    .eq('id', input.questionId)
    .eq('target_user_id', input.targetUserId)
    .select('*')
    .maybeSingle();

  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const prev = readLocal<ProfileQaQuestionRecord[]>(LOCAL_KEYS.qaQuestions, []);
    let updatedItem: ProfileQaQuestionRecord | null = null;
    const next = prev.map((q) => {
      if (q.id !== input.questionId) return q;
      updatedItem = {
        ...q,
        answer_text: cleanAnswer,
        published_to: input.publishedTo,
        answered_at: now,
      };
      return updatedItem;
    });
    writeLocal(LOCAL_KEYS.qaQuestions, next);
    emitBadgeMetricsUpdated(input.targetUserId);
    return updatedItem;
  }

  emitBadgeMetricsUpdated(input.targetUserId);
  return (data as ProfileQaQuestionRecord | null) ?? null;
}

export async function deleteQaQuestion(questionId: string): Promise<void> {
  const { error } = await supabase.from('profile_qa_questions').delete().eq('id', questionId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.qaQuestions,
    readLocal<ProfileQaQuestionRecord[]>(LOCAL_KEYS.qaQuestions, []).filter(
      (q) => q.id !== questionId,
    ),
  );
}

// ============================================================================
// 4. Peer Tutoring & Notes Exchange
// ============================================================================

export async function fetchTutoringBundle(): Promise<{
  listings: TutoringListingRecord[];
  reviews: TutoringReviewRecord[];
}> {
  const { data: listData, error: listErr } = await supabase
    .from('tutoring_listings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (listErr) {
    if (isMissingOrDeniedTable(listErr)) {
      return {
        listings: readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []),
        reviews: readLocal<TutoringReviewRecord[]>(LOCAL_KEYS.tutoringReviews, []),
      };
    }
    throw new Error(listErr.message);
  }

  const { data: revData, error: revErr } = await supabase
    .from('tutoring_reviews')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);

  if (revErr && !isMissingOrDeniedTable(revErr)) {
    throw new Error(revErr.message);
  }

  const listings = (listData ?? []) as TutoringListingRecord[];
  const reviews = (revData ?? []) as TutoringReviewRecord[];
  writeLocal(LOCAL_KEYS.tutoring, listings);
  writeLocal(LOCAL_KEYS.tutoringReviews, reviews);
  return { listings, reviews };
}

export async function createTutoringListing(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  listingType: TutoringListingType;
  subject: string;
  title: string;
  description: string;
  availability: string;
  noteUrl?: string;
  isVerifiedNotes?: boolean;
}): Promise<TutoringListingRecord> {
  const now = new Date().toISOString();
  const payload = {
    user_id: input.userId,
    author_name: input.authorName,
    author_avatar: input.authorAvatar,
    listing_type: input.listingType,
    subject: input.subject,
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 1000),
    availability: input.availability.trim().slice(0, 100),
    note_url: (input.noteUrl || '').trim().slice(0, 500),
    is_verified_notes: Boolean(input.isVerifiedNotes),
  };

  const { data, error } = await supabase
    .from('tutoring_listings')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const localItem: TutoringListingRecord = {
      id: makeId(),
      ...payload,
      created_at: now,
      updated_at: now,
    };
    writeLocal(LOCAL_KEYS.tutoring, [
      localItem,
      ...readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []),
    ]);
    emitBadgeMetricsUpdated(input.userId);
    return localItem;
  }
  emitBadgeMetricsUpdated(input.userId);
  return data as TutoringListingRecord;
}

export async function deleteTutoringListing(listingId: string): Promise<void> {
  const { error } = await supabase.from('tutoring_listings').delete().eq('id', listingId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.tutoring,
    readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []).filter((l) => l.id !== listingId),
  );
  writeLocal(
    LOCAL_KEYS.tutoringReviews,
    readLocal<TutoringReviewRecord[]>(LOCAL_KEYS.tutoringReviews, []).filter(
      (r) => r.listing_id !== listingId,
    ),
  );
}

export async function adminToggleTutoringVerifiedNotes(
  listingId: string,
  nextVerified: boolean,
): Promise<TutoringListingRecord | null> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('tutoring_listings')
    .update({ is_verified_notes: nextVerified, updated_at: now })
    .eq('id', listingId)
    .select('*')
    .maybeSingle();

  if (error && !isMissingOrDeniedTable(error)) {
    throw new Error(error.message);
  }

  let updatedLocal: TutoringListingRecord | null = null;
  const prev = readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []);
  const nextList = prev.map((item) => {
    if (item.id !== listingId) return item;
    updatedLocal = { ...item, is_verified_notes: nextVerified, updated_at: now };
    return updatedLocal;
  });
  writeLocal(LOCAL_KEYS.tutoring, nextList);

  return (data as TutoringListingRecord | null) ?? updatedLocal;
}

export async function createTutoringReview(input: {
  listingId: string;
  reviewerId: string;
  reviewerName: string;
  rating: number;
  comment: string;
}): Promise<TutoringReviewRecord> {
  const now = new Date().toISOString();
  const payload = {
    listing_id: input.listingId,
    reviewer_id: input.reviewerId,
    reviewer_name: input.reviewerName,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    comment: input.comment.trim().slice(0, 400),
  };

  const { data, error } = await supabase
    .from('tutoring_reviews')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const localItem: TutoringReviewRecord = { id: makeId(), ...payload, created_at: now };
    writeLocal(LOCAL_KEYS.tutoringReviews, [
      localItem,
      ...readLocal<TutoringReviewRecord[]>(LOCAL_KEYS.tutoringReviews, []),
    ]);
    return localItem;
  }
  return data as TutoringReviewRecord;
}

// ============================================================================
// 4B. Research Hub & Volunteer Recruitment
// ============================================================================

function normalizeResearchPost(row: ResearchPostRecord): ResearchPostRecord {
  return {
    ...row,
    post_type: (row.post_type || 'volunteer') as ResearchPostType,
    status: (row.status || 'open') as ResearchStatus,
    target_participants: row.target_participants || '',
    compensation_note: row.compensation_note || '',
    external_link: row.external_link || '',
    media: Array.isArray(row.media) ? row.media : [],
  };
}

export async function fetchResearchBundle(): Promise<{
  posts: ResearchPostRecord[];
  responses: ResearchResponseRecord[];
  setupMissing: boolean;
}> {
  const { data: postData, error: postErr } = await supabase
    .from('research_posts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(120);

  if (postErr) {
    if (isMissingOrDeniedTable(postErr)) {
      return {
        posts: readLocal<ResearchPostRecord[]>(LOCAL_KEYS.researchPosts, []).map(
          normalizeResearchPost,
        ),
        responses: readLocal<ResearchResponseRecord[]>(LOCAL_KEYS.researchResponses, []),
        setupMissing: true,
      };
    }
    throw new Error(postErr.message);
  }

  const { data: respData, error: respErr } = await supabase
    .from('research_responses')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(600);

  if (respErr && !isMissingOrDeniedTable(respErr)) {
    throw new Error(respErr.message);
  }

  const posts = ((postData ?? []) as ResearchPostRecord[]).map(normalizeResearchPost);
  const responses = (respData ?? []) as ResearchResponseRecord[];
  writeLocal(LOCAL_KEYS.researchPosts, posts);
  writeLocal(LOCAL_KEYS.researchResponses, responses);
  return { posts, responses, setupMissing: false };
}

export async function createResearchPost(input: {
  userId: string;
  authorName: string;
  authorAvatar: string;
  postType: ResearchPostType;
  field: string;
  title: string;
  description: string;
  targetParticipants?: string;
  compensationNote?: string;
  externalLink?: string;
  media?: ResearchMediaItem[];
}): Promise<ResearchPostRecord> {
  const now = new Date().toISOString();
  const payload = {
    user_id: input.userId,
    author_name: input.authorName,
    author_avatar: input.authorAvatar,
    post_type: input.postType,
    field: input.field,
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 2000),
    target_participants: (input.targetParticipants || '').trim().slice(0, 120),
    compensation_note: (input.compensationNote || '').trim().slice(0, 140),
    external_link: (input.externalLink || '').trim().slice(0, 500),
    media: Array.isArray(input.media) ? input.media : [],
    status: 'open' as ResearchStatus,
  };

  const { data, error } = await supabase
    .from('research_posts')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    const localItem: ResearchPostRecord = {
      id: makeId(),
      ...payload,
      created_at: now,
      updated_at: now,
    };
    writeLocal(LOCAL_KEYS.researchPosts, [
      localItem,
      ...readLocal<ResearchPostRecord[]>(LOCAL_KEYS.researchPosts, []),
    ]);
    return localItem;
  }

  return normalizeResearchPost(data as ResearchPostRecord);
}

export async function updateResearchPostStatus(
  researchId: string,
  nextStatus: ResearchStatus,
): Promise<ResearchPostRecord | null> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('research_posts')
    .update({ status: nextStatus, updated_at: now })
    .eq('id', researchId)
    .select('*')
    .maybeSingle();

  if (error && !isMissingOrDeniedTable(error)) {
    throw new Error(error.message);
  }

  let updatedLocal: ResearchPostRecord | null = null;
  const prev = readLocal<ResearchPostRecord[]>(LOCAL_KEYS.researchPosts, []);
  const nextList = prev.map((item) => {
    if (item.id !== researchId) return item;
    updatedLocal = { ...item, status: nextStatus, updated_at: now };
    return updatedLocal;
  });
  writeLocal(LOCAL_KEYS.researchPosts, nextList);

  return data ? normalizeResearchPost(data as ResearchPostRecord) : updatedLocal;
}

export async function deleteResearchPost(researchId: string): Promise<void> {
  const { error } = await supabase.from('research_posts').delete().eq('id', researchId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.researchPosts,
    readLocal<ResearchPostRecord[]>(LOCAL_KEYS.researchPosts, []).filter(
      (p) => p.id !== researchId,
    ),
  );
  writeLocal(
    LOCAL_KEYS.researchResponses,
    readLocal<ResearchResponseRecord[]>(LOCAL_KEYS.researchResponses, []).filter(
      (r) => r.research_id !== researchId,
    ),
  );
}

export async function submitResearchResponse(input: {
  researchId: string;
  researchTitle: string;
  researchAuthorId: string;
  userId: string;
  responderName: string;
  responderAvatar: string;
  responseType: 'volunteer' | 'feedback';
  message: string;
}): Promise<ResearchResponseRecord> {
  const now = new Date().toISOString();
  const payload = {
    research_id: input.researchId,
    user_id: input.userId,
    responder_name: input.responderName,
    responder_avatar: input.responderAvatar,
    response_type: input.responseType,
    message: input.message.trim().slice(0, 600),
  };

  const { data, error } = await supabase
    .from('research_responses')
    .insert(payload)
    .select('*')
    .single();

  let saved: ResearchResponseRecord;
  if (error) {
    if (!isMissingOrDeniedTable(error)) throw new Error(error.message);
    saved = { id: makeId(), ...payload, created_at: now };
    writeLocal(LOCAL_KEYS.researchResponses, [
      saved,
      ...readLocal<ResearchResponseRecord[]>(LOCAL_KEYS.researchResponses, []),
    ]);
  } else {
    saved = data as ResearchResponseRecord;
  }

  if (input.researchAuthorId !== input.userId) {
    void createNotification({
      recipientId: input.researchAuthorId,
      actorId: input.userId,
      actorName: input.responderName,
      actorAvatar: input.responderAvatar,
      isAnonymous: false,
      type: 'research_activity',
      entityId: input.researchId,
      title:
        input.responseType === 'volunteer'
          ? `${input.responderName} volunteered for "${input.researchTitle}"`
          : `${input.responderName} replied on "${input.researchTitle}"`,
      body: payload.message || 'Check the Research Hub to connect or follow up.',
    });
  }

  return saved;
}

export async function deleteResearchResponse(responseId: string): Promise<void> {
  const { error } = await supabase.from('research_responses').delete().eq('id', responseId);
  if (error && !isMissingOrDeniedTable(error)) throw new Error(error.message);
  writeLocal(
    LOCAL_KEYS.researchResponses,
    readLocal<ResearchResponseRecord[]>(LOCAL_KEYS.researchResponses, []).filter(
      (r) => r.id !== responseId,
    ),
  );
}

// ============================================================================
// 5. Activity Streaks & Achievement Badges
// ============================================================================

export function recordAndGetDailyStreak(userId: string): number {
  if (typeof window === 'undefined' || !userId) return 1;
  const key = `${LOCAL_KEYS.streakPrefix}${userId}`;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  const saved = readLocal<{ lastDate: string; streak: number } | null>(key, null);
  if (!saved) {
    writeLocal(key, { lastDate: today, streak: 1 });
    emitBadgeMetricsUpdated(userId);
    return 1;
  }
  if (saved.lastDate === today) {
    return Math.max(1, saved.streak);
  }
  if (saved.lastDate === yesterday) {
    const next = Math.max(1, saved.streak) + 1;
    writeLocal(key, { lastDate: today, streak: next });
    emitBadgeMetricsUpdated(userId);
    return next;
  }
  writeLocal(key, { lastDate: today, streak: 1 });
  emitBadgeMetricsUpdated(userId);
  return 1;
}

export const EMPTY_USER_BADGE_METRICS: UserBadgeMetrics = {
  lostFoundCount: 0,
  worldChatCount: 0,
  suggestionsCount: 0,
  pollsCount: 0,
  confessionsCount: 0,
  marketplaceCount: 0,
  notesCount: 0,
  wallPostsWrittenCount: 0,
  amaAnsweredCount: 0,
  groupsCount: 0,
  eventsCount: 0,
  tutoringCount: 0,
  updatedAt: '',
};

async function safeHeadCount(
  table: string,
  column: string,
  userId: string,
  extraNotNullColumn?: string,
): Promise<number> {
  try {
    let query = supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq(column, userId);
    if (extraNotNullColumn) {
      query = query.not(extraNotNullColumn, 'is', null);
    }
    const res = await query;
    return res.error ? 0 : res.count ?? 0;
  } catch {
    return 0;
  }
}

export async function fetchUserBadgeMetrics(userId: string): Promise<UserBadgeMetrics> {
  if (!userId) {
    return { ...EMPTY_USER_BADGE_METRICS, updatedAt: new Date().toISOString() };
  }

  const [
    lostFoundCount,
    worldChatCount,
    suggestionsCount,
    pollsCreatedCount,
    pollVotesCount,
    confessionsCount,
    marketplaceCount,
    notesCount,
    wallPostsWrittenCount,
    amaAnsweredCount,
    remoteGroupsCount,
    remoteEventsCount,
    remoteTutoringCount,
    remotePostsCount,
    remoteFollowersCount,
    remoteFollowingCount,
    remoteCommentsCount,
    remoteReactionsCount,
    remoteStoriesCount,
  ] = await Promise.all([
    safeHeadCount('lost_found_items', 'user_id', userId),
    safeHeadCount('world_chat_messages', 'user_id', userId),
    safeHeadCount('suggestions', 'user_id', userId),
    safeHeadCount('polls', 'user_id', userId),
    safeHeadCount('poll_votes', 'user_id', userId),
    safeHeadCount('confessions', 'user_id', userId),
    safeHeadCount('marketplace_items', 'user_id', userId),
    safeHeadCount('notes', 'user_id', userId),
    safeHeadCount('profile_wall_posts', 'author_id', userId),
    safeHeadCount('profile_qa_questions', 'target_user_id', userId, 'answered_at'),
    safeHeadCount('study_group_members', 'user_id', userId),
    safeHeadCount('event_rsvps', 'user_id', userId),
    safeHeadCount('tutoring_listings', 'user_id', userId),
    safeHeadCount('feed_posts', 'user_id', userId),
    safeHeadCount('user_follows', 'following_id', userId),
    safeHeadCount('user_follows', 'follower_id', userId),
    safeHeadCount('feed_comments', 'user_id', userId),
    safeHeadCount('feed_reactions', 'user_id', userId),
    safeHeadCount('user_stories', 'user_id', userId),
  ]);

  const localMembers = readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []).filter(
    (m) => m.user_id === userId,
  );
  const localRsvps = readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []).filter(
    (r) => r.user_id === userId,
  );
  const localTutoring = readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []).filter(
    (t) => t.user_id === userId,
  );
  const localWallWritten = readLocal<ProfileWallPostRecord[]>(LOCAL_KEYS.wallPosts, []).filter(
    (w) => w.author_id === userId,
  );
  const localQaAnswered = readLocal<ProfileQaQuestionRecord[]>(LOCAL_KEYS.qaQuestions, []).filter(
    (q) => q.target_user_id === userId && Boolean(q.answered_at),
  );

  return {
    lostFoundCount,
    worldChatCount,
    suggestionsCount,
    pollsCount: Math.max(pollsCreatedCount, pollsCreatedCount + (pollVotesCount > 0 ? 1 : 0)),
    confessionsCount,
    marketplaceCount,
    notesCount,
    wallPostsWrittenCount: Math.max(wallPostsWrittenCount, localWallWritten.length),
    amaAnsweredCount: Math.max(amaAnsweredCount, localQaAnswered.length),
    groupsCount: Math.max(remoteGroupsCount, localMembers.length),
    eventsCount: Math.max(remoteEventsCount, localRsvps.length),
    tutoringCount: Math.max(remoteTutoringCount, localTutoring.length),
    feedPostsCount: remotePostsCount,
    followersCount: remoteFollowersCount,
    followingCount: remoteFollowingCount,
    commentsCount: remoteCommentsCount,
    reactionsCount: remoteReactionsCount,
    storiesCount: remoteStoriesCount,
    updatedAt: new Date().toISOString(),
  };
}

const REALTIME_MILESTONE_TABLES = [
  'feed_posts',
  'feed_comments',
  'feed_reactions',
  'user_follows',
  'world_chat_messages',
  'lost_found_items',
  'marketplace_items',
  'suggestions',
  'polls',
  'poll_votes',
  'confessions',
  'notes',
  'user_stories',
  'study_group_members',
  'event_rsvps',
  'profile_wall_posts',
  'profile_qa_questions',
  'tutoring_listings',
] as const;

export function subscribeToRealtimeBadgeMetrics(
  userId: string,
  onMetrics: (metrics: UserBadgeMetrics) => void,
): () => void {
  if (!userId) return () => {};
  let active = true;
  let debounceTimer: number | null = null;

  const refresh = () => {
    void fetchUserBadgeMetrics(userId).then((metrics) => {
      if (active) onMetrics(metrics);
    });
  };

  const scheduleRefresh = () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      refresh();
    }, 240);
  };

  refresh();

  let channel = supabase.channel(`onewall-milestones-rt-${userId}-${Date.now()}`);
  for (const table of REALTIME_MILESTONE_TABLES) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        scheduleRefresh();
      },
    );
  }
  channel.subscribe();

  const handleCustomUpdate = (e: Event) => {
    const detail = (e as CustomEvent<{ userId?: string }>).detail;
    if (!detail?.userId || detail.userId === userId) {
      scheduleRefresh();
    }
  };

  const handleStorageUpdate = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith('onewall_')) {
      scheduleRefresh();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(BADGE_METRICS_UPDATED_EVENT, handleCustomUpdate);
    window.addEventListener('storage', handleStorageUpdate);
  }

  return () => {
    active = false;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener(BADGE_METRICS_UPDATED_EVENT, handleCustomUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    }
    void supabase.removeChannel(channel);
  };
}

export function buildAchievementBadges(params: {
  feedPostsCount: number;
  streakDays: number;
  metrics: UserBadgeMetrics;
  followersCount?: number;
  followingCount?: number;
  commentsCount?: number;
  reactionsCount?: number;
  storiesCount?: number;
}): AchievementBadgeItem[] {
  const m = params.metrics;
  const posts = Math.max(params.feedPostsCount, m.feedPostsCount ?? 0);
  const followers = Math.max(params.followersCount ?? 0, m.followersCount ?? 0);
  const following = Math.max(params.followingCount ?? 0, m.followingCount ?? 0);
  const comments = Math.max(params.commentsCount ?? 0, m.commentsCount ?? 0);
  const reactions = Math.max(params.reactionsCount ?? 0, m.reactionsCount ?? 0);
  const stories = Math.max(params.storiesCount ?? 0, m.storiesCount ?? 0);
  const studyTotal = m.groupsCount + m.tutoringCount + m.notesCount;
  const allAroundActivity =
    (posts > 0 ? 1 : 0) +
    (m.worldChatCount > 0 ? 1 : 0) +
    (studyTotal > 0 ? 1 : 0) +
    (m.pollsCount + m.confessionsCount > 0 ? 1 : 0) +
    (m.lostFoundCount + m.marketplaceCount + m.eventsCount > 0 ? 1 : 0);

  return [
    // ---- COMMUNITY ----
    {
      id: 'first_voice',
      title: 'First Voice',
      description: 'Publish your very first post on the ONEWALL Feed.',
      category: 'Community',
      tier: 'bronze',
      xp: 25,
      iconKey: 'megaphone',
      unlocked: posts >= 1,
      progressCurrent: Math.min(1, posts),
      progressTarget: 1,
      unitLabel: 'post',
    },
    {
      id: 'active_contributor',
      title: 'Wall Regular',
      description: 'Share 5 or more posts with the ONEWALL community.',
      category: 'Community',
      tier: 'silver',
      xp: 60,
      iconKey: 'award',
      unlocked: posts >= 5,
      progressCurrent: Math.min(5, posts),
      progressTarget: 5,
      unitLabel: 'posts',
    },
    {
      id: 'feed_chronicler',
      title: 'Wall Chronicler',
      description: 'Reach 15 public posts shared across the community feed.',
      category: 'Community',
      tier: 'gold',
      xp: 140,
      iconKey: 'crown',
      unlocked: posts >= 15,
      progressCurrent: Math.min(15, posts),
      progressTarget: 15,
      unitLabel: 'posts',
    },
    {
      id: 'world_chatter',
      title: 'World Chatter',
      description: 'Send 5 messages in ONEWALL World Chat.',
      category: 'Community',
      tier: 'bronze',
      xp: 30,
      iconKey: 'message',
      unlocked: m.worldChatCount >= 5,
      progressCurrent: Math.min(5, m.worldChatCount),
      progressTarget: 5,
      unitLabel: 'msgs',
    },
    {
      id: 'town_crier',
      title: 'Town Crier',
      description: 'Send 25 messages keeping World Chat lively and active.',
      category: 'Community',
      tier: 'silver',
      xp: 80,
      iconKey: 'message',
      unlocked: m.worldChatCount >= 25,
      progressCurrent: Math.min(25, m.worldChatCount),
      progressTarget: 25,
      unitLabel: 'msgs',
    },
    {
      id: 'world_chat_vip',
      title: 'Global Broadcaster',
      description: 'Send 75 messages in ONEWALL World Chat.',
      category: 'Community',
      tier: 'gold',
      xp: 160,
      iconKey: 'crown',
      unlocked: m.worldChatCount >= 75,
      progressCurrent: Math.min(75, m.worldChatCount),
      progressTarget: 75,
      unitLabel: 'msgs',
    },
    {
      id: 'lost_found_helper',
      title: 'Campus Helper',
      description: 'Post or help reunite an item in Lost & Found.',
      category: 'Community',
      tier: 'bronze',
      xp: 40,
      iconKey: 'compass',
      unlocked: m.lostFoundCount >= 1,
      progressCurrent: Math.min(1, m.lostFoundCount),
      progressTarget: 1,
      unitLabel: 'report',
    },
    {
      id: 'reunion_hero',
      title: 'Good Samaritan',
      description: 'Submit 3 Lost & Found reports for the community.',
      category: 'Community',
      tier: 'gold',
      xp: 110,
      iconKey: 'compass',
      unlocked: m.lostFoundCount >= 3,
      progressCurrent: Math.min(3, m.lostFoundCount),
      progressTarget: 3,
      unitLabel: 'reports',
    },
    {
      id: 'voice_of_campus',
      title: 'Idea Igniter',
      description: 'Drop at least 1 feature or campus idea in Suggestions.',
      category: 'Community',
      tier: 'bronze',
      xp: 35,
      iconKey: 'bulb',
      unlocked: m.suggestionsCount >= 1,
      progressCurrent: Math.min(1, m.suggestionsCount),
      progressTarget: 1,
      unitLabel: 'idea',
    },
    {
      id: 'poll_pioneer',
      title: 'Poll Maker',
      description: 'Create a community poll or cast votes in live polls.',
      category: 'Community',
      tier: 'bronze',
      xp: 35,
      iconKey: 'award',
      unlocked: m.pollsCount >= 1,
      progressCurrent: Math.min(1, m.pollsCount),
      progressTarget: 1,
      unitLabel: 'poll',
    },
    {
      id: 'secret_keeper',
      title: 'Midnight Whisper',
      description: 'Share an anonymous story on Confessions.',
      category: 'Community',
      tier: 'silver',
      xp: 50,
      iconKey: 'message',
      unlocked: m.confessionsCount >= 1,
      progressCurrent: Math.min(1, m.confessionsCount),
      progressTarget: 1,
      unitLabel: 'confession',
    },
    {
      id: 'all_rounder',
      title: 'ONEWALL Explorer',
      description: 'Stay active across 4+ areas: Feed, World Chat, Study, Polls/Confessions, or Campus.',
      category: 'Community',
      tier: 'platinum',
      xp: 200,
      iconKey: 'crown',
      unlocked: allAroundActivity >= 4,
      progressCurrent: Math.min(4, allAroundActivity),
      progressTarget: 4,
      unitLabel: 'hubs',
    },

    // ---- SOCIAL ----
    {
      id: 'circle_starter',
      title: 'Friendly Face',
      description: 'Follow 3 members to start building your circle.',
      category: 'Social',
      tier: 'bronze',
      xp: 25,
      iconKey: 'users',
      unlocked: following >= 3,
      progressCurrent: Math.min(3, following),
      progressTarget: 3,
      unitLabel: 'following',
    },
    {
      id: 'campus_connector',
      title: 'Campus Connector',
      description: 'Grow your audience to 5 followers on ONEWALL.',
      category: 'Social',
      tier: 'silver',
      xp: 75,
      iconKey: 'users',
      unlocked: followers >= 5,
      progressCurrent: Math.min(5, followers),
      progressTarget: 5,
      unitLabel: 'followers',
    },
    {
      id: 'community_magnet',
      title: 'Community Magnet',
      description: 'Reach 15 followers on your ONEWALL profile.',
      category: 'Social',
      tier: 'gold',
      xp: 160,
      iconKey: 'crown',
      unlocked: followers >= 15,
      progressCurrent: Math.min(15, followers),
      progressTarget: 15,
      unitLabel: 'followers',
    },
    {
      id: 'hype_reactor',
      title: 'Positive Vibes',
      description: 'Send 10 reactions across community Feed posts.',
      category: 'Social',
      tier: 'bronze',
      xp: 30,
      iconKey: 'heart',
      unlocked: reactions >= 10,
      progressCurrent: Math.min(10, reactions),
      progressTarget: 10,
      unitLabel: 'reactions',
    },
    {
      id: 'conversation_starter',
      title: 'Hype Builder',
      description: 'Leave 5 thoughtful comments on Feed posts.',
      category: 'Social',
      tier: 'bronze',
      xp: 35,
      iconKey: 'message',
      unlocked: comments >= 5,
      progressCurrent: Math.min(5, comments),
      progressTarget: 5,
      unitLabel: 'comments',
    },
    {
      id: 'wall_scribe',
      title: 'Wall Scribe',
      description: 'Sign 2 mutual friends’ Profile Walls.',
      category: 'Social',
      tier: 'silver',
      xp: 55,
      iconKey: 'pen',
      unlocked: m.wallPostsWrittenCount >= 2,
      progressCurrent: Math.min(2, m.wallPostsWrittenCount),
      progressTarget: 2,
      unitLabel: 'notes',
    },
    {
      id: 'storyteller',
      title: 'Storyteller',
      description: 'Share an ephemeral 24-hour Story on ONEWALL.',
      category: 'Social',
      tier: 'bronze',
      xp: 40,
      iconKey: 'camera',
      unlocked: stories >= 1,
      progressCurrent: Math.min(1, stories),
      progressTarget: 1,
      unitLabel: 'story',
    },
    {
      id: 'ama_host',
      title: 'Open Book',
      description: 'Answer 2 anonymous questions from your AMA Inbox.',
      category: 'Social',
      tier: 'silver',
      xp: 65,
      iconKey: 'help',
      unlocked: m.amaAnsweredCount >= 2,
      progressCurrent: Math.min(2, m.amaAnsweredCount),
      progressTarget: 2,
      unitLabel: 'answers',
    },

    // ---- STUDY ----
    {
      id: 'study_scholar',
      title: 'Study Scholar',
      description: 'Join a Study Circle, save study notes, or post tutoring help.',
      category: 'Study',
      tier: 'bronze',
      xp: 35,
      iconKey: 'book',
      unlocked: studyTotal >= 1,
      progressCurrent: Math.min(1, studyTotal),
      progressTarget: 1,
      unitLabel: 'item',
    },
    {
      id: 'circle_builder',
      title: 'Circle Builder',
      description: 'Join or create 2 Study Circles to collaborate with classmates.',
      category: 'Study',
      tier: 'silver',
      xp: 60,
      iconKey: 'users',
      unlocked: m.groupsCount >= 2,
      progressCurrent: Math.min(2, m.groupsCount),
      progressTarget: 2,
      unitLabel: 'circles',
    },
    {
      id: 'note_taker',
      title: 'Note Keeper',
      description: 'Save 3 personal notes in your ONEWALL Notes workspace.',
      category: 'Study',
      tier: 'silver',
      xp: 55,
      iconKey: 'pen',
      unlocked: m.notesCount >= 3,
      progressCurrent: Math.min(3, m.notesCount),
      progressTarget: 3,
      unitLabel: 'notes',
    },
    {
      id: 'campus_mentor',
      title: 'Peer Mentor',
      description: 'Publish 2 listings on the Peer Tutoring & Notes Exchange board.',
      category: 'Study',
      tier: 'gold',
      xp: 105,
      iconKey: 'award',
      unlocked: m.tutoringCount >= 2,
      progressCurrent: Math.min(2, m.tutoringCount),
      progressTarget: 2,
      unitLabel: 'listings',
    },

    // ---- MARKET & EVENTS ----
    {
      id: 'campus_merchant',
      title: 'Campus Merchant',
      description: 'List your first item or service in ONEWALL Marketplace.',
      category: 'Market',
      tier: 'bronze',
      xp: 45,
      iconKey: 'bag',
      unlocked: m.marketplaceCount >= 1,
      progressCurrent: Math.min(1, m.marketplaceCount),
      progressTarget: 1,
      unitLabel: 'listing',
    },
    {
      id: 'power_seller',
      title: 'Trusted Vendor',
      description: 'Publish 4 listings on the ONEWALL Marketplace.',
      category: 'Market',
      tier: 'gold',
      xp: 115,
      iconKey: 'bag',
      unlocked: m.marketplaceCount >= 4,
      progressCurrent: Math.min(4, m.marketplaceCount),
      progressTarget: 4,
      unitLabel: 'listings',
    },
    {
      id: 'event_goer',
      title: 'Event Goer',
      description: 'RSVP Going or Interested to 2 campus events.',
      category: 'Market',
      tier: 'silver',
      xp: 55,
      iconKey: 'calendar',
      unlocked: m.eventsCount >= 2,
      progressCurrent: Math.min(2, m.eventsCount),
      progressTarget: 2,
      unitLabel: 'RSVPs',
    },

    // ---- STREAK ----
    {
      id: 'streak_keeper',
      title: 'Streak Keeper',
      description: 'Visit ONEWALL for 3 consecutive days.',
      category: 'Streak',
      tier: 'bronze',
      xp: 40,
      iconKey: 'flame',
      unlocked: params.streakDays >= 3,
      progressCurrent: Math.min(3, params.streakDays),
      progressTarget: 3,
      unitLabel: 'days',
    },
    {
      id: 'week_warrior',
      title: 'Week Warrior',
      description: 'Keep your daily ONEWALL activity streak alive for 7 days.',
      category: 'Streak',
      tier: 'silver',
      xp: 95,
      iconKey: 'flame',
      unlocked: params.streakDays >= 7,
      progressCurrent: Math.min(7, params.streakDays),
      progressTarget: 7,
      unitLabel: 'days',
    },
    {
      id: 'monthly_devotee',
      title: 'Unstoppable Flame',
      description: 'Reach an extraordinary 30-day ONEWALL activity streak.',
      category: 'Streak',
      tier: 'platinum',
      xp: 260,
      iconKey: 'crown',
      unlocked: params.streakDays >= 30,
      progressCurrent: Math.min(30, params.streakDays),
      progressTarget: 30,
      unitLabel: 'days',
    },
  ];
}

const RANK_TITLES: ReadonlyArray<{ minLevel: number; title: string }> = [
  { minLevel: 10, title: 'ONEWALL Legend' },
  { minLevel: 8, title: 'Grandmaster' },
  { minLevel: 6, title: 'Campus Champion' },
  { minLevel: 4, title: 'Trailblazer' },
  { minLevel: 2, title: 'Active Member' },
  { minLevel: 1, title: 'Newcomer' },
];

export function computeMilestoneLevelSummary(
  badges: AchievementBadgeItem[],
): MilestoneLevelSummary {
  const unlocked = badges.filter((b) => b.unlocked);
  const totalXp = unlocked.reduce((sum, b) => sum + b.xp, 0);
  const xpPerLevel = 150;
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const currentLevelXp = totalXp % xpPerLevel;
  const nextLevelXp = xpPerLevel;
  const progressPct = Math.min(100, Math.round((currentLevelXp / nextLevelXp) * 100));
  const rankTitle =
    RANK_TITLES.find((r) => level >= r.minLevel)?.title ?? 'Newcomer';

  return {
    level,
    rankTitle,
    totalXp,
    currentLevelXp,
    nextLevelXp,
    progressPct,
    unlockedCount: unlocked.length,
    totalCount: badges.length,
  };
}

// ============================================================================
// 6. Admin Live Stream & Arcade Leaderboard Controls
// ============================================================================

export interface AdminLiveStreamSummary {
  id: string;
  code: string;
  host_id: string;
  host_name: string;
  host_avatar: string;
  host_is_owner: boolean;
  host_is_verified: boolean;
  title: string;
  category: string;
  source_mode: 'camera' | 'screen' | 'obs';
  fps: number;
  is_live: boolean;
  obs_connected: boolean;
  viewer_count: number;
  started_at: string;
  updated_at: string;
}

async function getSupabaseBearerToken(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Administrator session expired. Please sign in again.');
  }
  return session.access_token;
}

export async function adminFetchLiveStreams(): Promise<AdminLiveStreamSummary[]> {
  const res = await fetch('/api/livestreams');
  if (!res.ok) throw new Error('Failed to load live streams.');
  const payload = (await res.json()) as { streams?: AdminLiveStreamSummary[] };
  return Array.isArray(payload.streams) ? payload.streams : [];
}

export async function adminForceEndLiveStream(code: string): Promise<void> {
  const token = await getSupabaseBearerToken();
  const res = await fetch(`/api/admin/livestreams/${encodeURIComponent(code)}/end`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not force-end live stream.');
  }
}

export async function adminEndAllLiveStreams(): Promise<number> {
  const token = await getSupabaseBearerToken();
  const res = await fetch('/api/admin/livestreams/end-all', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to end live streams.');
  }
  const payload = (await res.json()) as { endedCount?: number };
  return Number(payload.endedCount) || 0;
}
