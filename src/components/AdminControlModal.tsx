import type { User } from '@supabase/supabase-js';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Ban,
  BarChart3,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  Code2,
  Copy,
  Crown,
  Database,
  Download,
  Eraser,
  EyeOff,
  FileText,
  Filter,
  Flag,
  Gamepad2,
  Globe,
  History,
  Home,
  Loader2,
  Lock,
  Megaphone,
  MessageCircle,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  PackageSearch,
  Pin,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Sliders,
  Store,
  Timer,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEVELOPER_EMAIL, isOwnerEmail, OWNER_EMAIL } from '../lib/identity';
import {
  type AdminClientDirective,
  type AdminWorkspaceSnapshotPayload,
} from '../services/adminVoiceAiService';
import { deleteWorldChatMessage, sendWorldChatMessage } from '../services/chatService';
import {
  type AdminArcadeGameKey,
  type AdminArcadeLeaderboardEntry,
  type AdminLiveStreamSummary,
  adminDeleteLeaderboardEntry,
  adminFetchArcadeLeaderboards,
  adminFetchLiveStreams,
  adminForceEndLiveStream,
  adminToggleTutoringVerifiedNotes,
  COMMUNITY_PLUS_SETUP_SQL,
  deleteCampusEvent,
  deleteStudyGroup,
  deleteTutoringListing,
  fetchCampusEventsBundle,
  fetchStudyGroupsBundle,
  fetchTutoringBundle,
} from '../services/communityPlusService';
import {
  deleteLostFoundItem,
  deleteSuggestion,
  updateLostFoundStatus,
  updateSuggestionStatus,
} from '../services/communityService';
import {
  createFeedPost,
  deleteFeedPost,
  FEED_SETUP_SQL,
  getStoredDiscordWebhookUrl,
  setStoredDiscordWebhookUrl,
} from '../services/feedService';
import { deleteConfession, deletePoll, togglePollClosed } from '../services/featuresService';
import { deleteMarketplaceItem, updateMarketplaceStatus } from '../services/marketplaceService';
import {
  appendAuditLog,
  broadcastSystemAlert,
  clearAuditLogs,
  clearResolvedReports,
  type CommunityReportRecord,
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
  getActiveRestriction,
  type ReportStatus,
  setDeveloperBadgeStatus,
  setUserRestriction,
  updateBlockedWords,
  updateChatSlowMode,
  updateFeatureFlags,
  updateMaintenanceMode,
  updateReadOnlyMode,
  updateReportStatus,
  useGovernanceState,
} from '../services/moderationService';
import {
  adminClearMemberProfileMedia,
  deleteFeedComment,
  notifyAllUsersOfOwnerPost,
} from '../services/socialService';
import { PHOTOS_ALBUMS_SETUP_SQL } from '../services/photosService';
import { HOSTING_SETUP_SQL } from '../services/hostingSchemaSql';
import { deleteUserStory, STORIES_SETUP_SQL } from '../services/storiesService';
import {
  adminSetUserDeveloper,
  adminSetUserVerification,
  type VerificationMap,
} from '../services/verificationService';
import { supabase } from '../supabaseClient';
import type { WorldChatMessage } from '../types/chat';
import type {
  LostFoundRecord,
  LostFoundStatus,
  SuggestionRecord,
  SuggestionStatus,
} from '../types/community';
import type {
  CampusEventRecord,
  EventRsvpRecord,
  StudyGroupMemberRecord,
  StudyGroupRecord,
  TutoringListingRecord,
  TutoringReviewRecord,
} from '../types/communityPlus';
import type { ConfessionRecord, PollRecord } from '../types/features';
import type { FeedPostRecord } from '../types/feed';
import type { MarketplaceItemRecord, MarketplaceStatus } from '../types/marketplace';
import type {
  FeedCommentRecord,
  FeedReactionRecord,
  PinnedAnnouncementBanner,
} from '../types/social';
import { isVideoStory, type UserStoryRecord } from '../types/stories';
import { AdminHostingPanel } from './admin/AdminHostingPanel';
import { AdminVoiceAssistant } from './AdminVoiceAssistant';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';
import { useToast } from './ToastProvider';
import { UserAvatar } from './UserAvatar';

interface AdminControlModalProps {
  isOpen: boolean;
  user: User;
  displayName: string;
  avatarUrl: string | null;
  membersMap: Record<string, ResolvedMemberProfile>;
  verificationMap: VerificationMap;
  feedPosts: FeedPostRecord[];
  feedReactions?: FeedReactionRecord[];
  feedComments?: FeedCommentRecord[];
  stories?: UserStoryRecord[];
  confessions: ConfessionRecord[];
  polls: PollRecord[];
  marketplaceItems: MarketplaceItemRecord[];
  suggestions: SuggestionRecord[];
  lostFoundItems: LostFoundRecord[];
  chatMessages: WorldChatMessage[];
  pinnedAnnouncement: PinnedAnnouncementBanner | null;
  onClose: () => void;
  onOpenProfile: (userId: string) => void;
  onVerificationUpdated: (userId: string, nextVerified: boolean, isTargetOwner: boolean) => void;
  onDeveloperUpdated?: (userId: string, nextDeveloper: boolean) => void;
  onMemberProfileCleared?: (userId: string) => void;
  onOpenDirectMessage?: (userId: string) => void;
  onFeedPostCreated?: (post: FeedPostRecord) => void;
  onChatMessageCreated?: (msg: WorldChatMessage) => void;
  onSetPinnedAnnouncement?: (banner: PinnedAnnouncementBanner | null) => void;
  onDeleteFeedPost: (postId: string) => void;
  onDeleteFeedComment?: (commentId: string) => void;
  onDeleteStory?: (storyId: string) => void;
  onDeleteConfession: (id: string) => void;
  onDeletePoll: (pollId: string) => void;
  onTogglePollClosed: (pollId: string, nextClosed: boolean) => void;
  onDeleteMarketplaceItem: (id: string) => void;
  onUpdateMarketplaceStatus: (id: string, nextStatus: MarketplaceStatus) => void;
  onDeleteSuggestion: (id: string) => void;
  onUpdateSuggestionStatus?: (id: string, nextStatus: SuggestionStatus) => void;
  onDeleteLostFound: (id: string) => void;
  onUpdateLostFoundStatus?: (id: string, nextStatus: LostFoundStatus) => void;
  onDeleteChatMessage: (id: string) => void;
  onlineUsers?: Array<{
    user_id: string;
    display_name: string;
    username?: string;
    is_verified?: boolean;
    is_owner?: boolean;
  }>;
  onNavigateWorkspaceSection?: (
    section:
      | 'feed'
      | 'messages'
      | 'online'
      | 'live'
      | 'groups'
      | 'events'
      | 'tutoring'
      | 'confessions'
      | 'polls'
      | 'marketplace'
      | 'suggestions'
      | 'lost-found'
      | 'games',
  ) => void;
  initialTab?: AdminTab;
}

export type AdminTab =
  | 'overview'
  | 'reports'
  | 'moderation'
  | 'members'
  | 'live-arcade'
  | 'hosting'
  | 'announcements'
  | 'controls'
  | 'system';

type ModCategory =
  | 'feed'
  | 'comments'
  | 'stories'
  | 'chat'
  | 'confessions'
  | 'polls'
  | 'groups'
  | 'events'
  | 'tutoring'
  | 'marketplace'
  | 'suggestions'
  | 'lost-found';

type MemberFilterMode =
  | 'all'
  | 'online'
  | 'verified'
  | 'developers'
  | 'restricted'
  | 'suspended';

type RestrictionDurationChoice = '24h' | '7d' | 'perm';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const ADMIN_MASTER_SQL = `${FEED_SETUP_SQL}

${STORIES_SETUP_SQL}

${COMMUNITY_PLUS_SETUP_SQL}

${PHOTOS_ALBUMS_SETUP_SQL}

${HOSTING_SETUP_SQL}

-- Unified Admin Policies for xandercamarin@gmail.com across all ONEWALL community tables
do $$
declare
  dev_uid uuid;
begin
  -- Verification & Profiles
  if to_regclass('public.user_verifications') is not null then
    execute 'alter table public.user_verifications add column if not exists is_developer boolean not null default false';
    grant select, insert, update, delete on table public.user_verifications to authenticated;
    execute 'drop policy if exists "Users manage own verification" on public.user_verifications';
    execute $p$create policy "Users manage own verification" on public.user_verifications for insert to authenticated with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
    execute 'drop policy if exists "Users update own verification" on public.user_verifications';
    execute $p$create policy "Users update own verification" on public.user_verifications for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.user_profiles') is not null then
    execute 'alter table public.user_profiles add column if not exists cover_url text not null default ''''';
    execute 'alter table public.user_profiles add column if not exists name_changed_at timestamptz null';
    execute 'alter table public.user_profiles add column if not exists is_developer boolean not null default false';
    begin
      execute 'create unique index if not exists user_profiles_username_unique_idx on public.user_profiles (lower(username)) where username <> ''''';
    exception when others then null;
    end;
    execute 'drop policy if exists "Users update own profile" on public.user_profiles';
    execute $p$create policy "Users update own profile" on public.user_profiles for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  -- Auto-grant Developer Badge to ${DEVELOPER_EMAIL}
  select id into dev_uid from auth.users where lower(email) = '${DEVELOPER_EMAIL}' limit 1;
  if dev_uid is not null then
    if to_regclass('public.user_verifications') is not null then
      insert into public.user_verifications (user_id, is_developer, updated_at)
      values (dev_uid, true, now())
      on conflict (user_id) do update set is_developer = true, updated_at = now();
    end if;
    if to_regclass('public.user_profiles') is not null then
      update public.user_profiles set is_developer = true, updated_at = now() where user_id = dev_uid;
    end if;
  end if;

  if to_regclass('public.user_follows') is not null then
    begin
      insert into public.user_follows (follower_id, following_id)
      select u.id, o.id
      from auth.users u
      cross join (
        select id from auth.users where lower(email) = 'xandercamarin@gmail.com' limit 1
      ) o
      where u.id <> o.id
      on conflict (follower_id, following_id) do nothing;
    exception when others then null;
    end;
  end if;

  if to_regclass('public.feed_comments') is not null then
    execute 'drop policy if exists "Users delete own comments" on public.feed_comments';
    execute $p$create policy "Users delete own comments" on public.feed_comments for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.world_chat_messages') is not null then
    execute 'drop policy if exists "Users delete own world chat messages" on public.world_chat_messages';
    execute $p$create policy "Users delete own world chat messages" on public.world_chat_messages for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.marketplace_items') is not null then
    execute 'drop policy if exists "Users update own marketplace items" on public.marketplace_items';
    execute $p$create policy "Users update own marketplace items" on public.marketplace_items for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
    execute 'drop policy if exists "Users delete own marketplace items" on public.marketplace_items';
    execute $p$create policy "Users delete own marketplace items" on public.marketplace_items for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.suggestions') is not null then
    execute 'drop policy if exists "Users update own suggestions" on public.suggestions';
    execute $p$create policy "Users update own suggestions" on public.suggestions for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
    execute 'drop policy if exists "Users delete own suggestions" on public.suggestions';
    execute $p$create policy "Users delete own suggestions" on public.suggestions for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.lost_found_items') is not null then
    execute 'drop policy if exists "Users update own lost and found" on public.lost_found_items';
    execute $p$create policy "Users update own lost and found" on public.lost_found_items for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
    execute 'drop policy if exists "Users delete own lost and found" on public.lost_found_items';
    execute $p$create policy "Users delete own lost and found" on public.lost_found_items for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.confessions') is not null then
    execute 'drop policy if exists "Users delete own confessions" on public.confessions';
    execute $p$create policy "Users delete own confessions" on public.confessions for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.confession_comments') is not null then
    execute 'drop policy if exists "Users delete own confession comments" on public.confession_comments';
    execute $p$create policy "Users delete own confession comments" on public.confession_comments for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;

  if to_regclass('public.polls') is not null then
    execute 'drop policy if exists "Users update own polls" on public.polls';
    execute $p$create policy "Users update own polls" on public.polls for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
    execute 'drop policy if exists "Users delete own polls" on public.polls';
    execute $p$create policy "Users delete own polls" on public.polls for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'xandercamarin@gmail.com')$p$;
  end if;
end $$;`;

const GAME_LABELS: ReadonlyArray<{ key: AdminArcadeGameKey; label: string }> = [
  { key: 'tetris_solo', label: 'Tetris Solo' },
  { key: 'tetris_multi', label: 'Tetris Arena' },
  { key: 'stickman_run', label: 'Stickman Run' },
  { key: 'puzzle_2048', label: '2048 Puzzle' },
  { key: 'retro_snake', label: 'Retro Snake' },
  { key: 'memory_flip', label: 'Memory Flip' },
];

