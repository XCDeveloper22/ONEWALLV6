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
  ProfileQaQuestionRecord,
  ProfileQaSettingsRecord,
  ProfileWallPostRecord,
  StudyGroupMemberRecord,
  StudyGroupRecord,
  TutoringListingRecord,
  TutoringListingType,
  TutoringReviewRecord,
} from '../types/communityPlus';
import { createNotification } from './socialService';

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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

drop policy if exists "Authenticated view groups" on public.study_groups;
create policy "Authenticated view groups" on public.study_groups for select to authenticated using (true);
drop policy if exists "Users create groups" on public.study_groups;
create policy "Users create groups" on public.study_groups for insert to authenticated with check (auth.uid() = creator_id);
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
  using (auth.uid() = target_user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com');`;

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

  const groups = (groupData ?? []) as StudyGroupRecord[];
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
      return localMember;
    }
    throw new Error(error.message);
  }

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

  const events = (eventData ?? []) as CampusEventRecord[];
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
}): Promise<CampusEventRecord> {
  const now = new Date().toISOString();
  const payload = {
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

  const { data, error } = await supabase
    .from('campus_events')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isMissingOrDeniedTable(error)) {
      const localItem: CampusEventRecord = {
        id: makeId(),
        ...payload,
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
  return data as CampusEventRecord;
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
    return updatedItem;
  }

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
    return localItem;
  }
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
    return 1;
  }
  if (saved.lastDate === today) {
    return Math.max(1, saved.streak);
  }
  if (saved.lastDate === yesterday) {
    const next = Math.max(1, saved.streak) + 1;
    writeLocal(key, { lastDate: today, streak: next });
    return next;
  }
  writeLocal(key, { lastDate: today, streak: 1 });
  return 1;
}

export async function fetchUserBadgeMetrics(userId: string): Promise<{
  lostFoundCount: number;
  reviewerCount: number;
  tetrisBest: number;
  groupsCount: number;
  eventsCount: number;
  tutoringCount: number;
}> {
  let lostFoundCount = 0;
  let reviewerCount = 0;
  let tetrisBest = 0;

  try {
    const [lfRes, revRes] = await Promise.all([
      supabase
        .from('lost_found_items')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
      supabase
        .from('ai_reviewer_materials')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
    ]);
    lostFoundCount = lfRes.count ?? 0;
    reviewerCount = revRes.count ?? 0;
  } catch {
    // Ignore optional count failures
  }

  if (typeof window !== 'undefined') {
    try {
      const localTetris = Number(
        window.localStorage.getItem(`onewall_tetris_best_${userId}`) || 0,
      );
      tetrisBest = Math.max(0, localTetris);
    } catch {
      tetrisBest = 0;
    }
  }

  const localMembers = readLocal<StudyGroupMemberRecord[]>(LOCAL_KEYS.groupMembers, []).filter(
    (m) => m.user_id === userId,
  );
  const localRsvps = readLocal<EventRsvpRecord[]>(LOCAL_KEYS.rsvps, []).filter(
    (r) => r.user_id === userId,
  );
  const localTutoring = readLocal<TutoringListingRecord[]>(LOCAL_KEYS.tutoring, []).filter(
    (t) => t.user_id === userId,
  );

  return {
    lostFoundCount,
    reviewerCount,
    tetrisBest,
    groupsCount: localMembers.length,
    eventsCount: localRsvps.length,
    tutoringCount: localTutoring.length,
  };
}

export function buildAchievementBadges(params: {
  feedPostsCount: number;
  lostFoundCount: number;
  reviewerCount: number;
  tetrisBest: number;
  streakDays: number;
  groupsCount: number;
  tutoringCount: number;
}): AchievementBadgeItem[] {
  return [
    {
      id: 'first_voice',
      title: 'First Voice',
      description: 'Published your first post on the ONEWALL Feed.',
      category: 'Community',
      unlocked: params.feedPostsCount >= 1,
      progressCurrent: Math.min(1, params.feedPostsCount),
      progressTarget: 1,
      unitLabel: 'post',
    },
    {
      id: 'active_contributor',
      title: 'Wall Regular',
      description: 'Shared 5 or more posts with the ONEWALL community.',
      category: 'Community',
      unlocked: params.feedPostsCount >= 5,
      progressCurrent: Math.min(5, params.feedPostsCount),
      progressTarget: 5,
      unitLabel: 'posts',
    },
    {
      id: 'lost_found_helper',
      title: 'Campus Helper',
      description: 'Posted or helped reunite an item in Lost & Found.',
      category: 'Community',
      unlocked: params.lostFoundCount >= 1,
      progressCurrent: Math.min(1, params.lostFoundCount),
      progressTarget: 1,
      unitLabel: 'report',
    },
    {
      id: 'study_scholar',
      title: 'Study Scholar',
      description: 'Created study materials in AI Reviewer or shared a Study Circle.',
      category: 'Study',
      unlocked: params.reviewerCount + params.groupsCount + params.tutoringCount >= 1,
      progressCurrent: Math.min(
        1,
        params.reviewerCount + params.groupsCount + params.tutoringCount,
      ),
      progressTarget: 1,
      unitLabel: 'item',
    },
    {
      id: 'streak_keeper',
      title: 'Streak Keeper',
      description: 'Visited ONEWALL for 3 consecutive days.',
      category: 'Streak',
      unlocked: params.streakDays >= 3,
      progressCurrent: Math.min(3, params.streakDays),
      progressTarget: 3,
      unitLabel: 'days',
    },
    {
      id: 'tetris_ace',
      title: 'Tetris Challenger',
      description: 'Scored 500+ points in ONEWALL Tetris Arena.',
      category: 'Arcade',
      unlocked: params.tetrisBest >= 500,
      progressCurrent: Math.min(500, params.tetrisBest),
      progressTarget: 500,
      unitLabel: 'pts',
    },
  ];
}
