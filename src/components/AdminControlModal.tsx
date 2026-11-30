import type { User } from '@supabase/supabase-js';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  AudioWaveform,
  BadgeCheck,
  Ban,
  BarChart3,
  Check,
  Code2,
  Copy,
  Crown,
  Database,
  Download,
  Eraser,
  EyeOff,
  Filter,
  Flag,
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
  Search,
  Send,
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
import { useEffect, useMemo, useState } from 'react';
import {
  type AdminClientDirective,
  type AdminWorkspaceSnapshotPayload,
} from '../services/adminVoiceAiService';
import { DEVELOPER_EMAIL, isOwnerEmail, OWNER_EMAIL } from '../lib/identity';
import { deleteWorldChatMessage, sendWorldChatMessage } from '../services/chatService';
import { deleteLostFoundItem, deleteSuggestion } from '../services/communityService';
import { createFeedPost, deleteFeedPost, FEED_SETUP_SQL, getStoredDiscordWebhookUrl, setStoredDiscordWebhookUrl } from '../services/feedService';
import { deleteConfession, deletePoll, togglePollClosed } from '../services/featuresService';
import { deleteMarketplaceItem, updateMarketplaceStatus } from '../services/marketplaceService';
import {
  appendAuditLog,
  broadcastSystemAlert,
  clearAuditLogs,
  clearResolvedReports,
  type CommunityReportRecord,
  type FeatureFlags,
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
import {
  adminSetUserDeveloper,
  adminSetUserVerification,
  type VerificationMap,
} from '../services/verificationService';
import { supabase } from '../supabaseClient';
import type { WorldChatMessage } from '../types/chat';
import type { LostFoundRecord, SuggestionRecord } from '../types/community';
import type { ConfessionRecord, PollRecord } from '../types/features';
import type { FeedPostRecord } from '../types/feed';
import type { MarketplaceItemRecord, MarketplaceStatus } from '../types/marketplace';
import type { FeedCommentRecord, FeedReactionRecord, PinnedAnnouncementBanner } from '../types/social';
import { AdminVoiceAssistant } from './AdminVoiceAssistant';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';
import { useToast } from './ToastProvider';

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
  onDeleteConfession: (id: string) => void;
  onDeletePoll: (pollId: string) => void;
  onTogglePollClosed: (pollId: string, nextClosed: boolean) => void;
  onDeleteMarketplaceItem: (id: string) => void;
  onUpdateMarketplaceStatus: (id: string, nextStatus: MarketplaceStatus) => void;
  onDeleteSuggestion: (id: string) => void;
  onDeleteLostFound: (id: string) => void;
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
      | 'confessions'
      | 'polls'
      | 'marketplace'
      | 'suggestions'
      | 'lost-found',
  ) => void;
}