const FEATURE_CONTROL_DEFS: ReadonlyArray<{
  key: keyof FeatureFlags;
  label: string;
  description: string;
}> = [
  { key: 'feedPosting', label: 'Feed Posting', description: 'Allow members to publish posts and media to the public wall' },
  { key: 'stories', label: '24h Stories', description: 'Allow creating and browsing 24-hour Stories on Feed and Profiles' },
  { key: 'worldChat', label: 'World Chat', description: 'Live public messaging across the global community channel' },
  { key: 'directMessages', label: 'Direct Messages', description: 'Private 1-to-1 messages and voice/video call initiation' },
  { key: 'anonymousPosting', label: 'Anonymous Identity', description: 'Permit anonymous mode on Feed, Confessions, and Ideas' },
  { key: 'groups', label: 'Groups & Study Circles', description: 'Topic communities, shared reviewers, and group discussions' },
  { key: 'events', label: 'Campus Events', description: 'Community calendar listings, schedules, and Going/Interested RSVPs' },
  { key: 'tutoring', label: 'Peer Tutoring & Notes', description: 'Tutoring offers/requests and shared lecture notes board' },
  { key: 'confessions', label: 'Confessions', description: 'Numbered community confessions and anonymous comment threads' },
  { key: 'polls', label: 'Polls & Voting', description: 'Community poll creation and live member voting' },
  { key: 'marketplace', label: 'Marketplace', description: 'Campus buy/sell/trade listings and availability updates' },
  { key: 'live', label: 'Live Streams', description: 'Browser camera, screen-share, and OBS WHIP live broadcasts' },
  { key: 'suggestions', label: 'Ideas & Suggestions', description: 'Feature requests, roadmap voting, and campus proposals' },
  { key: 'lostFound', label: 'Lost & Found', description: 'Lost or found item reports and resolution tracking' },
  { key: 'aiReviewer', label: 'AI Reviewer', description: 'AI-powered quiz, flashcard, and reviewer study hub' },
  { key: 'games', label: 'Arcade & Tetris', description: 'Multiplayer Tetris Arena and solo arcade mini-games' },
  { key: 'websites', label: 'My Websites Hosting', description: 'Multi-user website upload, isolated builds, subdomains & custom domains' },
];