type AdminTab = 'overview' | 'reports' | 'announcements' | 'controls' | 'members' | 'moderation';
type ModCategory =
  | 'feed'
  | 'comments'
  | 'confessions'
  | 'polls'
  | 'marketplace'
  | 'suggestions'
  | 'lost-found'
  | 'chat';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const ADMIN_MASTER_SQL = `${FEED_SETUP_SQL}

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

function formatDateShort(iso: string): string {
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
  onDeleteConfession,
  onDeletePoll,
  onTogglePollClosed,
  onDeleteMarketplaceItem,
  onUpdateMarketplaceStatus,
  onDeleteSuggestion,
  onDeleteLostFound,
  onDeleteChatMessage,
  onlineUsers = [],
  onNavigateWorkspaceSection,
}: AdminControlModalProps) {
  const { showToast } = useToast();
  const governance = useGovernanceState();
  const [activeTab, setActiveTab] = useState<AdminTab>('reports');
  const [reportFilter, setReportFilter] = useState<'all' | ReportStatus>('all');
  const [memberQuery, setMemberQuery] = useState('');
  const [memberFilter, setMemberFilter] = useState<
    'all' | 'online' | 'verified' | 'developers' | 'restricted'
  >('all');
  const [restrictReasonDraft, setRestrictReasonDraft] = useState(
    'Community guidelines violation',
  );
  const [modCategory, setModCategory] = useState<ModCategory>('feed');
  const [modQuery, setModQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isVoiceAssistantOpen, setIsVoiceAssistantOpen] = useState(false);

  // Official Announcement Publisher State
  const [announceTitle, setAnnounceTitle] = useState('Official ONEWALL Announcement');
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
  const [discordWebhookInput, setDiscordWebhookInput] = useState(() => getStoredDiscordWebhookUrl());
  const [isTestingDiscordWebhook, setIsTestingDiscordWebhook] = useState(false);

  const authorized = isOwnerEmail(user.email);

  useEffect(() => {
    if (!isOpen || !authorized) {
      setIsVoiceAssistantOpen(false);
    }
  }, [isOpen, authorized]);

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
        const isRest = Boolean(governance.restrictions[m.user_id]);

        if (memberFilter === 'online' && !m.is_online) return false;
        if (memberFilter === 'verified' && !isVer) return false;
        if (memberFilter === 'developers' && !isDev) return false;
        if (memberFilter === 'restricted' && !isRest) return false;

        if (!q) return true;
        return (
          m.display_name.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.location.toLowerCase().includes(q)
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

  const filteredModerationCount = useMemo(() => {
    switch (modCategory) {
      case 'feed':
        return feedPosts.length;
      case 'comments':
        return feedComments.length;
      case 'confessions':
        return confessions.length;
      case 'polls':
        return polls.length;
      case 'marketplace':
        return marketplaceItems.length;
      case 'suggestions':
        return suggestions.length;
      case 'lost-found':
        return lostFoundItems.length;
      case 'chat':
        return chatMessages.length;
    }
  }, [
    modCategory,
    feedPosts.length,
    feedComments.length,
    confessions.length,
    polls.length,
    marketplaceItems.length,
    suggestions.length,
    lostFoundItems.length,
    chatMessages.length,
  ]);

  const pendingReportsCount = useMemo(
    () => governance.reports.filter((r) => r.status === 'pending').length,
    [governance.reports],
  );

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return governance.reports;
    return governance.reports.filter((r) => r.status === reportFilter);
  }, [governance.reports, reportFilter]);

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

    // Detect near-duplicate posts or bursts in Feed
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

    // Detect rapid burst or repeated messages in World Chat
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
    const totalReactions = feedReactions.length;
    const totalComments = feedComments.length;
    const onlineMembers = Object.values(membersMap).filter((m) => m.is_online).length;
    const verifiedMembers = Object.values(membersMap).filter(
      (m) => m.is_verified || Boolean(verificationMap[m.user_id]?.is_verified),
    ).length;
    const developerMembers = Object.values(membersMap).filter(
      (m) =>
        Boolean(m.is_developer) ||
        Boolean(verificationMap[m.user_id]?.is_developer) ||
        governance.developerUserIds.includes(m.user_id),
    ).length;
    const avgEngagement =
      feedPosts.length > 0
        ? ((totalReactions + totalComments) / feedPosts.length).toFixed(1)
        : '0.0';

    return {
      totalReactions,
      totalComments,
      onlineMembers,
      verifiedMembers,
      developerMembers,
      avgEngagement,
      restrictedAccounts: Object.keys(governance.restrictions).length,
    };
  }, [
    feedPosts.length,
    feedReactions.length,
    feedComments.length,
    membersMap,
    verificationMap,
    governance.developerUserIds,
    governance.restrictions,
  ]);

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
        restrictedCount: Object.keys(governance.restrictions).length,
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
    governance.restrictions,
    governance.blockedWords.length,
    governance.featureFlags,
    spamSignals,
    activeTab,
  ]);

  if (!authorized) {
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
    window.setTimeout(() => setActionSuccess((cur) => (cur === msg ? null : cur)), 2500);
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
          'announcements',
          'controls',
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
          'confessions',
          'polls',
          'marketplace',
          'suggestions',
          'lost-found',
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
            : 'Official ONEWALL Announcement';
        const body = typeof directive.body === 'string' ? directive.body : '';
        setAnnounceTitle(title);
        setAnnounceBody(body);
        setActiveTab('announcements');
        showNotice('Announcement draft prepared in Announcements tab.');
        return;
      }

      case 'announcement_published': {
        const title =
          typeof directive.title === 'string' && directive.title.trim()
            ? directive.title.trim()
            : 'Official ONEWALL Announcement';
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
            customTitle: `📢 ${title}`,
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
    const targetIsOwner = member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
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
    const targetIsOwner = member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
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
          : 'Action blocked by RLS. Run the Admin & 5 GB SQL in Overview & SQL first.',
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
    const cleanTitle = announceTitle.trim() || 'Official ONEWALL Announcement';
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
          caption: `📢 ${cleanTitle}\n\n${cleanBody}`,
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
            body: `👑 [OWNER ANNOUNCEMENT] ${cleanTitle}: ${cleanBody}`,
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
        customTitle: `📢 ${cleanTitle}`,
      });

      appendAuditLog({
        actorId: user.id,
        actorName: displayName,
        action: 'Published platform announcement',
        targetLabel: cleanTitle,
        details: cleanBody.slice(0, 120),
      });

      setAnnounceBody('');
      showNotice('Official Owner Announcement published & all members notified!');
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

  const q = modQuery.trim().toLowerCase();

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
          className="fixed inset-0 z-50 bg-[#1C1014]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="ONEWALL Owner Control Center"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#1C1014] dark:text-zinc-100"
          >
            {/* Header */}
            <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#3B0A18] via-[#6D102A] to-[#881337] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-[#F6DF8D]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                    ONEWALL Admin &amp; Moderation Suite
                  </h2>
                  <p className="text-xs text-rose-100/85 truncate">
                    Owner: {OWNER_EMAIL} · Reports, Moderation, Spam Detection, Users &amp; Feature Controls
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsVoiceAssistantOpen(true)}
                  className="inline-flex items-center gap-2 px-3 sm:px-3.5 min-h-[38px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/40 text-emerald-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden xs:inline">ONEWALL AI Voice</span>
                  <span className="xs:hidden">AI Voice</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close owner panel"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Primary Tabs */}
            <div className="px-4 sm:px-6 py-2.5 bg-[#FCF9FA] dark:bg-zinc-900 border-b border-[#E7D5DA] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Owner control tabs">
                {(
                  [
                    {
                      id: 'reports',
                      label: `Reports (${pendingReportsCount} pending)`,
                    },
                    { id: 'moderation', label: 'Moderation & Spam' },
                    { id: 'members', label: `Users (${membersList.length})` },
                    { id: 'announcements', label: 'Announcements' },
                    { id: 'controls', label: 'Controls & Maintenance' },
                    { id: 'overview', label: 'Analytics & Audit Log' },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#4C0519] text-white'
                          : 'bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feedback Banner */}
            {(actionError || actionSuccess) && (
              <div className="px-4 sm:px-6 pt-3 shrink-0">
                {actionError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs sm:text-sm text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{actionSuccess}</span>
                  </div>
                )}
              </div>
            )}

            {/* Tab Content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
              {activeTab === 'reports' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Flag className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <h3 className="text-sm sm:text-base font-bold">
                        Reports Management &amp; Moderation Queue
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['all', 'pending', 'reviewed', 'resolved', 'dismissed'] as const).map(
                        (status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setReportFilter(status)}
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                              reportFilter === status
                                ? 'bg-[#881337] text-white'
                                : 'bg-[#F7EFF2] dark:bg-zinc-900 text-[#5C434B] dark:text-zinc-300 border border-[#E7D5DA] dark:border-zinc-800'
                            }`}
                          >
                            {status}
                          </button>
                        ),
                      )}
                      {governance.reports.some(
                        (r) => r.status === 'resolved' || r.status === 'dismissed',
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            clearResolvedReports(user.id, displayName);
                            showNotice('Cleared resolved and dismissed reports.');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-300 hover:text-red-700 cursor-pointer"
                        >
                          <Eraser className="w-3 h-3" aria-hidden="true" />
                          <span>Clear Resolved</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredReports.length === 0 ? (
                    <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-8 text-center space-y-2">
                      <ShieldCheck className="w-8 h-8 mx-auto text-emerald-600 dark:text-emerald-400" />
                      <p className="text-sm font-bold">No reports in this queue</p>
                      <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                        User reports on posts, comments, messages, and accounts will appear here for review.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredReports.map((report) => (
                        <div
                          key={report.id}
                          className="p-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-2 py-0.5 rounded-md font-bold uppercase bg-[#881337]/10 text-[#881337] dark:bg-rose-950/60 dark:text-rose-300">
                                {report.targetType}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md font-semibold capitalize ${
                                  report.status === 'pending'
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                                    : report.status === 'resolved'
                                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300'
                                }`}
                              >
                                {report.status}
                              </span>
                              <span className="text-[#5C434B] dark:text-zinc-400 font-mono tabular-nums">
                                {formatDateShort(report.createdAt)}
                              </span>
                            </div>
                            <span className="text-xs text-[#5C434B] dark:text-zinc-400">
                              Reported by <strong>{report.reporterName}</strong>
                            </span>
                          </div>

                          <div className="text-xs space-y-1">
                            <p>
                              Target author: <strong>{report.targetAuthorName}</strong>
                            </p>
                            <p className="text-red-700 dark:text-red-400 font-medium">
                              Reason: {report.reason}
                            </p>
                            {report.targetExcerpt && (
                              <p className="px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300 line-clamp-2">
                                “{report.targetExcerpt}”
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                updateReportStatus(report.id, 'reviewed', user.id, displayName);
                                showNotice('Report marked reviewed.');
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 hover:bg-[#F7EFF2] cursor-pointer"
                            >
                              Mark Reviewed
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                updateReportStatus(report.id, 'resolved', user.id, displayName);
                                showNotice('Report resolved.');
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                updateReportStatus(report.id, 'dismissed', user.id, displayName);
                                showNotice('Report dismissed.');
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-300 cursor-pointer"
                            >
                              Dismiss
                            </button>
                            {(report.targetType === 'post' ||
                              report.targetType === 'message' ||
                              report.targetType === 'comment') && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveReportedContent(report)}
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                              >
                                Remove Content
                              </button>
                            )}
                            {report.targetAuthorId && report.targetAuthorId !== user.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUserRestriction({
                                    targetUserId: report.targetAuthorId,
                                    targetName: report.targetAuthorName,
                                    status: 'restricted',
                                    reason: report.reason,
                                    actorId: user.id,
                                    actorName: displayName,
                                  });
                                  updateReportStatus(report.id, 'resolved', user.id, displayName);
                                  showNotice(`Restricted ${report.targetAuthorName}.`);
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
                              >
                                Restrict Author
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'announcements' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handlePublishOwnerAnnouncement}
                    className="rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50/70 via-white to-rose-50/30 p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
                        <Megaphone className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#1C1014]">
                          Broadcast Official Owner Announcement
                        </h3>
                        <p className="text-xs text-[#5C434B]">
                          Notifies every member on ONEWALL and highlights your post as an official Owner announcement.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#4C0519] mb-1">
                          Announcement Title
                        </label>
                        <input
                          type="text"
                          value={announceTitle}
                          onChange={(e) => setAnnounceTitle(e.target.value)}
                          maxLength={100}
                          placeholder="e.g. Official ONEWALL Update"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DEC7CE] rounded-xl focus:border-[#881337] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#4C0519] mb-1">
                          Announcement Message
                        </label>
                        <textarea
                          rows={4}
                          value={announceBody}
                          onChange={(e) => setAnnounceBody(e.target.value)}
                          placeholder="Write an official announcement for the entire ONEWALL community..."
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DEC7CE] rounded-xl focus:border-[#881337] focus:outline-none resize-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-[#E7D5DA] text-xs font-medium text-[#1C1014] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={announcePostToFeed}
                            onChange={(e) => setAnnouncePostToFeed(e.target.checked)}
                            className="accent-[#881337] w-4 h-4"
                          />
                          <span>Highlight on Feed</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-[#E7D5DA] text-xs font-medium text-[#1C1014] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={announcePinBanner}
                            onChange={(e) => setAnnouncePinBanner(e.target.checked)}
                            className="accent-[#881337] w-4 h-4"
                          />
                          <span>Pin Site-Wide Banner</span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-[#E7D5DA] text-xs font-medium text-[#1C1014] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={announceSendWorldChat}
                            onChange={(e) => setAnnounceSendWorldChat(e.target.checked)}
                            className="accent-[#881337] w-4 h-4"
                          />
                          <span>Send to World Chat</span>
                        </label>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="submit"
                        disabled={isPublishingAnnouncement}
                        className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-[#580B1F] to-[#881337] hover:from-[#6D102A] hover:to-[#9F1239] rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-60"
                      >
                        {isPublishingAnnouncement ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>
                          {isPublishingAnnouncement
                            ? 'Broadcasting...'
                            : 'Publish & Notify All Users'}
                        </span>
                      </button>
                    </div>
                  </form>

                  {pinnedAnnouncement && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                          <Pin className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                          <span>Active Site-Wide Pinned Banner</span>
                        </div>
                        <p className="text-sm font-bold text-[#1C1014] mt-1">
                          {pinnedAnnouncement.title}
                        </p>
                        <p className="text-xs text-[#5C434B] mt-0.5 whitespace-pre-wrap">
                          {pinnedAnnouncement.body}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleClearPinnedBanner()}
                        className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-xl cursor-pointer shrink-0"
                      >
                        Clear Banner
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'controls' && (
                <div className="space-y-5">
                  {/* Maintenance Mode Control */}
                  <div className="rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Power
                          className={`w-4 h-4 ${
                            governance.maintenance.enabled
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div>
                          <h3 className="text-sm sm:text-base font-bold">Maintenance Mode</h3>
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                            Temporarily restrict platform access for non-admin members during updates.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextEnabled = !governance.maintenance.enabled;
                          updateMaintenanceMode(
                            {
                              enabled: nextEnabled,
                              message:
                                maintenanceDraftMsg.trim() ||
                                'ONEWALL is undergoing scheduled maintenance.',
                            },
                            user.id,
                            displayName,
                          );
                          showNotice(
                            nextEnabled ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.',
                          );
                        }}
                        className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          governance.maintenance.enabled
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-red-600 hover:bg-red-700 text-white'
                        }`}
                      >
                        {governance.maintenance.enabled ? 'Restore Live Access' : 'Enable Maintenance'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={maintenanceDraftMsg}
                      onChange={(e) => setMaintenanceDraftMsg(e.target.value)}
                      placeholder="Maintenance banner message..."
                      className="w-full px-3.5 py-2 text-xs bg-white dark:bg-zinc-900 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                    />
                  </div>

                  {/* Read-Only Community Mode */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Lock
                          className={`w-4 h-4 ${
                            governance.readOnlyMode.enabled
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#881337] dark:text-rose-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div>
                          <h3 className="text-sm sm:text-base font-bold">Read-Only Community Mode</h3>
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                            Allow members to browse and read ONEWALL while temporarily pausing new posts, comments, and messages.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextEnabled = !governance.readOnlyMode.enabled;
                          updateReadOnlyMode(
                            {
                              enabled: nextEnabled,
                              message:
                                readOnlyDraftMsg.trim() ||
                                'ONEWALL is currently in read-only mode. New posts and messages are temporarily paused.',
                            },
                            user.id,
                            displayName,
                          );
                          showNotice(
                            nextEnabled ? 'Read-Only Mode enabled.' : 'Read-Only Mode disabled.',
                          );
                        }}
                        className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          governance.readOnlyMode.enabled
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                        }`}
                      >
                        {governance.readOnlyMode.enabled ? 'Allow Posting Again' : 'Enable Read-Only'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={readOnlyDraftMsg}
                      onChange={(e) => setReadOnlyDraftMsg(e.target.value)}
                      placeholder="Read-only notice shown to members..."
                      className="w-full px-3.5 py-2 text-xs bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                    />
                  </div>

                  {/* Feature Controls */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <h3 className="text-sm sm:text-base font-bold">
                        Feature Controls (Enable / Disable Modules)
                      </h3>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { key: 'feedPosting', label: 'Feed Posting' },
                          { key: 'worldChat', label: 'World Chat' },
                          { key: 'anonymousPosting', label: 'Anonymous Mode' },
                          { key: 'aiReviewer', label: 'AI Reviewer' },
                          { key: 'confessions', label: 'Confessions' },
                          { key: 'polls', label: 'Polls' },
                          { key: 'marketplace', label: 'Marketplace' },
                          { key: 'live', label: 'Livestream' },
                          { key: 'suggestions', label: 'Ideas' },
                          { key: 'lostFound', label: 'Lost & Found' },
                        ] as Array<{ key: keyof FeatureFlags; label: string }>
                      ).map((feat) => {
                        const enabled = governance.featureFlags[feat.key];
                        return (
                          <button
                            key={feat.key}
                            type="button"
                            onClick={() => {
                              updateFeatureFlags({ [feat.key]: !enabled }, user.id, displayName);
                              showNotice(`${feat.label} ${!enabled ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              enabled
                                ? 'bg-white dark:bg-zinc-950 border-[#DEC7CE] dark:border-zinc-700'
                                : 'bg-zinc-100 dark:bg-zinc-800/50 border-zinc-300 dark:border-zinc-800 opacity-75'
                            }`}
                          >
                            <p className="text-xs font-bold">{feat.label}</p>
                            <p
                              className={`text-[11px] font-semibold mt-0.5 ${
                                enabled
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {enabled ? 'Enabled' : 'Disabled'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* World Chat Slow Mode & Keyword Auto-Filter */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <Timer className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        <div>
                          <h3 className="text-sm font-bold">World Chat Slow-Mode</h3>
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                            Cooldown between messages for non-admin members.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[0, 5, 15, 30, 60].map((sec) => {
                          const active = governance.chatSlowModeSeconds === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => {
                                updateChatSlowMode(sec, user.id, displayName);
                                showNotice(
                                  sec === 0
                                    ? 'World Chat slow-mode turned off.'
                                    : `World Chat slow-mode set to ${sec}s.`,
                                );
                              }}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#881337] text-white border-[#881337]'
                                  : 'bg-white dark:bg-zinc-950 border-[#DEC7CE] dark:border-zinc-700 text-[#1C1014] dark:text-zinc-200 hover:border-[#881337]'
                              }`}
                            >
                              {sec === 0 ? 'Off' : `${sec}s`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <ShieldBan className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        <div>
                          <h3 className="text-sm font-bold">
                            Blocked Keywords Auto-Filter ({governance.blockedWords.length})
                          </h3>
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                            Automatically blocks posts, comments, and chat containing listed words.
                          </p>
                        </div>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const word = blockedWordInput.trim().toLowerCase();
                          if (!word) return;
                          if (governance.blockedWords.includes(word)) {
                            setBlockedWordInput('');
                            return;
                          }
                          updateBlockedWords([...governance.blockedWords, word], user.id, displayName);
                          setBlockedWordInput('');
                          showNotice(`Added blocked keyword "${word}".`);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={blockedWordInput}
                          onChange={(e) => setBlockedWordInput(e.target.value)}
                          placeholder="Add keyword or phrase..."
                          maxLength={60}
                          className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-[#881337] hover:bg-[#6D102A] rounded-xl cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      </form>
                      {governance.blockedWords.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {governance.blockedWords.map((word) => (
                            <button
                              key={word}
                              type="button"
                              onClick={() => {
                                updateBlockedWords(
                                  governance.blockedWords.filter((w) => w !== word),
                                  user.id,
                                  displayName,
                                );
                                showNotice(`Removed keyword "${word}".`);
                              }}
                              title="Click to remove"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-[11px] font-semibold text-red-800 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                            >
                              <span>{word}</span>
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Live System Alert Broadcaster */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleanBody = alertBody.trim();
                      if (!cleanBody) {
                        setActionError('Enter a system alert message to broadcast.');
                        return;
                      }
                      broadcastSystemAlert(
                        {
                          title: alertTitle.trim() || 'System Notice',
                          body: cleanBody,
                          tone: alertTone,
                        },
                        user.id,
                        displayName,
                      );
                      setAlertBody('');
                      showNotice('Live system alert pushed to active members.');
                    }}
                    className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold">
                          Instant Live System Alert Broadcaster
                        </h3>
                        <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                          Pushes an immediate toast notification to everyone online without posting to Feed.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={alertTitle}
                        onChange={(e) => setAlertTitle(e.target.value)}
                        maxLength={60}
                        placeholder="Alert title..."
                        className="sm:col-span-2 px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                      />
                      <select
                        value={alertTone}
                        onChange={(e) => setAlertTone(e.target.value as 'info' | 'warning' | 'error')}
                        className="px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                      >
                        <option value="info">Info Notice</option>
                        <option value="warning">Warning Alert</option>
                        <option value="error">Urgent Alert</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input
                        type="text"
                        value={alertBody}
                        onChange={(e) => setAlertBody(e.target.value)}
                        maxLength={220}
                        placeholder="Write a real-time alert message for online users..."
                        className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#881337] hover:bg-[#6D102A] rounded-xl cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Push Live Alert</span>
                      </button>
                    </div>
                  </form>

                  {/* Quick Polls & Community Controls */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <h3 className="text-sm sm:text-base font-bold">
                        Community Polls Control ({polls.length})
                      </h3>
                    </div>
                    {polls.length === 0 ? (
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">No polls posted yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {polls.slice(0, 15).map((poll) => (
                          <div
                            key={poll.id}
                            className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold truncate">{poll.question}</p>
                              <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                                By {poll.creator_name || 'Member'} · {poll.is_closed ? 'Closed' : 'Open'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void runModerationAction(
                                  `poll-lock:${poll.id}`,
                                  async () => {
                                    await togglePollClosed(poll.id, user.id, !poll.is_closed, true);
                                    onTogglePollClosed(poll.id, !poll.is_closed);
                                  },
                                  poll.is_closed ? 'Poll reopened.' : 'Poll closed.',
                                  poll.is_closed ? 'Reopened poll' : 'Closed poll',
                                  poll.question,
                                )
                              }
                              className="px-2.5 py-1.5 text-xs font-semibold text-[#4C0519] dark:text-zinc-200 bg-[#F7EFF2] dark:bg-zinc-800 rounded-lg cursor-pointer shrink-0"
                            >
                              {poll.is_closed ? 'Reopen' : 'Close Poll'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'overview' && (
                <>
                  {/* Private Admin-Only ONEWALL AI Voice Launcher */}
                  <div className="rounded-2xl border border-emerald-300/40 dark:border-emerald-700/50 bg-gradient-to-r from-[#280712] via-[#4C0519] to-[#0B2E26] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                        <AudioWaveform className="w-5 h-5 text-emerald-300" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold tracking-tight">
                            ONEWALL AI Voice Command Center
                          </h3>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-400/15 border border-emerald-300/30 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                            Admin Only
                          </span>
                        </div>
                        <p className="text-xs text-zinc-200/85 mt-1 leading-relaxed">
                          Real-time voice assistant with live community analytics, moderation summaries, announcement drafting, and confirmation-gated admin actions.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsVoiceAssistantOpen(true)}
                      className="shrink-0 min-h-[42px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Mic className="w-4 h-4" aria-hidden="true" />
                      <span>Launch AI Voice</span>
                    </button>
                  </div>

                  {/* Platform Analytics */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <h3 className="text-sm sm:text-base font-bold">Engagement &amp; Growth Analytics</h3>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {[
                        { label: 'Active Online', value: analyticsMetrics.onlineMembers },
                        { label: 'Verified Accounts', value: analyticsMetrics.verifiedMembers },
                        { label: 'Developer Badges', value: analyticsMetrics.developerMembers },
                        { label: 'Feed Reactions', value: analyticsMetrics.totalReactions },
                        { label: 'Feed Comments', value: analyticsMetrics.totalComments },
                        { label: 'Avg Engagement / Post', value: analyticsMetrics.avgEngagement },
                        { label: 'Restricted Users', value: analyticsMetrics.restrictedAccounts },
                        { label: 'Blocked Keywords', value: governance.blockedWords.length },
                      ].map((metric) => (
                        <div
                          key={metric.label}
                          className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800"
                        >
                          <p className="text-[11px] font-medium text-[#6B5058] dark:text-zinc-400">
                            {metric.label}
                          </p>
                          <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                            {metric.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Feed Posts', value: feedPosts.length, icon: Home },
                      { label: 'Confessions', value: confessions.length, icon: EyeOff },
                      { label: 'Polls', value: polls.length, icon: BarChart3 },
                      { label: 'Members', value: membersList.length, icon: Users },
                      { label: 'Market', value: marketplaceItems.length, icon: Store },
                      { label: 'Ideas', value: suggestions.length, icon: MessageSquarePlus },
                      { label: 'Lost & Found', value: lostFoundItems.length, icon: PackageSearch },
                      { label: 'World Chat', value: chatMessages.length, icon: MessageCircle },
                    ].map((stat) => {
                      const Icon = stat.icon;
                      return (
                        <div
                          key={stat.label}
                          className="p-3.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#6B5058] dark:text-zinc-400 truncate">
                              {stat.label}
                            </p>
                            <p className="text-xl font-mono font-bold tabular-nums mt-0.5">
                              {stat.value}
                            </p>
                          </div>
                          <span className="w-9 h-9 rounded-lg bg-[#F7EFF2] dark:bg-zinc-800 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Audit Log */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <History className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        <h3 className="text-sm sm:text-base font-bold">
                          Administrative Audit Log ({governance.auditLogs.length})
                        </h3>
                      </div>
                      {governance.auditLogs.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob([JSON.stringify(governance.auditLogs, null, 2)], {
                                type: 'application/json',
                              });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `onewall-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
                              a.click();
                              URL.revokeObjectURL(url);
                              showNotice('Exported audit log JSON.');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg hover:bg-[#F7EFF2] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Export JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearAuditLogs(user.id, displayName);
                              showNotice('Audit log cleared.');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-zinc-800 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Clear Log</span>
                          </button>
                        </div>
                      )}
                    </div>
                    {governance.auditLogs.length === 0 ? (
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                        Admin actions such as content removals, user restrictions, feature toggles, and announcements will be recorded here.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {governance.auditLogs.slice(0, 40).map((entry) => (
                          <div
                            key={entry.id}
                            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 text-xs flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold">{entry.action}</span>
                              {entry.targetLabel && (
                                <span className="text-[#5C434B] dark:text-zinc-400">
                                  {' '}
                                  · {entry.targetLabel}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                              {entry.actorName} · {formatDateShort(entry.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-[#5865F2]/15 text-[#5865F2] flex items-center justify-center shrink-0">
                        <Radio className="w-4.5 h-4.5" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#1C1014] dark:text-zinc-100">
                          Discord Bot Webhook Integration
                        </h3>
                        <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                          Whenever someone posts on the ONEWALL feed, it will automatically broadcast to your Discord channel.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#4C0519] dark:text-zinc-300">
                        Discord Webhook URL
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="url"
                          value={discordWebhookInput}
                          onChange={(e) => setDiscordWebhookInput(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/..."
                          className="flex-1 min-w-0 px-3.5 py-2.5 text-xs font-mono bg-white dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 rounded-xl focus:border-[#881337] focus:outline-none text-[#1C1014] dark:text-zinc-100"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setStoredDiscordWebhookUrl(discordWebhookInput);
                            showToast({ type: 'success', title: 'Discord webhook saved' });
                          }}
                          className="px-4 py-2.5 min-h-[38px] text-xs font-semibold text-white bg-[#881337] hover:bg-[#6D102A] rounded-xl transition-colors cursor-pointer shrink-0"
                        >
                          Save URL
                        </button>
                        <button
                          type="button"
                          disabled={isTestingDiscordWebhook || !discordWebhookInput.trim()}
                          onClick={() => {
                            setStoredDiscordWebhookUrl(discordWebhookInput);
                            setIsTestingDiscordWebhook(true);
                            void (async () => {
                              try {
                                const resp = await fetch('/api/discord-webhook', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    webhookUrl: discordWebhookInput.trim(),
                                    content: '🟢 **ONEWALL Test Notification**: Your Discord bot webhook is successfully connected!',
                                    embeds: [
                                      {
                                        title: 'Webhook Test Successful',
                                        description: 'New posts on ONEWALL feed will now appear in this Discord channel automatically.',
                                        color: 8912951,
                                      },
                                    ],
                                  }),
                                });
                                const data = (await resp.json().catch(() => ({}))) as { error?: string };
                                if (!resp.ok) {
                                  throw new Error(data.error || 'Failed to send test webhook.');
                                }
                                showToast({ type: 'success', title: 'Test message sent to Discord!' });
                              } catch (err) {
                                showToast({
                                  type: 'error',
                                  title: 'Discord test failed',
                                  message: err instanceof Error ? err.message : 'Could not send test message',
                                });
                              } finally {
                                setIsTestingDiscordWebhook(false);
                              }
                            })();
                          }}
                          className="px-4 py-2.5 min-h-[38px] text-xs font-semibold text-[#1C1014] dark:text-zinc-100 bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#EFE2E6] dark:hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                          {isTestingDiscordWebhook ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              <span>Sending...</span>
                            </>
                          ) : (
                            <span>Test Webhook</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Database className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                          <h3 className="text-sm sm:text-base font-bold text-[#1C1014] dark:text-zinc-100">
                            Updated 5 GB Feed SQL + Admin RLS Policies
                          </h3>
                        </div>
                        <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 mt-1 leading-relaxed">
                          Sets the <code className="font-mono text-xs bg-white dark:bg-zinc-950 px-1.5 py-0.5 rounded border border-[#E7D5DA] dark:border-zinc-700">feed-media</code> storage bucket limit to{' '}
                          <strong>5 GB (5,368,709,120 bytes)</strong> and grants full delete/update moderation and user verification permissions to{' '}
                          <strong>{OWNER_EMAIL}</strong>.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopySql()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#4C0519] hover:bg-[#6D102A] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedSql ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                            <span>Copied SQL</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" aria-hidden="true" />
                            <span>Copy Complete SQL</span>
                          </>
                        )}
                      </button>
                    </div>

                    <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-72">
                      {ADMIN_MASTER_SQL}
                    </pre>
                  </div>
                </>
              )}

              {activeTab === 'members' && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-[#7A6169] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={memberQuery}
                        onChange={(e) => setMemberQuery(e.target.value)}
                        placeholder="Search members by name, @username, or campus..."
                        className="w-full pl-10 pr-4 py-2.5 min-h-[42px] text-sm bg-[#F7EFF2] dark:bg-zinc-900 border border-transparent focus:border-[#881337] focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full"
                      />
                    </div>
                    <input
                      type="text"
                      value={restrictReasonDraft}
                      onChange={(e) => setRestrictReasonDraft(e.target.value)}
                      maxLength={120}
                      placeholder="Restriction / suspension reason..."
                      aria-label="Restriction or suspension reason"
                      className="w-full px-4 py-2.5 min-h-[42px] text-xs bg-[#F7EFF2] dark:bg-zinc-900 border border-transparent focus:border-[#881337] focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-[#6B5058] dark:text-zinc-400 mr-0.5" aria-hidden="true" />
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'online', label: 'Online' },
                        { id: 'verified', label: 'Verified' },
                        { id: 'developers', label: 'Developers' },
                        { id: 'restricted', label: 'Restricted' },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setMemberFilter(pill.id)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          memberFilter === pill.id
                            ? 'bg-[#881337] text-white'
                            : 'bg-[#F7EFF2] dark:bg-zinc-900 text-[#5C434B] dark:text-zinc-300 border border-[#E7D5DA] dark:border-zinc-800'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2">
                    {membersList.map((member) => {
                      const liveVer = verificationMap[member.user_id];
                      const isVer = member.is_verified || Boolean(liveVer?.is_verified);
                      const isDev =
                        Boolean(member.is_developer) ||
                        Boolean(liveVer?.is_developer) ||
                        governance.developerUserIds.includes(member.user_id);
                      const mOwner =
                        member.is_owner || Boolean(liveVer?.is_owner) || member.user_id === user.id;
                      const isVerifyBusy = busyKey === `verify:${member.user_id}`;
                      const isDevBusy = busyKey === `dev:${member.user_id}`;
                      const clearProfileKey = `clear-prof:${member.user_id}`;
                      const restriction = governance.restrictions[member.user_id];

                      return (
                        <div
                          key={member.user_id}
                          className="p-3 rounded-xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              {member.avatar_url ? (
                                <img
                                  src={member.avatar_url}
                                  alt={member.display_name}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center">
                                  {member.display_name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              {member.is_online && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-bold truncate">
                                  {member.display_name}
                                </span>
                                <UserBadges
                                  isOwner={mOwner}
                                  isDeveloper={isDev}
                                  isVerified={isVer}
                                  compact
                                />
                                {restriction && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                      restriction.status === 'suspended'
                                        ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    }`}
                                  >
                                    {restriction.status}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                                {member.username ? `@${member.username}` : member.user_id.slice(0, 8)}
                                {member.location ? ` · ${member.location}` : ''}
                              </p>
                              {isOwnerEmail(user.email) && member.email && (
                                <p className="text-[11px] font-mono text-rose-600 dark:text-rose-400 truncate mt-0.5">
                                  {member.email}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isVerifyBusy}
                              onClick={() => void handleToggleVerify(member)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                                isVer
                                  ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300'
                                  : 'bg-white dark:bg-zinc-800 border-[#DEC7CE] dark:border-zinc-700 text-[#4C0519] dark:text-zinc-200'
                              }`}
                            >
                              {isVerifyBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : isVer ? (
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{isVer ? 'Verified' : 'Verify'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isDevBusy}
                              onClick={() => void handleToggleDeveloper(member)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                                isDev
                                  ? 'bg-violet-50 dark:bg-violet-950/50 border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-300'
                                  : 'bg-white dark:bg-zinc-800 border-[#DEC7CE] dark:border-zinc-700 text-[#4C0519] dark:text-zinc-200'
                              }`}
                            >
                              {isDevBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{isDev ? 'Remove Dev' : 'Dev Badge'}</span>
                            </button>

                            {!mOwner && member.user_id !== user.id && (
                              restriction ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUserRestriction({
                                      targetUserId: member.user_id,
                                      targetName: member.display_name,
                                      status: null,
                                      reason: 'Account restored by admin',
                                      actorId: user.id,
                                      actorName: displayName,
                                    });
                                    showNotice(`Restored ${member.display_name}'s account.`);
                                  }}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg cursor-pointer"
                                >
                                  Restore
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
                                        reason:
                                          restrictReasonDraft.trim() ||
                                          'Posting restricted by moderator',
                                        actorId: user.id,
                                        actorName: displayName,
                                      });
                                      showNotice(`Restricted ${member.display_name}.`);
                                    }}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg cursor-pointer"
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
                                        reason:
                                          restrictReasonDraft.trim() ||
                                          'Account suspended by ONEWALL admin',
                                        actorId: user.id,
                                        actorName: displayName,
                                      });
                                      showNotice(`Suspended ${member.display_name}.`);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" aria-hidden="true" />
                                    <span>Suspend</span>
                                  </button>
                                </>
                              )
                            )}

                            {!mOwner && member.user_id !== user.id && (
                              confirmKey === clearProfileKey ? (
                                <button
                                  type="button"
                                  disabled={busyKey === clearProfileKey}
                                  onClick={() =>
                                    void runModerationAction(
                                      clearProfileKey,
                                      async () => {
                                        await adminClearMemberProfileMedia(user.email, member.user_id);
                                        onMemberProfileCleared?.(member.user_id);
                                      },
                                      `Cleared bio and media for ${member.display_name}.`,
                                      'Cleared member bio/media',
                                      member.display_name,
                                    )
                                  }
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                >
                                  Confirm Clear
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmKey(clearProfileKey)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-zinc-800 border border-red-200 dark:border-red-900/60 rounded-lg cursor-pointer"
                                >
                                  <Eraser className="w-3 h-3" aria-hidden="true" />
                                  <span>Clear Bio/Media</span>
                                </button>
                              )
                            )}

                            {member.user_id !== user.id && onOpenDirectMessage && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenDirectMessage(member.user_id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 hover:border-[#881337] rounded-lg cursor-pointer"
                              >
                                <MessageSquare className="w-3 h-3" aria-hidden="true" />
                                <span>DM</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProfile(member.user_id);
                              }}
                              className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 hover:border-[#881337] rounded-lg cursor-pointer"
                            >
                              Profile
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'moderation' && (
                <div className="space-y-4">
                  {/* Spam Detection Panel */}
                  <div className="rounded-2xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <h3 className="text-xs sm:text-sm font-bold">
                          Automated Spam Detection ({spamSignals.length} alerts)
                        </h3>
                      </div>
                      {spamSignals.length > 0 && (
                        <button
                          type="button"
                          disabled={busyKey === 'spam-bulk'}
                          onClick={() =>
                            void runModerationAction(
                              'spam-bulk',
                              async () => {
                                for (const sig of spamSignals) {
                                  if (sig.post) {
                                    await deleteFeedPost(sig.post);
                                    onDeleteFeedPost(sig.post.id);
                                  } else if (sig.chat) {
                                    await deleteWorldChatMessage(sig.chat, user.id, true);
                                    onDeleteChatMessage(sig.chat.id);
                                  }
                                }
                              },
                              `Removed ${spamSignals.length} flagged spam item(s).`,
                              'Bulk removed spam',
                              `${spamSignals.length} items`,
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Remove All Spam</span>
                        </button>
                      )}
                    </div>
                    {spamSignals.length === 0 ? (
                      <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                        No repeated spam or rapid-burst flood behavior detected right now.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-52 overflow-y-auto">
                        {spamSignals.map((sig) => (
                          <div
                            key={sig.id}
                            className="p-2.5 rounded-xl bg-white dark:bg-zinc-950 border border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span className="font-bold">{sig.authorName}</span>
                                <span className="text-amber-700 dark:text-amber-300 font-medium">
                                  · {sig.reason}
                                </span>
                              </div>
                              <p className="text-[#5C434B] dark:text-zinc-400 truncate mt-0.5">
                                {sig.sample}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (sig.post) {
                                    void runModerationAction(
                                      `spam-post-${sig.post.id}`,
                                      async () => {
                                        await deleteFeedPost(sig.post!);
                                        onDeleteFeedPost(sig.post!.id);
                                      },
                                      'Spam post removed.',
                                      'Removed spam post',
                                      sig.authorName,
                                    );
                                  } else if (sig.chat) {
                                    void runModerationAction(
                                      `spam-chat-${sig.chat.id}`,
                                      async () => {
                                        await deleteWorldChatMessage(sig.chat!, user.id, true);
                                        onDeleteChatMessage(sig.chat!.id);
                                      },
                                      'Spam message removed.',
                                      'Removed spam chat',
                                      sig.authorName,
                                    );
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                              {sig.authorId !== user.id && (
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
                                    });
                                    showNotice(`Restricted ${sig.authorName} for spam.`);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                                >
                                  Restrict User
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'feed', label: `Feed (${feedPosts.length})` },
                        { id: 'comments', label: `Comments (${feedComments.length})` },
                        { id: 'confessions', label: `Confessions (${confessions.length})` },
                        { id: 'polls', label: `Polls (${polls.length})` },
                        { id: 'marketplace', label: `Market (${marketplaceItems.length})` },
                        { id: 'suggestions', label: `Ideas (${suggestions.length})` },
                        { id: 'lost-found', label: `Lost & Found (${lostFoundItems.length})` },
                        { id: 'chat', label: `World Chat (${chatMessages.length})` },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setModCategory(cat.id);
                          setConfirmKey(null);
                        }}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          modCategory === cat.id
                            ? 'bg-[#881337] text-white'
                            : 'bg-[#F7EFF2] dark:bg-zinc-900 text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-[#7A6169] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={modQuery}
                      onChange={(e) => setModQuery(e.target.value)}
                      placeholder={`Filter ${filteredModerationCount} items in ${modCategory}...`}
                      className="w-full pl-10 pr-4 py-2.5 min-h-[42px] text-sm bg-[#F7EFF2] dark:bg-zinc-900 border border-transparent focus:border-[#881337] focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {modCategory === 'feed' &&
                      feedPosts
                        .filter((p) => {
                          if (!q) return true;
                          const realPoster = getRealPosterInfo(p.user_id).label.toLowerCase();
                          return (
                            p.caption.toLowerCase().includes(q) ||
                            p.author_name.toLowerCase().includes(q) ||
                            realPoster.includes(q)
                          );
                        })
                        .map((post) => {
                          const key = `feed:${post.id}`;
                          const isAnon = Boolean(post.is_anonymous) || post.author_name === 'Anonymous';
                          const realPoster = getRealPosterInfo(post.user_id);
                          return (
                            <div
                              key={post.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                                  <strong className="text-[#1C1014] dark:text-zinc-100">
                                    {isAnon ? 'Anonymous' : post.author_name || 'Member'}
                                  </strong>
                                  {isAnon && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenProfile(post.user_id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-200 cursor-pointer"
                                      title="View real poster profile"
                                    >
                                      <span>Real poster: {realPoster.label}</span>
                                    </button>
                                  )}
                                  <span>
                                    · {formatDateShort(post.created_at)} · {post.media.length}{' '}
                                    media
                                  </span>
                                </div>
                                <p className="mt-1 text-sm text-[#1C1014] dark:text-zinc-200 line-clamp-2 break-words">
                                  {post.caption || '[Media-only post]'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyKey === key}
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteFeedPost(post);
                                            onDeleteFeedPost(post.id);
                                          },
                                          'Feed post removed.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] dark:text-zinc-300 bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 dark:text-red-400 bg-white dark:bg-zinc-800 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'confessions' &&
                      numberedConfessions
                        .filter((c) => {
                          if (!q) return true;
                          const realPoster = getRealPosterInfo(c.user_id).label.toLowerCase();
                          return (
                            c.content.toLowerCase().includes(q) ||
                            `confession #${c.displayNumber}`.includes(q) ||
                            realPoster.includes(q)
                          );
                        })
                        .map((item) => {
                          const key = `conf:${item.id}`;
                          const realPoster = getRealPosterInfo(item.user_id);
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#881337]">
                                    Confession #{item.displayNumber}
                                  </strong>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onOpenProfile(item.user_id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 font-semibold hover:bg-amber-200 cursor-pointer"
                                    title="View real poster profile"
                                  >
                                    <span>Real poster: {realPoster.label}</span>
                                  </button>
                                  <span>
                                    · {item.category} · {formatDateShort(item.created_at)}
                                  </span>
                                </div>
                                <p className="mt-1 text-sm text-[#1C1014] line-clamp-2 break-words">
                                  {item.content || '[Photo confession]'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyKey === key}
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteConfession(item.id, user.id, true);
                                            onDeleteConfession(item.id);
                                          },
                                          `Confession #${item.displayNumber} deleted.`,
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'polls' &&
                      polls
                        .filter(
                          (p) =>
                            !q ||
                            p.question.toLowerCase().includes(q) ||
                            p.creator_name.toLowerCase().includes(q),
                        )
                        .map((poll) => {
                          const key = `poll:${poll.id}`;
                          return (
                            <div
                              key={poll.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#1C1014]">
                                    {poll.creator_name || 'Member'}
                                  </strong>{' '}
                                  · {poll.category} · {poll.is_closed ? 'Closed' : 'Open'} ·{' '}
                                  {formatDateShort(poll.created_at)}
                                </p>
                                <p className="mt-1 text-sm font-semibold text-[#1C1014] line-clamp-2 break-words">
                                  {poll.question}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyKey === `${key}:toggle`}
                                  onClick={() =>
                                    void runModerationAction(
                                      `${key}:toggle`,
                                      async () => {
                                        const nextClosed = !poll.is_closed;
                                        await togglePollClosed(poll.id, user.id, nextClosed, true);
                                        onTogglePollClosed(poll.id, nextClosed);
                                      },
                                      poll.is_closed ? 'Poll reopened.' : 'Poll closed.',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-[#4C0519] bg-white border border-[#E7D5DA] hover:bg-[#F7EFF2] rounded-lg cursor-pointer"
                                >
                                  {poll.is_closed ? (
                                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>{poll.is_closed ? 'Reopen' : 'Close'}</span>
                                </button>

                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deletePoll(poll.id, user.id, true);
                                            onDeletePoll(poll.id);
                                          },
                                          'Poll deleted.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'marketplace' &&
                      marketplaceItems
                        .filter(
                          (m) =>
                            !q ||
                            m.title.toLowerCase().includes(q) ||
                            m.seller_name.toLowerCase().includes(q),
                        )
                        .map((item) => {
                          const key = `mkt:${item.id}`;
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#1C1014]">
                                    {item.seller_name || 'Seller'}
                                  </strong>{' '}
                                  · {item.category} ·{' '}
                                  <span className="uppercase">{item.status}</span> ·{' '}
                                  {formatDateShort(item.created_at)}
                                </p>
                                <p className="mt-1 text-sm font-semibold text-[#1C1014] truncate">
                                  {item.title}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runModerationAction(
                                      `${key}:status`,
                                      async () => {
                                        const next =
                                          item.status === 'sold' ? 'available' : 'sold';
                                        await updateMarketplaceStatus(item.id, next);
                                        onUpdateMarketplaceStatus(item.id, next);
                                      },
                                      'Listing status updated.',
                                    )
                                  }
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-[#4C0519] bg-white border border-[#E7D5DA] hover:bg-[#F7EFF2] rounded-lg cursor-pointer"
                                >
                                  {item.status === 'sold' ? 'Mark Available' : 'Mark Sold'}
                                </button>
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteMarketplaceItem(item);
                                            onDeleteMarketplaceItem(item.id);
                                          },
                                          'Marketplace listing removed.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'suggestions' &&
                      suggestions
                        .filter((s) => {
                          if (!q) return true;
                          const realPoster = getRealPosterInfo(s.user_id).label.toLowerCase();
                          return (
                            s.title.toLowerCase().includes(q) ||
                            s.details.toLowerCase().includes(q) ||
                            s.author_name.toLowerCase().includes(q) ||
                            realPoster.includes(q)
                          );
                        })
                        .map((item) => {
                          const key = `idea:${item.id}`;
                          const realPoster = getRealPosterInfo(item.user_id);
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#1C1014]">
                                    {item.is_anonymous ? 'Anonymous' : item.author_name || 'Member'}
                                  </strong>
                                  {item.is_anonymous && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenProfile(item.user_id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 font-semibold hover:bg-amber-200 cursor-pointer"
                                      title="View real poster profile"
                                    >
                                      <span>Real poster: {realPoster.label}</span>
                                    </button>
                                  )}
                                  <span>
                                    · {item.category} · {item.vote_count} votes
                                  </span>
                                </div>
                                <p className="mt-1 text-sm font-semibold text-[#1C1014] truncate">
                                  {item.title}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteSuggestion(item);
                                            onDeleteSuggestion(item.id);
                                          },
                                          'Idea deleted.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'lost-found' &&
                      lostFoundItems
                        .filter(
                          (l) =>
                            !q ||
                            l.title.toLowerCase().includes(q) ||
                            l.location.toLowerCase().includes(q),
                        )
                        .map((item) => {
                          const key = `lf:${item.id}`;
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#1C1014]">
                                    {item.author_name || 'Member'}
                                  </strong>{' '}
                                  · {item.report_type.toUpperCase()} · {item.status}
                                </p>
                                <p className="mt-1 text-sm font-semibold text-[#1C1014] truncate">
                                  {item.title}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteLostFoundItem(item);
                                            onDeleteLostFound(item.id);
                                          },
                                          'Lost & Found report removed.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                    {modCategory === 'chat' &&
                      [...chatMessages]
                        .reverse()
                        .filter((m) => {
                          if (!q) return true;
                          const realPoster = getRealPosterInfo(m.user_id).label.toLowerCase();
                          return (
                            m.body.toLowerCase().includes(q) ||
                            m.author_name.toLowerCase().includes(q) ||
                            realPoster.includes(q)
                          );
                        })
                        .slice(0, 80)
                        .map((msg) => {
                          const key = `chat:${msg.id}`;
                          const isAnon = Boolean(msg.is_anonymous) || msg.author_name === 'Anonymous';
                          const realPoster = getRealPosterInfo(msg.user_id);
                          return (
                            <div
                              key={msg.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] bg-[#FCF9FA] flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#6B5058]">
                                  <strong className="text-[#1C1014]">
                                    {isAnon ? 'Anonymous' : msg.author_name || 'Member'}
                                  </strong>
                                  {isAnon && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenProfile(msg.user_id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 font-semibold hover:bg-amber-200 cursor-pointer"
                                      title="View real poster profile"
                                    >
                                      <span>Real poster: {realPoster.label}</span>
                                    </button>
                                  )}
                                  <span>· {formatDateShort(msg.created_at)}</span>
                                </div>
                                <p className="mt-1 text-sm text-[#1C1014] line-clamp-2 break-words">
                                  {msg.body || '[Photo message]'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteWorldChatMessage(msg, user.id, true);
                                            onDeleteChatMessage(msg.id);
                                          },
                                          'World Chat message deleted.',
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] bg-white border border-[#E7D5DA] rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    {modCategory === 'comments' &&
                      [...feedComments]
                        .reverse()
                        .filter((c) => {
                          if (!q) return true;
                          const realPoster = getRealPosterInfo(c.user_id).label.toLowerCase();
                          return (
                            c.body.toLowerCase().includes(q) ||
                            c.author_name.toLowerCase().includes(q) ||
                            realPoster.includes(q)
                          );
                        })
                        .slice(0, 80)
                        .map((comment) => {
                          const key = `comment:${comment.id}`;
                          const isAnon =
                            Boolean(comment.is_anonymous) || comment.author_name === 'Anonymous';
                          const realPoster = getRealPosterInfo(comment.user_id);
                          return (
                            <div
                              key={comment.id}
                              className="p-3.5 rounded-xl border border-[#E7D5DA] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-900 flex flex-wrap items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                                  <strong className="text-[#1C1014] dark:text-zinc-100">
                                    {isAnon ? 'Anonymous' : comment.author_name || 'Member'}
                                  </strong>
                                  {isAnon && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenProfile(comment.user_id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-200 cursor-pointer"
                                      title="View real poster profile"
                                    >
                                      <span>Real poster: {realPoster.label}</span>
                                    </button>
                                  )}
                                  <span>· {formatDateShort(comment.created_at)}</span>
                                </div>
                                <p className="mt-1 text-sm text-[#1C1014] dark:text-zinc-200 line-clamp-2 break-words">
                                  {comment.body || '[Attachment]'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {confirmKey === key ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runModerationAction(
                                          key,
                                          async () => {
                                            await deleteFeedComment(comment, user.id, true);
                                            onDeleteFeedComment?.(comment.id);
                                          },
                                          'Feed comment deleted.',
                                          'Deleted feed comment',
                                          realPoster.label,
                                        )
                                      }
                                      className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey(null)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs text-[#5C434B] dark:text-zinc-300 bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(key)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 dark:text-red-400 bg-white dark:bg-zinc-800 border border-red-200 dark:border-red-900/60 hover:bg-red-50 rounded-lg cursor-pointer"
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
                </div>
              )}
            </div>

            {authorized && (
              <AdminVoiceAssistant
                isOpen={isVoiceAssistantOpen}
                adminDisplayName={displayName}
                adminEmail={user.email ?? OWNER_EMAIL}
                workspaceSnapshot={voiceWorkspaceSnapshot}
                onClose={() => setIsVoiceAssistantOpen(false)}
                onApplyDirective={handleApplyVoiceDirective}
              />
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