function formatDateShort(iso?: string | null): string {
  if (!iso) return 'Recently';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Recently';
  }
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (s.includes(',') || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function AdminControlModal({
  isOpen,
  user,
  displayName,
  avatarUrl,
  membersMap,
  verificationMap,
  feedPosts,
  feedReactions = [],
  feedComments = [],
  stories = [],
  confessions,
  polls,
  marketplaceItems,
  suggestions,
  lostFoundItems,
  chatMessages,
  pinnedAnnouncement,
  onClose,
  onOpenProfile,
  onVerificationUpdated,
  onDeveloperUpdated,
  onMemberProfileCleared,
  onOpenDirectMessage,
  onFeedPostCreated,
  onChatMessageCreated,
  onSetPinnedAnnouncement,
  onDeleteFeedPost,
  onDeleteFeedComment,
  onDeleteStory,
  onDeleteConfession,
  onDeletePoll,
  onTogglePollClosed,
  onDeleteMarketplaceItem,
  onUpdateMarketplaceStatus,
  onDeleteSuggestion,
  onUpdateSuggestionStatus,
  onDeleteLostFound,
  onUpdateLostFoundStatus,
  onDeleteChatMessage,
  onlineUsers = [],
  onNavigateWorkspaceSection,
  initialTab,
}: AdminControlModalProps) {
  const { showToast } = useToast();
  const authorized = isOwnerEmail(user.email);
  const governance = useGovernanceState(authorized);

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab ?? 'overview');
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [reportFilter, setReportFilter] = useState<'all' | ReportStatus>('all');
  const [reportQuery, setReportQuery] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [memberFilter, setMemberFilter] = useState<MemberFilterMode>('all');
  const [restrictReasonDraft, setRestrictReasonDraft] = useState(
    'Community guidelines violation',
  );
  const [restrictDuration, setRestrictDuration] = useState<RestrictionDurationChoice>('24h');
  const [restrictNoteDraft, setRestrictNoteDraft] = useState('');

  const [modCategory, setModCategory] = useState<ModCategory>('feed');
  const [modQuery, setModQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isVoiceAssistantOpen, setIsVoiceAssistantOpen] = useState(false);

  // Lazy-loaded Community Plus collections for complete moderation
  const [studyGroups, setStudyGroups] = useState<StudyGroupRecord[]>([]);
  const [groupMembers, setGroupMembers] = useState<StudyGroupMemberRecord[]>([]);
  const [campusEvents, setCampusEvents] = useState<CampusEventRecord[]>([]);
  const [eventRsvps, setEventRsvps] = useState<EventRsvpRecord[]>([]);
  const [tutoringListings, setTutoringListings] = useState<TutoringListingRecord[]>([]);
  const [tutoringReviews, setTutoringReviews] = useState<TutoringReviewRecord[]>([]);
  const [isLoadingPlusData, setIsLoadingPlusData] = useState(false);

  // Live Streams & Arcade state
  const [liveStreams, setLiveStreams] = useState<AdminLiveStreamSummary[]>([]);
  const [arcadeBoards, setArcadeBoards] = useState<
    Record<AdminArcadeGameKey, AdminArcadeLeaderboardEntry[]>
  >({
    tetris_solo: [],
    tetris_multi: [],
    stickman_run: [],
    puzzle_2048: [],
    retro_snake: [],
    memory_flip: [],
  });
  const [activeTetrisRoomsCount, setActiveTetrisRoomsCount] = useState(0);
  const [selectedGameBoard, setSelectedGameBoard] = useState<AdminArcadeGameKey>('tetris_multi');
  const [isLoadingLiveArcade, setIsLoadingLiveArcade] = useState(false);

  // Official Announcement Publisher State
  const [announceTitle, setAnnounceTitle] = useState('Official Announcement');
  const [announceBody, setAnnounceBody] = useState('');
  const [announcePostToFeed, setAnnouncePostToFeed] = useState(true);
  const [announcePinBanner, setAnnouncePinBanner] = useState(true);
  const [announceSendWorldChat, setAnnounceSendWorldChat] = useState(true);
  const [isPublishingAnnouncement, setIsPublishingAnnouncement] = useState(false);

  // Maintenance & Governance Controls Draft State
  const [maintenanceDraftMsg, setMaintenanceDraftMsg] = useState(governance.maintenance.message);
  const [readOnlyDraftMsg, setReadOnlyDraftMsg] = useState(governance.readOnlyMode.message);
  const [blockedWordInput, setBlockedWordInput] = useState('');
  const [alertTitle, setAlertTitle] = useState('System Notice');
  const [alertBody, setAlertBody] = useState('');
  const [alertTone, setAlertTone] = useState<'info' | 'warning' | 'error'>('info');
  const [discordWebhookInput, setDiscordWebhookInput] = useState(() =>
    getStoredDiscordWebhookUrl(),
  );
  const [isTestingDiscordWebhook, setIsTestingDiscordWebhook] = useState(false);
  const [auditQuery, setAuditQuery] = useState('');

  const loadPlusCollections = useCallback(async () => {
    setIsLoadingPlusData(true);
    try {
      const [gBundle, eBundle, tBundle] = await Promise.all([
        fetchStudyGroupsBundle().catch(() => ({ groups: [], members: [] })),
        fetchCampusEventsBundle().catch(() => ({ events: [], rsvps: [] })),
        fetchTutoringBundle().catch(() => ({ listings: [], reviews: [] })),
      ]);
      setStudyGroups(gBundle.groups);
      setGroupMembers(gBundle.members);
      setCampusEvents(eBundle.events);
      setEventRsvps(eBundle.rsvps);
      setTutoringListings(tBundle.listings);
      setTutoringReviews(tBundle.reviews);
    } finally {
      setIsLoadingPlusData(false);
    }
  }, []);

  const loadLiveAndArcade = useCallback(async () => {
    setIsLoadingLiveArcade(true);
    try {
      const [streams, arcade] = await Promise.all([
        adminFetchLiveStreams().catch(() => []),
        adminFetchArcadeLeaderboards().catch(() => ({
          leaderboards: {
            tetris_solo: [],
            tetris_multi: [],
            stickman_run: [],
            puzzle_2048: [],
            retro_snake: [],
            memory_flip: [],
          },
          activeRoomsCount: 0,
        })),
      ]);
      setLiveStreams(streams);
      setArcadeBoards(arcade.leaderboards);
      setActiveTetrisRoomsCount(arcade.activeRoomsCount);
    } finally {
      setIsLoadingLiveArcade(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !authorized) {
      setIsVoiceAssistantOpen(false);
      return;
    }
    void loadPlusCollections();
    void loadLiveAndArcade();
  }, [isOpen, authorized, loadPlusCollections, loadLiveAndArcade]);

  useEffect(() => {
    setMaintenanceDraftMsg(governance.maintenance.message);
  }, [governance.maintenance.message]);

  useEffect(() => {
    setReadOnlyDraftMsg(governance.readOnlyMode.message);
  }, [governance.readOnlyMode.message]);

  const membersList = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return Object.values(membersMap)
      .filter((m) => {
        const liveVer = verificationMap[m.user_id];
        const isVer = m.is_verified || Boolean(liveVer?.is_verified);
        const isDev =
          Boolean(m.is_developer) ||
          Boolean(liveVer?.is_developer) ||
          governance.developerUserIds.includes(m.user_id);
        const restriction = getActiveRestriction(governance.restrictions, m.user_id);

        if (memberFilter === 'online' && !m.is_online) return false;
        if (memberFilter === 'verified' && !isVer) return false;
        if (memberFilter === 'developers' && !isDev) return false;
        if (memberFilter === 'restricted' && !restriction) return false;
        if (memberFilter === 'suspended' && restriction?.status !== 'suspended') return false;

        if (!q) return true;
        return (
          m.display_name.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.location.toLowerCase().includes(q) ||
          m.user_id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.user_id === user.id) return -1;
        if (b.user_id === user.id) return 1;
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [
    membersMap,
    memberQuery,
    memberFilter,
    verificationMap,
    governance.developerUserIds,
    governance.restrictions,
    user.id,
  ]);

  const numberedConfessions = useMemo(() => {
    const chronological = [...confessions].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    return chronological
      .map((item, idx) => ({
        ...item,
        displayNumber: item.confession_number > 0 ? item.confession_number : idx + 1,
      }))
      .reverse();
  }, [confessions]);

  const pendingReportsCount = useMemo(
    () => governance.reports.filter((r) => r.status === 'pending').length,
    [governance.reports],
  );

  const filteredReports = useMemo(() => {
    const rq = reportQuery.trim().toLowerCase();
    return governance.reports.filter((r) => {
      if (reportFilter !== 'all' && r.status !== reportFilter) return false;
      if (!rq) return true;
      return (
        r.targetAuthorName.toLowerCase().includes(rq) ||
        r.targetExcerpt.toLowerCase().includes(rq) ||
        r.reason.toLowerCase().includes(rq) ||
        r.reporterName.toLowerCase().includes(rq)
      );
    });
  }, [governance.reports, reportFilter, reportQuery]);

  const spamSignals = useMemo(() => {
    const signals: Array<{
      id: string;
      source: 'feed' | 'chat';
      authorId: string;
      authorName: string;
      reason: string;
      sample: string;
      post?: FeedPostRecord;
      chat?: WorldChatMessage;
    }> = [];

    const postTextCounts = new Map<string, FeedPostRecord[]>();
    for (const post of feedPosts) {
      const norm = post.caption.trim().toLowerCase().replace(/\s+/g, ' ');
      if (norm.length >= 6) {
        const list = postTextCounts.get(norm) || [];
        list.push(post);
        postTextCounts.set(norm, list);
      }
    }
    for (const [, list] of postTextCounts) {
      if (list.length >= 2) {
        const target = list[0];
        signals.push({
          id: `dup-post-${target.id}`,
          source: 'feed',
          authorId: target.user_id,
          authorName: target.author_name || 'Member',
          reason: `Repeated post (${list.length}x identical)`,
          sample: target.caption,
          post: target,
        });
      }
    }

    const chatByUser = new Map<string, WorldChatMessage[]>();
    const chatTextCounts = new Map<string, WorldChatMessage[]>();
    for (const msg of chatMessages) {
      const list = chatByUser.get(msg.user_id) || [];
      list.push(msg);
      chatByUser.set(msg.user_id, list);

      const norm = msg.body.trim().toLowerCase().replace(/\s+/g, ' ');
      if (norm.length >= 5) {
        const tList = chatTextCounts.get(norm) || [];
        tList.push(msg);
        chatTextCounts.set(norm, tList);
      }
    }
    for (const [, list] of chatTextCounts) {
      if (list.length >= 3) {
        const target = list[list.length - 1];
        signals.push({
          id: `dup-chat-${target.id}`,
          source: 'chat',
          authorId: target.user_id,
          authorName: target.author_name || 'Member',
          reason: `Repeated message (${list.length}x identical)`,
          sample: target.body,
          chat: target,
        });
      }
    }
    for (const [uid, list] of chatByUser) {
      if (list.length >= 5) {
        const recent = list.slice(-5);
        const spanMs =
          new Date(recent[recent.length - 1].created_at).getTime() -
          new Date(recent[0].created_at).getTime();
        if (spanMs >= 0 && spanMs <= 120_000) {
          const latest = recent[recent.length - 1];
          signals.push({
            id: `burst-chat-${uid}-${latest.id}`,
            source: 'chat',
            authorId: uid,
            authorName: latest.author_name || 'Member',
            reason: 'Rapid burst (5+ messages in <2m)',
            sample: latest.body || '[Attachment]',
            chat: latest,
          });
        }
      }
    }

    return signals.slice(0, 12);
  }, [feedPosts, chatMessages]);

  const analyticsMetrics = useMemo(() => {
    const allMembers = Object.values(membersMap);
    const totalReactions = feedReactions.length;
    const totalComments = feedComments.length;
    const onlineMembers = allMembers.filter((m) => m.is_online).length;
    const verifiedMembers = allMembers.filter(
      (m) => m.is_verified || Boolean(verificationMap[m.user_id]?.is_verified),
    ).length;
    const developerMembers = allMembers.filter(
      (m) =>
        Boolean(m.is_developer) ||
        Boolean(verificationMap[m.user_id]?.is_developer) ||
        governance.developerUserIds.includes(m.user_id),
    ).length;
    const activeRestrictions = allMembers.filter((m) =>
      Boolean(getActiveRestriction(governance.restrictions, m.user_id)),
    ).length;
    const totalContentItems =
      feedPosts.length +
      feedComments.length +
      stories.length +
      chatMessages.length +
      confessions.length +
      polls.length +
      studyGroups.length +
      campusEvents.length +
      tutoringListings.length +
      marketplaceItems.length +
      suggestions.length +
      lostFoundItems.length;

    const avgEngagement =
      feedPosts.length > 0
        ? ((totalReactions + totalComments) / feedPosts.length).toFixed(1)
        : '0.0';

    const enabledModulesCount = Object.values(governance.featureFlags).filter(Boolean).length;
    const totalModulesCount = Object.keys(DEFAULT_FEATURE_FLAGS).length;

    return {
      totalMembers: allMembers.length,
      totalReactions,
      totalComments,
      onlineMembers,
      verifiedMembers,
      developerMembers,
      avgEngagement,
      restrictedAccounts: activeRestrictions,
      totalContentItems,
      enabledModulesCount,
      totalModulesCount,
    };
  }, [
    membersMap,
    feedReactions.length,
    feedComments.length,
    stories.length,
    feedPosts.length,
    chatMessages.length,
    confessions.length,
    polls.length,
    studyGroups.length,
    campusEvents.length,
    tutoringListings.length,
    marketplaceItems.length,
    suggestions.length,
    lostFoundItems.length,
    verificationMap,
    governance.developerUserIds,
    governance.restrictions,
    governance.featureFlags,
  ]);

  const filteredAuditLogs = useMemo(() => {
    const aq = auditQuery.trim().toLowerCase();
    if (!aq) return governance.auditLogs;
    return governance.auditLogs.filter(
      (entry) =>
        entry.action.toLowerCase().includes(aq) ||
        entry.targetLabel.toLowerCase().includes(aq) ||
        entry.actorName.toLowerCase().includes(aq) ||
        entry.details.toLowerCase().includes(aq),
    );
  }, [governance.auditLogs, auditQuery]);

  const voiceWorkspaceSnapshot = useMemo<AdminWorkspaceSnapshotPayload>(() => {
    const resolvedOnline =
      onlineUsers.length > 0
        ? onlineUsers.map((u) => ({
            userId: u.user_id,
            displayName: u.display_name,
            username: u.username,
            isVerified: u.is_verified,
            isOwner: u.is_owner,
          }))
        : Object.values(membersMap)
            .filter((m) => m.is_online)
            .map((m) => ({
              userId: m.user_id,
              displayName: m.display_name,
              username: m.username,
              isVerified: m.is_verified || Boolean(verificationMap[m.user_id]?.is_verified),
              isOwner: m.is_owner || Boolean(verificationMap[m.user_id]?.is_owner),
            }));

    return {
      onlineUsers: resolvedOnline.slice(0, 60),
      pendingReports: governance.reports
        .filter((r) => r.status === 'pending')
        .slice(0, 25)
        .map((r) => ({
          id: r.id,
          targetType: r.targetType,
          targetId: r.targetId,
          targetAuthorId: r.targetAuthorId,
          targetAuthorName: r.targetAuthorName,
          targetExcerpt: r.targetExcerpt,
          reason: r.reason,
          reporterName: r.reporterName,
          status: r.status,
          createdAt: r.createdAt,
        })),
      spamSignals: spamSignals.slice(0, 15).map((s) => ({
        id: s.id,
        source: s.source,
        authorName: s.authorName,
        reason: s.reason,
        sample: s.sample,
      })),
      governance: {
        maintenanceEnabled: governance.maintenance.enabled,
        maintenanceMessage: governance.maintenance.message,
        readOnlyEnabled: governance.readOnlyMode.enabled,
        readOnlyMessage: governance.readOnlyMode.message,
        chatSlowModeSeconds: governance.chatSlowModeSeconds,
        restrictedCount: analyticsMetrics.restrictedAccounts,
        blockedWordsCount: governance.blockedWords.length,
        featureFlags: { ...governance.featureFlags },
      },
      activeAdminTab: activeTab,
    };
  }, [
    onlineUsers,
    membersMap,
    verificationMap,
    governance.reports,
    governance.maintenance,
    governance.readOnlyMode,
    governance.chatSlowModeSeconds,
    analyticsMetrics.restrictedAccounts,
    governance.blockedWords.length,
    governance.featureFlags,
    spamSignals,
    activeTab,
  ]);

  if (!authorized) {
    return null;
  }

  function resolveDurationHours(choice: RestrictionDurationChoice): number | null {
    if (choice === '24h') return 24;
    if (choice === '7d') return 24 * 7;
    return null;
  }

  function getRealPosterInfo(userId: string): {
    label: string;
    username: string;
    canOpenProfile: boolean;
  } {
    const member = membersMap[userId];
    if (member) {
      const name = member.display_name.trim() || 'ONEWALL Member';
      return {
        label: member.username ? `${name} (@${member.username})` : name,
        username: member.username,
        canOpenProfile: true,
      };
    }
    return {
      label: userId ? `User ${userId.slice(0, 8)}` : 'Unknown user',
      username: '',
      canOpenProfile: Boolean(userId),
    };
  }

  function showNotice(msg: string) {
    setActionError(null);
    setActionSuccess(msg);
    showToast({ type: 'success', title: msg });
    window.setTimeout(() => setActionSuccess((cur) => (cur === msg ? null : cur)), 2600);
  }

  async function handleApplyVoiceDirective(directive: AdminClientDirective) {
    if (!authorized) return;

    switch (directive.type) {
      case 'navigate': {
        const validTabs: ReadonlySet<AdminTab> = new Set([
          'overview',
          'reports',
          'moderation',
          'members',
          'live-arcade',
          'hosting',
          'announcements',
          'controls',
          'system',
        ]);
        const adminTab =
          typeof directive.adminTab === 'string' && validTabs.has(directive.adminTab as AdminTab)
            ? (directive.adminTab as AdminTab)
            : null;
        if (adminTab) {
          setActiveTab(adminTab);
          if (directive.closeVoiceOverlay) {
            setIsVoiceAssistantOpen(false);
          }
          showNotice(`Switched Admin Suite to ${adminTab}.`);
          return;
        }
        const validSections = new Set([
          'feed',
          'messages',
          'online',
          'live',
          'groups',
          'events',
          'tutoring',
          'confessions',
          'polls',
          'marketplace',
          'suggestions',
          'lost-found',
          'games',
        ]);
        const sec =
          typeof directive.workspaceSection === 'string' &&
          validSections.has(directive.workspaceSection)
            ? (directive.workspaceSection as NonNullable<
                Parameters<NonNullable<typeof onNavigateWorkspaceSection>>[0]
              >)
            : null;
        if (sec && onNavigateWorkspaceSection) {
          setIsVoiceAssistantOpen(false);
          onClose();
          onNavigateWorkspaceSection(sec);
        }
        return;
      }

      case 'prefill_announcement': {
        const title =
          typeof directive.title === 'string' && directive.title.trim()
            ? directive.title.trim()
            : 'Official Announcement';
        const body = typeof directive.body === 'string' ? directive.body : '';
        setAnnounceTitle(title);
        setAnnounceBody(body);
        setActiveTab('announcements');
        showNotice('Announcement draft prepared in Announcements.');
        return;
      }

      case 'announcement_published': {
        const title =
          typeof directive.title === 'string' && directive.title.trim()
            ? directive.title.trim()
            : 'Official Announcement';
        const body = typeof directive.body === 'string' ? directive.body : '';
        const createdPost = directive.createdPost as FeedPostRecord | null | undefined;
        const createdChat = directive.createdChat as WorldChatMessage | null | undefined;
        if (createdPost?.id) {
          onFeedPostCreated?.(createdPost);
        }
        if (createdChat?.id) {
          onChatMessageCreated?.(createdChat);
        }
        const postId = createdPost?.id || `announce-${Date.now()}`;
        if (directive.pinBanner !== false) {
          const banner: PinnedAnnouncementBanner = {
            id: postId,
            title,
            body,
            author_id: user.id,
            author_name: displayName,
            post_id: createdPost?.id,
            created_at: new Date().toISOString(),
          };
          onSetPinnedAnnouncement?.(banner);
          try {
            const ch = supabase.channel('onewall-owner-broadcast');
            ch.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                void ch
                  .send({
                    type: 'broadcast',
                    event: 'pinned-banner',
                    payload: { banner },
                  })
                  .finally(() => {
                    window.setTimeout(() => void supabase.removeChannel(ch), 250);
                  });
              }
            });
          } catch {
            // Non-blocking broadcast
          }
        }
        try {
          await notifyAllUsersOfOwnerPost({
            actorId: user.id,
            actorName: displayName,
            actorAvatar: avatarUrl ?? '',
            postId,
            caption: body,
            knownMemberIds: Object.keys(membersMap),
            isAnnouncement: true,
            customTitle: title,
          });
        } catch {
          // Non-blocking notification
        }
        appendAuditLog({
          actorId: user.id,
          actorName: displayName,
          action: 'Published platform announcement (AI Voice)',
          targetLabel: title,
          details: body.slice(0, 120),
        });
        showNotice(`Published "${title}" across ONEWALL.`);
        return;
      }

      case 'content_deleted': {
        const contentType = String(directive.contentType ?? '');
        const targetId = String(directive.targetId ?? '');
        if (!targetId) return;
        if (contentType === 'feed_post') onDeleteFeedPost(targetId);
        else if (contentType === 'feed_comment') onDeleteFeedComment?.(targetId);
        else if (contentType === 'confession') onDeleteConfession(targetId);
        else if (contentType === 'poll') onDeletePoll(targetId);
        else if (contentType === 'marketplace_item') onDeleteMarketplaceItem(targetId);
        else if (contentType === 'world_chat_message') onDeleteChatMessage(targetId);
        appendAuditLog({
          actorId: user.id,
          actorName: displayName,
          action: `Removed ${contentType.replace(/_/g, ' ')} (AI Voice)`,
          targetLabel: targetId,
          details: 'Confirmed via Admin Voice Assistant',
        });
        showNotice('Removed content via Admin Voice Assistant.');
        return;
      }

      case 'resolve_report': {
        const reportId = String(directive.reportId ?? '');
        const nextStatus = String(directive.nextStatus ?? 'resolved') as ReportStatus;
        if (!reportId) return;
        updateReportStatus(reportId, nextStatus, user.id, displayName);
        showNotice(`Marked report as ${nextStatus}.`);
        return;
      }

      case 'restrict_user': {
        const targetUserId = String(directive.targetUserId ?? '');
        const targetName = String(directive.targetName ?? 'Member');
        const statusRaw = String(directive.status ?? '');
        const reason = String(directive.reason ?? 'Community guidelines moderation');
        if (!targetUserId || targetUserId === user.id) return;
        setUserRestriction({
          targetUserId,
          targetName,
          status: statusRaw === 'restore' ? null : (statusRaw as 'restricted' | 'suspended'),
          reason,
          actorId: user.id,
          actorName: displayName,
        });
        showNotice(
          statusRaw === 'restore'
            ? `Restored ${targetName}.`
            : `${statusRaw === 'suspended' ? 'Suspended' : 'Restricted'} ${targetName}.`,
        );
        return;
      }

      case 'toggle_site_mode': {
        const modeType = directive.modeType === 'read_only' ? 'read_only' : 'maintenance';
        const enabled = Boolean(directive.enabled);
        const msg =
          typeof directive.message === 'string' && directive.message.trim()
            ? directive.message.trim()
            : modeType === 'read_only'
              ? governance.readOnlyMode.message
              : governance.maintenance.message;
        if (modeType === 'read_only') {
          updateReadOnlyMode({ enabled, message: msg }, user.id, displayName);
          showNotice(`Read-Only mode ${enabled ? 'enabled' : 'disabled'}.`);
        } else {
          updateMaintenanceMode({ enabled, message: msg }, user.id, displayName);
          showNotice(`Maintenance mode ${enabled ? 'enabled' : 'disabled'}.`);
        }
        return;
      }

      case 'broadcast_alert': {
        const title = String(directive.title ?? 'System Notice');
        const body = String(directive.body ?? '');
        const tone =
          directive.tone === 'warning' || directive.tone === 'error' ? directive.tone : 'info';
        if (!body.trim()) return;
        broadcastSystemAlert({ title, body, tone }, user.id, displayName);
        showNotice(`Broadcast alert "${title}" sent.`);
        return;
      }
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(ADMIN_MASTER_SQL);
      setCopiedSql(true);
      showToast({ type: 'success', title: 'Master SQL copied' });
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  async function handleToggleVerify(member: ResolvedMemberProfile) {
    const liveVer = verificationMap[member.user_id];
    const currentlyVerified = member.is_verified || Boolean(liveVer?.is_verified);
    const targetIsOwner =
      member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
    const nextVerified = !currentlyVerified;
    const key = `verify:${member.user_id}`;
    setBusyKey(key);
    setActionError(null);

    try {
      await adminSetUserVerification(user.email, member.user_id, nextVerified, targetIsOwner);
      onVerificationUpdated(member.user_id, nextVerified, targetIsOwner);
      appendAuditLog({
        actorId: user.id,
        actorName: displayName,
        action: nextVerified ? 'Verified member' : 'Revoked verification',
        targetLabel: member.display_name,
        details: member.username ? `@${member.username}` : member.user_id,
      });
      showNotice(
        nextVerified
          ? `${member.display_name} is now verified.`
          : `Removed verification from ${member.display_name}.`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update verification.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleDeveloper(member: ResolvedMemberProfile) {
    const liveVer = verificationMap[member.user_id];
    const currentlyDev =
      Boolean(member.is_developer) ||
      Boolean(liveVer?.is_developer) ||
      governance.developerUserIds.includes(member.user_id);
    const targetIsOwner =
      member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
    const targetIsVerified = member.is_verified || Boolean(liveVer?.is_verified);
    const nextDev = !currentlyDev;
    const key = `dev:${member.user_id}`;
    setBusyKey(key);
    setActionError(null);

    try {
      await adminSetUserDeveloper(
        user.email,
        member.user_id,
        nextDev,
        targetIsOwner,
        targetIsVerified,
      );
      setDeveloperBadgeStatus(member.user_id, member.display_name, nextDev, user.id, displayName);
      onDeveloperUpdated?.(member.user_id, nextDev);
      showNotice(
        nextDev
          ? `Granted Developer badge to ${member.display_name}.`
          : `Removed Developer badge from ${member.display_name}.`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update developer badge.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runModerationAction(
    key: string,
    fn: () => Promise<void>,
    successMsg: string,
    auditAction?: string,
    auditTarget?: string,
  ) {
    if (busyKey) return;
    setBusyKey(key);
    setActionError(null);
    try {
      await fn();
      setConfirmKey(null);
      if (auditAction) {
        appendAuditLog({
          actorId: user.id,
          actorName: displayName,
          action: auditAction,
          targetLabel: auditTarget || key,
          details: successMsg,
        });
      }
      showNotice(successMsg);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Action blocked by RLS. Run the Master SQL in System & SQL first.',
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveReportedContent(report: CommunityReportRecord) {
    const postTarget = feedPosts.find((p) => p.id === report.targetId);
    const chatTarget = chatMessages.find((m) => m.id === report.targetId);
    const commentTarget = feedComments.find((c) => c.id === report.targetId);

    await runModerationAction(
      `rep-del:${report.id}`,
      async () => {
        if (postTarget) {
          await deleteFeedPost(postTarget);
          onDeleteFeedPost(postTarget.id);
        } else if (chatTarget) {
          await deleteWorldChatMessage(chatTarget, user.id, true);
          onDeleteChatMessage(chatTarget.id);
        } else if (commentTarget) {
          await deleteFeedComment(commentTarget, user.id, true);
          onDeleteFeedComment?.(commentTarget.id);
        }
        updateReportStatus(report.id, 'resolved', user.id, displayName);
      },
      'Offending content removed and report resolved.',
      'Removed reported content',
      `${report.targetType} by ${report.targetAuthorName}`,
    );
  }

  async function handlePublishOwnerAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (isPublishingAnnouncement) return;
    const cleanTitle = announceTitle.trim() || 'Official Announcement';
    const cleanBody = announceBody.trim();
    if (!cleanBody) {
      setActionError('Write an announcement message before broadcasting.');
      return;
    }

    setIsPublishingAnnouncement(true);
    setActionError(null);
    try {
      let createdPostId = `announce-${Date.now()}`;
      if (announcePostToFeed) {
        const created = await createFeedPost({
          userId: user.id,
          authorName: displayName,
          authorAvatar: avatarUrl ?? '',
          isAnonymous: false,
          authorIsOwner: true,
          authorIsVerified: true,
          caption: `${cleanTitle}\n\n${cleanBody}`,
          media: [],
        });
        createdPostId = created.id;
        onFeedPostCreated?.(created);
      }

      if (announceSendWorldChat) {
        try {
          const chatMsg = await sendWorldChatMessage({
            userId: user.id,
            authorName: displayName,
            authorAvatar: avatarUrl ?? '',
            isAnonymous: false,
            authorIsOwner: true,
            authorIsVerified: true,
            body: `[OFFICIAL ANNOUNCEMENT] ${cleanTitle}: ${cleanBody}`,
            media: [],
          });
          onChatMessageCreated?.(chatMsg);
        } catch {
          // Non-blocking chat broadcast
        }
      }

      if (announcePinBanner) {
        const banner: PinnedAnnouncementBanner = {
          id: createdPostId,
          title: cleanTitle,
          body: cleanBody,
          author_id: user.id,
          author_name: displayName,
          post_id: announcePostToFeed ? createdPostId : undefined,
          created_at: new Date().toISOString(),
        };
        onSetPinnedAnnouncement?.(banner);
        try {
          const ch = supabase.channel('onewall-owner-broadcast');
          ch.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              void ch
                .send({
                  type: 'broadcast',
                  event: 'pinned-banner',
                  payload: { banner },
                })
                .finally(() => {
                  window.setTimeout(() => void supabase.removeChannel(ch), 250);
                });
            }
          });
        } catch {
          // Non-blocking
        }
      }

      await notifyAllUsersOfOwnerPost({
        actorId: user.id,
        actorName: displayName,
        actorAvatar: avatarUrl ?? '',
        postId: createdPostId,
        caption: cleanBody,
        knownMemberIds: Object.keys(membersMap),
        isAnnouncement: true,
        customTitle: cleanTitle,
      });

      appendAuditLog({
        actorId: user.id,
        actorName: displayName,
        action: 'Published official announcement',
        targetLabel: cleanTitle,
        details: cleanBody.slice(0, 120),
      });

      setAnnounceBody('');
      showNotice('Official Announcement published and members notified.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to publish announcement.');
    } finally {
      setIsPublishingAnnouncement(false);
    }
  }

  async function handleClearPinnedBanner() {
    onSetPinnedAnnouncement?.(null);
    appendAuditLog({
      actorId: user.id,
      actorName: displayName,
      action: 'Cleared pinned announcement banner',
      targetLabel: 'Site-Wide Banner',
      details: '',
    });
    try {
      const ch = supabase.channel('onewall-owner-broadcast');
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch
            .send({
              type: 'broadcast',
              event: 'pinned-banner',
              payload: { banner: null },
            })
            .finally(() => {
              window.setTimeout(() => void supabase.removeChannel(ch), 250);
            });
        }
      });
    } catch {
      // Ignore
    }
    showNotice('Cleared pinned announcement banner.');
  }

  function handleExportMembersCsv() {
    const headers = [
      'user_id',
      'display_name',
      'username',
      'location',
      'online',
      'verified',
      'developer',
      'restriction_status',
      'restriction_reason',
      'restriction_expires_at',
    ];
    const rows = membersList.map((m) => {
      const liveVer = verificationMap[m.user_id];
      const isVer = m.is_verified || Boolean(liveVer?.is_verified);
      const isDev =
        Boolean(m.is_developer) ||
        Boolean(liveVer?.is_developer) ||
        governance.developerUserIds.includes(m.user_id);
      const restriction = getActiveRestriction(governance.restrictions, m.user_id);
      return [
        m.user_id,
        m.display_name,
        m.username,
        m.location,
        m.is_online ? 'yes' : 'no',
        isVer ? 'yes' : 'no',
        isDev ? 'yes' : 'no',
        restriction?.status ?? 'active',
        restriction?.reason ?? '',
        restriction?.expiresAt ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onewall-members-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Exported members directory CSV.');
  }

  function handleExportAuditCsv() {
    const headers = ['id', 'created_at', 'actor_name', 'action', 'target_label', 'details'];
    const rows = governance.auditLogs.map((entry) =>
      [
        entry.id,
        entry.createdAt,
        entry.actorName,
        entry.action,
        entry.targetLabel,
        entry.details,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onewall-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Exported audit log CSV.');
  }

  const q = modQuery.trim().toLowerCase();

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof Activity;
    badge?: number | string;
    highlight?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: Activity },
    {
      id: 'reports',
      label: 'Reports & Spam',
      icon: Flag,
      badge: pendingReportsCount > 0 ? pendingReportsCount : undefined,
      highlight: pendingReportsCount > 0,
    },
    { id: 'moderation', label: 'Moderation', icon: Trash2, badge: analyticsMetrics.totalContentItems },
    { id: 'members', label: 'Users & Roles', icon: Users, badge: analyticsMetrics.totalMembers },
    {
      id: 'live-arcade',
      label: 'Live & Arcade',
      icon: Radio,
      badge: liveStreams.length > 0 ? `${liveStreams.length} live` : undefined,
    },
    { id: 'hosting', label: 'Web Hosting', icon: Server },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    {
      id: 'controls',
      label: 'Site Controls',
      icon: Sliders,
      badge:
        governance.maintenance.enabled || governance.readOnlyMode.enabled
          ? 'LOCKED'
          : `${analyticsMetrics.enabledModulesCount}/${analyticsMetrics.totalModulesCount}`,
    },
    { id: 'system', label: 'Audit & SQL', icon: Database },
  ];

  const modCategories: Array<{
    id: ModCategory;
    label: string;
    count: number;
    icon: typeof Home;
  }> = [
    { id: 'feed', label: 'Feed Posts', count: feedPosts.length, icon: Home },
    { id: 'comments', label: 'Comments', count: feedComments.length, icon: MessageSquare },
    { id: 'stories', label: 'Stories (24h)', count: stories.length, icon: Camera },
    { id: 'chat', label: 'World Chat', count: chatMessages.length, icon: MessageCircle },
    { id: 'confessions', label: 'Confessions', count: confessions.length, icon: EyeOff },
    { id: 'polls', label: 'Polls', count: polls.length, icon: BarChart3 },
    { id: 'groups', label: 'Groups', count: studyGroups.length, icon: Users },
    { id: 'events', label: 'Events', count: campusEvents.length, icon: CalendarDays },
    { id: 'tutoring', label: 'Tutoring', count: tutoringListings.length, icon: BookOpen },
    { id: 'marketplace', label: 'Market', count: marketplaceItems.length, icon: Store },
    { id: 'suggestions', label: 'Ideas', count: suggestions.length, icon: MessageSquarePlus },
    { id: 'lost-found', label: 'Lost & Found', count: lostFoundItems.length, icon: PackageSearch },
  ];

  const activeLeaderboardEntries = arcadeBoards[selectedGameBoard] || [];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="admin-control-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#1C1014]/65 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ONEWALL Admin Command Center"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.975, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.975, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl h-[92vh] glass-modal rounded-3xl flex flex-col overflow-hidden text-[#1C1014] dark:text-zinc-100"
          >
            {/* Command Header */}
            <div className="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#3B0A18]/95 via-[#6D102A]/95 to-[#881337]/95 backdrop-blur-md border-b border-white/15 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <Crown className="w-4.5 h-4.5 text-[#F6DF8D]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                      ONEWALL Admin Command Center
                    </h2>
                    {(governance.maintenance.enabled || governance.readOnlyMode.enabled) && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-[10px] font-bold uppercase tracking-wider text-amber-100">
                        {governance.maintenance.enabled ? 'Maintenance' : 'Read-Only'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-rose-100/80 truncate">
                    Official: {OWNER_EMAIL} · Full platform moderation, modules, live &amp; arcade control
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsVoiceAssistantOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/35 text-emerald-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">AI Voice</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close admin control center"
                  className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4.5 h-4.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Mobile Scrollable Tab Strip */}
            <div className="md:hidden px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-1.5 overflow-x-auto glass-subtle shrink-0">
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setConfirmKey(null);
                      setActionError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[#881337] text-white'
                        : 'text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : tab.highlight
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Main 2-Pane Body */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Desktop Left Sidebar */}
              <aside className="hidden md:flex md:w-60 shrink-0 flex-col border-r border-black/[0.06] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.015] p-3 justify-between overflow-y-auto">
                <nav className="space-y-1" aria-label="Admin sections">
                  {navItems.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setConfirmKey(null);
                          setActionError(null);
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#881337] text-white shadow-xs'
                            : 'text-[#4A323A] dark:text-zinc-300 hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{tab.label}</span>
                        </span>
                        {tab.badge !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                              active
                                ? 'bg-white/20 text-white'
                                : tab.highlight
                                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                  : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#6B5058] dark:text-zinc-400'
                            }`}
                          >
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="pt-3 mt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2">
                  <div className="p-2.5 rounded-xl glass-subtle text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#6B5058] dark:text-zinc-400">Online Members</span>
                      <span className="font-bold tabular-nums">{analyticsMetrics.onlineMembers}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6B5058] dark:text-zinc-400">Active Streams</span>
                      <span className="font-bold tabular-nums">{liveStreams.length}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6B5058] dark:text-zinc-400">Restricted</span>
                      <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                        {analyticsMetrics.restrictedAccounts}
                      </span>
                    </div>
                  </div>
                </div>
              </aside>

              {/* Right Content Workspace */}
              <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 space-y-5">
                {actionError && (
                  <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{actionError}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActionError(null)}
                      className="font-semibold underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {actionSuccess && (
                  <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{actionSuccess}</span>
                  </div>
                )}

                {/* =========================================================
                    1. OVERVIEW TAB
                    ========================================================= */}
                {activeTab === 'overview' && (
                  <div className="space-y-5">
                    {/* KPI Summary Grid */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="p-4 rounded-2xl glass-surface">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                          Online / Members
                        </p>
                        <p className="text-2xl font-bold mt-1 tabular-nums">
                          {analyticsMetrics.onlineMembers}{' '}
                          <span className="text-sm font-medium text-[#6B5058] dark:text-zinc-400">
                            / {analyticsMetrics.totalMembers}
                          </span>
                        </p>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                          {analyticsMetrics.verifiedMembers} verified · {analyticsMetrics.developerMembers} devs
                        </p>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                          Pending Reports
                        </p>
                        <p className="text-2xl font-bold mt-1 tabular-nums">
                          {pendingReportsCount}
                        </p>
                        <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 mt-1 tabular-nums">
                          {spamSignals.length} auto spam signal{spamSignals.length === 1 ? '' : 's'}
                        </p>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                          Indexed Content
                        </p>
                        <p className="text-2xl font-bold mt-1 tabular-nums">
                          {analyticsMetrics.totalContentItems}
                        </p>
                        <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 mt-1 tabular-nums">
                          Avg {analyticsMetrics.avgEngagement} interactions / post
                        </p>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                          Enforcement
                        </p>
                        <p className="text-2xl font-bold mt-1 tabular-nums">
                          {analyticsMetrics.restrictedAccounts}
                        </p>
                        <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 mt-1 tabular-nums">
                          {governance.blockedWords.length} blocked terms ·{' '}
                          {governance.chatSlowModeSeconds > 0
                            ? `${governance.chatSlowModeSeconds}s slow`
                            : 'No slow-mode'}
                        </p>
                      </div>
                    </div>

                    {/* Emergency Controls + Quick Launch */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Emergency Platform Switches</span>
                          </h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('controls')}
                            className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                          >
                            All Controls
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3 p-3 rounded-xl glass-subtle">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">Maintenance Mode</p>
                            <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                              Lock non-admin members out with notice screen
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !governance.maintenance.enabled;
                              updateMaintenanceMode(
                                { enabled: next, message: maintenanceDraftMsg },
                                user.id,
                                displayName,
                              );
                              showNotice(`Maintenance mode ${next ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                              governance.maintenance.enabled
                                ? 'bg-red-600 text-white'
                                : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#1C1014] dark:text-zinc-200 hover:bg-black/10'
                            }`}
                          >
                            {governance.maintenance.enabled ? 'Active' : 'Enable'}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3 p-3 rounded-xl glass-subtle">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">Community Read-Only Lockdown</p>
                            <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                              Allow reading everywhere, freeze member posting/chat
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !governance.readOnlyMode.enabled;
                              updateReadOnlyMode(
                                { enabled: next, message: readOnlyDraftMsg },
                                user.id,
                                displayName,
                              );
                              showNotice(`Read-Only lockdown ${next ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                              governance.readOnlyMode.enabled
                                ? 'bg-amber-600 text-white'
                                : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#1C1014] dark:text-zinc-200 hover:bg-black/10'
                            }`}
                          >
                            {governance.readOnlyMode.enabled ? 'Active' : 'Enable'}
                          </button>
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <History className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Latest Audit Actions</span>
                          </h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('system')}
                            className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                          >
                            Full Log ({governance.auditLogs.length})
                          </button>
                        </div>

                        {governance.auditLogs.length === 0 ? (
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-6 text-center">
                            No administrative actions logged yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {governance.auditLogs.slice(0, 4).map((entry) => (
                              <div
                                key={entry.id}
                                className="px-3 py-2 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold truncate">{entry.action}</p>
                                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                                    {entry.targetLabel}
                                  </p>
                                </div>
                                <span className="text-[10px] text-[#6B5058] dark:text-zinc-400 shrink-0 tabular-nums">
                                  {formatDateShort(entry.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Platform Inventory Matrix */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">All Platform Spaces Inventory</h3>
                        <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                          Click any space to moderate its items
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                        {modCategories.map((cat) => {
                          const Icon = cat.icon;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => {
                                setModCategory(cat.id);
                                setActiveTab('moderation');
                              }}
                              className="p-3 rounded-xl glass-subtle hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{cat.label}</p>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                  {cat.count} item{cat.count === 1 ? '' : 's'}
                                </p>
                              </div>
                              <Icon className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* =========================================================
                    2. REPORTS & SPAM TAB
                    ========================================================= */}
                {activeTab === 'reports' && (
                  <div className="space-y-5">
                    {/* Reports Queue */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Flag className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Community Reports Queue</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Inspect flagged posts, comments, messages, and accounts.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-[#6B5058] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                            <input
                              type="text"
                              value={reportQuery}
                              onChange={(e) => setReportQuery(e.target.value)}
                              placeholder="Filter reports..."
                              className="pl-8 pr-3 py-1.5 rounded-lg glass-subtle text-xs outline-none focus:ring-2 focus:ring-[#881337]/30 w-40"
                            />
                          </div>
                          {(['all', 'pending', 'reviewed', 'resolved', 'dismissed'] as const).map(
                            (st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setReportFilter(st)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                                  reportFilter === st
                                    ? 'bg-[#881337] text-white'
                                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                                }`}
                              >
                                {st}
                              </button>
                            ),
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const removed = clearResolvedReports(user.id, displayName);
                              showNotice(
                                removed > 0
                                  ? `Cleared ${removed} resolved report(s).`
                                  : 'No resolved reports to clear.',
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            Clear Resolved
                          </button>
                        </div>
                      </div>

                      {filteredReports.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#6B5058] dark:text-zinc-400">
                          No reports matching this filter.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {filteredReports.map((rep) => (
                            <div
                              key={rep.id}
                              className="p-3.5 rounded-xl glass-subtle space-y-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-md bg-[#881337]/12 dark:bg-rose-500/20 text-[#881337] dark:text-rose-200 text-[10px] font-bold uppercase">
                                      {rep.targetType}
                                    </span>
                                    <span className="text-xs font-bold">{rep.targetAuthorName || 'Member'}</span>
                                    <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                      reported by {rep.reporterName} · {formatDateShort(rep.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                                    Reason: {rep.reason}
                                  </p>
                                  {rep.targetExcerpt && (
                                    <p className="text-xs text-[#5C434B] dark:text-zinc-300 line-clamp-2">
                                      &ldquo;{rep.targetExcerpt}&rdquo;
                                    </p>
                                  )}
                                </div>

                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                                    rep.status === 'pending'
                                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                      : rep.status === 'resolved'
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300'
                                  }`}
                                >
                                  {rep.status}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveReportedContent(rep)}
                                  disabled={busyKey === `rep-del:${rep.id}`}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Remove Content &amp; Resolve
                                </button>
                                {rep.targetAuthorId && rep.targetAuthorId !== user.id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUserRestriction({
                                        targetUserId: rep.targetAuthorId,
                                        targetName: rep.targetAuthorName || 'Member',
                                        status: 'restricted',
                                        reason: rep.reason,
                                        actorId: user.id,
                                        actorName: displayName,
                                        durationHours: 24,
                                      });
                                      updateReportStatus(rep.id, 'resolved', user.id, displayName);
                                      showNotice(`Restricted ${rep.targetAuthorName} (24h) & resolved report.`);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Restrict Author (24h)
                                  </button>
                                )}
                                {rep.status !== 'reviewed' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateReportStatus(rep.id, 'reviewed', user.id, displayName);
                                      showNotice('Report marked as reviewed.');
                                    }}
                                    className="px-2.5 py-1 rounded-lg glass-surface text-xs font-semibold cursor-pointer"
                                  >
                                    Mark Reviewed
                                  </button>
                                )}
                                {rep.status !== 'dismissed' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateReportStatus(rep.id, 'dismissed', user.id, displayName);
                                      showNotice('Report dismissed.');
                                    }}
                                    className="px-2.5 py-1 rounded-lg glass-surface text-xs font-semibold cursor-pointer"
                                  >
                                    Dismiss
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Automated Spam & Flood Guard + Blocked Words */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <ShieldBan className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                          <span>Automated Spam &amp; Flood Signals</span>
                        </h3>
                        {spamSignals.length === 0 ? (
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-4">
                            No duplicate or rapid-burst spam signals detected right now.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-72 overflow-y-auto">
                            {spamSignals.map((sig) => (
                              <div key={sig.id} className="p-3 rounded-xl glass-subtle space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold">{sig.authorName}</span>
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                    {sig.reason}
                                  </span>
                                </div>
                                <p className="text-xs text-[#5C434B] dark:text-zinc-300 line-clamp-2">
                                  {sig.sample}
                                </p>
                                <div className="flex items-center gap-2 pt-0.5">
                                  {sig.post && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `spam-post:${sig.post!.id}`,
                                          async () => {
                                            await deleteFeedPost(sig.post!);
                                            onDeleteFeedPost(sig.post!.id);
                                          },
                                          'Removed spam post.',
                                          'Removed spam post',
                                          sig.authorName,
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Delete Post
                                    </button>
                                  )}
                                  {sig.chat && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `spam-chat:${sig.chat!.id}`,
                                          async () => {
                                            await deleteWorldChatMessage(sig.chat!, user.id, true);
                                            onDeleteChatMessage(sig.chat!.id);
                                          },
                                          'Removed spam chat message.',
                                          'Removed spam chat message',
                                          sig.authorName,
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Delete Chat
                                    </button>
                                  )}
                                  {sig.authorId && sig.authorId !== user.id && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setUserRestriction({
                                          targetUserId: sig.authorId,
                                          targetName: sig.authorName,
                                          status: 'restricted',
                                          reason: sig.reason,
                                          actorId: user.id,
                                          actorName: displayName,
                                          durationHours: 24,
                                        });
                                        showNotice(`Restricted ${sig.authorName} for 24h.`);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Restrict 24h
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Filter className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                          <span>Blocked Words &amp; Auto-Filter</span>
                        </h3>
                        <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                          Posts and World Chat messages containing blocked terms are rejected automatically.
                        </p>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const clean = blockedWordInput.trim().toLowerCase();
                            if (clean.length < 2) return;
                            updateBlockedWords(
                              [...governance.blockedWords, clean],
                              user.id,
                              displayName,
                            );
                            setBlockedWordInput('');
                            showNotice(`Added "${clean}" to blocked words.`);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={blockedWordInput}
                            onChange={(e) => setBlockedWordInput(e.target.value)}
                            placeholder="Add blocked keyword or phrase..."
                            className="flex-1 px-3 py-2 rounded-xl glass-subtle text-xs outline-none focus:ring-2 focus:ring-[#881337]/30"
                          />
                          <button
                            type="submit"
                            className="px-3 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add</span>
                          </button>
                        </form>
                        <div className="flex flex-wrap gap-1.5">
                          {governance.blockedWords.length === 0 ? (
                            <span className="text-xs text-[#6B5058] dark:text-zinc-400">
                              No blocked keywords configured.
                            </span>
                          ) : (
                            governance.blockedWords.map((word) => (
                              <span
                                key={word}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-subtle text-xs font-medium"
                              >
                                <span>{word}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlockedWords(
                                      governance.blockedWords.filter((w) => w !== word),
                                      user.id,
                                      displayName,
                                    );
                                    showNotice(`Removed "${word}".`);
                                  }}
                                  aria-label={`Remove ${word}`}
                                  className="text-red-600 dark:text-red-400 hover:opacity-80 cursor-pointer"
                                >
                                  <X className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* =========================================================
                    3. COMPLETE 12-CATEGORY CONTENT MODERATION TAB
                    ========================================================= */}
                {activeTab === 'moderation' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {modCategories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setModCategory(cat.id);
                              setConfirmKey(null);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              modCategory === cat.id
                                ? 'bg-[#881337] text-white'
                                : 'glass-surface text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <span>{cat.label}</span>
                            <span className="opacity-80 tabular-nums">({cat.count})</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        {(modCategory === 'groups' ||
                          modCategory === 'events' ||
                          modCategory === 'tutoring') && (
                          <button
                            type="button"
                            onClick={() => void loadPlusCollections()}
                            disabled={isLoadingPlusData}
                            className="px-2.5 py-1.5 rounded-lg glass-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isLoadingPlusData ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>Refresh</span>
                          </button>
                        )}
                        <div className="relative">
                          <Search
                            className="w-3.5 h-3.5 text-[#6B5058] absolute left-2.5 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={modQuery}
                            onChange={(e) => setModQuery(e.target.value)}
                            placeholder={`Search ${modCategory}...`}
                            className="pl-8 pr-3 py-1.5 rounded-xl glass-surface text-xs outline-none focus:ring-2 focus:ring-[#881337]/30 w-44 sm:w-56"
                          />
                        </div>
                      </div>
                    </div>

                    {/* FEED POSTS */}
                    {modCategory === 'feed' && (
                      <div className="space-y-2.5">
                        {feedPosts
                          .filter(
                            (p) =>
                              !q ||
                              p.caption.toLowerCase().includes(q) ||
                              p.author_name.toLowerCase().includes(q) ||
                              getRealPosterInfo(p.user_id).label.toLowerCase().includes(q),
                          )
                          .map((post) => {
                            const poster = getRealPosterInfo(post.user_id);
                            return (
                              <div
                                key={post.id}
                                className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap text-xs">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(post.user_id)}
                                      className="font-bold hover:underline cursor-pointer"
                                    >
                                      {post.is_anonymous
                                        ? `${post.author_name?.trim() || 'Anonymous'} (${poster.label})`
                                        : post.author_name}
                                    </button>
                                    <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      {formatDateShort(post.created_at)} · {post.media.length} media
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-2">
                                    {post.caption || '[Media-only post]'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {confirmKey === `del-post:${post.id}` ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void runModerationAction(
                                            `del-post:${post.id}`,
                                            async () => {
                                              await deleteFeedPost(post);
                                              onDeleteFeedPost(post.id);
                                            },
                                            'Feed post deleted.',
                                            'Deleted feed post',
                                            poster.label,
                                          )
                                        }
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmKey(null)}
                                        className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(`del-post:${post.id}`)}
                                      className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Delete</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* COMMENTS */}
                    {modCategory === 'comments' && (
                      <div className="space-y-2.5">
                        {feedComments
                          .filter(
                            (c) =>
                              !q ||
                              c.body.toLowerCase().includes(q) ||
                              c.author_name.toLowerCase().includes(q) ||
                              getRealPosterInfo(c.user_id).label.toLowerCase().includes(q),
                          )
                          .map((comment) => {
                            const poster = getRealPosterInfo(comment.user_id);
                            return (
                              <div
                                key={comment.id}
                                className="p-3.5 rounded-2xl glass-surface flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(comment.user_id)}
                                      className="font-bold hover:underline cursor-pointer"
                                    >
                                      {comment.is_anonymous
                                        ? `${comment.author_name?.trim() || 'Anonymous'} (${poster.label})`
                                        : comment.author_name}
                                    </button>
                                    <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      {formatDateShort(comment.created_at)}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-2">
                                    {comment.body}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-comment:${comment.id}`,
                                      async () => {
                                        await deleteFeedComment(comment, user.id, true);
                                        onDeleteFeedComment?.(comment.id);
                                      },
                                      'Comment deleted.',
                                      'Deleted comment',
                                      poster.label,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* STORIES (24H) */}
                    {modCategory === 'stories' && (
                      <div className="space-y-2.5">
                        {stories.length === 0 ? (
                          <div className="p-8 rounded-2xl glass-surface text-center text-xs text-[#6B5058] dark:text-zinc-400">
                            No active 24-hour stories right now.
                          </div>
                        ) : (
                          stories
                            .filter(
                              (s) =>
                                !q ||
                                s.author_name.toLowerCase().includes(q) ||
                                s.caption.toLowerCase().includes(q),
                            )
                            .map((story) => (
                              <div
                                key={story.id}
                                className="p-3.5 rounded-2xl glass-surface flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {story.media_url ? (
                                    isVideoStory(story) ? (
                                      <video
                                        src={story.media_url}
                                        muted
                                        playsInline
                                        preload="metadata"
                                        className="w-11 h-14 rounded-lg object-cover border border-black/10 dark:border-white/10 shrink-0 bg-black"
                                      />
                                    ) : (
                                      <img
                                        src={story.media_url}
                                        alt={story.author_name}
                                        className="w-11 h-14 rounded-lg object-cover border border-black/10 dark:border-white/10 shrink-0"
                                      />
                                    )
                                  ) : (
                                    <div className="w-11 h-14 rounded-lg bg-[#881337]/15 flex items-center justify-center shrink-0">
                                      <Camera className="w-4 h-4 text-[#881337]" aria-hidden="true" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(story.user_id)}
                                      className="text-xs font-bold hover:underline cursor-pointer"
                                    >
                                      {story.author_name}
                                    </button>
                                    <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-1">
                                      {story.caption || (isVideoStory(story) ? 'Video Story' : 'Photo Story')}
                                    </p>
                                    <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      Posted {formatDateShort(story.created_at)} · Expires{' '}
                                      {formatDateShort(story.expires_at)}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-story:${story.id}`,
                                      async () => {
                                        await deleteUserStory(story, user.id, true);
                                        onDeleteStory?.(story.id);
                                      },
                                      'Story deleted.',
                                      'Deleted 24h story',
                                      story.author_name,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            ))
                        )}
                      </div>
                    )}

                    {/* WORLD CHAT */}
                    {modCategory === 'chat' && (
                      <div className="space-y-2.5">
                        {chatMessages
                          .slice()
                          .reverse()
                          .filter(
                            (m) =>
                              !q ||
                              m.body.toLowerCase().includes(q) ||
                              m.author_name.toLowerCase().includes(q) ||
                              getRealPosterInfo(m.user_id).label.toLowerCase().includes(q),
                          )
                          .slice(0, 80)
                          .map((msg) => {
                            const poster = getRealPosterInfo(msg.user_id);
                            return (
                              <div
                                key={msg.id}
                                className="p-3.5 rounded-2xl glass-surface flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(msg.user_id)}
                                      className="font-bold hover:underline cursor-pointer"
                                    >
                                      {msg.is_anonymous
                                        ? `${msg.author_name?.trim() || 'Anonymous'} (${poster.label})`
                                        : msg.author_name}
                                    </button>
                                    <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      {formatDateShort(msg.created_at)}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-2">
                                    {msg.body || '[Attachment]'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-chat:${msg.id}`,
                                      async () => {
                                        await deleteWorldChatMessage(msg, user.id, true);
                                        onDeleteChatMessage(msg.id);
                                      },
                                      'Chat message removed.',
                                      'Deleted world chat message',
                                      poster.label,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* CONFESSIONS */}
                    {modCategory === 'confessions' && (
                      <div className="space-y-2.5">
                        {numberedConfessions
                          .filter((c) => !q || c.content.toLowerCase().includes(q))
                          .map((item) => {
                            const poster = getRealPosterInfo(item.user_id);
                            return (
                              <div
                                key={item.id}
                                className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap text-xs">
                                    <span className="font-bold text-[#881337] dark:text-rose-300 tabular-nums">
                                      Confession #{item.displayNumber}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(item.user_id)}
                                      className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold hover:underline cursor-pointer"
                                    >
                                      Real poster: {poster.label}
                                    </button>
                                  </div>
                                  <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-2">
                                    {item.content}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-conf:${item.id}`,
                                      async () => {
                                        await deleteConfession(item.id, user.id, true);
                                        onDeleteConfession(item.id);
                                      },
                                      `Deleted Confession #${item.displayNumber}.`,
                                      'Deleted confession',
                                      `#${item.displayNumber} (${poster.label})`,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* POLLS */}
                    {modCategory === 'polls' && (
                      <div className="space-y-2.5">
                        {polls
                          .filter(
                            (p) =>
                              !q ||
                              p.question.toLowerCase().includes(q) ||
                              p.creator_name.toLowerCase().includes(q),
                          )
                          .map((poll) => (
                            <div
                              key={poll.id}
                              className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                      poll.is_closed
                                        ? 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300'
                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {poll.is_closed ? 'Closed' : 'Open'}
                                  </span>
                                  <span className="font-bold">{poll.question}</span>
                                </div>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                  By {poll.creator_name} · {poll.options.length} options
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `poll-toggle:${poll.id}`,
                                      async () => {
                                        await togglePollClosed(
                                          poll.id,
                                          user.id,
                                          !poll.is_closed,
                                          true,
                                        );
                                        onTogglePollClosed(poll.id, !poll.is_closed);
                                      },
                                      poll.is_closed ? 'Poll reopened.' : 'Poll closed.',
                                      poll.is_closed ? 'Reopened poll' : 'Closed poll',
                                      poll.question,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                                >
                                  {poll.is_closed ? 'Reopen' : 'Close Poll'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-poll:${poll.id}`,
                                      async () => {
                                        await deletePoll(poll.id, user.id, true);
                                        onDeletePoll(poll.id);
                                      },
                                      'Poll deleted.',
                                      'Deleted poll',
                                      poll.question,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}

                    {/* GROUPS & STUDY CIRCLES */}
                    {modCategory === 'groups' && (
                      <div className="space-y-2.5">
                        {studyGroups.length === 0 ? (
                          <div className="p-8 rounded-2xl glass-surface text-center text-xs text-[#6B5058] dark:text-zinc-400">
                            No study circles or groups found.
                          </div>
                        ) : (
                          studyGroups
                            .filter(
                              (g) =>
                                !q ||
                                g.name.toLowerCase().includes(q) ||
                                g.topic.toLowerCase().includes(q) ||
                                g.creator_name.toLowerCase().includes(q),
                            )
                            .map((group) => {
                              const count = groupMembers.filter((m) => m.group_id === group.id).length;
                              return (
                                <div
                                  key={group.id}
                                  className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap text-xs">
                                      <span className="px-2 py-0.5 rounded-md bg-[#881337]/12 text-[#881337] dark:text-rose-200 text-[10px] font-bold uppercase">
                                        {group.visibility}
                                      </span>
                                      <span className="font-bold">{group.name}</span>
                                      <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                        {group.topic} · {count} member{count === 1 ? '' : 's'}
                                      </span>
                                    </div>
                                    <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-1">
                                      Created by {group.creator_name} — {group.description || 'No description'}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runModerationAction(
                                        `del-group:${group.id}`,
                                        async () => {
                                          await deleteStudyGroup(group.id);
                                          setStudyGroups((prev) => prev.filter((x) => x.id !== group.id));
                                        },
                                        `Deleted group "${group.name}".`,
                                        'Deleted study group',
                                        group.name,
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete Group</span>
                                  </button>
                                </div>
                              );
                            })
                        )}
                      </div>
                    )}

                    {/* CAMPUS EVENTS */}
                    {modCategory === 'events' && (
                      <div className="space-y-2.5">
                        {campusEvents.length === 0 ? (
                          <div className="p-8 rounded-2xl glass-surface text-center text-xs text-[#6B5058] dark:text-zinc-400">
                            No campus events created yet.
                          </div>
                        ) : (
                          campusEvents
                            .filter(
                              (ev) =>
                                !q ||
                                ev.title.toLowerCase().includes(q) ||
                                ev.location.toLowerCase().includes(q) ||
                                ev.creator_name.toLowerCase().includes(q),
                            )
                            .map((ev) => {
                              const goingCount = eventRsvps.filter(
                                (r) => r.event_id === ev.id && r.status === 'going',
                              ).length;
                              const interestedCount = eventRsvps.filter(
                                (r) => r.event_id === ev.id && r.status === 'interested',
                              ).length;
                              return (
                                <div
                                  key={ev.id}
                                  className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap text-xs">
                                      <span className="font-bold">{ev.title}</span>
                                      <span className="px-2 py-0.5 rounded-md glass-subtle text-[10px] font-semibold">
                                        {ev.category}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      {formatDateShort(ev.starts_at)} · {ev.is_online ? 'Online' : ev.location || 'Campus'} ·{' '}
                                      {goingCount} going, {interestedCount} interested · Host: {ev.creator_name}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runModerationAction(
                                        `del-event:${ev.id}`,
                                        async () => {
                                          await deleteCampusEvent(ev.id);
                                          setCampusEvents((prev) => prev.filter((x) => x.id !== ev.id));
                                        },
                                        `Deleted event "${ev.title}".`,
                                        'Deleted campus event',
                                        ev.title,
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete Event</span>
                                  </button>
                                </div>
                              );
                            })
                        )}
                      </div>
                    )}

                    {/* PEER TUTORING & NOTES */}
                    {modCategory === 'tutoring' && (
                      <div className="space-y-2.5">
                        {tutoringListings.length === 0 ? (
                          <div className="p-8 rounded-2xl glass-surface text-center text-xs text-[#6B5058] dark:text-zinc-400">
                            No tutoring offers, requests, or notes listings found.
                          </div>
                        ) : (
                          tutoringListings
                            .filter(
                              (l) =>
                                !q ||
                                l.title.toLowerCase().includes(q) ||
                                l.subject.toLowerCase().includes(q) ||
                                l.author_name.toLowerCase().includes(q),
                            )
                            .map((item) => {
                              const revs = tutoringReviews.filter((r) => r.listing_id === item.id);
                              const avgRating =
                                revs.length > 0
                                  ? (
                                      revs.reduce((s, r) => s + r.rating, 0) / revs.length
                                    ).toFixed(1)
                                  : null;
                              return (
                                <div
                                  key={item.id}
                                  className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap text-xs">
                                      <span className="px-2 py-0.5 rounded-md glass-subtle text-[10px] font-bold uppercase">
                                        {item.listing_type}
                                      </span>
                                      <span className="font-bold">{item.title}</span>
                                      {item.is_verified_notes && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                          <BadgeCheck className="w-3 h-3" aria-hidden="true" />
                                          Verified Notes
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                      {item.subject} · By {item.author_name}
                                      {avgRating ? ` · Rating ${avgRating}/5 (${revs.length})` : ''}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `verify-tutor:${item.id}`,
                                          async () => {
                                            const next = !item.is_verified_notes;
                                            await adminToggleTutoringVerifiedNotes(item.id, next);
                                            setTutoringListings((prev) =>
                                              prev.map((x) =>
                                                x.id === item.id
                                                  ? { ...x, is_verified_notes: next }
                                                  : x,
                                              ),
                                            );
                                          },
                                          item.is_verified_notes
                                            ? 'Removed Verified Notes mark.'
                                            : 'Marked listing as Verified Notes.',
                                          item.is_verified_notes
                                            ? 'Unverified tutoring notes'
                                            : 'Verified tutoring notes',
                                          item.title,
                                        )
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                        item.is_verified_notes
                                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                          : 'glass-subtle text-[#4A323A] dark:text-zinc-200'
                                      }`}
                                    >
                                      <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{item.is_verified_notes ? 'Verified' : 'Verify Notes'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `del-tutor:${item.id}`,
                                          async () => {
                                            await deleteTutoringListing(item.id);
                                            setTutoringListings((prev) =>
                                              prev.filter((x) => x.id !== item.id),
                                            );
                                          },
                                          'Tutoring listing deleted.',
                                          'Deleted tutoring listing',
                                          item.title,
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                        )}
                      </div>
                    )}

                    {/* MARKETPLACE */}
                    {modCategory === 'marketplace' && (
                      <div className="space-y-2.5">
                        {marketplaceItems
                          .filter(
                            (m) =>
                              !q ||
                              m.title.toLowerCase().includes(q) ||
                              m.seller_name.toLowerCase().includes(q),
                          )
                          .map((item) => (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                      item.status === 'sold'
                                        ? 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300'
                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {item.status}
                                  </span>
                                  <span className="font-bold">{item.title}</span>
                                  <span className="font-semibold text-[#881337] dark:text-rose-300 tabular-nums">
                                    {item.price || 'Free'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                  Seller: {item.seller_name} · {item.pickup_location || 'Campus'}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `mkt-status:${item.id}`,
                                      async () => {
                                        const next: MarketplaceStatus =
                                          item.status === 'sold' ? 'available' : 'sold';
                                        await updateMarketplaceStatus(item.id, next);
                                        onUpdateMarketplaceStatus(item.id, next);
                                      },
                                      'Marketplace status updated.',
                                      'Updated marketplace status',
                                      item.title,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                                >
                                  {item.status === 'sold' ? 'Mark Available' : 'Mark Sold'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-mkt:${item.id}`,
                                      async () => {
                                        await deleteMarketplaceItem(item);
                                        onDeleteMarketplaceItem(item.id);
                                      },
                                      'Marketplace listing deleted.',
                                      'Deleted marketplace listing',
                                      item.title,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}

                    {/* IDEAS / SUGGESTIONS */}
                    {modCategory === 'suggestions' && (
                      <div className="space-y-2.5">
                        {suggestions
                          .filter(
                            (s) =>
                              !q ||
                              s.title.toLowerCase().includes(q) ||
                              s.details.toLowerCase().includes(q) ||
                              s.author_name.toLowerCase().includes(q) ||
                              getRealPosterInfo(s.user_id).label.toLowerCase().includes(q),
                          )
                          .map((s) => {
                            const poster = getRealPosterInfo(s.user_id);
                            return (
                              <div
                                key={s.id}
                                className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap text-xs">
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                        s.status === 'done'
                                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                      }`}
                                    >
                                      {s.status}
                                    </span>
                                    <span className="font-bold">{s.title}</span>
                                    <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                      by{' '}
                                      {s.is_anonymous
                                        ? `${s.author_name?.trim() || 'Anonymous'} (${poster.label})`
                                        : s.author_name}{' '}
                                      · {s.vote_count} votes
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#4A323A] dark:text-zinc-300 line-clamp-1">
                                    {s.details}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runModerationAction(
                                        `sugg-status:${s.id}`,
                                        async () => {
                                          const next: SuggestionStatus =
                                            s.status === 'done' ? 'open' : 'done';
                                          await updateSuggestionStatus(s.id, next);
                                          onUpdateSuggestionStatus?.(s.id, next);
                                        },
                                        s.status === 'done'
                                          ? 'Marked idea as Open.'
                                          : 'Marked idea as Done.',
                                        'Updated suggestion status',
                                        s.title,
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                                  >
                                    {s.status === 'done' ? 'Reopen' : 'Mark Done'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runModerationAction(
                                        `del-sugg:${s.id}`,
                                        async () => {
                                          await deleteSuggestion(s);
                                          onDeleteSuggestion(s.id);
                                        },
                                        'Suggestion deleted.',
                                        'Deleted suggestion',
                                        s.title,
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* LOST & FOUND */}
                    {modCategory === 'lost-found' && (
                      <div className="space-y-2.5">
                        {lostFoundItems
                          .filter(
                            (l) =>
                              !q ||
                              l.title.toLowerCase().includes(q) ||
                              l.location.toLowerCase().includes(q),
                          )
                          .map((item) => (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-2xl glass-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap text-xs">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                      item.report_type === 'lost'
                                        ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {item.report_type}
                                  </span>
                                  <span className="font-bold">{item.title}</span>
                                  <span className="px-2 py-0.5 rounded-md glass-subtle text-[10px] font-semibold uppercase">
                                    {item.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                  {item.location || 'Campus'} · Posted by {item.author_name}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `lf-status:${item.id}`,
                                      async () => {
                                        const next: LostFoundStatus =
                                          item.status === 'resolved' ? 'active' : 'resolved';
                                        await updateLostFoundStatus(item.id, next);
                                        onUpdateLostFoundStatus?.(item.id, next);
                                      },
                                      item.status === 'resolved'
                                        ? 'Marked report Active.'
                                        : 'Marked report Resolved.',
                                      'Updated Lost & Found status',
                                      item.title,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                                >
                                  {item.status === 'resolved' ? 'Reopen' : 'Mark Resolved'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `del-lf:${item.id}`,
                                      async () => {
                                        await deleteLostFoundItem(item);
                                        onDeleteLostFound(item.id);
                                      },
                                      'Lost & Found entry deleted.',
                                      'Deleted Lost & Found entry',
                                      item.title,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {/* =========================================================
                    4. USERS & ROLES TAB
                    ========================================================= */}
                {activeTab === 'members' && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <Search
                              className="w-3.5 h-3.5 text-[#6B5058] absolute left-2.5 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              value={memberQuery}
                              onChange={(e) => setMemberQuery(e.target.value)}
                              placeholder="Search name, @username, ID..."
                              className="pl-8 pr-3 py-1.5 rounded-xl glass-subtle text-xs outline-none focus:ring-2 focus:ring-[#881337]/30 w-52"
                            />
                          </div>
                          {(
                            [
                              'all',
                              'online',
                              'verified',
                              'developers',
                              'restricted',
                              'suspended',
                            ] as const
                          ).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setMemberFilter(f)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                                memberFilter === f
                                  ? 'bg-[#881337] text-white'
                                  : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={handleExportMembersCsv}
                          className="px-3 py-1.5 rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Export CSV</span>
                        </button>
                      </div>

                      {/* Enforcement Defaults */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400 mb-1">
                            Restriction Reason
                          </label>
                          <input
                            type="text"
                            value={restrictReasonDraft}
                            onChange={(e) => setRestrictReasonDraft(e.target.value)}
                            placeholder="Reason shown to user..."
                            className="w-full px-2.5 py-1.5 rounded-lg glass-subtle text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400 mb-1">
                            Duration
                          </label>
                          <div className="flex items-center gap-1">
                            {(['24h', '7d', 'perm'] as const).map((dur) => (
                              <button
                                key={dur}
                                type="button"
                                onClick={() => setRestrictDuration(dur)}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                  restrictDuration === dur
                                    ? 'bg-[#881337] text-white'
                                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                                }`}
                              >
                                {dur === 'perm' ? 'Permanent' : dur}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400 mb-1">
                            Internal Admin Note
                          </label>
                          <input
                            type="text"
                            value={restrictNoteDraft}
                            onChange={(e) => setRestrictNoteDraft(e.target.value)}
                            placeholder="Private note (admins only)..."
                            className="w-full px-2.5 py-1.5 rounded-lg glass-subtle text-xs outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {membersList.map((member) => {
                        const liveVer = verificationMap[member.user_id];
                        const isVer = member.is_verified || Boolean(liveVer?.is_verified);
                        const isTargetOwner =
                          member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
                        const isDev =
                          Boolean(member.is_developer) ||
                          Boolean(liveVer?.is_developer) ||
                          governance.developerUserIds.includes(member.user_id);
                        const restriction = getActiveRestriction(
                          governance.restrictions,
                          member.user_id,
                        );
                        const isSelf = member.user_id === user.id;

                        return (
                          <div
                            key={member.user_id}
                            className="p-3.5 rounded-2xl glass-surface flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative shrink-0">
                                <UserAvatar
                                  src={member.avatar_url}
                                  name={member.display_name}
                                  className="w-10 h-10 border border-black/10 dark:border-white/15"
                                  fallbackClassName="bg-[#881337] text-white font-bold"
                                />
                                {member.is_online && (
                                  <span
                                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900"
                                    title="Online"
                                  />
                                )}
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => onOpenProfile(member.user_id)}
                                    className="text-xs font-bold hover:underline cursor-pointer truncate"
                                  >
                                    {member.display_name}
                                  </button>
                                  <UserBadges
                                    isOwner={isTargetOwner}
                                    isDeveloper={isDev}
                                    isVerified={isVer}
                                    compact
                                  />
                                  {restriction && (
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                        restriction.status === 'suspended'
                                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      {restriction.status}
                                      {restriction.expiresAt
                                        ? ` until ${formatDateShort(restriction.expiresAt)}`
                                        : ''}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                                  {member.username ? `@${member.username}` : 'No username'} ·{' '}
                                  {member.location || 'No location'}
                                  {restriction?.adminNote ? ` · Note: ${restriction.adminNote}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleToggleVerify(member)}
                                disabled={busyKey === `verify:${member.user_id}`}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                  isVer
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'glass-subtle'
                                }`}
                              >
                                <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isVer ? 'Verified' : 'Verify'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleToggleDeveloper(member)}
                                disabled={busyKey === `dev:${member.user_id}`}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                  isDev
                                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                    : 'glass-subtle'
                                }`}
                              >
                                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isDev ? 'Dev Badge' : '+ Dev'}</span>
                              </button>

                              {!isSelf && onOpenDirectMessage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenDirectMessage(member.user_id);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>DM</span>
                                </button>
                              )}

                              {!isSelf && !isTargetOwner && (
                                <>
                                  {restriction ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setUserRestriction({
                                          targetUserId: member.user_id,
                                          targetName: member.display_name,
                                          status: null,
                                          reason: 'Restored by administrator',
                                          actorId: user.id,
                                          actorName: displayName,
                                        });
                                        showNotice(`Restored ${member.display_name}.`);
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Restore</span>
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setUserRestriction({
                                            targetUserId: member.user_id,
                                            targetName: member.display_name,
                                            status: 'restricted',
                                            reason: restrictReasonDraft.trim() || 'Policy review',
                                            actorId: user.id,
                                            actorName: displayName,
                                            durationHours: resolveDurationHours(restrictDuration),
                                            adminNote: restrictNoteDraft.trim() || undefined,
                                          });
                                          showNotice(`Restricted ${member.display_name}.`);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                                      >
                                        Restrict
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setUserRestriction({
                                            targetUserId: member.user_id,
                                            targetName: member.display_name,
                                            status: 'suspended',
                                            reason: restrictReasonDraft.trim() || 'Account suspended',
                                            actorId: user.id,
                                            actorName: displayName,
                                            durationHours: resolveDurationHours(restrictDuration),
                                            adminNote: restrictNoteDraft.trim() || undefined,
                                          });
                                          showNotice(`Suspended ${member.display_name}.`);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Suspend</span>
                                      </button>
                                    </>
                                  )}

                                  {confirmKey === `clear-prof:${member.user_id}` ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `clear-prof:${member.user_id}`,
                                          async () => {
                                            await adminClearMemberProfileMedia(
                                              user.email,
                                              member.user_id,
                                            );
                                            onMemberProfileCleared?.(member.user_id);
                                          },
                                          `Cleared profile bio & media for ${member.display_name}.`,
                                          'Cleared profile media & bio',
                                          member.display_name,
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Confirm Clear
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(`clear-prof:${member.user_id}`)}
                                      className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Clear Profile</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* =========================================================
                    5. LIVE STREAMS & ARCADE CONTROL TAB
                    ========================================================= */}
                {activeTab === 'live-arcade' && (
                  <div className="space-y-5">
                    {/* Active Live Streams */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Radio className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Active Live Streams ({liveStreams.length})</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Monitor live broadcasts and force-end unauthorized streams.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void loadLiveAndArcade()}
                            disabled={isLoadingLiveArcade}
                            className="px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isLoadingLiveArcade ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>Refresh</span>
                          </button>
                          {onNavigateWorkspaceSection && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onNavigateWorkspaceSection('live');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                            >
                              Open Live Studio
                            </button>
                          )}
                        </div>
                      </div>

                      {liveStreams.length === 0 ? (
                        <div className="py-8 text-center text-xs text-[#6B5058] dark:text-zinc-400">
                          No live streams broadcasting right now.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {liveStreams.map((stream) => (
                            <div
                              key={stream.code}
                              className="p-3.5 rounded-xl glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap text-xs">
                                  <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold uppercase">
                                    LIVE
                                  </span>
                                  <span className="font-bold">{stream.title}</span>
                                  <span className="font-mono text-[11px] text-[#6B5058] dark:text-zinc-400">
                                    #{stream.code}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                  Host: {stream.host_name} · {stream.viewer_count} viewers ·{' '}
                                  {stream.source_mode.toUpperCase()} {stream.fps}fps
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `end-stream:${stream.code}`,
                                      async () => {
                                        await adminForceEndLiveStream(stream.code);
                                        setLiveStreams((prev) =>
                                          prev.filter((s) => s.code !== stream.code),
                                        );
                                      },
                                      `Force-ended live stream "${stream.title}".`,
                                      'Force-ended live stream',
                                      `${stream.title} (${stream.host_name})`,
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Power className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Force End Stream</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Arcade Leaderboards Moderation */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Gamepad2 className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Arcade Leaderboards &amp; Arena</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
                            {activeTetrisRoomsCount} active Tetris Arena room
                            {activeTetrisRoomsCount === 1 ? '' : 's'}
                          </p>
                        </div>

                        {activeLeaderboardEntries.length > 0 && (
                          confirmKey === `clear-board:${selectedGameBoard}` ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void runModerationAction(
                                    `clear-board:${selectedGameBoard}`,
                                    async () => {
                                      const updated = await adminDeleteLeaderboardEntry(selectedGameBoard);
                                      setArcadeBoards((prev) => ({
                                        ...prev,
                                        [selectedGameBoard]: updated,
                                      }));
                                    },
                                    `Cleared leaderboard for ${selectedGameBoard}.`,
                                    'Cleared arcade leaderboard',
                                    selectedGameBoard,
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Confirm Reset Board
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmKey(null)}
                                className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmKey(`clear-board:${selectedGameBoard}`)}
                              className="px-3 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                            >
                              Reset Selected Board
                            </button>
                          )
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {GAME_LABELS.map((g) => (
                          <button
                            key={g.key}
                            type="button"
                            onClick={() => setSelectedGameBoard(g.key)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              selectedGameBoard === g.key
                                ? 'bg-[#881337] text-white'
                                : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                            }`}
                          >
                            {g.label} ({arcadeBoards[g.key]?.length ?? 0})
                          </button>
                        ))}
                      </div>

                      {activeLeaderboardEntries.length === 0 ? (
                        <div className="py-8 text-center text-xs text-[#6B5058] dark:text-zinc-400">
                          No recorded scores on this leaderboard yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-[11px] uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                                <th className="py-2 pr-3">#</th>
                                <th className="py-2 pr-3">Player</th>
                                <th className="py-2 pr-3">Score</th>
                                <th className="py-2 pr-3">Wins</th>
                                <th className="py-2 pr-3">Details</th>
                                <th className="py-2 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                              {activeLeaderboardEntries.map((entry, idx) => (
                                <tr key={entry.userId}>
                                  <td className="py-2.5 pr-3 font-bold tabular-nums">{idx + 1}</td>
                                  <td className="py-2.5 pr-3 font-semibold">{entry.name}</td>
                                  <td className="py-2.5 pr-3 font-bold tabular-nums text-[#881337] dark:text-rose-300">
                                    {entry.score.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 pr-3 tabular-nums">{entry.wins}</td>
                                  <td className="py-2.5 pr-3 text-[#6B5058] dark:text-zinc-400">
                                    {entry.meta || '—'}
                                  </td>
                                  <td className="py-2.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          `del-score:${selectedGameBoard}:${entry.userId}`,
                                          async () => {
                                            const updated = await adminDeleteLeaderboardEntry(
                                              selectedGameBoard,
                                              entry.userId,
                                            );
                                            setArcadeBoards((prev) => ({
                                              ...prev,
                                              [selectedGameBoard]: updated,
                                            }));
                                          },
                                          `Removed ${entry.name}'s score.`,
                                          'Removed arcade score',
                                          `${entry.name} (${selectedGameBoard})`,
                                        )
                                      }
                                      className="px-2 py-1 rounded-md bg-red-500/12 text-red-700 dark:text-red-300 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* =========================================================
                    6. ANNOUNCEMENTS & BROADCASTS TAB
                    ========================================================= */}
                {activeTab === 'announcements' && (
                  <div className="space-y-5">
                    <form
                      onSubmit={(e) => void handlePublishOwnerAnnouncement(e)}
                      className="p-4 sm:p-5 rounded-2xl glass-surface space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Megaphone className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Official Announcement Publisher</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Broadcast across Feed, Site-Wide Pinned Banner, World Chat, and member notifications.
                          </p>
                        </div>
                        {pinnedAnnouncement && (
                          <button
                            type="button"
                            onClick={() => void handleClearPinnedBanner()}
                            className="px-3 py-1.5 rounded-xl bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Clear Pinned Banner
                          </button>
                        )}
                      </div>

                      {pinnedAnnouncement && (
                        <div className="p-3 rounded-xl bg-[#881337]/10 border border-[#881337]/20 text-xs">
                          <p className="font-bold flex items-center gap-1.5">
                            <Pin className="w-3.5 h-3.5 text-[#881337]" aria-hidden="true" />
                            <span>Active Pinned Banner: {pinnedAnnouncement.title}</span>
                          </p>
                          <p className="text-[#5C434B] dark:text-zinc-300 mt-0.5">
                            {pinnedAnnouncement.body}
                          </p>
                        </div>
                      )}

                      <div className="space-y-3">
                        <input
                          type="text"
                          value={announceTitle}
                          onChange={(e) => setAnnounceTitle(e.target.value)}
                          placeholder="Announcement Headline..."
                          className="w-full px-3.5 py-2.5 rounded-xl glass-subtle text-xs font-semibold outline-none focus:ring-2 focus:ring-[#881337]/30"
                        />
                        <textarea
                          rows={4}
                          value={announceBody}
                          onChange={(e) => setAnnounceBody(e.target.value)}
                          placeholder="Write your official message to all ONEWALL members..."
                          className="w-full px-3.5 py-2.5 rounded-xl glass-subtle text-xs outline-none focus:ring-2 focus:ring-[#881337]/30 resize-none"
                        />

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={announcePostToFeed}
                              onChange={(e) => setAnnouncePostToFeed(e.target.checked)}
                              className="rounded accent-[#881337]"
                            />
                            <span>Publish to Feed</span>
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={announcePinBanner}
                              onChange={(e) => setAnnouncePinBanner(e.target.checked)}
                              className="rounded accent-[#881337]"
                            />
                            <span>Pin Site-Wide Banner</span>
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={announceSendWorldChat}
                              onChange={(e) => setAnnounceSendWorldChat(e.target.checked)}
                              className="rounded accent-[#881337]"
                            />
                            <span>Send to World Chat</span>
                          </label>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isPublishingAnnouncement}
                        className="px-4 py-2.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {isPublishingAnnouncement ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>Publish Official Announcement</span>
                      </button>
                    </form>

                    {/* Instant System Alert & Discord Webhook */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                          <span>Instant Live System Alert</span>
                        </h3>
                        <input
                          type="text"
                          value={alertTitle}
                          onChange={(e) => setAlertTitle(e.target.value)}
                          placeholder="Alert title"
                          className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none"
                        />
                        <textarea
                          rows={2}
                          value={alertBody}
                          onChange={(e) => setAlertBody(e.target.value)}
                          placeholder="Live toast alert shown to all online members..."
                          className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none resize-none"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {(['info', 'warning', 'error'] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setAlertTone(t)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                                  alertTone === t
                                    ? 'bg-[#881337] text-white'
                                    : 'glass-subtle'
                                }`}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (!alertBody.trim()) return;
                              broadcastSystemAlert(
                                { title: alertTitle, body: alertBody, tone: alertTone },
                                user.id,
                                displayName,
                              );
                              setAlertBody('');
                              showNotice('Live system alert broadcast to connected members.');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                          >
                            Send Alert
                          </button>
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Globe className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                          <span>Discord Webhook Relay</span>
                        </h3>
                        <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                          Forward new feed posts &amp; official announcements to a Discord server channel.
                        </p>
                        <input
                          type="url"
                          value={discordWebhookInput}
                          onChange={(e) => setDiscordWebhookInput(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/..."
                          className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setStoredDiscordWebhookUrl(discordWebhookInput.trim());
                              showNotice('Saved Discord webhook configuration.');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                          >
                            Save Webhook
                          </button>
                          <button
                            type="button"
                            disabled={!discordWebhookInput.trim() || isTestingDiscordWebhook}
                            onClick={async () => {
                              setIsTestingDiscordWebhook(true);
                              try {
                                const res = await fetch('/api/discord-webhook', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    webhookUrl: discordWebhookInput.trim(),
                                    title: 'ONEWALL Admin Test',
                                    content: `Webhook verified by ${displayName}.`,
                                  }),
                                });
                                if (!res.ok) throw new Error('Webhook rejected by Discord.');
                                showNotice('Test message delivered to Discord.');
                              } catch (err) {
                                setActionError(
                                  err instanceof Error ? err.message : 'Failed to test Discord webhook.',
                                );
                              } finally {
                                setIsTestingDiscordWebhook(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {isTestingDiscordWebhook ? 'Testing...' : 'Send Test'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* =========================================================
                    7. SITE CONTROLS & ALL 16 FEATURE FLAGS TAB
                    ========================================================= */}
                {activeTab === 'controls' && (
                  <div className="space-y-5">
                    {/* Site-Wide Access & Slow-Mode */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Power className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Maintenance Mode</span>
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !governance.maintenance.enabled;
                              updateMaintenanceMode(
                                { enabled: next, message: maintenanceDraftMsg },
                                user.id,
                                displayName,
                              );
                              showNotice(`Maintenance mode ${next ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              governance.maintenance.enabled
                                ? 'bg-red-600 text-white'
                                : 'glass-subtle'
                            }`}
                          >
                            {governance.maintenance.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={maintenanceDraftMsg}
                          onChange={(e) => setMaintenanceDraftMsg(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none resize-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateMaintenanceMode(
                              { enabled: governance.maintenance.enabled, message: maintenanceDraftMsg },
                              user.id,
                              displayName,
                            );
                            showNotice('Updated maintenance notice message.');
                          }}
                          className="px-3 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                        >
                          Save Message
                        </button>
                      </div>

                      <div className="p-4 rounded-2xl glass-surface space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            {governance.readOnlyMode.enabled ? (
                              <Lock className="w-4 h-4 text-amber-600" aria-hidden="true" />
                            ) : (
                              <Unlock className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            )}
                            <span>Read-Only Lockdown</span>
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !governance.readOnlyMode.enabled;
                              updateReadOnlyMode(
                                { enabled: next, message: readOnlyDraftMsg },
                                user.id,
                                displayName,
                              );
                              showNotice(`Read-Only mode ${next ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              governance.readOnlyMode.enabled
                                ? 'bg-amber-600 text-white'
                                : 'glass-subtle'
                            }`}
                          >
                            {governance.readOnlyMode.enabled ? 'Locked' : 'Unlocked'}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={readOnlyDraftMsg}
                          onChange={(e) => setReadOnlyDraftMsg(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl glass-subtle text-xs outline-none resize-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateReadOnlyMode(
                              { enabled: governance.readOnlyMode.enabled, message: readOnlyDraftMsg },
                              user.id,
                              displayName,
                            );
                            showNotice('Updated Read-Only banner message.');
                          }}
                          className="px-3 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                        >
                          Save Message
                        </button>
                      </div>
                    </div>

                    {/* World Chat Slow Mode */}
                    <div className="p-4 rounded-2xl glass-surface flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Timer className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                          <span>World Chat Slow-Mode Cooldown</span>
                        </h3>
                        <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                          Enforce per-member cooldown between global chat messages.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[0, 5, 15, 30, 60, 120].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              updateChatSlowMode(sec, user.id, displayName);
                              showNotice(
                                sec === 0
                                  ? 'World Chat slow-mode disabled.'
                                  : `World Chat slow-mode set to ${sec}s.`,
                              );
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums cursor-pointer ${
                              governance.chatSlowModeSeconds === sec
                                ? 'bg-[#881337] text-white'
                                : 'glass-subtle'
                            }`}
                          >
                            {sec === 0 ? 'Off' : `${sec}s`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* All 16 Feature Module Switches */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold">Platform Feature &amp; Module Toggles</h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Enable or disable any ONEWALL space live for all non-admin members.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              updateFeatureFlags({ ...DEFAULT_FEATURE_FLAGS }, user.id, displayName);
                              showNotice('Enabled all 16 platform modules.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                          >
                            Enable All
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateFeatureFlags(
                                {
                                  anonymousPosting: false,
                                  confessions: false,
                                  polls: false,
                                  marketplace: false,
                                  live: false,
                                  games: false,
                                  stories: false,
                                },
                                user.id,
                                displayName,
                              );
                              showNotice('Locked optional community modules.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                          >
                            Safe Mode (Core Only)
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {FEATURE_CONTROL_DEFS.map((item) => {
                          const enabled = governance.featureFlags[item.key];
                          return (
                            <div
                              key={item.key}
                              className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold">{item.label}</p>
                                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 line-clamp-1">
                                  {item.description}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  updateFeatureFlags(
                                    { [item.key]: !enabled },
                                    user.id,
                                    displayName,
                                  );
                                  showNotice(`${item.label} ${!enabled ? 'enabled' : 'disabled'}.`);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                                  enabled
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-zinc-500/20 text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                {enabled ? 'On' : 'Off'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'hosting' && <AdminHostingPanel onNotice={showNotice} />}

                {/* =========================================================
                    8. AUDIT LOG & SYSTEM SQL TAB
                    ========================================================= */}
                {activeTab === 'system' && (
                  <div className="space-y-5">
                    {/* Audit Log */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <History className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Administrative Audit Log ({governance.auditLogs.length})</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Chronological record of admin actions, enforcement, and system updates.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="relative">
                            <Search
                              className="w-3.5 h-3.5 text-[#6B5058] absolute left-2.5 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              value={auditQuery}
                              onChange={(e) => setAuditQuery(e.target.value)}
                              placeholder="Search logs..."
                              className="pl-8 pr-3 py-1.5 rounded-lg glass-subtle text-xs outline-none w-36"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleExportAuditCsv}
                            className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob(
                                [JSON.stringify(governance.auditLogs, null, 2)],
                                { type: 'application/json' },
                              );
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `onewall-audit-${new Date().toISOString().slice(0, 10)}.json`;
                              a.click();
                              URL.revokeObjectURL(url);
                              showNotice('Exported audit log JSON.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearAuditLogs(user.id, displayName);
                              showNotice('Cleared older audit logs.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      {filteredAuditLogs.length === 0 ? (
                        <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-6 text-center">
                          No matching audit entries.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-64 overflow-y-auto">
                          {filteredAuditLogs.map((entry) => (
                            <div
                              key={entry.id}
                              className="px-3 py-2 rounded-xl glass-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold">{entry.action}</span>
                                <span className="text-[#6B5058] dark:text-zinc-400">
                                  {' '}
                                  · {entry.targetLabel}
                                </span>
                                {entry.details && (
                                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate max-w-xl">
                                    {entry.details}
                                  </p>
                                )}
                              </div>
                              <span className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums shrink-0">
                                {formatDateShort(entry.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Master Admin SQL */}
                    <div className="p-4 rounded-2xl glass-surface space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                            <span>Master Supabase Admin &amp; Storage SQL</span>
                          </h3>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            Grants {OWNER_EMAIL} full RLS admin moderation &amp; 5 GB media policies across all ONEWALL tables.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopySql()}
                          className="px-3 py-1.5 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedSql ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedSql ? 'Copied SQL' : 'Copy Master SQL'}</span>
                        </button>
                      </div>

                      <pre className="p-3 rounded-xl bg-zinc-950/90 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-60">
                        {ADMIN_MASTER_SQL}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          <AdminVoiceAssistant
            isOpen={isVoiceAssistantOpen}
            adminEmail={user.email ?? OWNER_EMAIL}
            adminDisplayName={displayName}
            workspaceSnapshot={voiceWorkspaceSnapshot}
            onClose={() => setIsVoiceAssistantOpen(false)}
            onApplyDirective={(directive) => void handleApplyVoiceDirective(directive)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
