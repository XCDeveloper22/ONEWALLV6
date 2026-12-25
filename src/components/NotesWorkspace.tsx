import type { RealtimeChannel, User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Ban,
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Crown,
  Eraser,
  ExternalLink,
  EyeOff,
  FlaskConical,
  Globe,
  Home,
  Info,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  PackageSearch,
  PhoneCall,
  PhoneOff,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SquarePen,
  Store,
  Sun,
  Trash2,
  User as UserIcon,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useViewport } from '../hooks/useViewport';
import {
  DISCORD_SERVER_URL,
  getSafeDisplayName,
  getWebsiteAvatarUrl,
  getWebsiteBannerTone,
  getWebsiteCoverUrl,
  isDeveloperEmail,
  isOwnerEmail,
  isUserVerifiedInMetadata,
  sanitizeWebsiteAvatarUrl,
} from '../lib/identity';
import { ANON_NICKNAME_EVENT, useAnonymousNickname } from '../lib/pixelAvatar';
import { DiscordIcon } from './DiscordIcon';
import { UserAvatar } from './UserAvatar';
import {
  initNotificationAudioUnlock,
  isNotificationSoundMuted,
  playFacebookNotificationSound,
  playMessengerCallEndedSound,
  playMessengerRingtoneCycle,
  setNotificationSoundMuted,
} from '../lib/notificationSound';
import { encodeCallLogPayload, type CallLogOutcome } from '../lib/callLog';
import { buildAppPath, parseAppRoute, syncCleanUrl } from '../lib/router';
import { syncSectionMetadata } from '../lib/seo';
import {
  encodeSharedPostPayload,
  parseFeedRepostCaption,
  summarizeSharedPostPreview,
} from '../lib/sharedPost';
import {
  type FeatureFlags,
  getActiveRestriction,
  updatePinnedFeedPost,
  useGovernanceState,
  useThemeMode,
  useUserSafety,
} from '../services/moderationService';
import {
  type ChatSetupReason,
  ChatSetupError,
  fetchWorldChatMessages,
  sendWorldChatMessage,
  subscribeToWorldChatMessages,
} from '../services/chatService';
import {
  type CommunitySetupReason,
  CommunitySetupError,
  fetchLostFoundItems,
  fetchSuggestions,
  subscribeToLostFoundItems,
  subscribeToSuggestions,
} from '../services/communityService';
import {
  createFeedPost,
  FeedSetupError,
  type FeedSetupReason,
  fetchFeedPosts,
  preloadFeedImages,
  readCachedFeedPosts,
  subscribeToFeedPosts,
  summarizeMediaAttachments,
  writeCachedFeedPosts,
} from '../services/feedService';
import {
  fetchConfessionComments,
  fetchConfessionReactions,
  fetchConfessions,
  fetchPolls,
  fetchSavedState,
  saveItem,
  subscribeToConfessions,
  subscribeToPolls,
  subscribeToSavedState,
  unsaveItemById,
} from '../services/featuresService';
import {
  fetchMarketplaceItems,
  MarketplaceSetupError,
  type MarketplaceSetupReason,
  subscribeToMarketplaceItems,
} from '../services/marketplaceService';
import { fetchLiveStreams } from '../services/livestreamService';
import {
  type PresenceController,
  subscribeToActiveUsers,
} from '../services/presenceService';
import {
  commitDeletedChatsMetadata,
  type DeletedChatEntry,
  type DeletedChatsMap,
  createNotification,
  deleteDirectConversation,
  deleteNotification,
  ensureAutoFollowOwner,
  fetchDirectMessages,
  fetchFeedComments,
  fetchFeedReactions,
  fetchUserFollows,
  fetchUserNotifications,
  fetchUserProfiles,
  followUser,
  isDirectMessageVisible,
  markAllNotificationsRead,
  markConversationAsRead,
  markDmNotificationsFromActorRead,
  markNotificationRead,
  mergeDeletedChatsMaps,
  preloadProfileMedia,
  readCachedUserProfiles,
  readDeletedChats,
  restoreLocalDeletedChat,
  sendDirectMessage,
  SocialSetupError,
  type SocialSetupReason,
  stageLocalDeletedChat,
  subscribeToDirectMessages,
  subscribeToFeedComments,
  subscribeToFeedReactions,
  subscribeToUserFollows,
  subscribeToUserNotifications,
  subscribeToUserProfiles,
  syncCurrentUserProfile,
  unfollowUser,
  writeCachedUserProfiles,
} from '../services/socialService';
import { subscribeToStories } from '../services/storiesService';
import {
  subscribeToVerifications,
  syncCurrentUserOwnerRow,
  type VerificationMap,
} from '../services/verificationService';
import { isVideoStory, type UserStoryRecord } from '../types/stories';
import { supabase } from '../supabaseClient';
import type { ChatFilterMode, WorldChatMessage } from '../types/chat';
import type {
  LostFoundFilterMode,
  LostFoundRecord,
  SuggestionFilterMode,
  SuggestionRecord,
} from '../types/community';
import type {
  ConfessionCommentRecord,
  ConfessionReactionRecord,
  ConfessionRecord,
  PollRecord,
  PollVoteRecord,
  SavedCollectionRecord,
  SavedItemRecord,
  SaveItemInput,
} from '../types/features';
import { type FeedFilterMode, type FeedPostRecord, isStoryPost } from '../types/feed';
import type { LiveStreamRecord } from '../types/livestream';
import type { MarketplaceFilterMode, MarketplaceItemRecord } from '../types/marketplace';
import type {
  OnlineUserPresence,
  OnlineUsersFilterMode,
  WorkspaceSection,
} from '../types/presence';
import type {
  DirectMessageRecord,
  FeedCommentRecord,
  FeedReactionRecord,
  NotificationRecord,
  PinnedAnnouncementBanner,
  PrivateCallRingPayload,
  UserFollowRecord,
  UserProfileRecord,
} from '../types/social';
import {
  buildAchievementBadges,
  emitBadgeMetricsUpdated,
  EMPTY_USER_BADGE_METRICS,
  recordAndGetDailyStreak,
  subscribeToRealtimeBadgeMetrics,
  syncUpcomingEventReminders,
} from '../services/communityPlusService';
import type { CampusEventRecord, UserBadgeMetrics } from '../types/communityPlus';
import { AdminControlModal } from './AdminControlModal';
import { ConfessionsView } from './ConfessionsView';
import { DeleteChatModal, type DeleteChatMode } from './DeleteChatModal';
import { FeedView } from './FeedView';
import { FirstTimeProfileSetupModal } from './FirstTimeProfileSetupModal';
import { LegalPagesModal } from './LegalPagesModal';
import { LiveStreamView } from './LiveStreamView';
import { LostFoundView } from './LostFoundView';
import { MarketplaceView } from './MarketplaceView';
import { type MobileMenuDestination, MobileMenuView } from './MobileMenuView';
import { NotificationsPopover } from './NotificationsPopover';
import { OnewallAiLogo } from './OnewallAiLogo';
import { OnewallLogo } from './OnewallLogo';
import { OnlineUsersView } from './OnlineUsersView';
import { PollsView } from './PollsView';
import { PrivateCallOverlay, type PrivateCallSession } from './PrivateCallOverlay';
import { PrivateMessagesView } from './PrivateMessagesView';
import { ProfileView, type ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';
import { SavedPostsView } from './SavedPostsView';
import { SettingsModal } from './SettingsModal';
import { SuggestionsView } from './SuggestionsView';
import { useToast } from './ToastProvider';
import { VerifyAccountModal } from './VerifyAccountModal';
import { WorldChatView } from './WorldChatView';

const GroupsView = lazy(() =>
  import('./GroupsView').then((m) => ({ default: m.GroupsView })),
);
const EventsView = lazy(() =>
  import('./EventsView').then((m) => ({ default: m.EventsView })),
);
const TutoringView = lazy(() =>
  import('./TutoringView').then((m) => ({ default: m.TutoringView })),
);
const ResearchView = lazy(() =>
  import('./ResearchView').then((m) => ({ default: m.ResearchView })),
);
const AiAssistantView = lazy(() =>
  import('./AiAssistantView').then((m) => ({ default: m.AiAssistantView })),
);

interface NotesWorkspaceProps {
  user: User;
  onUserRefreshed?: (user: User) => void;
}

type SpaceMode =
  | 'messages'
  | 'online'
  | 'feed'
  | 'groups'
  | 'events'
  | 'tutoring'
  | 'research'
  | 'confessions'
  | 'polls'
  | 'saved'
  | 'marketplace'
  | 'suggestions'
  | 'lost-found'
  | 'live'
  | 'profile'
  | 'menu';
type DmChannel = 'world' | 'private' | 'assistant';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function formatMessageClock(isoDate: string): string {
  if (!isoDate) return 'Now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return 'Now';
  }
}

function getUserInitials(user: User): string {
  const source = getSafeDisplayName(user) || 'U';
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function getInitialsFromName(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

export function NotesWorkspace({ user, onUserRefreshed }: NotesWorkspaceProps) {
  const viewport = useViewport();
  const [theme, , toggleTheme] = useThemeMode();
  const governance = useGovernanceState(isOwnerEmail(user.email));
  const { safety, toggleMuteUser } = useUserSafety(user.id);
  const { anonNickname } = useAnonymousNickname(user);
  const { showToast } = useToast();
  const initialRoute = useMemo(
    () => parseAppRoute(window.location.pathname, window.location.search),
    [],
  );

  const [accountSlot] = useState<string>(initialRoute.slot);
  const [spaceMode, setSpaceMode] = useState<SpaceMode>(() =>
    initialRoute.section === 'chat' || initialRoute.section === 'assistant'
      ? 'messages'
      : initialRoute.section,
  );
  const [dmChannel, setDmChannel] = useState<DmChannel>(() =>
    initialRoute.section === 'chat'
      ? 'world'
      : initialRoute.section === 'assistant'
        ? 'assistant'
        : 'private',
  );
  const [chatMessages, setChatMessages] = useState<WorldChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserPresence[]>([]);
  const [isPresenceConnected, setIsPresenceConnected] = useState(false);
  const [feedPosts, setFeedPosts] = useState<FeedPostRecord[]>(() => readCachedFeedPosts(user.id));
  const [stories, setStories] = useState<UserStoryRecord[]>([]);
  const [confessions, setConfessions] = useState<ConfessionRecord[]>([]);
  const [confessionReactions, setConfessionReactions] = useState<ConfessionReactionRecord[]>([]);
  const [confessionComments, setConfessionComments] = useState<ConfessionCommentRecord[]>([]);
  const [polls, setPolls] = useState<PollRecord[]>([]);
  const [pollVotes, setPollVotes] = useState<PollVoteRecord[]>([]);
  const [savedCollections, setSavedCollections] = useState<SavedCollectionRecord[]>([]);
  const [savedItems, setSavedItems] = useState<SavedItemRecord[]>([]);
  const [marketplaceItems, setMarketplaceItems] = useState<MarketplaceItemRecord[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionRecord[]>([]);
  const [lostFoundItems, setLostFoundItems] = useState<LostFoundRecord[]>([]);
  const [profiles, setProfiles] = useState<UserProfileRecord[]>(() =>
    readCachedUserProfiles(user.id),
  );
  const [follows, setFollows] = useState<UserFollowRecord[]>([]);
  const [directMessages, setDirectMessages] = useState<DirectMessageRecord[]>([]);
  const [deletedChats, setDeletedChats] = useState<DeletedChatsMap>(() => readDeletedChats(user));
  const [chatRowMenuPartnerId, setChatRowMenuPartnerId] = useState<string | null>(null);
  const [deleteChatTarget, setDeleteChatTarget] = useState<{
    partnerId: string;
    mode: DeleteChatMode;
  } | null>(null);
  const [pendingDeleteUndo, setPendingDeleteUndo] = useState<{
    partnerId: string;
    partnerName: string;
    mode: DeleteChatMode;
    previousEntry: DeletedChatEntry | undefined;
    wasSelectedPartner: boolean;
    secondsLeft: number;
  } | null>(null);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const [feedReactions, setFeedReactions] = useState<FeedReactionRecord[]>([]);
  const [feedComments, setFeedComments] = useState<FeedCommentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [verificationMap, setVerificationMap] = useState<VerificationMap>({});
  const [isVerifiedLocal, setIsVerifiedLocal] = useState<boolean>(() =>
    isUserVerifiedInMetadata(user),
  );
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isNavMoreOpen, setIsNavMoreOpen] = useState(false);
  const [desktopHeaderWidth, setDesktopHeaderWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const [desktopNavWidth, setDesktopNavWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(220, window.innerWidth - 620) : 680,
  );
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationSoundMuted, setNotificationSoundMutedState] = useState<boolean>(() =>
    isNotificationSoundMuted(),
  );
  const [toastNotification, setToastNotification] = useState<NotificationRecord | null>(null);
  const [profilesHydrated, setProfilesHydrated] = useState(false);
  const [onboardingDismissedForSession, setOnboardingDismissedForSession] = useState(false);
  const [followsHydrated, setFollowsHydrated] = useState(false);
  const [selfBadgeMetrics, setSelfBadgeMetrics] = useState<UserBadgeMetrics>(
    EMPTY_USER_BADGE_METRICS,
  );
  const [selfStreakDays, setSelfStreakDays] = useState<number>(() =>
    recordAndGetDailyStreak(user.id),
  );
  const [selfBadgeHydrated, setSelfBadgeHydrated] = useState(false);

  const [isLoadingChat, setIsLoadingChat] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [isLoadingFeed, setIsLoadingFeed] = useState(
    () => readCachedFeedPosts(user.id).length === 0,
  );
  const [isLoadingConfessions, setIsLoadingConfessions] = useState(true);
  const [isLoadingPolls, setIsLoadingPolls] = useState(true);
  const [isLoadingSaved, setIsLoadingSaved] = useState(true);
  const [isLoadingMarketplace, setIsLoadingMarketplace] = useState(true);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(true);
  const [isLoadingLostFound, setIsLoadingLostFound] = useState(true);

  const [isRefreshingChat, setIsRefreshingChat] = useState(false);
  const [isRefreshingMessages, setIsRefreshingMessages] = useState(false);
  const [isRefreshingOnline, setIsRefreshingOnline] = useState(false);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [isRefreshingConfessions, setIsRefreshingConfessions] = useState(false);
  const [isRefreshingPolls, setIsRefreshingPolls] = useState(false);
  const [isRefreshingSaved, setIsRefreshingSaved] = useState(false);
  const [isRefreshingMarketplace, setIsRefreshingMarketplace] = useState(false);
  const [isRefreshingSuggestions, setIsRefreshingSuggestions] = useState(false);
  const [isRefreshingLostFound, setIsRefreshingLostFound] = useState(false);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);

  const [confessionsCloudReady, setConfessionsCloudReady] = useState(true);
  const [pollsCloudReady, setPollsCloudReady] = useState(true);
  const [savedCloudReady, setSavedCloudReady] = useState(true);

  const [chatSetupReason, setChatSetupReason] = useState<ChatSetupReason | null>(null);
  const [feedSetupReason, setFeedSetupReason] = useState<FeedSetupReason | null>(null);
  const [marketplaceSetupReason, setMarketplaceSetupReason] =
    useState<MarketplaceSetupReason | null>(null);
  const [communitySetupReason, setCommunitySetupReason] = useState<CommunitySetupReason | null>(
    null,
  );
  const [socialSetupReason, setSocialSetupReason] = useState<SocialSetupReason | null>(null);
  const [chatErrorBanner, setChatErrorBanner] = useState<string | null>(null);
  const [feedErrorBanner, setFeedErrorBanner] = useState<string | null>(null);
  const [marketplaceErrorBanner, setMarketplaceErrorBanner] = useState<string | null>(null);
  const [communityErrorBanner, setCommunityErrorBanner] = useState<string | null>(null);
  const [socialErrorBanner, setSocialErrorBanner] = useState<string | null>(null);

  const [selectedChatMessageId, setSelectedChatMessageId] = useState<string | null>(
    initialRoute.section === 'chat' ? initialRoute.noteId : null,
  );
  const [selectedDmPartnerId, setSelectedDmPartnerId] = useState<string | null>(
    initialRoute.section === 'messages' ? initialRoute.noteId : null,
  );
  const [selectedOnlineUserId, setSelectedOnlineUserId] = useState<string | null>(
    initialRoute.section === 'online' ? initialRoute.noteId : null,
  );
  const [selectedFeedPostId, setSelectedFeedPostId] = useState<string | null>(
    initialRoute.section === 'feed' ? initialRoute.noteId : null,
  );
  const [selectedConfessionId, setSelectedConfessionId] = useState<string | null>(
    initialRoute.section === 'confessions' ? initialRoute.noteId : null,
  );
  const [selectedPollId, setSelectedPollId] = useState<string | null>(
    initialRoute.section === 'polls' ? initialRoute.noteId : null,
  );
  const [selectedMarketplaceItemId, setSelectedMarketplaceItemId] = useState<string | null>(
    initialRoute.section === 'marketplace' ? initialRoute.noteId : null,
  );
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(
    initialRoute.section === 'suggestions' ? initialRoute.noteId : null,
  );
  const [selectedLostFoundId, setSelectedLostFoundId] = useState<string | null>(
    initialRoute.section === 'lost-found' ? initialRoute.noteId : null,
  );
  const [selectedLiveStreamCode, setSelectedLiveStreamCode] = useState<string | null>(
    initialRoute.section === 'live' ? initialRoute.noteId : null,
  );
  const [liveStreams, setLiveStreams] = useState<LiveStreamRecord[]>([]);
  const [liveInitialMode, setLiveInitialMode] = useState<'lobby' | 'studio' | 'watch'>(() =>
    initialRoute.section === 'live' && initialRoute.noteId ? 'watch' : 'lobby',
  );
  const [liveStudioLaunchNonce, setLiveStudioLaunchNonce] = useState(0);
  const [selectedProfileParam, setSelectedProfileParam] = useState<string | null>(
    initialRoute.section === 'profile' ? initialRoute.noteId : null,
  );
  const [isRightDrawerOpen, setIsRightDrawerOpen] = useState(false);
  const [railFilter, setRailFilter] = useState<'all' | 'unread' | 'online' | 'friends'>('all');
  const [activePrivateCall, setActivePrivateCall] = useState<PrivateCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<PrivateCallRingPayload | null>(null);
  const [latestCallRingEvent, setLatestCallRingEvent] =
    useState<PrivateCallRingPayload | null>(null);
  const [pinnedAnnouncement, setPinnedAnnouncement] = useState<PinnedAnnouncementBanner | null>(
    () => {
      if (typeof window === 'undefined') return null;
      try {
        const raw = window.localStorage.getItem('onewall_pinned_announcement_v1');
        return raw ? (JSON.parse(raw) as PinnedAnnouncementBanner) : null;
      } catch {
        return null;
      }
    },
  );
  const [dismissedBannerId, setDismissedBannerId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [chatFilterMode, setChatFilterMode] = useState<ChatFilterMode>('all');
  const [onlineFilterMode, setOnlineFilterMode] = useState<OnlineUsersFilterMode>('online');
  const [feedFilterMode, setFeedFilterMode] = useState<FeedFilterMode>('all');
  const [feedComposeTrigger, setFeedComposeTrigger] = useState(0);
  const [marketplaceFilterMode, setMarketplaceFilterMode] =
    useState<MarketplaceFilterMode>('all');
  const [suggestionFilterMode, setSuggestionFilterMode] = useState<SuggestionFilterMode>('all');
  const [lostFoundFilterMode, setLostFoundFilterMode] = useState<LostFoundFilterMode>('all');
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [mobileMessagesPane, setMobileMessagesPane] = useState<'threads' | 'conversation'>(() =>
    initialRoute.section === 'chat' ||
    initialRoute.section === 'assistant' ||
    Boolean(initialRoute.noteId)
      ? 'conversation'
      : 'threads',
  );
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [user.id, user.user_metadata]);
  const [lastSeenChatAt, setLastSeenChatAt] = useState<string>(() => {
    const fallback = new Date().toISOString();
    if (typeof window === 'undefined') return fallback;
    const key = `onewall_last_seen_chat_${user.id}`;
    try {
      const saved = window.localStorage.getItem(key);
      if (saved && !Number.isNaN(new Date(saved).getTime())) {
        return saved;
      }
      window.localStorage.setItem(key, fallback);
    } catch {
      // Ignore storage access issues
    }
    return fallback;
  });

  const chatComposerRef = useRef<HTMLTextAreaElement>(null);
  const presenceControllerRef = useRef<PresenceController | null>(null);
  const ringChannelRef = useRef<RealtimeChannel | null>(null);
  const latestUserRef = useRef<User>(user);
  latestUserRef.current = user;
  const knownNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsHydratedRef = useRef(false);
  const knownUnlockedBadgesRef = useRef<Set<string> | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const autoFollowedOwnerRef = useRef<string | null>(null);
  const activeDmContextRef = useRef<{
    spaceMode: SpaceMode;
    dmChannel: DmChannel;
    selectedDmPartnerId: string | null;
  }>({ spaceMode, dmChannel, selectedDmPartnerId });
  activeDmContextRef.current = { spaceMode, dmChannel, selectedDmPartnerId };
  const isPopStateUpdateRef = useRef(false);
  const lastLogicalRouteKeyRef = useRef<string | null>(null);
  const rowLongPressTimerRef = useRef<number | null>(null);
  const suppressNextRowClickRef = useRef(false);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const seenSystemAlertIdRef = useRef<string | null>(governance.lastSystemAlert?.id ?? null);
  const activePrivateCallRef = useRef(activePrivateCall);
  activePrivateCallRef.current = activePrivateCall;
  const desktopHeaderRef = useRef<HTMLDivElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const navMoreRef = useRef<HTMLDivElement | null>(null);
  const deletedChatsRef = useRef(deletedChats);
  deletedChatsRef.current = deletedChats;
  const pendingDeleteUndoRef = useRef(pendingDeleteUndo);
  pendingDeleteUndoRef.current = pendingDeleteUndo;

  const commitPendingUndoNow = useCallback(
    (item: NonNullable<typeof pendingDeleteUndo>) => {
      void commitDeletedChatsMetadata({
        user: latestUserRef.current,
        partnerId: item.partnerId,
        deletedChats: deletedChatsRef.current,
      }).then((updatedUser) => {
        if (updatedUser) onUserRefreshed?.(updatedUser);
      });
    },
    [onUserRefreshed],
  );

  useEffect(() => {
    if (!pendingDeleteUndo) return;
    const timer = window.setInterval(() => {
      setPendingDeleteUndo((cur) => {
        if (!cur) return null;
        if (cur.secondsLeft <= 1) {
          commitPendingUndoNow(cur);
          return null;
        }
        return { ...cur, secondsLeft: cur.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [Boolean(pendingDeleteUndo), pendingDeleteUndo?.partnerId, commitPendingUndoNow]);

  useEffect(() => {
    const headerEl = desktopHeaderRef.current;
    const navEl = desktopNavRef.current;
    const syncWidth = () => {
      if (headerEl && headerEl.clientWidth > 0) {
        setDesktopHeaderWidth(headerEl.clientWidth);
      } else if (typeof window !== 'undefined') {
        setDesktopHeaderWidth(window.innerWidth);
      }
      if (navEl && navEl.clientWidth > 0) {
        setDesktopNavWidth(navEl.clientWidth);
      } else if (typeof window !== 'undefined') {
        setDesktopNavWidth(Math.max(220, window.innerWidth - 620));
      }
    };
    syncWidth();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width <= 0) continue;
          const nextWidth = Math.round(entry.contentRect.width);
          if (entry.target === headerEl) {
            setDesktopHeaderWidth(nextWidth);
          } else if (entry.target === navEl) {
            setDesktopNavWidth(nextWidth);
          }
        }
      });
      if (headerEl) observer.observe(headerEl);
      if (navEl) observer.observe(navEl);
    }
    window.addEventListener('resize', syncWidth);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncWidth);
    };
  }, []);

  useEffect(() => {
    if (!isNavMoreOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (navMoreRef.current && !navMoreRef.current.contains(e.target as Node)) {
        setIsNavMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNavMoreOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNavMoreOpen]);

  useEffect(() => {
    if (!isRightDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRightDrawerOpen]);

  useEffect(() => {
    const hydrated = readDeletedChats(user);
    setDeletedChats((prev) => mergeDeletedChatsMaps(prev, hydrated));
  }, [user]);

  useEffect(() => {
    if (!chatRowMenuPartnerId) return;
    const onGlobalClick = () => setChatRowMenuPartnerId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChatRowMenuPartnerId(null);
    };
    window.addEventListener('click', onGlobalClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', onGlobalClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [chatRowMenuPartnerId]);

  useEffect(() => {
    return () => {
      if (rowLongPressTimerRef.current) {
        window.clearTimeout(rowLongPressTimerRef.current);
      }
    };
  }, []);

  const isOwner = isOwnerEmail(user.email);
  const isVerified = isVerifiedLocal || Boolean(verificationMap[user.id]?.is_verified);
  const ownProfile = useMemo(
    () => profiles.find((p) => p.user_id === user.id) ?? null,
    [profiles, user.id],
  );
  const isDeveloper =
    isDeveloperEmail(user.email) ||
    Boolean(verificationMap[user.id]?.is_developer) ||
    Boolean(ownProfile?.is_developer) ||
    governance.developerUserIds.includes(user.id);
  const displayName = ownProfile?.display_name?.trim() || getSafeDisplayName(user);
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const websiteMetaAvatar = getWebsiteAvatarUrl(user);
  const websiteMetaCover = getWebsiteCoverUrl(user);
  const websiteMetaBannerTone = getWebsiteBannerTone(user);
  const avatarUrl = ownProfile
    ? sanitizeWebsiteAvatarUrl(ownProfile.avatar_url, user) || null
    : websiteMetaAvatar;
  const ownCoverUrl = ownProfile ? ownProfile.cover_url.trim() : websiteMetaCover;
  const ownBannerTone = ownProfile ? ownProfile.banner_tone : websiteMetaBannerTone;

  const isOnboardingAlreadyCompleted = useMemo(() => {
    if (onboardingDismissedForSession) return true;
    if (Boolean(meta?.onewall_onboarding_completed)) return true;
    try {
      if (window.localStorage.getItem(`onewall_onboarding_done_${user.id}`) === '1') {
        return true;
      }
    } catch {
      // Ignore storage access errors
    }
    return false;
  }, [meta?.onewall_onboarding_completed, onboardingDismissedForSession, user.id]);

  const shouldShowFirstTimeSetup =
    profilesHydrated &&
    !isOnboardingAlreadyCompleted &&
    !ownProfile?.avatar_url &&
    !ownProfile?.cover_url &&
    !ownProfile?.bio &&
    !websiteMetaAvatar &&
    !websiteMetaCover;

  useEffect(() => {
    const incomingAlert = governance.lastSystemAlert;
    if (!incomingAlert || incomingAlert.id === seenSystemAlertIdRef.current) return;
    seenSystemAlertIdRef.current = incomingAlert.id;
    showToast({
      type: incomingAlert.tone ?? 'info',
      title: incomingAlert.title,
      message: incomingAlert.body,
    });
  }, [governance.lastSystemAlert, showToast]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  useEffect(() => {
    initNotificationAudioUnlock();
  }, []);

  useEffect(() => {
    if (spaceMode === 'live') return;
    let cancelled = false;
    const syncFeedLiveStreams = async () => {
      try {
        const list = await fetchLiveStreams();
        if (!cancelled) {
          setLiveStreams(list.filter((item) => item?.code && item.is_live));
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void syncFeedLiveStreams();
    const intervalId = window.setInterval(() => {
      void syncFeedLiveStreams();
    }, 20000);

    const lobbyWatcher = supabase
      .channel(`onewall-feed-live-watch-${user.id}`)
      .on('broadcast', { event: 'live-lobby-refresh' }, () => {
        void syncFeedLiveStreams();
      })
      .subscribe();

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      void supabase.removeChannel(lobbyWatcher);
    };
  }, [spaceMode, user.id]);

  useEffect(() => {
    knownNotificationIdsRef.current = new Set();
    notificationsHydratedRef.current = false;
    knownUnlockedBadgesRef.current = null;
    setSelfBadgeHydrated(false);
    setSelfBadgeMetrics(EMPTY_USER_BADGE_METRICS);
    setSelfStreakDays(recordAndGetDailyStreak(user.id));
    setToastNotification(null);
    setFollowsHydrated(false);
    autoFollowedOwnerRef.current = null;
    const cachedPosts = readCachedFeedPosts(user.id);
    setFeedPosts(cachedPosts);
    setIsLoadingFeed(cachedPosts.length === 0);
    if (cachedPosts.length > 0) {
      preloadFeedImages(cachedPosts, 6);
    }
    const cachedProfiles = readCachedUserProfiles(user.id);
    setProfiles(cachedProfiles);
    if (cachedProfiles.length > 0) {
      preloadProfileMedia(cachedProfiles, user.id);
    }
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, [user.id]);

  const applyIncomingChatMessages = useCallback((incoming: WorldChatMessage[]) => {
    setChatMessages(incoming);
    setChatSetupReason(null);
    setChatErrorBanner(null);
    setIsLoadingChat(false);
    setIsRefreshingChat(false);
  }, []);

  const applyIncomingFeedPosts = useCallback(
    (incomingPosts: FeedPostRecord[]) => {
      setFeedPosts(incomingPosts);
      setFeedSetupReason(null);
      setFeedErrorBanner(null);
      setIsLoadingFeed(false);
      setIsRefreshingFeed(false);
      writeCachedFeedPosts(user.id, incomingPosts);
      preloadFeedImages(incomingPosts, 6);
    },
    [user.id],
  );

  const applyIncomingMarketplaceItems = useCallback((incoming: MarketplaceItemRecord[]) => {
    setMarketplaceItems(incoming);
    setMarketplaceSetupReason(null);
    setMarketplaceErrorBanner(null);
    setIsLoadingMarketplace(false);
    setIsRefreshingMarketplace(false);
  }, []);

  const applyIncomingSuggestions = useCallback((incoming: SuggestionRecord[]) => {
    setSuggestions(incoming);
    setCommunitySetupReason(null);
    setCommunityErrorBanner(null);
    setIsLoadingSuggestions(false);
    setIsRefreshingSuggestions(false);
  }, []);

  const applyIncomingLostFound = useCallback((incoming: LostFoundRecord[]) => {
    setLostFoundItems(incoming);
    setCommunitySetupReason(null);
    setCommunityErrorBanner(null);
    setIsLoadingLostFound(false);
    setIsRefreshingLostFound(false);
  }, []);

  const applyOwnPublicIdentityToState = useCallback((saved: UserProfileRecord) => {
    const uid = saved.user_id;
    const nextName = saved.display_name?.trim() || 'ONEWALL Member';
    const nextAvatar = sanitizeWebsiteAvatarUrl(saved.avatar_url);

    setProfiles((prev) => {
      const next = [saved, ...prev.filter((p) => p.user_id !== uid)];
      writeCachedUserProfiles(user.id, next);
      preloadProfileMedia([saved], user.id, { maxAvatars: 1, maxCovers: 1 });
      return next;
    });
    setFeedPosts((prev) =>
      prev.map((p) => {
        let nextPost = p;
        const isAnonPost = Boolean(p.is_anonymous) || p.author_name === 'Anonymous';
        if (p.user_id === uid && !isAnonPost) {
          nextPost = { ...nextPost, author_name: nextName, author_avatar: nextAvatar };
        }
        const { quote, repost } = parseFeedRepostCaption(nextPost.caption);
        if (repost && !repost.isAnonymous && repost.userId === uid) {
          const updatedMarker = `[ONEWALL_FEED_REPOST:${JSON.stringify({
            ...repost,
            author: nextName,
            avatar: nextAvatar.slice(0, 320),
          })}]`;
          nextPost = {
            ...nextPost,
            caption: quote ? `${quote}\n\n${updatedMarker}` : updatedMarker,
          };
        }
        return nextPost;
      }),
    );
    setFeedComments((prev) =>
      prev.map((c) =>
        c.user_id === uid && !c.is_anonymous && c.author_name !== 'Anonymous'
          ? { ...c, author_name: nextName, author_avatar: nextAvatar }
          : c,
      ),
    );
    setFeedReactions((prev) =>
      prev.map((r) =>
        r.user_id === uid ? { ...r, user_name: nextName, user_avatar: nextAvatar } : r,
      ),
    );
    setStories((prev) =>
      prev.map((s) =>
        s.user_id === uid ? { ...s, author_name: nextName, author_avatar: nextAvatar } : s,
      ),
    );
    setChatMessages((prev) =>
      prev.map((m) =>
        m.user_id === uid && !m.is_anonymous && m.author_name !== 'Anonymous'
          ? { ...m, author_name: nextName, author_avatar: nextAvatar }
          : m,
      ),
    );
    setPolls((prev) =>
      prev.map((p) =>
        p.user_id === uid ? { ...p, creator_name: nextName, creator_avatar: nextAvatar } : p,
      ),
    );
    setSuggestions((prev) =>
      prev.map((s) =>
        s.user_id === uid && !s.is_anonymous ? { ...s, author_name: nextName } : s,
      ),
    );
    setLostFoundItems((prev) =>
      prev.map((i) =>
        i.user_id === uid ? { ...i, author_name: nextName, author_avatar: nextAvatar } : i,
      ),
    );
    setMarketplaceItems((prev) =>
      prev.map((i) =>
        i.user_id === uid ? { ...i, seller_name: nextName, seller_avatar: nextAvatar } : i,
      ),
    );
    setConfessionComments((prev) =>
      prev.map((c) =>
        c.user_id === uid && !c.is_anonymous ? { ...c, author_label: nextName } : c,
      ),
    );
    setDirectMessages((prev) =>
      prev.map((m) =>
        m.sender_id === uid ? { ...m, sender_name: nextName, sender_avatar: nextAvatar } : m,
      ),
    );
  }, []);

  const handleChatServiceError = useCallback((err: unknown) => {
    setIsLoadingChat(false);
    setIsRefreshingChat(false);
    if (err instanceof ChatSetupError) {
      setChatSetupReason(err.reason);
      setChatErrorBanner(null);
      return;
    }
    setChatErrorBanner(
      err instanceof Error ? err.message : 'Could not sync World Chat with Supabase.',
    );
  }, []);

  const handleFeedServiceError = useCallback((err: unknown) => {
    setIsLoadingFeed(false);
    setIsRefreshingFeed(false);
    if (err instanceof FeedSetupError) {
      setFeedSetupReason(err.reason);
      setFeedErrorBanner(null);
      return;
    }
    setFeedErrorBanner(err instanceof Error ? err.message : 'Could not sync feed with Supabase.');
  }, []);

  const handleMarketplaceServiceError = useCallback((err: unknown) => {
    setIsLoadingMarketplace(false);
    setIsRefreshingMarketplace(false);
    if (err instanceof MarketplaceSetupError) {
      setMarketplaceSetupReason(err.reason);
      setMarketplaceErrorBanner(null);
      return;
    }
    setMarketplaceErrorBanner(
      err instanceof Error ? err.message : 'Could not sync marketplace with Supabase.',
    );
  }, []);

  const handleCommunityServiceError = useCallback((err: unknown) => {
    setIsLoadingSuggestions(false);
    setIsLoadingLostFound(false);
    setIsRefreshingSuggestions(false);
    setIsRefreshingLostFound(false);
    if (err instanceof CommunitySetupError) {
      setCommunitySetupReason(err.reason);
      setCommunityErrorBanner(null);
      return;
    }
    setCommunityErrorBanner(
      err instanceof Error ? err.message : 'Could not sync community hub with Supabase.',
    );
  }, []);

  const handleSocialServiceError = useCallback((err: unknown) => {
    setIsLoadingMessages(false);
    setIsRefreshingMessages(false);
    setIsRefreshingProfile(false);
    if (err instanceof SocialSetupError) {
      setSocialSetupReason(err.reason);
      setSocialErrorBanner(null);
      return;
    }
    setSocialErrorBanner(
      err instanceof Error ? err.message : 'Could not sync social features with Supabase.',
    );
  }, []);

  const loadConfessionsData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshingConfessions(true);
    }
    try {
      const [confRes, reacts, comms] = await Promise.all([
        fetchConfessions(),
        fetchConfessionReactions(),
        fetchConfessionComments(),
      ]);
      setConfessions(confRes.items);
      setConfessionsCloudReady(confRes.cloudReady);
      setConfessionReactions(reacts);
      setConfessionComments(comms);
    } catch {
      // Keep current state cleanly
    } finally {
      setIsLoadingConfessions(false);
      setIsRefreshingConfessions(false);
    }
  }, []);

  const loadPollsData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshingPolls(true);
    }
    try {
      const res = await fetchPolls();
      setPolls(res.polls);
      setPollVotes(res.votes);
      setPollsCloudReady(res.cloudReady);
    } catch {
      // Keep current state cleanly
    } finally {
      setIsLoadingPolls(false);
      setIsRefreshingPolls(false);
    }
  }, []);

  const loadSavedData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setIsRefreshingSaved(true);
      }
      try {
        const res = await fetchSavedState(user.id);
        setSavedCollections(res.collections);
        setSavedItems(res.items);
        setSavedCloudReady(res.cloudReady);
      } catch {
        // Keep current state cleanly
      } finally {
        setIsLoadingSaved(false);
        setIsRefreshingSaved(false);
      }
    },
    [user.id],
  );

  useEffect(() => {
    const cachedPosts = readCachedFeedPosts(user.id);
    if (cachedPosts.length === 0) {
      setIsLoadingFeed(true);
    }
    const unsubFeed = subscribeToFeedPosts(
      applyIncomingFeedPosts,
      handleFeedServiceError,
    );

    setIsLoadingChat(true);
    const unsubChat = subscribeToWorldChatMessages(
      applyIncomingChatMessages,
      handleChatServiceError,
    );

    setIsLoadingMarketplace(true);
    const unsubMarketplace = subscribeToMarketplaceItems(
      applyIncomingMarketplaceItems,
      handleMarketplaceServiceError,
    );

    setIsLoadingSuggestions(true);
    const unsubSuggestions = subscribeToSuggestions(
      user.id,
      applyIncomingSuggestions,
      handleCommunityServiceError,
    );

    setIsLoadingLostFound(true);
    const unsubLostFound = subscribeToLostFoundItems(
      applyIncomingLostFound,
      handleCommunityServiceError,
    );

    const unsubVerifications = subscribeToVerifications((map) => {
      setVerificationMap(map);
    });
    void syncCurrentUserOwnerRow(latestUserRef.current);

    setIsLoadingMessages(true);
    const unsubProfiles = subscribeToUserProfiles(
      (items) => {
        setProfiles(items);
        setProfilesHydrated(true);
        writeCachedUserProfiles(user.id, items);
        preloadProfileMedia(items, user.id);
        setSocialSetupReason(null);
        setSocialErrorBanner(null);
        setIsRefreshingProfile(false);
      },
      handleSocialServiceError,
    );
    const unsubFollows = subscribeToUserFollows(
      (items) => {
        setFollows(items);
        setFollowsHydrated(true);
        setSocialSetupReason(null);
      },
      handleSocialServiceError,
    );
    const unsubDirectMessages = subscribeToDirectMessages(
      user.id,
      (items) => {
        setDirectMessages(items);
        setSocialSetupReason(null);
        setSocialErrorBanner(null);
        setIsLoadingMessages(false);
        setIsRefreshingMessages(false);
      },
      handleSocialServiceError,
    );
    const unsubReactions = subscribeToFeedReactions(
      (items) => {
        setFeedReactions(items);
      },
      handleSocialServiceError,
    );
    const unsubComments = subscribeToFeedComments(
      (items) => {
        setFeedComments(items);
      },
      handleSocialServiceError,
    );
    const unsubNotifications = subscribeToUserNotifications(
      user.id,
      (items) => {
        setNotifications(items);
        if (!notificationsHydratedRef.current) {
          knownNotificationIdsRef.current = new Set(items.map((n) => n.id));
          notificationsHydratedRef.current = true;
          return;
        }
        const newlyArrived = items.filter((n) => !knownNotificationIdsRef.current.has(n.id));
        for (const n of items) {
          knownNotificationIdsRef.current.add(n.id);
        }
        const dmCtx = activeDmContextRef.current;
        const unreadNew = newlyArrived.filter((n) => {
          if (n.is_read) return false;
          if (
            n.type === 'dm' &&
            dmCtx.spaceMode === 'messages' &&
            dmCtx.dmChannel === 'private' &&
            dmCtx.selectedDmPartnerId === n.actor_id
          ) {
            return false;
          }
          return true;
        });
        if (unreadNew.length > 0) {
          playFacebookNotificationSound();
          setToastNotification(unreadNew[0]);
          if (toastTimerRef.current) {
            window.clearTimeout(toastTimerRef.current);
          }
          toastTimerRef.current = window.setTimeout(() => {
            setToastNotification(null);
            toastTimerRef.current = null;
          }, 5500);
        }
      },
      handleSocialServiceError,
    );

    setIsLoadingConfessions(true);
    void loadConfessionsData(false);
    const unsubConfessions = subscribeToConfessions(() => {
      void loadConfessionsData(false);
    });

    setIsLoadingPolls(true);
    void loadPollsData(false);
    const unsubPolls = subscribeToPolls(() => {
      void loadPollsData(false);
    });

    setIsLoadingSaved(true);
    void loadSavedData(false);
    const unsubSaved = subscribeToSavedState(user.id, () => {
      void loadSavedData(false);
    });

    const unsubStories = subscribeToStories((items) => {
      setStories(items);
    });

    setSelfStreakDays(recordAndGetDailyStreak(user.id));
    const unsubSelfBadges = subscribeToRealtimeBadgeMetrics(user.id, (metrics) => {
      setSelfBadgeMetrics(metrics);
      setSelfBadgeHydrated(true);
      setSelfStreakDays(recordAndGetDailyStreak(user.id));
    });

    const metaName =
      typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
        ? user.user_metadata.full_name.trim()
        : getSafeDisplayName(user);
    const metaAvatar = getWebsiteAvatarUrl(user) ?? '';
    void syncUpcomingEventReminders(user.id, metaName, metaAvatar).catch(() => {});

    return () => {
      unsubChat();
      unsubFeed();
      unsubMarketplace();
      unsubSuggestions();
      unsubLostFound();
      unsubVerifications();
      unsubProfiles();
      unsubFollows();
      unsubDirectMessages();
      unsubReactions();
      unsubComments();
      unsubNotifications();
      unsubConfessions();
      unsubPolls();
      unsubSaved();
      unsubStories();
      unsubSelfBadges();
    };
  }, [
    user.id,
    applyIncomingChatMessages,
    applyIncomingFeedPosts,
    applyIncomingMarketplaceItems,
    applyIncomingSuggestions,
    applyIncomingLostFound,
    handleChatServiceError,
    handleFeedServiceError,
    handleMarketplaceServiceError,
    handleCommunityServiceError,
    handleSocialServiceError,
    loadConfessionsData,
    loadPollsData,
    loadSavedData,
  ]);

  useEffect(() => {
    void syncCurrentUserProfile(latestUserRef.current, isVerified);
  }, [user.id, isVerified]);

  useEffect(() => {
    const syncAnonState = (nickname: string) => {
      const cleanNick = nickname.trim().slice(0, 40);
      if (!cleanNick) return;
      setFeedPosts((prev) =>
        prev.map((p) =>
          p.user_id === user.id && (Boolean(p.is_anonymous) || p.author_name === 'Anonymous')
            ? { ...p, author_name: cleanNick }
            : p,
        ),
      );
      setFeedComments((prev) =>
        prev.map((c) =>
          c.user_id === user.id && (Boolean(c.is_anonymous) || c.author_name === 'Anonymous')
            ? { ...c, author_name: cleanNick }
            : c,
        ),
      );
      setChatMessages((prev) =>
        prev.map((m) =>
          m.user_id === user.id && (Boolean(m.is_anonymous) || m.author_name === 'Anonymous')
            ? { ...m, author_name: cleanNick }
            : m,
        ),
      );
      setSuggestions((prev) =>
        prev.map((s) =>
          s.user_id === user.id && s.is_anonymous ? { ...s, author_name: cleanNick } : s,
        ),
      );
      setConfessionComments((prev) =>
        prev.map((c) =>
          c.user_id === user.id && c.is_anonymous ? { ...c, author_label: cleanNick } : c,
        ),
      );
    };

    if (anonNickname) {
      syncAnonState(anonNickname);
    }

    const handleAnonEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string; nickname?: string }>).detail;
      if (detail?.userId === user.id && typeof detail.nickname === 'string') {
        syncAnonState(detail.nickname);
      }
    };

    window.addEventListener(ANON_NICKNAME_EVENT, handleAnonEvent);
    return () => {
      window.removeEventListener(ANON_NICKNAME_EVENT, handleAnonEvent);
    };
  }, [user.id, anonNickname]);

  const ownRealtimeActivityKey = useMemo(() => {
    const ownChat = chatMessages.filter((m) => m.user_id === user.id).length;
    const ownLostFound = lostFoundItems.filter((item) => item.user_id === user.id).length;
    const ownMarketplace = marketplaceItems.filter((item) => item.user_id === user.id).length;
    const ownSuggestions = suggestions.filter((item) => item.user_id === user.id).length;
    const ownConfessions = confessions.filter((item) => item.user_id === user.id).length;
    const ownPolls = polls.filter((item) => item.user_id === user.id).length;
    const ownPollVotes = pollVotes.filter((v) => v.user_id === user.id).length;
    return `${ownChat}:${ownLostFound}:${ownMarketplace}:${ownSuggestions}:${ownConfessions}:${ownPolls}:${ownPollVotes}`;
  }, [
    user.id,
    chatMessages,
    lostFoundItems,
    marketplaceItems,
    suggestions,
    confessions,
    polls,
    pollVotes,
  ]);

  useEffect(() => {
    if (!selfBadgeHydrated) return;
    emitBadgeMetricsUpdated(user.id);
  }, [ownRealtimeActivityKey, selfBadgeHydrated, user.id]);

  const selfAchievementBadges = useMemo(() => {
    const ownPublicPostsCount = feedPosts.filter(
      (p) => p.user_id === user.id && !p.is_anonymous && !isStoryPost(p),
    ).length;
    const ownFollowersCount = follows.filter((f) => f.following_id === user.id).length;
    const ownFollowingCount = follows.filter((f) => f.follower_id === user.id).length;
    const ownCommentsCount = feedComments.filter(
      (c) => c.user_id === user.id && !c.is_anonymous,
    ).length;
    const ownReactionsCount = feedReactions.filter((r) => r.user_id === user.id).length;
    const ownStoriesCount = stories.filter((s) => s.user_id === user.id).length;

    return buildAchievementBadges({
      feedPostsCount: ownPublicPostsCount,
      streakDays: selfStreakDays,
      metrics: selfBadgeMetrics,
      followersCount: ownFollowersCount,
      followingCount: ownFollowingCount,
      commentsCount: ownCommentsCount,
      reactionsCount: ownReactionsCount,
      storiesCount: ownStoriesCount,
    });
  }, [
    user.id,
    feedPosts,
    follows,
    feedComments,
    feedReactions,
    stories,
    selfStreakDays,
    selfBadgeMetrics,
  ]);

  useEffect(() => {
    if (!selfBadgeHydrated) return;
    const storageKey = `onewall_known_unlocked_badges_v1_${user.id}`;
    const unlockedBadges = selfAchievementBadges.filter((b) => b.unlocked);

    if (knownUnlockedBadgesRef.current === null) {
      let seeded = false;
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              knownUnlockedBadgesRef.current = new Set(
                parsed.filter((id): id is string => typeof id === 'string'),
              );
              seeded = true;
            }
          }
        } catch {
          // Ignore storage errors
        }
      }
      if (!seeded) {
        const initialSet = new Set(unlockedBadges.map((b) => b.id));
        knownUnlockedBadgesRef.current = initialSet;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify([...initialSet]));
          } catch {
            // Ignore storage errors
          }
        }
        return;
      }
    }

    const knownSet = knownUnlockedBadgesRef.current;
    if (!knownSet) return;
    const newlyUnlocked = unlockedBadges.filter((b) => !knownSet.has(b.id));
    if (newlyUnlocked.length === 0) return;

    for (const badge of newlyUnlocked) {
      knownSet.add(badge.id);
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify([...knownSet]));
      } catch {
        // Ignore storage errors
      }
    }

    playFacebookNotificationSound();
    const visibleToasts = newlyUnlocked.slice(0, 3);
    for (const badge of visibleToasts) {
      showToast({
        type: 'success',
        title: `Milestone Unlocked: ${badge.title}`,
        message: `+${badge.xp} XP · ${badge.tier.toUpperCase()} · ${badge.description}`,
        durationMs: 5200,
      });
    }
    if (newlyUnlocked.length > 3) {
      showToast({
        type: 'success',
        title: `+${newlyUnlocked.length - 3} more milestones unlocked!`,
        message: 'Open your Profile Badges tab to inspect your rank and XP.',
        durationMs: 5200,
      });
    }
  }, [selfAchievementBadges, selfBadgeHydrated, showToast, user.id]);

  const updatePinnedAnnouncement = useCallback((banner: PinnedAnnouncementBanner | null) => {
    setPinnedAnnouncement(banner);
    setDismissedBannerId(null);
    try {
      if (banner) {
        window.localStorage.setItem('onewall_pinned_announcement_v1', JSON.stringify(banner));
      } else {
        window.localStorage.removeItem('onewall_pinned_announcement_v1');
      }
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Live Owner Broadcasts & Incoming Private Call Ringing
  useEffect(() => {
    const ownerChannel = supabase
      .channel('onewall-owner-broadcast')
      .on('broadcast', { event: 'owner-post' }, ({ payload }) => {
        const p = payload as {
          id?: string;
          actor_id?: string;
          actor_name?: string;
          actor_avatar?: string;
          type?: NotificationRecord['type'];
          entity_id?: string;
          title?: string;
          body?: string;
          created_at?: string;
        };
        if (!p || p.actor_id === user.id) return;
        const synthNotif: NotificationRecord = {
          id: p.id || `owner-live-${Date.now()}`,
          recipient_id: user.id,
          actor_id: p.actor_id || '',
          actor_name: p.actor_name || 'Official',
          actor_avatar: p.actor_avatar || '',
          is_anonymous: false,
          type: p.type === 'announcement' ? 'announcement' : 'owner_post',
          entity_id: p.entity_id || '',
          title: p.title || 'New post from Official',
          body: p.body || '',
          is_read: false,
          created_at: p.created_at || new Date().toISOString(),
        };
        setNotifications((prev) =>
          prev.some((n) => n.entity_id === synthNotif.entity_id && n.type === synthNotif.type)
            ? prev
            : [synthNotif, ...prev],
        );
        setToastNotification(synthNotif);
        playFacebookNotificationSound();
        if (toastTimerRef.current) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setToastNotification((cur) => (cur?.id === synthNotif.id ? null : cur));
        }, 7000);
      })
      .on('broadcast', { event: 'pinned-banner' }, ({ payload }) => {
        const banner = (payload as { banner?: PinnedAnnouncementBanner | null })?.banner ?? null;
        updatePinnedAnnouncement(banner);
      })
      .subscribe();

    const ringChannel = supabase
      .channel('onewall-private-call-ring')
      .on('broadcast', { event: 'ring' }, ({ payload }) => {
        const ring = payload as PrivateCallRingPayload;
        if (!ring) return;
        if (ring.recipient_id === user.id) {
          if (ring.type === 'incoming-call') {
            if (
              dismissedCallIdsRef.current.has(ring.call_id) ||
              activePrivateCallRef.current?.callId === ring.call_id
            ) {
              return;
            }
            setIncomingCall((cur) => (cur?.call_id === ring.call_id ? cur : ring));
          } else if (ring.type === 'call-cancelled') {
            dismissedCallIdsRef.current.add(ring.call_id);
            setIncomingCall((cur) => {
              if (cur?.call_id === ring.call_id) {
                playMessengerCallEndedSound();
                return null;
              }
              return cur;
            });
          } else if (ring.type === 'call-ended') {
            dismissedCallIdsRef.current.add(ring.call_id);
            setIncomingCall((cur) => (cur?.call_id === ring.call_id ? null : cur));
            setLatestCallRingEvent(ring);
          }
        }
        if (
          ring.caller_id === user.id &&
          (ring.type === 'call-accepted' ||
            ring.type === 'call-declined' ||
            ring.type === 'call-ended')
        ) {
          setLatestCallRingEvent(ring);
        }
      })
      .subscribe();
    ringChannelRef.current = ringChannel;

    return () => {
      ringChannelRef.current = null;
      void supabase.removeChannel(ownerChannel);
      void supabase.removeChannel(ringChannel);
    };
  }, [user.id, updatePinnedAnnouncement]);

  // Continuous Facebook Messenger-style incoming ringtone loop
  useEffect(() => {
    if (!incomingCall) return;
    playMessengerRingtoneCycle();
    const ringTimer = window.setInterval(() => {
      playMessengerRingtoneCycle();
    }, 2800);
    const autoExpireTimer = window.setTimeout(() => {
      setIncomingCall((cur) => (cur?.call_id === incomingCall.call_id ? null : cur));
    }, 45000);

    return () => {
      window.clearInterval(ringTimer);
      window.clearTimeout(autoExpireTimer);
    };
  }, [incomingCall]);

  const ownerUserId = useMemo(() => {
    const fromProfile = profiles.find((p) => p.is_owner)?.user_id;
    if (fromProfile) return fromProfile;
    const fromVerif = Object.values(verificationMap).find((v) => v.is_owner)?.user_id;
    if (fromVerif) return fromVerif;
    const fromOnline = onlineUsers.find(
      (u) => u.is_owner || isOwnerEmail(u.email),
    )?.user_id;
    if (fromOnline) return fromOnline;
    const fromFeed = feedPosts.find((p) => p.author_is_owner)?.user_id;
    return fromFeed ?? null;
  }, [profiles, verificationMap, onlineUsers, feedPosts]);

  useEffect(() => {
    if (isOwner || !followsHydrated || !ownerUserId || ownerUserId === user.id) return;
    const alreadyFollowing = follows.some(
      (f) => f.follower_id === user.id && f.following_id === ownerUserId,
    );
    const key = `${user.id}:${ownerUserId}`;
    if (alreadyFollowing) {
      autoFollowedOwnerRef.current = key;
      return;
    }
    if (autoFollowedOwnerRef.current === key) return;
    autoFollowedOwnerRef.current = key;

    void ensureAutoFollowOwner(user.id, ownerUserId).then((created) => {
      if (created) {
        setFollows((prev) =>
          prev.some((f) => f.follower_id === created.follower_id && f.following_id === created.following_id)
            ? prev
            : [created, ...prev],
        );
      }
    });
  }, [isOwner, followsHydrated, ownerUserId, user.id, follows]);

  // Real-time active user presence across ONEWALL
  useEffect(() => {
    const controller = subscribeToActiveUsers(
      {
        userId: user.id,
        displayName,
        email: '',
        avatarUrl,
        coverUrl: ownCoverUrl,
        bannerTone: ownBannerTone,
        isOwner,
        isDeveloper,
        isVerified,
        activeSection:
          spaceMode === 'messages' && dmChannel === 'world'
            ? 'chat'
            : spaceMode === 'menu'
              ? 'feed'
              : spaceMode,
        device: viewport.isMobile ? 'Mobile' : 'Desktop',
      },
      (users) => {
        setOnlineUsers(users);
        setIsRefreshingOnline(false);
      },
      (connected) => {
        setIsPresenceConnected(connected);
      },
    );
    presenceControllerRef.current = controller;

    return () => {
      presenceControllerRef.current = null;
      void controller.cleanup();
    };
    // Subscribe once per signed-in user; identity/section/device/verification updates flow below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, isOwner]);

  useEffect(() => {
    presenceControllerRef.current?.updateIdentity(
      displayName,
      avatarUrl,
      ownCoverUrl,
      ownBannerTone,
    );
  }, [displayName, avatarUrl, ownCoverUrl, ownBannerTone]);

  useEffect(() => {
    presenceControllerRef.current?.updateActivity(
      spaceMode === 'messages' && dmChannel === 'world'
        ? 'chat'
        : spaceMode === 'menu'
          ? 'feed'
          : spaceMode,
      viewport.isMobile ? 'Mobile' : 'Desktop',
    );
  }, [spaceMode, dmChannel, viewport.isMobile]);

  useEffect(() => {
    if (!viewport.isMobile && spaceMode === 'menu') {
      setSpaceMode('feed');
    }
  }, [viewport.isMobile, spaceMode]);

  useEffect(() => {
    presenceControllerRef.current?.updateVerification(isVerified);
  }, [isVerified]);

  useEffect(() => {
    presenceControllerRef.current?.updateDeveloper(isDeveloper);
  }, [isDeveloper]);

  useEffect(() => {
    if (!(spaceMode === 'messages' && dmChannel === 'world')) return;
    const latestChatMs = chatMessages.reduce((maxMs, msg) => {
      const ms = new Date(msg.created_at).getTime();
      return Number.isNaN(ms) ? maxMs : Math.max(maxMs, ms);
    }, Date.now());
    const nextIso = new Date(latestChatMs).toISOString();
    setLastSeenChatAt(nextIso);
    try {
      window.localStorage.setItem(`onewall_last_seen_chat_${user.id}`, nextIso);
    } catch {
      // Ignore storage access issues
    }
  }, [spaceMode, dmChannel, chatMessages, user.id]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      isPopStateUpdateRef.current = true;
      setIsRightDrawerOpen(false);
      setIsNotificationsOpen(false);

      const state = event.state as { onewallRootGuard?: boolean } | null;
      if (state?.onewallRootGuard) {
        setSpaceMode('feed');
        setSelectedFeedPostId(null);
        return;
      }

      const next = parseAppRoute(window.location.pathname, window.location.search);
      if (next.section === 'chat') {
        setSpaceMode('messages');
        setDmChannel('world');
        setMobileMessagesPane('conversation');
        setSelectedChatMessageId(next.noteId);
      } else if (next.section === 'assistant') {
        setSpaceMode('messages');
        setDmChannel('assistant');
        setMobileMessagesPane('conversation');
      } else if (next.section === 'messages') {
        setSpaceMode('messages');
        setDmChannel('private');
        setSelectedDmPartnerId(next.noteId);
        setMobileMessagesPane(next.noteId ? 'conversation' : 'threads');
      } else {
        setSpaceMode(next.section);
        if (next.section === 'online') {
          setSelectedOnlineUserId(next.noteId);
        } else if (next.section === 'feed') {
          setSelectedFeedPostId(next.noteId);
        } else if (next.section === 'confessions') {
          setSelectedConfessionId(next.noteId);
        } else if (next.section === 'polls') {
          setSelectedPollId(next.noteId);
        } else if (next.section === 'marketplace') {
          setSelectedMarketplaceItemId(next.noteId);
        } else if (next.section === 'suggestions') {
          setSelectedSuggestionId(next.noteId);
        } else if (next.section === 'lost-found') {
          setSelectedLostFoundId(next.noteId);
        } else if (next.section === 'live') {
          setSelectedLiveStreamCode(next.noteId);
        } else if (next.section === 'profile') {
          setSelectedProfileParam(next.noteId);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);


  const membersMap = useMemo(() => {
    const map: Record<string, ResolvedMemberProfile> = {};

    const ensureEntry = (uid: string): ResolvedMemberProfile => {
      if (!map[uid]) {
        map[uid] = {
          user_id: uid,
          display_name: 'ONEWALL Member',
          username: '',
          bio: '',
          location: '',
          avatar_url: '',
          cover_url: '',
          banner_tone: 'maroon',
          name_changed_at: null,
          is_owner: false,
          is_developer: false,
          is_verified: false,
          is_online: false,
        };
      }
      return map[uid];
    };

    for (let i = feedPosts.length - 1; i >= 0; i -= 1) {
      const post = feedPosts[i];
      if (!post.user_id || post.is_anonymous || post.author_name === 'Anonymous') continue;
      const entry = ensureEntry(post.user_id);
      if (post.author_name.trim()) entry.display_name = post.author_name.trim();
      const cleanAvatar = sanitizeWebsiteAvatarUrl(post.author_avatar);
      if (cleanAvatar) entry.avatar_url = cleanAvatar;
      if (post.author_is_owner) entry.is_owner = true;
      if (post.author_is_verified) entry.is_verified = true;
    }

    for (const msg of chatMessages) {
      if (!msg.user_id || msg.is_anonymous || msg.author_name === 'Anonymous') continue;
      const entry = ensureEntry(msg.user_id);
      if (msg.author_name.trim()) entry.display_name = msg.author_name.trim();
      const cleanAvatar = sanitizeWebsiteAvatarUrl(msg.author_avatar);
      if (cleanAvatar) entry.avatar_url = cleanAvatar;
      if (msg.author_is_owner) entry.is_owner = true;
      if (msg.author_is_verified) entry.is_verified = true;
    }

    for (const person of onlineUsers) {
      if (!person.user_id) continue;
      const entry = ensureEntry(person.user_id);
      entry.is_online = true;
      if (person.email) entry.email = person.email;
      if (person.display_name.trim()) entry.display_name = person.display_name.trim();
      const cleanAvatar = sanitizeWebsiteAvatarUrl(person.avatar_url);
      if (cleanAvatar) entry.avatar_url = cleanAvatar;
      if (typeof person.cover_url === 'string' && person.cover_url) {
        entry.cover_url = person.cover_url;
      }
      if (person.banner_tone) entry.banner_tone = person.banner_tone;
      if (person.is_owner || isOwnerEmail(person.email)) entry.is_owner = true;
      if (person.is_developer) entry.is_developer = true;
      if (person.is_verified) entry.is_verified = true;
    }

    for (const prof of profiles) {
      if (!prof.user_id) continue;
      const entry = ensureEntry(prof.user_id);
      if (prof.display_name.trim()) entry.display_name = prof.display_name.trim();
      entry.username = prof.username;
      entry.bio = prof.bio;
      entry.location = prof.location;
      entry.avatar_url = sanitizeWebsiteAvatarUrl(prof.avatar_url);
      entry.cover_url = prof.cover_url.trim();
      if (prof.name_changed_at) entry.name_changed_at = prof.name_changed_at;
      entry.banner_tone = prof.banner_tone;
      if (prof.is_owner) entry.is_owner = true;
      if (prof.is_developer) entry.is_developer = true;
      if (prof.is_verified) entry.is_verified = true;
    }

    const ownEntry = ensureEntry(user.id);
    ownEntry.is_online = true;
    ownEntry.email = user.email || '';
    ownEntry.is_owner = isOwner;
    ownEntry.is_developer = isDeveloper;
    ownEntry.is_verified = isVerified;
    if (!ownProfile?.display_name?.trim()) {
      ownEntry.display_name = displayName;
    }
    if (!ownProfile) {
      if (avatarUrl) {
        ownEntry.avatar_url = avatarUrl;
      }
      if (websiteMetaCover) {
        ownEntry.cover_url = websiteMetaCover;
      }
      ownEntry.banner_tone = websiteMetaBannerTone;
    }
    if (
      !ownEntry.name_changed_at &&
      typeof meta?.name_changed_at === 'string' &&
      meta.name_changed_at
    ) {
      ownEntry.name_changed_at = meta.name_changed_at;
    }

    for (const uid of Object.keys(map)) {
      const ver = verificationMap[uid];
      if (ver) {
        if (ver.is_owner) map[uid].is_owner = true;
        if (ver.is_developer) map[uid].is_developer = true;
        if (ver.is_verified) map[uid].is_verified = true;
      }
      if (governance.developerUserIds.includes(uid)) {
        map[uid].is_developer = true;
      }
    }

    return map;
  }, [
    feedPosts,
    chatMessages,
    onlineUsers,
    profiles,
    ownProfile,
    user.id,
    websiteMetaCover,
    websiteMetaBannerTone,
    meta?.name_changed_at,
    displayName,
    avatarUrl,
    isOwner,
    isDeveloper,
    isVerified,
    verificationMap,
    governance.developerUserIds,
  ]);

  const selectedProfileUserId = useMemo(() => {
    if (!selectedProfileParam) return user.id;
    if (membersMap[selectedProfileParam]) return selectedProfileParam;
    const normalized = selectedProfileParam.trim().replace(/^@/, '').toLowerCase();
    const matched = Object.values(membersMap).find(
      (member) => member.username && member.username.trim().toLowerCase() === normalized,
    );
    return matched?.user_id ?? selectedProfileParam;
  }, [selectedProfileParam, membersMap, user.id]);

  useEffect(() => {
    const resolvedSection: WorkspaceSection =
      spaceMode === 'messages' && dmChannel === 'world'
        ? 'chat'
        : spaceMode === 'messages' && dmChannel === 'assistant'
          ? 'assistant'
          : spaceMode === 'menu'
            ? 'feed'
            : spaceMode;
    const targetProfileMember =
      resolvedSection === 'profile' ? membersMap[selectedProfileUserId] : undefined;
    const activeId =
      resolvedSection === 'chat'
        ? selectedChatMessageId
        : resolvedSection === 'messages'
          ? selectedDmPartnerId
          : resolvedSection === 'online'
            ? selectedOnlineUserId
            : resolvedSection === 'feed'
              ? selectedFeedPostId
              : resolvedSection === 'confessions'
                ? selectedConfessionId
                : resolvedSection === 'polls'
                  ? selectedPollId
                  : resolvedSection === 'saved' || resolvedSection === 'assistant'
                    ? null
                    : resolvedSection === 'live'
                      ? selectedLiveStreamCode
                        : resolvedSection === 'marketplace'
                          ? selectedMarketplaceItemId
                          : resolvedSection === 'suggestions'
                            ? selectedSuggestionId
                            : resolvedSection === 'lost-found'
                              ? selectedLostFoundId
                              : targetProfileMember?.username?.trim() || selectedProfileUserId;
    const nextPath = buildAppPath({
      slot: accountSlot,
      section: resolvedSection,
      noteId: activeId,
    });
    const logicalRouteKey =
      resolvedSection === 'profile'
        ? `profile:${selectedProfileUserId}`
        : `${resolvedSection}:${activeId ?? ''}`;

    let historyMode: 'push' | 'replace' = 'replace';
    if (isPopStateUpdateRef.current) {
      isPopStateUpdateRef.current = false;
      lastLogicalRouteKeyRef.current = logicalRouteKey;
      historyMode = 'replace';
    } else if (lastLogicalRouteKeyRef.current === null) {
      lastLogicalRouteKeyRef.current = logicalRouteKey;
      historyMode = 'replace';
    } else if (lastLogicalRouteKeyRef.current === logicalRouteKey) {
      historyMode = 'replace';
    } else {
      lastLogicalRouteKeyRef.current = logicalRouteKey;
      historyMode = 'push';
    }

    syncCleanUrl(nextPath, historyMode);
    syncSectionMetadata(
      resolvedSection,
      resolvedSection === 'profile'
        ? {
            profileName: targetProfileMember?.display_name,
            profileUsername: targetProfileMember?.username,
          }
        : undefined,
    );
  }, [
    accountSlot,
    spaceMode,
    dmChannel,
    selectedChatMessageId,
    selectedDmPartnerId,
    selectedOnlineUserId,
    selectedFeedPostId,
    selectedConfessionId,
    selectedPollId,
    selectedMarketplaceItemId,
    selectedSuggestionId,
    selectedLostFoundId,
    selectedLiveStreamCode,
    selectedProfileUserId,
    membersMap,
  ]);

  const blockedUserIdSet = useMemo(
    () => new Set(safety.blockedUserIds),
    [safety.blockedUserIds],
  );

  const followingIdSet = useMemo(
    () => new Set(follows.filter((f) => f.follower_id === user.id).map((f) => f.following_id)),
    [follows, user.id],
  );

  const mutualFriendIdSet = useMemo(() => {
    const followsMe = new Set(
      follows.filter((f) => f.following_id === user.id).map((f) => f.follower_id),
    );
    const mutual = new Set<string>();
    for (const uid of followingIdSet) {
      if (followsMe.has(uid)) mutual.add(uid);
    }
    return mutual;
  }, [follows, followingIdSet, user.id]);

  const visibleDirectMessages = useMemo(
    () =>
      directMessages.filter((m) => isDirectMessageVisible(m, user.id, deletedChats)),
    [directMessages, user.id, deletedChats],
  );

  const unreadDmCount = useMemo(
    () =>
      visibleDirectMessages.filter(
        (m) =>
          m.recipient_id === user.id &&
          !m.read_at &&
          !blockedUserIdSet.has(m.sender_id),
      ).length,
    [visibleDirectMessages, user.id, blockedUserIdSet],
  );

  const unreadDmNotificationCount = useMemo(
    () =>
      notifications.filter((n) => {
        if (n.type !== 'dm' || n.is_read) return false;
        if (blockedUserIdSet.has(n.actor_id)) return false;
        const entry = deletedChats[n.actor_id];
        if (!entry) return true;
        const cutoffMs = new Date(entry.deletedAt).getTime();
        const notifMs = new Date(n.created_at).getTime();
        if (Number.isNaN(cutoffMs) || Number.isNaN(notifMs)) return true;
        return notifMs > cutoffMs;
      }).length,
    [notifications, deletedChats, blockedUserIdSet],
  );

  const unreadChatCount = useMemo(() => {
    if (spaceMode === 'messages' && dmChannel === 'world') return 0;
    const seenMs = new Date(lastSeenChatAt).getTime();
    if (Number.isNaN(seenMs)) return 0;
    return chatMessages.filter((msg) => {
      if (msg.user_id === user.id) return false;
      const msgMs = new Date(msg.created_at).getTime();
      return !Number.isNaN(msgMs) && msgMs > seenMs;
    }).length;
  }, [chatMessages, lastSeenChatAt, spaceMode, dmChannel, user.id]);

  const totalUnreadMessagesCount =
    Math.max(unreadDmCount, unreadDmNotificationCount) + unreadChatCount;

  const latestChatMessage = chatMessages.length > 0 ? chatMessages[chatMessages.length - 1] : null;
  const latestChatPreview = useMemo(() => {
    if (!latestChatMessage) return 'Open global community chat';
    const isAnon = latestChatMessage.is_anonymous || latestChatMessage.author_name === 'Anonymous';
    const rawAnon = latestChatMessage.author_name.trim();
    const anonName =
      latestChatMessage.user_id === user.id && anonNickname
        ? anonNickname
        : rawAnon && rawAnon !== 'Anonymous'
          ? rawAnon
          : 'Anonymous';
    const prefix =
      latestChatMessage.user_id === user.id
        ? isAnon
          ? `${anonName} (You): `
          : 'You: '
        : isAnon
          ? `${anonName}: `
          : `${latestChatMessage.author_name.trim() || 'Member'}: `;
    const cleanBody = summarizeSharedPostPreview(latestChatMessage.body.trim());
    const content =
      cleanBody ||
      summarizeMediaAttachments(latestChatMessage.media, 'sent') ||
      'Message';
    return `${prefix}${content}`;
  }, [latestChatMessage, user.id, anonNickname]);

  const activityNotifications = useMemo(
    () => notifications.filter((n) => n.type !== 'dm'),
    [notifications],
  );

  const unreadNotificationCount = useMemo(
    () => activityNotifications.filter((n) => !n.is_read).length,
    [activityNotifications],
  );

  const dmConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<
      string,
      { partnerId: string; lastMessage: DirectMessageRecord; unreadCount: number }
    >();

    for (const msg of visibleDirectMessages) {
      const partnerId = msg.sender_id === user.id ? msg.recipient_id : msg.sender_id;
      if (!partnerId || partnerId === user.id || blockedUserIdSet.has(partnerId)) continue;
      const existing = map.get(partnerId);
      const isUnread = msg.recipient_id === user.id && !msg.read_at;
      if (!existing) {
        map.set(partnerId, {
          partnerId,
          lastMessage: msg,
          unreadCount: isUnread ? 1 : 0,
        });
      } else {
        if (
          new Date(msg.created_at).getTime() >=
          new Date(existing.lastMessage.created_at).getTime()
        ) {
          existing.lastMessage = msg;
        }
        if (isUnread) existing.unreadCount += 1;
      }
    }

    return Array.from(map.values())
      .sort(
        (a, b) =>
          new Date(b.lastMessage.created_at).getTime() -
          new Date(a.lastMessage.created_at).getTime(),
      )
      .filter((item) => {
        const member = membersMap[item.partnerId];
        if (railFilter === 'unread' && item.unreadCount === 0) return false;
        if (railFilter === 'online' && !member?.is_online) return false;
        if (railFilter === 'friends' && !mutualFriendIdSet.has(item.partnerId)) return false;
        if (!q) return true;
        const partnerName = (member?.display_name || item.lastMessage.sender_name || '').toLowerCase();
        const username = (member?.username || '').toLowerCase();
        const snippet = summarizeSharedPostPreview(item.lastMessage.body).toLowerCase();
        return (
          partnerName.includes(q) ||
          username.includes(q) ||
          snippet.includes(q)
        );
      });
  }, [
    visibleDirectMessages,
    user.id,
    blockedUserIdSet,
    railFilter,
    mutualFriendIdSet,
    searchQuery,
    membersMap,
  ]);

  const railOtherMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const existingPartnerIds = new Set(dmConversations.map((c) => c.partnerId));
    return Object.values(membersMap)
      .filter(
        (m) =>
          m.user_id !== user.id &&
          !blockedUserIdSet.has(m.user_id) &&
          mutualFriendIdSet.has(m.user_id) &&
          !existingPartnerIds.has(m.user_id),
      )
      .filter((m) => {
        if (railFilter === 'unread') return false;
        if (railFilter === 'online' && !m.is_online) return false;
        if (railFilter === 'friends' && !mutualFriendIdSet.has(m.user_id)) return false;
        if (!q) return true;
        return (
          m.display_name.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q) ||
          m.location.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [
    membersMap,
    dmConversations,
    blockedUserIdSet,
    railFilter,
    mutualFriendIdSet,
    searchQuery,
    user.id,
  ]);

  const savedSourceIds = useMemo(() => {
    const set = new Set<string>();
    for (const item of savedItems) {
      set.add(`${item.item_type}:${item.source_id}`);
      if (item.item_type === 'announcement') {
        set.add(`feed:${item.source_id}`);
      } else if (item.item_type === 'feed') {
        set.add(`announcement:${item.source_id}`);
      }
    }
    return set;
  }, [savedItems]);

  async function handleToggleSaveItem(input: SaveItemInput) {
    const existing = savedItems.find(
      (i) =>
        i.source_id === input.source_id &&
        (i.item_type === input.item_type ||
          ((input.item_type === 'feed' || input.item_type === 'announcement') &&
            (i.item_type === 'feed' || i.item_type === 'announcement'))),
    );
    if (existing) {
      setSavedItems((prev) => prev.filter((item) => item.id !== existing.id));
      showToast({ type: 'info', title: 'Removed from Saved Posts' });
      try {
        await unsaveItemById(existing.id, user.id);
      } catch {
        void loadSavedData(false);
      }
      return;
    }

    try {
      const created = await saveItem(user.id, input);
      setSavedItems((prev) => [
        created,
        ...prev.filter(
          (item) => !(item.item_type === created.item_type && item.source_id === created.source_id),
        ),
      ]);
      showToast({ type: 'success', title: 'Saved to your bookmarks' });
    } catch {
      void loadSavedData(false);
    }
  }

  async function handleSharePollToFeed(poll: PollRecord, shareUrl: string) {
    const optionSummary = poll.options.map((opt) => `• ${opt.text}`).join('\n');
    const created = await createFeedPost({
      userId: user.id,
      authorName: displayName,
      authorAvatar: avatarUrl ?? '',
      isAnonymous: false,
      authorIsOwner: isOwner,
      authorIsVerified: isVerified,
      caption: `Community Poll (${poll.category}): "${poll.question}"\n\n${optionSummary}\n\nVote here: ${shareUrl}`,
      media: [],
    });
    setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setSelectedFeedPostId(created.id);
  }

  function handleOpenSavedOriginal(item: SavedItemRecord) {
    if (item.item_type === 'feed' || item.item_type === 'announcement') {
      setSelectedFeedPostId(item.source_id);
      void handleSwitchSpace('feed');
    } else if (item.item_type === 'confession') {
      setSelectedConfessionId(item.source_id);
      void handleSwitchSpace('confessions');
    } else if (item.item_type === 'poll') {
      setSelectedPollId(item.source_id);
      void handleSwitchSpace('polls');
    } else if (item.item_type === 'market') {
      setSelectedMarketplaceItemId(item.source_id);
      void handleSwitchSpace('marketplace');
    } else if (item.item_type === 'idea') {
      setSelectedSuggestionId(item.source_id);
      void handleSwitchSpace('suggestions');
    } else if (item.item_type === 'lost-found') {
      setSelectedLostFoundId(item.source_id);
      void handleSwitchSpace('lost-found');
    }
  }

  async function handleSwitchSpace(nextSpace: SpaceMode) {
    setIsNavMoreOpen(false);
    if (nextSpace === spaceMode) {
      if (nextSpace === 'messages' && viewport.isMobile) {
        setMobileMessagesPane((prev) => (prev === 'conversation' ? 'threads' : 'conversation'));
      }
      return;
    }
    setSearchQuery('');
    setSpaceMode(nextSpace);
    if (nextSpace === 'messages') {
      void handleRefreshMessages();
      void handleRefreshChat();
      if (viewport.isMobile) {
        setMobileMessagesPane(
          dmChannel === 'world' || selectedDmPartnerId ? 'conversation' : 'threads',
        );
      }
    } else if (nextSpace === 'online') {
      handleRefreshOnlineUsers();
    } else if (nextSpace === 'feed') {
      void handleRefreshFeed();
    } else if (nextSpace === 'confessions') {
      void loadConfessionsData(true);
    } else if (nextSpace === 'polls') {
      void loadPollsData(true);
    } else if (nextSpace === 'saved') {
      void loadSavedData(true);
    } else if (nextSpace === 'marketplace') {
      void handleRefreshMarketplace();
    } else if (nextSpace === 'suggestions') {
      void handleRefreshSuggestions();
    } else if (nextSpace === 'lost-found') {
      void handleRefreshLostFound();
    } else if (nextSpace === 'profile') {
      void handleRefreshProfile();
    }
  }

  function handleGoLiveFromFeed() {
    setSelectedLiveStreamCode(null);
    setLiveInitialMode('studio');
    setLiveStudioLaunchNonce((n) => n + 1);
    void handleSwitchSpace('live');
  }

  function handleWatchLiveStreamFromFeed(stream: LiveStreamRecord) {
    setSelectedLiveStreamCode(stream.code);
    setLiveInitialMode('watch');
    void handleSwitchSpace('live');
  }

  function handleMobileMenuNavigate(destination: MobileMenuDestination) {
    if (destination === 'live') {
      handleGoLiveFromFeed();
      return;
    }
    if (destination === 'world-chat') {
      setDmChannel('world');
      if (viewport.isMobile) {
        setMobileMessagesPane('conversation');
      }
      void handleSwitchSpace('messages');
      return;
    }
    if (destination === 'messages') {
      setDmChannel('private');
      if (viewport.isMobile) {
        setMobileMessagesPane(selectedDmPartnerId ? 'conversation' : 'threads');
      }
      void handleSwitchSpace('messages');
      return;
    }
    void handleSwitchSpace(destination);
  }

  async function handleRefreshChat() {
    setIsRefreshingChat(true);
    try {
      const items = await fetchWorldChatMessages();
      applyIncomingChatMessages(items);
    } catch (error) {
      handleChatServiceError(error);
    }
  }

  async function handleRetryChatSetup() {
    setIsLoadingChat(true);
    setChatSetupReason(null);
    setChatErrorBanner(null);
    await handleRefreshChat();
  }

  function handleRefreshOnlineUsers() {
    setIsRefreshingOnline(true);
    presenceControllerRef.current?.refreshSync();
    window.setTimeout(() => {
      setIsRefreshingOnline(false);
    }, 350);
  }

  async function handleRefreshFeed() {
    setIsRefreshingFeed(true);
    try {
      const items = await fetchFeedPosts();
      applyIncomingFeedPosts(items);
    } catch (error) {
      handleFeedServiceError(error);
    }
  }

  async function handleRetryFeedSetup() {
    setIsLoadingFeed(true);
    setFeedSetupReason(null);
    setFeedErrorBanner(null);
    await handleRefreshFeed();
  }

  async function handleRefreshMarketplace() {
    setIsRefreshingMarketplace(true);
    try {
      const items = await fetchMarketplaceItems();
      applyIncomingMarketplaceItems(items);
    } catch (error) {
      handleMarketplaceServiceError(error);
    }
  }

  async function handleRetryMarketplaceSetup() {
    setIsLoadingMarketplace(true);
    setMarketplaceSetupReason(null);
    setMarketplaceErrorBanner(null);
    await handleRefreshMarketplace();
  }

  async function handleRefreshSuggestions() {
    setIsRefreshingSuggestions(true);
    try {
      const items = await fetchSuggestions(user.id);
      applyIncomingSuggestions(items);
    } catch (error) {
      handleCommunityServiceError(error);
    }
  }

  async function handleRefreshLostFound() {
    setIsRefreshingLostFound(true);
    try {
      const items = await fetchLostFoundItems();
      applyIncomingLostFound(items);
    } catch (error) {
      handleCommunityServiceError(error);
    }
  }

  async function handleRetryCommunitySetup() {
    setCommunitySetupReason(null);
    setCommunityErrorBanner(null);
    if (spaceMode === 'lost-found') {
      setIsLoadingLostFound(true);
      await handleRefreshLostFound();
    } else {
      setIsLoadingSuggestions(true);
      await handleRefreshSuggestions();
    }
  }


  async function handleRefreshMessages() {
    setIsRefreshingMessages(true);
    try {
      const [dms, profs, flws] = await Promise.all([
        fetchDirectMessages(user.id),
        fetchUserProfiles(),
        fetchUserFollows(),
      ]);
      setDirectMessages(dms);
      setProfiles(profs);
      setFollows(flws);
      setSocialSetupReason(null);
      setSocialErrorBanner(null);
      setIsLoadingMessages(false);
    } catch (error) {
      handleSocialServiceError(error);
    } finally {
      setIsRefreshingMessages(false);
    }
  }

  async function handleRefreshProfile() {
    setIsRefreshingProfile(true);
    try {
      const [profs, flws, reacts, comms] = await Promise.all([
        fetchUserProfiles(),
        fetchUserFollows(),
        fetchFeedReactions(),
        fetchFeedComments(),
      ]);
      setProfiles(profs);
      setFollows(flws);
      setFeedReactions(reacts);
      setFeedComments(comms);
      setSocialSetupReason(null);
      setSocialErrorBanner(null);
    } catch (error) {
      handleSocialServiceError(error);
    } finally {
      setIsRefreshingProfile(false);
    }
  }

  async function handleRetrySocialSetup() {
    setSocialSetupReason(null);
    setSocialErrorBanner(null);
    setIsLoadingMessages(true);
    try {
      const [profs, flws, dms, reacts, comms, notifs] = await Promise.all([
        fetchUserProfiles(),
        fetchUserFollows(),
        fetchDirectMessages(user.id),
        fetchFeedReactions(),
        fetchFeedComments(),
        fetchUserNotifications(user.id),
      ]);
      setProfiles(profs);
      setFollows(flws);
      setDirectMessages(dms);
      setFeedReactions(reacts);
      setFeedComments(comms);
      setNotifications(notifs);
    } catch (error) {
      handleSocialServiceError(error);
    } finally {
      setIsLoadingMessages(false);
    }
  }

  function handleOpenProfile(targetUserId: string) {
    const resolvedId = targetUserId || user.id;
    const handle = membersMap[resolvedId]?.username?.trim();
    setSelectedProfileParam(handle || resolvedId);
    setIsRightDrawerOpen(false);
    setSpaceMode('profile');
  }

  function handleStartPrivateMessage(partnerId: string) {
    if (!partnerId || partnerId === user.id) {
      handleOpenProfile(user.id);
      return;
    }
    if (!isOwner && !governance.featureFlags.directMessages) {
      showToast({
        type: 'info',
        title: 'Direct Messages are temporarily disabled by an administrator.',
      });
      return;
    }
    setSelectedDmPartnerId(partnerId);
    setDmChannel('private');
    setIsRightDrawerOpen(false);
    setSpaceMode('messages');
    setMobileMessagesPane('conversation');
  }

  function handleOpenFeedPost(postId: string) {
    setSelectedFeedPostId(postId);
    setIsRightDrawerOpen(false);
    setSpaceMode('feed');
  }

  async function handleToggleFollow(targetUserId: string) {
    if (!targetUserId || targetUserId === user.id) return;
    const isCurrentlyFollowing = follows.some(
      (f) => f.follower_id === user.id && f.following_id === targetUserId,
    );
    const isTargetFollowingMe = follows.some(
      (f) => f.follower_id === targetUserId && f.following_id === user.id,
    );
    try {
      if (isCurrentlyFollowing) {
        await unfollowUser(user.id, targetUserId);
        setFollows((prev) =>
          prev.filter((f) => !(f.follower_id === user.id && f.following_id === targetUserId)),
        );
        showToast({ type: 'info', title: 'Unfollowed member' });
      } else {
        const created = await followUser({
          followerId: user.id,
          followingId: targetUserId,
          followerName: displayName,
          followerAvatar: avatarUrl ?? '',
          isTargetAlreadyFollowingBack: isTargetFollowingMe,
        });
        setFollows((prev) => [created, ...prev]);
        showToast({
          type: 'success',
          title: isTargetFollowingMe ? 'You are now friends' : 'Following member',
        });
      }
    } catch (error) {
      handleSocialServiceError(error);
    }
  }

  const sendCallRingSignal = useCallback((payload: PrivateCallRingPayload) => {
    const ch = ringChannelRef.current;
    if (!ch) return;
    void ch.send({
      type: 'broadcast',
      event: 'ring',
      payload,
    });
  }, []);

  function handleStartPrivateCall(member: ResolvedMemberProfile, withVideo: boolean) {
    if (!isOwner && governance.featureFlags.voiceVideoCalls === false) {
      showToast({
        type: 'warning',
        title: 'Calls disabled',
        message: 'Voice and video calls are currently disabled by Admin.',
      });
      return;
    }
    if (!member.user_id || member.user_id === user.id) return;
    const callId = `pvt-${user.id.slice(0, 8)}-${member.user_id.slice(0, 8)}-${Date.now()}`;
    sendCallRingSignal({
      type: 'incoming-call',
      call_id: callId,
      room_code: '',
      passcode: '',
      caller_id: user.id,
      caller_name: displayName,
      caller_avatar: avatarUrl ?? '',
      caller_is_owner: isOwner,
      caller_is_developer: isDeveloper,
      caller_is_verified: isVerified,
      recipient_id: member.user_id,
      with_video: withVideo,
      created_at: new Date().toISOString(),
    });
    void createNotification({
      recipientId: member.user_id,
      actorId: user.id,
      actorName: displayName,
      actorAvatar: avatarUrl ?? '',
      type: 'call',
      entityId: 'dm-call',
      title: `${displayName} is calling you`,
      body: withVideo ? 'Private video call' : 'Private voice call',
    });
    setActivePrivateCall({
      callId,
      peer: member,
      role: 'caller',
      withVideo,
    });
  }

  function handleAcceptIncomingCall(withVideoOverride?: boolean) {
    if (!incomingCall) return;
    const target = incomingCall;
    dismissedCallIdsRef.current.add(target.call_id);
    setIncomingCall(null);
    const useVideo = withVideoOverride ?? target.with_video;
    sendCallRingSignal({
      ...target,
      type: 'call-accepted',
      with_video: useVideo,
      created_at: new Date().toISOString(),
    });
    const resolvedPeer: ResolvedMemberProfile = membersMap[target.caller_id] ?? {
      user_id: target.caller_id,
      display_name: target.caller_name || 'ONEWALL Member',
      username: '',
      bio: '',
      location: '',
      avatar_url: target.caller_avatar || '',
      cover_url: '',
      banner_tone: 'maroon',
      name_changed_at: null,
      is_owner: target.caller_is_owner,
      is_developer: Boolean(
        target.caller_is_developer ||
          verificationMap[target.caller_id]?.is_developer ||
          governance.developerUserIds.includes(target.caller_id),
      ),
      is_verified: target.caller_is_verified,
      is_online: true,
    };
    setActivePrivateCall({
      callId: target.call_id,
      peer: resolvedPeer,
      role: 'callee',
      withVideo: useVideo,
    });
  }

  function handleDeclineIncomingCall() {
    if (!incomingCall) return;
    const target = incomingCall;
    dismissedCallIdsRef.current.add(target.call_id);
    setIncomingCall(null);
    playMessengerCallEndedSound();
    sendCallRingSignal({
      ...target,
      type: 'call-declined',
      created_at: new Date().toISOString(),
    });
  }

  function handleSelectNotification(item: NotificationRecord) {
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
      );
      void markNotificationRead(item.id, user.id);
    }
    setIsNotificationsOpen(false);
    if (item.type === 'dm') {
      handleStartPrivateMessage(item.actor_id);
    } else if (
      item.type === 'reaction' ||
      item.type === 'comment' ||
      item.type === 'owner_post' ||
      item.type === 'announcement'
    ) {
      if (item.entity_id) {
        handleOpenFeedPost(item.entity_id);
      } else {
        void handleSwitchSpace('feed');
      }
    } else if (item.type === 'call') {
      handleStartPrivateMessage(item.actor_id);
    } else if (item.type === 'follow') {
      handleOpenProfile(item.actor_id);
    } else if (item.type === 'event_reminder') {
      void handleSwitchSpace('events');
    } else if (item.type === 'wall_post' || item.type === 'ama_question') {
      handleOpenProfile(user.id);
    } else if (item.type === 'group_activity') {
      void handleSwitchSpace('groups');
    } else if (item.type === 'research_activity') {
      void handleSwitchSpace('research');
    }
  }

  async function handleSendPostToDm(partnerId: string, post: FeedPostRecord) {
    const encodedBody = encodeSharedPostPayload(post);
    const created = await sendDirectMessage({
      senderId: user.id,
      recipientId: partnerId,
      senderName: displayName,
      senderAvatar: avatarUrl ?? '',
      body: encodedBody,
      media: [],
    });
    setDirectMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
    const targetName = membersMap[partnerId]?.display_name || 'member';
    showToast({
      type: 'success',
      title: `Post shared with ${targetName}`,
      message: 'Delivered as a clickable post preview card.',
    });
  }

  async function handleSendPostToWorldChat(post: FeedPostRecord) {
    const encodedBody = encodeSharedPostPayload(post);
    const created = await sendWorldChatMessage({
      userId: user.id,
      authorName: displayName,
      authorAvatar: avatarUrl ?? '',
      authorIsOwner: isOwner,
      authorIsVerified: isVerified,
      isAnonymous: false,
      body: encodedBody,
      media: [],
    });
    setChatMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
    showToast({
      type: 'success',
      title: 'Post shared in World Chat',
      message: 'Delivered as a clickable post preview card.',
    });
  }

  async function handleShareLiveToFeed(stream: LiveStreamRecord, watchUrl: string) {
    try {
      const caption = `🔴 LIVE NOW: ${stream.title}\nCategory: ${stream.category} • Host: ${stream.host_name}\nWatch live on ONEWALL: ${watchUrl}`;
      const created = await createFeedPost({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        caption,
        media: [],
      });
      setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      showToast({
        type: 'success',
        title: 'Livestream shared to Feed',
        message: 'Members can click the watch link directly from the Community Feed.',
      });
    } catch (error) {
      handleFeedServiceError(error);
    }
  }

  async function handleShareLiveToWorldChat(stream: LiveStreamRecord, watchUrl: string) {
    try {
      const created = await sendWorldChatMessage({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        isAnonymous: false,
        body: `🔴 LIVE NOW: "${stream.title}" (${stream.category}) — Watch live: ${watchUrl}`,
        media: [],
      });
      setChatMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
      showToast({
        type: 'success',
        title: 'Livestream shared in World Chat',
        message: 'Community members can open the live stream link right away.',
      });
    } catch (error) {
      handleChatServiceError(error);
    }
  }

  async function handleShareEventToFeed(ev: CampusEventRecord) {
    try {
      const whenLabel = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(ev.starts_at));
      const caption = `📅 UPCOMING EVENT: ${ev.title}\nCategory: ${ev.category} • ${whenLabel}\nLocation: ${ev.location || 'Campus / ONEWALL'}\n${ev.description ? `\n${ev.description.slice(0, 260)}` : ''}`;
      const created = await createFeedPost({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        caption,
        media: [],
      });
      setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      showToast({
        type: 'success',
        title: 'Event shared to Feed',
        message: 'Members can now discover this event on the main Feed.',
      });
    } catch (error) {
      handleFeedServiceError(error);
    }
  }

  async function handleRecordPrivateCallLog(entry: {
    callId: string;
    peerId: string;
    withVideo: boolean;
    outcome: CallLogOutcome;
    durationSeconds: number;
  }) {
    if (!entry.callId || !entry.peerId || entry.peerId === user.id) return;
    if (loggedCallIdsRef.current.has(entry.callId)) return;
    loggedCallIdsRef.current.add(entry.callId);

    const body = encodeCallLogPayload({
      callId: entry.callId,
      withVideo: entry.withVideo,
      outcome: entry.outcome,
      durationSeconds: entry.durationSeconds,
      endedAt: new Date().toISOString(),
    });
    try {
      const created = await sendDirectMessage({
        senderId: user.id,
        recipientId: entry.peerId,
        senderName: displayName,
        senderAvatar: avatarUrl ?? '',
        body,
        media: [],
      });
      setDirectMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
    } catch {
      // Allow retry if needed on network hiccup
      loggedCallIdsRef.current.delete(entry.callId);
    }
  }

  async function handleSendStoryReply(
    partnerId: string,
    text: string,
    story: UserStoryRecord,
  ) {
    const body = `Replied to your story${story.caption ? ` ("${story.caption.slice(0, 48)}")` : ''}: ${text}`;
    const isVideo = isVideoStory(story);
    const created = await sendDirectMessage({
      senderId: user.id,
      recipientId: partnerId,
      senderName: displayName,
      senderAvatar: avatarUrl ?? '',
      body,
      media: [
        {
          url: story.media_url,
          path: story.media_path || '',
          type: isVideo ? 'video' : 'image',
          name: isVideo ? 'story.mp4' : 'story.jpg',
        },
      ],
    });
    setDirectMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
  }

  function handleFocusWorldChat() {
    setSpaceMode('messages');
    setDmChannel('world');
    setMobileMessagesPane('conversation');
    window.setTimeout(() => {
      chatComposerRef.current?.focus();
    }, 180);
  }

  function handleFocusAssistant() {
    setSpaceMode('messages');
    setDmChannel('assistant');
    setMobileMessagesPane('conversation');
  }

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    await presenceControllerRef.current?.cleanup();
    window.setTimeout(() => {
      void supabase.auth.signOut();
    }, 220);
  }

  const isFeatureEnabledForViewer = useCallback(
    (mode: SpaceMode): boolean => {
      if (isOwner) return true;
      const flags: FeatureFlags = governance.featureFlags;
      if (mode === 'confessions') return flags.confessions;
      if (mode === 'polls') return flags.polls;
      if (mode === 'marketplace') return flags.marketplace;
      if (mode === 'live') return flags.live;
      if (mode === 'suggestions') return flags.suggestions;
      if (mode === 'lost-found') return flags.lostFound;
      if (mode === 'groups') return flags.groups;
      if (mode === 'events') return flags.events;
      if (mode === 'tutoring') return flags.tutoring;
      if (mode === 'research') return flags.research;
      if (mode === 'saved') return flags.savedPosts;
      if (mode === 'online') return flags.onlineDirectory;
      return true;
    },
    [governance.featureFlags, isOwner],
  );

  const facebookNavTabs = [
    { id: 'feed', label: 'Feed', mobileLabel: 'Feed', tier: 'primary' },
    { id: 'groups', label: 'Groups', mobileLabel: 'Groups', tier: 'primary' },
    { id: 'confessions', label: 'Confessions', mobileLabel: 'Confess', tier: 'primary' },
    { id: 'polls', label: 'Polls', mobileLabel: 'Polls', tier: 'primary' },
    { id: 'events', label: 'Events', mobileLabel: 'Events', tier: 'secondary' },
    { id: 'tutoring', label: 'Tutoring', mobileLabel: 'Tutoring', tier: 'secondary' },
    { id: 'research', label: 'Research', mobileLabel: 'Research', tier: 'secondary' },
    { id: 'marketplace', label: 'Market', mobileLabel: 'Market', tier: 'secondary' },
  ].filter((tab) => isFeatureEnabledForViewer(tab.id as SpaceMode));

  const showDesktopNavLabels = desktopHeaderWidth >= 1160;
  const estimateDesktopTabWidth = (tab: (typeof facebookNavTabs)[number]): number => {
    const badgeExtra = tab.id === 'online' && onlineUsers.length > 0 ? 32 : 0;
    if (!showDesktopNavLabels) {
      return 50 + badgeExtra;
    }
    return 62 + Math.ceil(tab.label.length * 8.6) + badgeExtra;
  };
  const desktopTabWidths = facebookNavTabs.map((tab) => estimateDesktopTabWidth(tab));
  const totalDesktopTabsWidth = desktopTabWidths.reduce((sum, w) => sum + w, 0);
  const effectiveDesktopNavBudget = Math.max(200, desktopNavWidth - 24);
  const desktopMoreTabWidth = showDesktopNavLabels ? 104 : 68;

  let visibleDesktopTabCount = facebookNavTabs.length;
  if (totalDesktopTabsWidth > effectiveDesktopNavBudget) {
    let usedWidth = 0;
    visibleDesktopTabCount = 0;
    for (let i = 0; i < facebookNavTabs.length; i += 1) {
      const w = desktopTabWidths[i];
      if (usedWidth + w <= effectiveDesktopNavBudget - desktopMoreTabWidth) {
        usedWidth += w;
        visibleDesktopTabCount += 1;
      } else {
        break;
      }
    }
    visibleDesktopTabCount = Math.max(Math.min(2, facebookNavTabs.length), visibleDesktopTabCount);
  }

  const visibleDesktopTabs = facebookNavTabs.slice(0, visibleDesktopTabCount);
  const overflowDesktopTabs = facebookNavTabs.slice(visibleDesktopTabCount);
  const isOverflowTabActive = overflowDesktopTabs.some((tab) => tab.id === spaceMode);

  const isMobileMoreActive =
    spaceMode === 'menu' ||
    spaceMode === 'groups' ||
    spaceMode === 'events' ||
    spaceMode === 'tutoring' ||
    spaceMode === 'research' ||
    spaceMode === 'saved' ||
    spaceMode === 'confessions' ||
    spaceMode === 'polls' ||
    spaceMode === 'marketplace' ||
    spaceMode === 'suggestions' ||
    spaceMode === 'lost-found';

  const isMessagesSplitActive = spaceMode === 'messages';
  const showRailOnMobile = isMessagesSplitActive && mobileMessagesPane === 'threads';
  const showStageOnMobile = isMessagesSplitActive && mobileMessagesPane === 'conversation';
  const isMobileFullscreenChat = viewport.isMobile && isMessagesSplitActive;

  useEffect(() => {
    if (!isMobileFullscreenChat || typeof window === 'undefined') return;
    const resetWindowScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };
    resetWindowScroll();
    const handleFocusOut = () => {
      window.setTimeout(resetWindowScroll, 60);
      window.setTimeout(resetWindowScroll, 220);
    };
    window.addEventListener('focusout', handleFocusOut);
    return () => {
      window.removeEventListener('focusout', handleFocusOut);
    };
  }, [isMobileFullscreenChat, viewport.visualHeight, viewport.visualOffsetTop]);
  const isViewingOwnProfile =
    spaceMode === 'profile' && (selectedProfileUserId || user.id) === user.id;
  const currentRestriction = !isOwner
    ? getActiveRestriction(governance.restrictions, user.id)
    : undefined;
  const isCurrentSpaceDisabled = !isFeatureEnabledForViewer(spaceMode);

  function renderNavIcon(
    id:
      | 'feed'
      | 'messages'
      | 'live'
      | 'groups'
      | 'events'
      | 'tutoring'
      | 'research'
      | 'confessions'
      | 'polls'
      | 'online'
      | 'marketplace'
      | 'suggestions'
      | 'lost-found',
    active: boolean,
    sizeClass = 'w-5 h-5',
  ) {
    const stroke = active ? 2.3 : 1.9;
    switch (id) {
      case 'feed':
        return <Home className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'messages':
        return <MessageCircle className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'live':
        return <Radio className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'groups':
        return <Users className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'events':
        return <CalendarDays className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'tutoring':
        return <BookOpen className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'research':
        return <FlaskConical className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'confessions':
        return <EyeOff className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'polls':
        return <BarChart3 className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'online':
        return <Users className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'marketplace':
        return <Store className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'suggestions':
        return <MessageSquarePlus className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
      case 'lost-found':
        return <PackageSearch className={sizeClass} strokeWidth={stroke} aria-hidden="true" />;
    }
  }

  if (governance.maintenance.enabled && !isOwner) {
    return (
      <div
        style={{ height: `${viewport.visualHeight}px` }}
        className="w-full flex items-center justify-center p-6 glass-canvas text-[#1C1014] dark:text-zinc-100"
      >
        <div className="max-w-md w-full glass-modal rounded-3xl p-7 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-2xl font-bold">Maintenance Mode</h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              {governance.maintenance.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (currentRestriction?.status === 'suspended') {
    return (
      <div
        style={{ height: `${viewport.visualHeight}px` }}
        className="w-full flex items-center justify-center p-6 glass-canvas text-[#1C1014] dark:text-zinc-100"
      >
        <div className="max-w-md w-full glass-modal border-red-500/25 rounded-3xl p-7 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/12 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center">
            <Ban className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-2xl font-bold">Account Suspended</h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              {currentRestriction.reason || 'Your account access has been temporarily suspended by an administrator.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      key="notes-workspace"
      initial={{ opacity: 0 }}
      animate={{ opacity: isSigningOut ? 0.45 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      style={{ height: `${viewport.visualHeight}px` }}
      className="relative w-full h-[100dvh] flex flex-col overflow-hidden glass-canvas text-[#1C1014] dark:text-zinc-100 px-safe print:h-auto! print:overflow-visible"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 glass-futuristic-grid opacity-55 print:hidden"
      />
      {/* Clean Modern ONEWALL Top Navigation Bar (Hidden in Fullscreen Messenger) */}
      {spaceMode !== 'messages' && (
        <header className="relative shrink-0 pt-safe glass-bar border-b border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_12px_rgba(15,23,42,0.04)] z-30 print:hidden">
        {/* Mobile Row 1: Brand + Search Left · Notifications, Profile, Menu Right */}
        <div className="md:hidden h-[52px] px-3 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => void handleSwitchSpace('feed')}
              className="min-h-[44px] px-0.5 flex items-center shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] cursor-pointer"
              aria-label="Go to ONEWALL Feed"
            >
              <OnewallLogo size="sm" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  spaceMode !== 'feed' &&
                  spaceMode !== 'marketplace' &&
                  spaceMode !== 'suggestions' &&
                  spaceMode !== 'lost-found' &&
                  spaceMode !== 'online' &&
                  spaceMode !== 'confessions' &&
                  spaceMode !== 'polls' &&
                  spaceMode !== 'saved' &&
                  spaceMode !== 'groups' &&
                  spaceMode !== 'tutoring' &&
                  spaceMode !== 'research'
                ) {
                  void handleSwitchSpace('feed');
                }
              }}
              className="relative flex-1 min-w-0"
            >
              <Search
                className="w-3.5 h-3.5 text-[#6B5058] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                aria-label="Search OneWall"
                className="w-full h-9 pl-8 pr-6 rounded-full glass-input text-[13px] text-[#1C1014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none focus:border-[#881337]/50 dark:focus:border-rose-400/50 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </form>
          </div>

          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              aria-label="Open notifications"
              title="Notifications"
              aria-expanded={isNotificationsOpen}
              className={`relative w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isNotificationsOpen
                  ? 'bg-[#881337]/15 dark:bg-rose-500/20 text-[#881337] dark:text-rose-300 border border-[#881337]/25'
                  : 'glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-100'
              }`}
            >
              <Bell
                className="w-[18px] h-[18px]"
                strokeWidth={isNotificationsOpen ? 2.3 : 2}
                aria-hidden="true"
              />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[16px] h-[16px] flex items-center justify-center text-[9px] font-mono font-bold text-white bg-[#881337] rounded-full tabular-nums ring-2 ring-white dark:ring-zinc-900">
                  {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSwitchSpace(spaceMode === 'menu' ? 'feed' : 'menu')}
              aria-label="Open Menu"
              title="Menu"
              aria-expanded={isMobileMoreActive}
              className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isMobileMoreActive
                  ? 'bg-[#881337]/15 dark:bg-rose-500/20 text-[#881337] dark:text-rose-300 border border-[#881337]/25'
                  : 'glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-100'
              }`}
            >
              <Menu
                className="w-[18px] h-[18px]"
                strokeWidth={isMobileMoreActive ? 2.3 : 2}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Desktop & Tablet Bar: Responsive Flexbox with Zero Horizontal Scrollbar & Dynamic More Dropdown */}
        <div
          ref={desktopHeaderRef}
          className="hidden md:flex h-14 px-3 lg:px-4 items-center justify-between gap-2.5 lg:gap-4 w-full max-w-full min-w-0"
        >
          <div className="flex items-center gap-2.5 lg:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsNavMoreOpen(false);
                void handleSwitchSpace('feed');
              }}
              className="h-10 flex items-center shrink-0 rounded-xl px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] cursor-pointer"
              aria-label="Go to ONEWALL Feed"
            >
              <OnewallLogo size="sm" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setIsNavMoreOpen(false);
                if (
                  spaceMode !== 'feed' &&
                  spaceMode !== 'marketplace' &&
                  spaceMode !== 'suggestions' &&
                  spaceMode !== 'lost-found' &&
                  spaceMode !== 'online' &&
                  spaceMode !== 'confessions' &&
                  spaceMode !== 'polls' &&
                  spaceMode !== 'saved' &&
                  spaceMode !== 'groups' &&
                  spaceMode !== 'tutoring' &&
                  spaceMode !== 'research'
                ) {
                  void handleSwitchSpace('feed');
                }
              }}
              className="relative w-44 lg:w-56 xl:w-64 shrink-0"
            >
              <Search
                className="w-4 h-4 text-[#6B5058] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  spaceMode === 'marketplace'
                    ? 'Search marketplace...'
                    : spaceMode === 'online'
                      ? 'Search members...'
                      : spaceMode === 'suggestions'
                        ? 'Search ideas...'
                        : spaceMode === 'lost-found'
                          ? 'Search lost & found...'
                          : spaceMode === 'confessions'
                            ? 'Search confessions...'
                            : spaceMode === 'polls'
                              ? 'Search polls...'
                              : spaceMode === 'saved'
                                ? 'Search saved...'
                                : spaceMode === 'groups'
                                  ? 'Search study circles...'
                                  : spaceMode === 'tutoring'
                                    ? 'Search tutoring & notes...'
                                    : spaceMode === 'research'
                                      ? 'Search research & volunteers...'
                                      : 'Search OneWall...'
                }
                aria-label="Search OneWall"
                className="w-full h-9 pl-9 pr-8 rounded-full glass-input text-[13px] text-[#1C1014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none focus:border-[#881337]/50 dark:focus:border-rose-400/50 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#1C1014] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </form>
          </div>

          <nav
            ref={desktopNavRef}
            className="flex items-center justify-center gap-0.5 lg:gap-1 h-full min-w-0 flex-1 px-2"
            role="tablist"
            aria-label="ONEWALL workspace sections"
          >
            {visibleDesktopTabs.map((tab) => {
              const isActive = spaceMode === tab.id;
              const tabId = tab.id as SpaceMode;

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={tab.label}
                  onClick={() => {
                    setIsNavMoreOpen(false);
                    void handleSwitchSpace(tabId);
                  }}
                  className={`relative h-14 px-1 xl:px-1.5 inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] ${
                    isActive
                      ? 'text-[#881337] dark:text-rose-400 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
                  }`}
                >
                  <span
                    className={`h-9 px-2.5 rounded-xl inline-flex items-center gap-1.5 transition-all ${
                      isActive
                        ? 'bg-[#881337]/12 dark:bg-rose-500/16 border border-[#881337]/30 dark:border-rose-400/30 backdrop-blur-md shadow-xs'
                        : 'border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {renderNavIcon(
                      tab.id as Parameters<typeof renderNavIcon>[0],
                      isActive,
                      'w-[18px] h-[18px] shrink-0',
                    )}
                    {showDesktopNavLabels && (
                      <span className="text-[14px] whitespace-nowrap leading-none">
                        {tab.label}
                      </span>
                    )}
                    {tab.id === 'online' && onlineUsers.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#881337] text-white shadow-xs text-[11px] font-mono font-bold tabular-nums leading-none">
                        {onlineUsers.length}
                      </span>
                    )}
                  </span>

                  {isActive && (
                    <span
                      className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] bg-[#881337] dark:bg-rose-400 rounded-t-full"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {overflowDesktopTabs.length > 0 && (
              <div ref={navMoreRef} className="relative h-14 inline-flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setIsNavMoreOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isNavMoreOpen}
                  title="More ONEWALL sections"
                  className={`relative h-14 px-1 xl:px-1.5 inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] ${
                    isOverflowTabActive || isNavMoreOpen
                      ? 'text-[#881337] dark:text-rose-400 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
                  }`}
                >
                  <span
                    className={`h-9 px-2.5 rounded-xl inline-flex items-center gap-1 transition-all ${
                      isOverflowTabActive || isNavMoreOpen
                        ? 'bg-[#881337]/12 dark:bg-rose-500/16 border border-[#881337]/30 dark:border-rose-400/30 backdrop-blur-md shadow-xs'
                        : 'border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <MoreHorizontal className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    {showDesktopNavLabels && (
                      <span className="text-[14px] whitespace-nowrap leading-none">More</span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        isNavMoreOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>

                  {isOverflowTabActive && (
                    <span
                      className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] bg-[#881337] dark:bg-rose-400 rounded-t-full"
                      aria-hidden="true"
                    />
                  )}
                </button>

                <AnimatePresence>
                  {isNavMoreOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      role="menu"
                      aria-label="More workspace sections"
                      className="absolute top-[calc(100%-2px)] right-0 min-w-[216px] max-h-[70vh] overflow-y-auto p-1.5 rounded-2xl glass-modal z-50"
                    >
                      {overflowDesktopTabs.map((item) => {
                        const isItemActive = spaceMode === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsNavMoreOpen(false);
                              void handleSwitchSpace(item.id as SpaceMode);
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-[14px] transition-colors cursor-pointer ${
                              isItemActive
                                ? 'bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 font-semibold'
                                : 'text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              {renderNavIcon(
                                item.id as Parameters<typeof renderNavIcon>[0],
                                isItemActive,
                                'w-[18px] h-[18px] shrink-0',
                              )}
                              <span className="truncate">{item.label}</span>
                            </span>
                            {isItemActive && (
                              <Check className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </nav>

          {/* Right Zone: Admin/Verify, Messages, Notifications, Main Menu */}
          <div className="flex items-center gap-1.5 shrink-0">

            {isOwner && (
              <button
                type="button"
                onClick={() => setIsAdminModalOpen(true)}
                title="Admin Control"
                aria-label="Open admin control"
                className="h-9 px-3 rounded-full bg-[#4C0519]/92 hover:bg-[#6B0B24] dark:bg-amber-500/16 dark:hover:bg-amber-500/24 text-amber-200 dark:text-amber-300 border border-[#881337]/40 dark:border-amber-400/35 backdrop-blur-md inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                {showDesktopNavLabels && <span>Admin</span>}
              </button>
            )}

            {!isVerified && !isOwner && governance.featureFlags.verificationRequests !== false && (
              <button
                type="button"
                onClick={() => setIsVerifyModalOpen(true)}
                title="Verify Account"
                aria-label="Verify account"
                className="h-9 px-3 rounded-full bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BadgeCheck className="w-4 h-4 fill-sky-500 text-white shrink-0" aria-hidden="true" />
                {showDesktopNavLabels && <span>Verify</span>}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleSwitchSpace('messages')}
              title="Messages"
              aria-label="Open messages"
              aria-pressed={(spaceMode as string) === 'messages'}
              className={`relative w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] ${
                (spaceMode as string) === 'messages'
                  ? 'bg-[#881337]/15 dark:bg-rose-500/20 text-[#881337] dark:text-rose-300 border border-[#881337]/30'
                  : 'glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-100'
              }`}
            >
              <MessageCircle
                className="w-[18px] h-[18px]"
                strokeWidth={(spaceMode as string) === 'messages' ? 2.3 : 2}
                aria-hidden="true"
              />
              {totalUnreadMessagesCount > 0 && (
                <span
                  aria-label={`${totalUnreadMessagesCount} unread messages`}
                  className="absolute -top-1 -right-1 px-1 min-w-[17px] h-[17px] flex items-center justify-center text-[10px] font-mono font-bold text-white bg-[#881337] rounded-full tabular-nums ring-2 ring-white dark:ring-zinc-900"
                >
                  {totalUnreadMessagesCount > 99 ? '99+' : totalUnreadMessagesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              title="Notifications"
              aria-label="Open notifications"
              aria-expanded={isNotificationsOpen}
              className={`relative w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] ${
                isNotificationsOpen
                  ? 'bg-[#881337]/15 dark:bg-rose-500/20 text-[#881337] dark:text-rose-300 border border-[#881337]/30'
                  : 'glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-100'
              }`}
            >
              <Bell
                className="w-[18px] h-[18px]"
                strokeWidth={isNotificationsOpen ? 2.3 : 2}
                aria-hidden="true"
              />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[17px] h-[17px] flex items-center justify-center text-[10px] font-mono font-bold text-white bg-[#881337] rounded-full tabular-nums ring-2 ring-white dark:ring-zinc-900">
                  {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsRightDrawerOpen(true)}
              title="Main Menu"
              aria-label="Open main menu"
              aria-expanded={isRightDrawerOpen}
              className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] ${
                isRightDrawerOpen
                  ? 'bg-[#881337] text-white border border-[#881337]'
                  : 'glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-100'
              }`}
            >
              <Menu className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Admin / Restriction Notice Bars (hidden in fullscreen mobile chat) */}
      {!isMobileFullscreenChat && isOwner && governance.maintenance.enabled && (
        <div className="shrink-0 px-4 py-1.5 bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-b border-amber-300/70 dark:border-amber-800 text-xs font-medium flex items-center justify-between gap-2">
          <span>Maintenance Mode is currently active for non-admin members.</span>
          <button
            type="button"
            onClick={() => setIsAdminModalOpen(true)}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Manage
          </button>
        </div>
      )}

      {!isMobileFullscreenChat && currentRestriction?.status === 'restricted' && (
        <div className="shrink-0 px-4 py-1.5 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Account restricted: {currentRestriction.reason || 'Some posting actions may be limited.'}
          </span>
        </div>
      )}

      {!isMobileFullscreenChat && governance.readOnlyMode.enabled && (
        <div className="shrink-0 px-4 py-1.5 bg-zinc-900 dark:bg-zinc-900 text-amber-200 border-b border-amber-400/30 text-xs font-medium flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span className="truncate">{governance.readOnlyMode.message}</span>
          </span>
          {isOwner && (
            <button
              type="button"
              onClick={() => setIsAdminModalOpen(true)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Manage
            </button>
          )}
        </div>
      )}

      {/* Pinned Site-Wide Owner Announcement Banner */}
      {!isMobileFullscreenChat && pinnedAnnouncement && dismissedBannerId !== pinnedAnnouncement.id && (
        <div className="shrink-0 px-3 sm:px-6 py-2 bg-gradient-to-r from-[#4C0519] via-[#7F1D1D] to-[#9F1239] text-white border-b border-amber-300/40 flex items-center justify-between gap-3 z-10">
          <button
            type="button"
            onClick={() => {
              if (pinnedAnnouncement.post_id) {
                handleOpenFeedPost(pinnedAnnouncement.post_id);
              }
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-amber-300/20 border border-amber-300/40 text-amber-200 flex items-center justify-center shrink-0">
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-amber-200 flex items-center gap-1.5 truncate">
                <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{pinnedAnnouncement.title}</span>
              </p>
              <p className="text-xs text-rose-50 truncate">{pinnedAnnouncement.body}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setDismissedBannerId(pinnedAnnouncement.id)}
            aria-label="Dismiss announcement"
            className="p-1.5 rounded-lg hover:bg-white/15 text-rose-100 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Fullscreen Feature Viewport */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col w-full overflow-hidden print:overflow-visible">
          {isCurrentSpaceDisabled ? (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col p-6">
              <div className="my-auto mx-auto max-w-sm w-full glass-surface rounded-2xl p-6 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-400 flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                  Section temporarily unavailable
                </h2>
                <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                  This section has been temporarily disabled by an administrator.
                </p>
                <button
                  type="button"
                  onClick={() => void handleSwitchSpace('feed')}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Back to Feed
                </button>
              </div>
            </div>
          ) : spaceMode === 'messages' ? (
            <div
              style={
                isMobileFullscreenChat
                  ? {
                      top: `${viewport.visualOffsetTop}px`,
                      left: 0,
                      right: 0,
                      height: `${viewport.visualHeight}px`,
                    }
                  : undefined
              }
              className={
                isMobileFullscreenChat
                  ? 'fixed z-40 flex flex-col overflow-hidden bg-[#FCF9FA] dark:bg-zinc-950 px-safe'
                  : 'flex-1 min-h-0 flex w-full overflow-hidden'
              }
            >
              {/* Messenger-Style Left Chats Rail (Original Maroon/Rose Palette) */}
              <aside
                className={`${
                  showRailOnMobile ? 'flex flex-1 min-h-0' : 'hidden md:flex'
                } w-full md:flex-none md:w-76 lg:w-84 xl:w-92 shrink-0 md:border-r border-black/[0.07] dark:border-white/[0.08] bg-[#FCF9FA] dark:bg-zinc-950 md:glass-bar flex-col min-h-0 overflow-hidden`}
                aria-label="Chats list"
              >
              <div className="px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3 pb-2.5 border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleSwitchSpace('feed')}
                      aria-label="Back to Feed"
                      title="Back to Feed"
                      className="w-10 h-10 min-w-[44px] min-h-[44px] md:min-w-[36px] md:min-h-[36px] md:w-9 md:h-9 flex items-center justify-center glass-subtle text-[#881337] dark:text-rose-300 rounded-full cursor-pointer shrink-0 transition-colors"
                    >
                      <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                    </button>
                    <h2 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-[#1C1014] dark:text-zinc-100">
                      Chats
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void handleRefreshMessages();
                        void handleRefreshChat();
                      }}
                      disabled={isRefreshingMessages || isRefreshingChat}
                      aria-label="Refresh conversations"
                      title="Refresh"
                      className="w-10 h-10 min-w-[44px] min-h-[44px] md:min-w-[36px] md:min-h-[36px] md:w-9 md:h-9 flex items-center justify-center glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] rounded-full cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${
                          isRefreshingMessages || isRefreshingChat
                            ? 'animate-spin text-[#881337] dark:text-rose-300'
                            : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDmChannel('private');
                        setSelectedDmPartnerId(null);
                        setMobileMessagesPane('conversation');
                      }}
                      aria-label="New message"
                      title="New message"
                      className="w-10 h-10 min-w-[44px] min-h-[44px] md:min-w-[36px] md:min-h-[36px] md:w-9 md:h-9 flex items-center justify-center glass-subtle text-[#881337] dark:text-rose-300 rounded-full transition-colors cursor-pointer"
                    >
                      <SquarePen className="w-4.5 h-4.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#5C434B] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search"
                    aria-label="Search conversations"
                    className="w-full pl-9 pr-3 py-2 min-h-[42px] md:min-h-[38px] text-[16px] md:text-[14px] glass-input border border-transparent focus:border-[#881337]/40 focus:outline-none rounded-full text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400 transition-colors"
                  />
                </div>

                {/* Conversation Filter Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'unread', label: 'Unread' },
                      { id: 'online', label: 'Online' },
                      { id: 'friends', label: 'Friends' },
                    ] as const
                  ).map((filterTab) => (
                    <button
                      key={filterTab.id}
                      type="button"
                      onClick={() => setRailFilter(filterTab.id)}
                      className={`px-3.5 py-1.5 min-h-[38px] md:min-h-[32px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        railFilter === filterTab.id
                          ? 'bg-gradient-to-r from-[#580B1F] to-[#881337] text-white shadow-xs'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {filterTab.label}
                    </button>
                  ))}
                </div>

                {/* Horizontal Active Now Friends Strip */}
                {onlineUsers.some(
                  (p) =>
                    p.user_id !== user.id &&
                    !blockedUserIdSet.has(p.user_id) &&
                    mutualFriendIdSet.has(p.user_id),
                ) && (
                  <div className="flex items-center gap-3 overflow-x-auto pt-1 pb-0.5 scrollbar-none">
                    {onlineUsers
                      .filter(
                        (person) =>
                          person.user_id !== user.id &&
                          !blockedUserIdSet.has(person.user_id) &&
                          mutualFriendIdSet.has(person.user_id),
                      )
                      .slice(0, 12)
                      .map((person) => {
                        const firstName =
                          (person.display_name || 'Member').trim().split(/\s+/)[0] || 'Member';
                        return (
                          <button
                            key={person.user_id}
                            type="button"
                            onClick={() => {
                              setDmChannel('private');
                              setSelectedDmPartnerId(person.user_id);
                              setMobileMessagesPane('conversation');
                            }}
                            className="flex flex-col items-center gap-1 w-14 shrink-0 cursor-pointer group"
                          >
                            <div className="relative">
                              <UserAvatar
                                src={person.avatar_url}
                                name={person.display_name}
                                className="w-13 h-13 border border-black/[0.06] dark:border-white/[0.10] group-hover:opacity-90"
                                initialsClassName="text-sm font-bold"
                              />
                              <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-[2.5px] ring-[#FCF9FA] dark:ring-zinc-950" />
                            </div>
                            <span className="text-[11px] font-medium text-[#1C1014] dark:text-zinc-200 truncate w-full text-center">
                              {firstName}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-0.5">
                {/* Pinned World Chat Group Row */}
                <button
                  type="button"
                  onClick={handleFocusWorldChat}
                  className={`w-full text-left px-2.5 py-2.5 min-h-[68px] rounded-2xl transition-colors cursor-pointer flex items-center gap-3 ${
                    dmChannel === 'world'
                      ? 'bg-[#881337]/10 dark:bg-rose-500/15 ring-1 ring-[#881337]/20 dark:ring-rose-500/30'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="relative w-14 h-14 rounded-full bg-white ring-1 ring-black/10 dark:ring-white/20 shrink-0 shadow-xs">
                    <img
                      src="/world-chat-logo.png?v=1"
                      alt="World Chat"
                      className="w-full h-full rounded-full object-cover"
                    />
                    <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 ring-[2.5px] ring-[#FCF9FA] dark:ring-zinc-950" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[15.5px] font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                          World Chat
                        </span>
                        <span className="text-[12px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          · {onlineUsers.length} active
                        </span>
                      </span>
                      {latestChatMessage && (
                        <span className="text-[12px] text-[#5C434B] dark:text-zinc-400 shrink-0 tabular-nums">
                          {formatMessageClock(latestChatMessage.created_at)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-[13.5px] truncate ${
                          unreadChatCount > 0
                            ? 'font-semibold text-[#1C1014] dark:text-zinc-100'
                            : 'text-[#5C434B] dark:text-zinc-400'
                        }`}
                      >
                        {latestChatPreview}
                      </p>
                      {unreadChatCount > 0 && (
                        <span className="min-w-[20px] h-[20px] px-1.5 inline-flex items-center justify-center text-[11px] font-bold text-white bg-[#881337] rounded-full shrink-0 tabular-nums">
                          {unreadChatCount > 99 ? '99+' : unreadChatCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {/* Pinned AI Assistant Row */}
                <button
                  type="button"
                  onClick={handleFocusAssistant}
                  className={`w-full text-left px-2.5 py-2.5 min-h-[68px] rounded-2xl transition-colors cursor-pointer flex items-center gap-3 ${
                    dmChannel === 'assistant'
                      ? 'bg-[#881337]/10 dark:bg-rose-500/15 ring-1 ring-[#881337]/20 dark:ring-rose-500/30'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <OnewallAiLogo
                    mood="idle"
                    size="md"
                    ariaLabel="ONEWALL AI logo"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15.5px] font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                        AI Assistant
                      </span>
                    </div>
                    <p className="text-[13.5px] text-[#5C434B] dark:text-zinc-400 truncate mt-0.5">
                      Study tutor, writing &amp; code help
                    </p>
                  </div>
                </button>

                {/* Active DM Threads */}
                {isLoadingMessages ? (
                  <div className="space-y-1.5 pt-1" aria-label="Loading conversations">
                    {[0, 1, 2, 3].map((row) => (
                      <div
                        key={row}
                        className="h-[62px] rounded-xl glass-subtle opacity-65"
                      />
                    ))}
                  </div>
                ) : dmConversations.length === 0 ? (
                  <div className="px-3 py-5 mt-1 text-center glass-surface rounded-xl space-y-2">
                    <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100">
                      {visibleDirectMessages.length === 0
                        ? 'No direct chats yet'
                        : 'No matching conversations'}
                    </p>
                    <p className="text-[11px] text-[#5C434B] dark:text-zinc-400">
                      {railFilter !== 'all' || searchQuery.trim()
                        ? 'Try clearing your filter or search query.'
                        : railOtherMembers.length > 0
                          ? 'Pick a friend below to start messaging.'
                          : 'Add mutual friends to start private chats, or open World Chat above.'}
                    </p>
                    {(railFilter !== 'all' || searchQuery.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRailFilter('all');
                          setSearchQuery('');
                        }}
                        className="px-3 py-1.5 rounded-lg glass-subtle text-[#881337] dark:text-rose-400 text-xs font-semibold cursor-pointer"
                      >
                        Show all chats
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {dmConversations.map((conv) => {
                      const partner = membersMap[conv.partnerId];
                      const partnerName =
                        partner?.display_name || conv.lastMessage.sender_name || 'ONEWALL Member';
                      const isSelected =
                        dmChannel === 'private' && conv.partnerId === selectedDmPartnerId;
                      const isRowMenuOpen = chatRowMenuPartnerId === conv.partnerId;
                      const isMuted = safety.mutedUserIds.includes(conv.partnerId);
                      return (
                        <div
                          key={conv.partnerId}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setChatRowMenuPartnerId(conv.partnerId);
                          }}
                          className={`relative group flex items-center gap-1 rounded-2xl transition-colors ${
                            isSelected
                              ? 'bg-[#881337]/10 dark:bg-rose-500/15 ring-1 ring-[#881337]/20 dark:ring-rose-500/30'
                              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <button
                            type="button"
                            onTouchStart={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                              }
                              rowLongPressTimerRef.current = window.setTimeout(() => {
                                suppressNextRowClickRef.current = true;
                                setChatRowMenuPartnerId(conv.partnerId);
                                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                                  navigator.vibrate(10);
                                }
                              }, 420);
                            }}
                            onTouchMove={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onTouchEnd={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onTouchCancel={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onClick={() => {
                              if (suppressNextRowClickRef.current) {
                                suppressNextRowClickRef.current = false;
                                return;
                              }
                              setChatRowMenuPartnerId(null);
                              setDmChannel('private');
                              setSelectedDmPartnerId(conv.partnerId);
                              setMobileMessagesPane('conversation');
                            }}
                            className="flex-1 min-w-0 text-left pl-2.5 pr-1 py-2.5 min-h-[68px] cursor-pointer flex items-center gap-3"
                          >
                            <div className="relative shrink-0">
                              <UserAvatar
                                src={partner?.avatar_url}
                                name={partnerName}
                                className="w-14 h-14 border border-black/[0.06] dark:border-white/[0.10]"
                                initialsClassName="text-sm font-bold"
                              />
                              {partner?.is_online && (
                                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-[2.5px] ring-[#FCF9FA] dark:ring-zinc-950" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <span className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                                  <span
                                    className={`text-[15.5px] break-words leading-snug ${
                                      conv.unreadCount > 0
                                        ? 'font-bold text-[#1C1014] dark:text-zinc-100'
                                        : 'font-semibold text-[#1C1014] dark:text-zinc-200'
                                    }`}
                                  >
                                    {partnerName}
                                  </span>
                                  <UserBadges
                                    isOwner={Boolean(partner?.is_owner)}
                                    isDeveloper={Boolean(
                                      partner?.is_developer ||
                                        verificationMap[conv.partnerId]?.is_developer ||
                                        governance.developerUserIds.includes(conv.partnerId),
                                    )}
                                    isVerified={Boolean(
                                      partner?.is_verified ||
                                        verificationMap[conv.partnerId]?.is_verified,
                                    )}
                                    compact
                                  />
                                  {isMuted && (
                                    <VolumeX
                                      className="w-3 h-3 text-[#5C434B] dark:text-zinc-400 shrink-0"
                                      aria-label="Muted"
                                    />
                                  )}
                                </span>
                                <span className="text-[12px] text-[#5C434B] dark:text-zinc-400 shrink-0 pt-0.5 tabular-nums">
                                  {formatMessageClock(conv.lastMessage.created_at)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5">
                                <p
                                  className={`text-[13.5px] truncate ${
                                    conv.unreadCount > 0
                                      ? 'font-semibold text-[#1C1014] dark:text-zinc-100'
                                      : 'text-[#5C434B] dark:text-zinc-400'
                                  }`}
                                >
                                  {conv.lastMessage.sender_id === user.id ? 'You: ' : ''}
                                  {summarizeSharedPostPreview(conv.lastMessage.body.trim()) ||
                                    summarizeMediaAttachments(conv.lastMessage.media, 'sent') ||
                                    'Message'}
                                </p>
                                {conv.unreadCount > 0 && (
                                  <span className="min-w-[20px] h-[20px] px-1.5 inline-flex items-center justify-center text-[11px] font-bold text-white bg-[#881337] rounded-full shrink-0 tabular-nums">
                                    {conv.unreadCount}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChatRowMenuPartnerId((prev) =>
                                prev === conv.partnerId ? null : conv.partnerId,
                              );
                            }}
                            aria-label={`More options for ${partnerName}`}
                            title="Chat options"
                            className={`mr-1 w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
                              isRowMenuOpen
                                ? 'opacity-100 glass-subtle text-[#881337] dark:text-rose-300 shadow-xs'
                                : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#5C434B] dark:text-zinc-400'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                          </button>

                          {isRowMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-2 top-13 w-48 rounded-2xl glass-modal py-1.5 z-40"
                            >
                              {conv.unreadCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatRowMenuPartnerId(null);
                                    const now = new Date().toISOString();
                                    setDirectMessages((prev) =>
                                      prev.map((m) =>
                                        m.sender_id === conv.partnerId &&
                                        m.recipient_id === user.id &&
                                        !m.read_at
                                          ? { ...m, read_at: now }
                                          : m,
                                      ),
                                    );
                                    setNotifications((prev) =>
                                      prev.map((n) =>
                                        n.type === 'dm' &&
                                        n.actor_id === conv.partnerId &&
                                        !n.is_read
                                          ? { ...n, is_read: true }
                                          : n,
                                      ),
                                    );
                                    void markConversationAsRead(user.id, conv.partnerId);
                                    void markDmNotificationsFromActorRead(user.id, conv.partnerId);
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                                >
                                  <CheckCheck className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                  <span>Mark as read</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const muted = toggleMuteUser(conv.partnerId);
                                  setChatRowMenuPartnerId(null);
                                  showToast({
                                    type: 'info',
                                    title: muted
                                      ? `Muted ${partnerName}`
                                      : `Unmuted ${partnerName}`,
                                  });
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                              >
                                <VolumeX className="w-3.5 h-3.5 text-[#5C434B] dark:text-zinc-400" aria-hidden="true" />
                                <span>{isMuted ? 'Unmute chat' : 'Mute chat'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setChatRowMenuPartnerId(null);
                                  handleOpenProfile(conv.partnerId);
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                              >
                                <UserIcon className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                <span>View profile</span>
                              </button>
                              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                              <button
                                type="button"
                                onClick={() => {
                                  setChatRowMenuPartnerId(null);
                                  setDeleteChatTarget({ partnerId: conv.partnerId, mode: 'clear' });
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                              >
                                <Eraser className="w-3.5 h-3.5 text-[#5C434B] dark:text-zinc-400" aria-hidden="true" />
                                <span>Clear history</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setChatRowMenuPartnerId(null);
                                  setDeleteChatTarget({ partnerId: conv.partnerId, mode: 'delete' });
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Delete chat</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Quick Friends Start List */}
                {railOtherMembers.length > 0 && (
                  <div className="pt-2">
                    <p className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#5C434B] dark:text-zinc-400">
                      Friends
                    </p>
                    <div className="space-y-0.5">
                      {railOtherMembers.slice(0, 12).map((member) => (
                        <button
                          key={member.user_id}
                          type="button"
                          onClick={() => {
                            setDmChannel('private');
                            setSelectedDmPartnerId(member.user_id);
                            setMobileMessagesPane('conversation');
                          }}
                          className={`w-full text-left px-2.5 py-2 min-h-[56px] rounded-xl transition-colors cursor-pointer flex items-center gap-3 ${
                            dmChannel === 'private' && selectedDmPartnerId === member.user_id
                              ? 'bg-[#881337]/10 dark:bg-rose-500/15 ring-1 ring-[#881337]/20 dark:ring-rose-500/30'
                              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="relative shrink-0">
                            <UserAvatar
                              src={member.avatar_url}
                              name={member.display_name}
                              className="w-11 h-11 border border-black/[0.06] dark:border-white/[0.10]"
                              initialsClassName="text-xs font-bold"
                            />
                            {member.is_online && (
                              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#FCF9FA] dark:ring-zinc-950" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[14px] font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                                {member.display_name}
                              </span>
                              <UserBadges
                                isOwner={Boolean(member.is_owner)}
                                isDeveloper={Boolean(
                                  member.is_developer ||
                                    verificationMap[member.user_id]?.is_developer ||
                                    governance.developerUserIds.includes(member.user_id),
                                )}
                                isVerified={Boolean(
                                  member.is_verified || verificationMap[member.user_id]?.is_verified,
                                )}
                                compact
                              />
                            </div>
                            <p className="text-[12px] text-[#5C434B] dark:text-zinc-400 truncate">
                              {member.is_online
                                ? 'Active now'
                                : member.username
                                  ? `@${member.username}`
                                  : 'Tap to message'}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Unified Right Conversation Stage (Fullscreen on Mobile) */}
            <section
              className={`${
                showStageOnMobile ? 'flex' : 'hidden md:flex'
              } flex-1 min-w-0 min-h-0 flex-col overflow-hidden bg-[#FCF9FA] dark:bg-zinc-950 md:bg-transparent`}
              aria-label="Active conversation"
            >
              {dmChannel === 'world' ? (
                <WorldChatView
                  user={user}
                  displayName={displayName}
                  avatarUrl={avatarUrl}
                  isOwner={isOwner}
                  isDeveloper={isDeveloper}
                  isVerified={isVerified}
                  verificationMap={verificationMap}
                  membersMap={membersMap}
                  developerUserIds={governance.developerUserIds}
                  readOnlyMode={governance.readOnlyMode}
                  chatSlowModeSeconds={governance.chatSlowModeSeconds}
                  blockedWords={governance.blockedWords}
                  featureFlags={governance.featureFlags}
                  contentPolicies={governance.contentPolicies}
                  requireVerifiedToPost={governance.accessControl.requireVerifiedToPost}
                  onlineCount={onlineUsers.length}
                  onlineUsers={onlineUsers}
                  isPresenceConnected={isPresenceConnected}
                  messages={chatMessages}
                  isLoading={isLoadingChat}
                  isRefreshing={isRefreshingChat}
                  setupReason={chatSetupReason}
                  errorBanner={chatErrorBanner}
                  filterMode={chatFilterMode}
                  searchQuery={searchQuery}
                  selectedMessageId={selectedChatMessageId}
                  composerInputRef={chatComposerRef}
                  onFilterChange={setChatFilterMode}
                  onSearchChange={setSearchQuery}
                  onBackToThreads={() => setMobileMessagesPane('threads')}
                  onRefresh={handleRefreshChat}
                  onRetrySetup={handleRetryChatSetup}
                  onMessageSent={(created) => {
                    setChatMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
                  }}
                  onMessageDeleted={(id) => {
                    setChatMessages((prev) => prev.filter((m) => m.id !== id));
                    if (selectedChatMessageId === id) {
                      setSelectedChatMessageId(null);
                    }
                  }}
                  onServiceError={handleChatServiceError}
                  onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
                  onOpenOnlineUsers={() => void handleSwitchSpace('online')}
                  onOpenProfile={handleOpenProfile}
                  onOpenFeedPost={handleOpenFeedPost}
                />
              ) : dmChannel === 'assistant' ? (
                <Suspense
                  fallback={
                    <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#6B5058] dark:text-zinc-400">
                      <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#881337]" aria-hidden="true" />
                      Loading AI Assistant...
                    </div>
                  }
                >
                  <AiAssistantView
                    user={user}
                    displayName={displayName}
                    avatarUrl={avatarUrl}
                    embeddedInMessages
                    onBackToThreads={() => setMobileMessagesPane('threads')}
                  />
                </Suspense>
              ) : !isOwner && !governance.featureFlags.directMessages ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center">
                  <div className="max-w-sm glass-surface rounded-2xl p-6 space-y-2">
                    <Lock className="w-7 h-7 mx-auto text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <h3 className="text-base font-bold">Direct Messages Paused</h3>
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                      Private messaging is temporarily paused by an administrator. You can still browse World Chat.
                    </p>
                  </div>
                </div>
              ) : (
                <PrivateMessagesView
                  user={user}
                  displayName={displayName}
                  avatarUrl={avatarUrl}
                  verificationMap={verificationMap}
                  membersMap={membersMap}
                  developerUserIds={governance.developerUserIds}
                  readOnlyMode={governance.readOnlyMode}
                  follows={follows}
                  messages={visibleDirectMessages}
                  selectedPartnerId={selectedDmPartnerId}
                  isLoading={isLoadingMessages}
                  setupReason={socialSetupReason}
                  errorBanner={socialErrorBanner}
                  onSelectPartner={(partnerId) => {
                    setDmChannel('private');
                    setSelectedDmPartnerId(partnerId);
                    setMobileMessagesPane('conversation');
                  }}
                  onBackToThreads={() => {
                    if (viewport.isMobile) {
                      setMobileMessagesPane('threads');
                    } else {
                      setSelectedDmPartnerId(null);
                    }
                  }}
                  onOpenProfile={handleOpenProfile}
                  onOpenFeedPost={handleOpenFeedPost}
                  onRequestDeleteChat={(partnerId, mode = 'delete') =>
                    setDeleteChatTarget({ partnerId, mode })
                  }
                  onMessageSent={(created) => {
                    setDirectMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
                  }}
                  onMessageDeleted={(id) => {
                    setDirectMessages((prev) => prev.filter((m) => m.id !== id));
                  }}
                  onConversationRead={(partnerId) => {
                    const now = new Date().toISOString();
                    setDirectMessages((prev) =>
                      prev.map((m) =>
                        m.sender_id === partnerId && m.recipient_id === user.id && !m.read_at
                          ? { ...m, read_at: now }
                          : m,
                      ),
                    );
                    setNotifications((prev) =>
                      prev.map((n) =>
                        n.type === 'dm' && n.actor_id === partnerId && !n.is_read
                          ? { ...n, is_read: true }
                          : n,
                      ),
                    );
                    void markDmNotificationsFromActorRead(user.id, partnerId);
                  }}
                  onRetrySetup={handleRetrySocialSetup}
                  onServiceError={handleSocialServiceError}
                  onOpenWorldChat={handleFocusWorldChat}
                  onStartPrivateCall={
                    isOwner || governance.featureFlags.voiceVideoCalls !== false
                      ? handleStartPrivateCall
                      : undefined
                  }
                  worldChatOnlineCount={onlineUsers.length}
                  unreadWorldChatCount={unreadChatCount}
                  worldChatPreview={latestChatPreview}
                />
              )}
            </section>
          </div>
        ) : spaceMode === 'profile' ? (
          <ProfileView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            accountSlot={accountSlot}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            featureFlags={governance.featureFlags}
            follows={follows}
            feedPosts={feedPosts}
            feedComments={feedComments}
            feedReactions={feedReactions}
            stories={stories}
            onlineUsers={onlineUsers}
            selectedUserId={selectedProfileUserId}
            setupReason={socialSetupReason}
            errorBanner={socialErrorBanner}
            onSelectUser={(uid) => handleOpenProfile(uid)}
            onStartPrivateMessage={handleStartPrivateMessage}
            onStartPrivateCall={handleStartPrivateCall}
            onOpenFeedPost={handleOpenFeedPost}
            onOpenSettings={() => setIsSettingsModalOpen(true)}
            onProfileSaved={(saved) => {
              applyOwnPublicIdentityToState(saved);
            }}
            onUserUpdated={(updatedUser) => onUserRefreshed?.(updatedUser)}
            onFollowChanged={() => void handleRefreshProfile()}
            onPostCreated={(created) => {
              setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
            }}
            onStoryCreated={(created) => {
              setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
            }}
            onStoryDeleted={(storyId) => {
              setStories((prev) => prev.filter((s) => s.id !== storyId));
            }}
            onRetrySetup={handleRetrySocialSetup}
            onServiceError={handleSocialServiceError}
          />
        ) : spaceMode === 'feed' ? (
          <FeedView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            featureFlags={governance.featureFlags}
            contentPolicies={governance.contentPolicies}
            requireVerifiedToPost={governance.accessControl.requireVerifiedToPost}
            pinnedFeedPostId={governance.pinnedFeedPostId}
            onTogglePinPost={(postId) => {
              updatePinnedFeedPost(postId, user.id, displayName);
              showToast({
                type: 'success',
                title: postId ? 'Post pinned to top of feed' : 'Post unpinned from feed',
              });
            }}
            follows={follows}
            onlineUsers={onlineUsers}
            reactions={feedReactions}
            comments={feedComments}
            posts={feedPosts}
            stories={stories}
            confessions={confessions}
            marketplaceItems={marketplaceItems}
            isLoading={isLoadingFeed}
            isRefreshing={isRefreshingFeed}
            setupReason={feedSetupReason}
            errorBanner={feedErrorBanner}
            filterMode={feedFilterMode}
            searchQuery={searchQuery}
            selectedPostId={selectedFeedPostId}
            composeTrigger={feedComposeTrigger}
            onFilterChange={setFeedFilterMode}
            onSearchChange={setSearchQuery}
            onRefresh={handleRefreshFeed}
            onRetrySetup={handleRetryFeedSetup}
            onPostCreated={(created) => {
              setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
              setSelectedFeedPostId(created.id);
            }}
            onPostDeleted={(postId) => {
              setFeedPosts((prev) => prev.filter((p) => p.id !== postId));
              if (selectedFeedPostId === postId) {
                setSelectedFeedPostId(null);
              }
            }}
            onStoryCreated={(created) => {
              setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
            }}
            onStoryDeleted={(storyId) => {
              setStories((prev) => prev.filter((s) => s.id !== storyId));
            }}
            onSendPostToDm={handleSendPostToDm}
            onSendPostToWorldChat={handleSendPostToWorldChat}
            onSendStoryReply={handleSendStoryReply}
            onServiceError={handleFeedServiceError}
            onSocialError={handleSocialServiceError}
            onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
            onOpenProfile={handleOpenProfile}
            onOpenConfession={(confessionId) => {
              setSelectedConfessionId(confessionId);
              void handleSwitchSpace('confessions');
            }}
            onOpenMarketplaceItem={(itemId) => {
              setSelectedMarketplaceItemId(itemId);
              void handleSwitchSpace('marketplace');
            }}
            onStartPrivateMessage={handleStartPrivateMessage}
            onStartPrivateCall={
              isOwner || governance.featureFlags.voiceVideoCalls !== false
                ? handleStartPrivateCall
                : undefined
            }
            onToggleFollow={handleToggleFollow}
            onReactionChanged={() => void fetchFeedReactions().then(setFeedReactions).catch(() => {})}
            onCommentCreated={(created) => {
              setFeedComments((prev) => [...prev.filter((c) => c.id !== created.id), created]);
            }}
            onCommentDeleted={(commentId) => {
              setFeedComments((prev) => prev.filter((c) => c.id !== commentId));
            }}
            savedSourceIds={savedSourceIds}
            savedCount={savedItems.length}
            onToggleSave={governance.featureFlags.savedPosts !== false ? handleToggleSaveItem : undefined}
            onOpenSection={(section) => void handleSwitchSpace(section)}
            liveStreams={liveStreams}
            onGoLive={handleGoLiveFromFeed}
            onWatchLiveStream={handleWatchLiveStreamFromFeed}
          />
        ) : spaceMode === 'confessions' ? (
          <ConfessionsView
            user={user}
            displayName={displayName}
            isOwner={isOwner}
            membersMap={membersMap}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            items={confessions}
            reactions={confessionReactions}
            comments={confessionComments}
            isLoading={isLoadingConfessions}
            isRefreshing={isRefreshingConfessions}
            cloudReady={confessionsCloudReady}
            savedSourceIds={savedSourceIds}
            selectedConfessionId={selectedConfessionId}
            searchQuery={searchQuery}
            onRefresh={() => void loadConfessionsData(true)}
            onCreated={(created, ready) => {
              setConfessionsCloudReady(ready);
              setConfessions((prev) => [...prev.filter((c) => c.id !== created.id), created]);
              setSelectedConfessionId(created.id);
            }}
            onDeleted={(id) => {
              setConfessions((prev) => prev.filter((c) => c.id !== id));
              if (selectedConfessionId === id) {
                setSelectedConfessionId(null);
              }
            }}
            onReactionsChanged={() => void fetchConfessionReactions().then(setConfessionReactions).catch(() => {})}
            onCommentCreated={(comment) => {
              setConfessionComments((prev) => [...prev.filter((c) => c.id !== comment.id), comment]);
            }}
            onCommentDeleted={(commentId) => {
              setConfessionComments((prev) => prev.filter((c) => c.id !== commentId));
            }}
            onToggleSave={handleToggleSaveItem}
            onOpenProfile={handleOpenProfile}
          />
        ) : spaceMode === 'polls' ? (
          <PollsView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            polls={polls}
            votes={pollVotes}
            isLoading={isLoadingPolls}
            isRefreshing={isRefreshingPolls}
            cloudReady={pollsCloudReady}
            accountSlot={accountSlot}
            savedSourceIds={savedSourceIds}
            selectedPollId={selectedPollId}
            searchQuery={searchQuery}
            onRefresh={() => void loadPollsData(true)}
            onCreated={(created, ready) => {
              setPollsCloudReady(ready);
              setPolls((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
              setSelectedPollId(created.id);
            }}
            onUpdatedClosed={(pollId, nextClosed) => {
              setPolls((prev) =>
                prev.map((p) => (p.id === pollId ? { ...p, is_closed: nextClosed } : p)),
              );
            }}
            onDeleted={(pollId) => {
              setPolls((prev) => prev.filter((p) => p.id !== pollId));
              setPollVotes((prev) => prev.filter((v) => v.poll_id !== pollId));
              if (selectedPollId === pollId) {
                setSelectedPollId(null);
              }
            }}
            onVotesChanged={() => void loadPollsData(false)}
            onToggleSave={handleToggleSaveItem}
            onShareToFeed={handleSharePollToFeed}
            onOpenProfile={handleOpenProfile}
          />
        ) : spaceMode === 'saved' ? (
          <SavedPostsView
            user={user}
            collections={savedCollections}
            items={savedItems}
            isLoading={isLoadingSaved}
            isRefreshing={isRefreshingSaved}
            cloudReady={savedCloudReady}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onRefresh={() => void loadSavedData(true)}
            onCollectionCreated={(col) => {
              setSavedCollections((prev) => [...prev.filter((c) => c.id !== col.id), col]);
            }}
            onCollectionRenamed={(id, name) => {
              setSavedCollections((prev) =>
                prev.map((c) => (c.id === id ? { ...c, name } : c)),
              );
            }}
            onCollectionDeleted={(id) => {
              setSavedCollections((prev) => prev.filter((c) => c.id !== id));
              setSavedItems((prev) =>
                prev.map((item) =>
                  item.collection_id === id ? { ...item, collection_id: null } : item,
                ),
              );
            }}
            onItemSaved={(item) => {
              setSavedItems((prev) => [item, ...prev.filter((i) => i.id !== item.id)]);
            }}
            onItemMoved={(itemId, collectionId) => {
              setSavedItems((prev) =>
                prev.map((item) =>
                  item.id === itemId ? { ...item, collection_id: collectionId } : item,
                ),
              );
            }}
            onItemUnsaved={(itemId) => {
              setSavedItems((prev) => prev.filter((item) => item.id !== itemId));
            }}
            onOpenOriginal={handleOpenSavedOriginal}
          />
        ) : spaceMode === 'marketplace' ? (
          <MarketplaceView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            items={marketplaceItems}
            isLoading={isLoadingMarketplace}
            isRefreshing={isRefreshingMarketplace}
            setupReason={marketplaceSetupReason}
            errorBanner={marketplaceErrorBanner}
            filterMode={marketplaceFilterMode}
            searchQuery={searchQuery}
            selectedItemId={selectedMarketplaceItemId}
            onFilterChange={setMarketplaceFilterMode}
            onSelectItem={setSelectedMarketplaceItemId}
            onRefresh={handleRefreshMarketplace}
            onRetrySetup={handleRetryMarketplaceSetup}
            onItemCreated={(created) => {
              setMarketplaceItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
              setSelectedMarketplaceItemId(created.id);
            }}
            onItemDeleted={(id) => {
              setMarketplaceItems((prev) => prev.filter((i) => i.id !== id));
              if (selectedMarketplaceItemId === id) {
                setSelectedMarketplaceItemId(null);
              }
            }}
            onStatusChanged={(id, nextStatus) => {
              setMarketplaceItems((prev) =>
                prev.map((i) => (i.id === id ? { ...i, status: nextStatus } : i)),
              );
            }}
            onServiceError={handleMarketplaceServiceError}
            onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
            savedSourceIds={savedSourceIds}
            onToggleSave={handleToggleSaveItem}
          />
        ) : spaceMode === 'suggestions' ? (
          <SuggestionsView
            user={user}
            displayName={displayName}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            featureFlags={governance.featureFlags}
            items={suggestions}
            isLoading={isLoadingSuggestions}
            isRefreshing={isRefreshingSuggestions}
            setupReason={communitySetupReason}
            errorBanner={communityErrorBanner}
            filterMode={suggestionFilterMode}
            searchQuery={searchQuery}
            onFilterChange={setSuggestionFilterMode}
            onRefresh={handleRefreshSuggestions}
            onRetrySetup={handleRetryCommunitySetup}
            onItemCreated={(created) => {
              setSuggestions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
              setSelectedSuggestionId(created.id);
            }}
            onItemDeleted={(id) => {
              setSuggestions((prev) => prev.filter((s) => s.id !== id));
              if (selectedSuggestionId === id) {
                setSelectedSuggestionId(null);
              }
            }}
            onVoteToggled={(id, nextVoted) => {
              setSuggestions((prev) =>
                prev.map((s) =>
                  s.id === id
                    ? {
                        ...s,
                        viewer_has_voted: nextVoted,
                        vote_count: Math.max(0, s.vote_count + (nextVoted ? 1 : -1)),
                      }
                    : s,
                ),
              );
            }}
            onStatusChanged={(id, nextStatus) => {
              setSuggestions((prev) =>
                prev.map((s) => (s.id === id ? { ...s, status: nextStatus } : s)),
              );
            }}
            onServiceError={handleCommunityServiceError}
            savedSourceIds={savedSourceIds}
            onToggleSave={handleToggleSaveItem}
            onOpenProfile={handleOpenProfile}
          />
        ) : spaceMode === 'lost-found' ? (
          <LostFoundView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            readOnlyMode={governance.readOnlyMode}
            blockedWords={governance.blockedWords}
            items={lostFoundItems}
            isLoading={isLoadingLostFound}
            isRefreshing={isRefreshingLostFound}
            setupReason={communitySetupReason}
            errorBanner={communityErrorBanner}
            filterMode={lostFoundFilterMode}
            searchQuery={searchQuery}
            onFilterChange={setLostFoundFilterMode}
            onRefresh={handleRefreshLostFound}
            onRetrySetup={handleRetryCommunitySetup}
            onItemCreated={(created) => {
              setLostFoundItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
              setSelectedLostFoundId(created.id);
            }}
            onItemDeleted={(id) => {
              setLostFoundItems((prev) => prev.filter((i) => i.id !== id));
              if (selectedLostFoundId === id) {
                setSelectedLostFoundId(null);
              }
            }}
            onStatusChanged={(id, nextStatus) => {
              setLostFoundItems((prev) =>
                prev.map((i) => (i.id === id ? { ...i, status: nextStatus } : i)),
              );
            }}
            onServiceError={handleCommunityServiceError}
            savedSourceIds={savedSourceIds}
            onToggleSave={handleToggleSaveItem}
          />
        ) : spaceMode === 'live' ? (
          <LiveStreamView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            accountSlot={accountSlot}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            initialStreamCode={selectedLiveStreamCode}
            initialMode={liveInitialMode}
            studioLaunchNonce={liveStudioLaunchNonce}
            isSectionVisible={spaceMode === 'live'}
            onActiveStreamCodeChange={setSelectedLiveStreamCode}
            onExitToFeed={() => {
              setSelectedLiveStreamCode(null);
              setLiveInitialMode('lobby');
              void handleSwitchSpace('feed');
            }}
            onOpenProfile={handleOpenProfile}
            onShareStreamToFeed={(stream, watchUrl) => void handleShareLiveToFeed(stream, watchUrl)}
            onShareStreamToWorldChat={(stream, watchUrl) =>
              void handleShareLiveToWorldChat(stream, watchUrl)
            }
            onFollowHost={(hostId) => void handleToggleFollow(hostId)}
            followingIds={followingIdSet}
          />
        ) : spaceMode === 'groups' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#6B5058] dark:text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#881337]" aria-hidden="true" />
                Loading Study Circles...
              </div>
            }
          >
            <GroupsView
              user={user}
              displayName={displayName}
              avatarUrl={avatarUrl}
              isOwner={isOwner}
              membersMap={membersMap}
              searchQuery={searchQuery}
              onOpenProfile={handleOpenProfile}
              onStartPrivateMessage={handleStartPrivateMessage}
            />
          </Suspense>
        ) : spaceMode === 'events' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#6B5058] dark:text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#881337]" aria-hidden="true" />
                Loading Campus Calendar...
              </div>
            }
          >
            <EventsView
              user={user}
              displayName={displayName}
              avatarUrl={avatarUrl}
              isOwner={isOwner}
              membersMap={membersMap}
              onOpenProfile={handleOpenProfile}
              onShareEventToFeed={handleShareEventToFeed}
            />
          </Suspense>
        ) : spaceMode === 'tutoring' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#6B5058] dark:text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#881337]" aria-hidden="true" />
                Loading Tutoring Board...
              </div>
            }
          >
            <TutoringView
              user={user}
              displayName={displayName}
              avatarUrl={avatarUrl}
              isOwner={isOwner}
              membersMap={membersMap}
              searchQuery={searchQuery}
              onOpenProfile={handleOpenProfile}
              onStartPrivateMessage={handleStartPrivateMessage}
            />
          </Suspense>
        ) : spaceMode === 'research' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#6B5058] dark:text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#881337]" aria-hidden="true" />
                Loading Research Hub...
              </div>
            }
          >
            <ResearchView
              user={user}
              displayName={displayName}
              avatarUrl={avatarUrl}
              isOwner={isOwner}
              membersMap={membersMap}
              searchQuery={searchQuery}
              onOpenProfile={handleOpenProfile}
              onStartPrivateMessage={handleStartPrivateMessage}
            />
          </Suspense>
        ) : spaceMode === 'menu' ? (
          <MobileMenuView
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            onlineCount={onlineUsers.length}
            savedCount={savedItems.length}
            unreadMessagesCount={totalUnreadMessagesCount}
            isSigningOut={isSigningOut}
            featureFlags={governance.featureFlags}
            onOpenProfile={handleOpenProfile}
            onNavigate={handleMobileMenuNavigate}
            onOpenSettings={() => setIsSettingsModalOpen(true)}
            onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
            onOpenAdminModal={() => setIsAdminModalOpen(true)}
            onOpenAbout={() => setIsAboutModalOpen(true)}
            onSignOut={() => void handleSignOut()}
          />
        ) : (
          <OnlineUsersView
            currentUserId={user.id}
            isCurrentUserOwner={isOwner}
            isCurrentUserDeveloper={isDeveloper}
            isCurrentUserVerified={isVerified}
            verificationMap={verificationMap}
            membersMap={membersMap}
            developerUserIds={governance.developerUserIds}
            follows={follows}
            users={onlineUsers}
            isConnected={isPresenceConnected}
            isRefreshing={isRefreshingOnline}
            filterMode={onlineFilterMode}
            searchQuery={searchQuery}
            selectedUserId={selectedOnlineUserId}
            onFilterChange={setOnlineFilterMode}
            onSelectUser={(uid) => setSelectedOnlineUserId(uid)}
            onRefresh={handleRefreshOnlineUsers}
            onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
            onOpenProfile={handleOpenProfile}
            onStartPrivateMessage={handleStartPrivateMessage}
            onStartPrivateCall={
              isOwner || governance.featureFlags.voiceVideoCalls !== false
                ? handleStartPrivateCall
                : undefined
            }
            onToggleFollow={handleToggleFollow}
          />
        )}

        {activePrivateCall && (
          <PrivateCallOverlay
            session={activePrivateCall}
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
            isOwner={isOwner}
            isDeveloper={isDeveloper}
            isVerified={isVerified}
            latestCallRingEvent={latestCallRingEvent}
            onSendCallRingSignal={sendCallRingSignal}
            onCallAgain={(peer, withVideo) => handleStartPrivateCall(peer, withVideo)}
            onOpenMessages={handleStartPrivateMessage}
            onCallEndedLog={(entry) => void handleRecordPrivateCallLog(entry)}
            onClose={() => setActivePrivateCall(null)}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar: Feed · Groups · + · Chat · Profile */}
      {!showStageOnMobile && !(spaceMode === 'messages' && mobileMessagesPane === 'threads') && spaceMode !== 'live' && (
        <nav
          className="md:hidden shrink-0 pb-safe glass-bar border-t border-black/[0.08] dark:border-white/[0.10] z-30 print:hidden"
          role="navigation"
          aria-label="Mobile primary navigation"
        >
          <div className="grid grid-cols-5 items-center h-[54px] px-1">
            {/* 1. Feed */}
            <button
              type="button"
              onClick={() => void handleSwitchSpace('feed')}
              aria-label="Community Feed"
              aria-current={spaceMode === 'feed' ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                spaceMode === 'feed'
                  ? 'text-[#881337] dark:text-rose-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Home
                className="w-[21px] h-[21px]"
                strokeWidth={spaceMode === 'feed' ? 2.4 : 1.9}
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                Feed
              </span>
            </button>

            {/* 2. Groups */}
            <button
              type="button"
              onClick={() =>
                void handleSwitchSpace(isFeatureEnabledForViewer('groups') ? 'groups' : 'online')
              }
              aria-label="Groups & Study Circles"
              aria-current={spaceMode === 'groups' ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                spaceMode === 'groups' || spaceMode === 'online'
                  ? 'text-[#881337] dark:text-rose-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Users
                className="w-[21px] h-[21px]"
                strokeWidth={spaceMode === 'groups' || spaceMode === 'online' ? 2.4 : 1.9}
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                {isFeatureEnabledForViewer('groups') ? 'Groups' : 'People'}
              </span>
            </button>

            {/* 3. + (Create Post — Instagram × Facebook Center Action) */}
            <button
              type="button"
              onClick={() => {
                setFeedComposeTrigger((n) => n + 1);
                void handleSwitchSpace('feed');
              }}
              aria-label="Create new post"
              className="min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl cursor-pointer whitespace-nowrap min-w-0 group"
            >
              <span className="w-8 h-7 rounded-lg bg-gradient-to-tr from-[#881337] via-[#BE123C] to-[#F59E0B] text-white flex items-center justify-center shadow-xs transition-transform group-active:scale-95">
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-semibold leading-none text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                Create
              </span>
            </button>

            {/* 4. Chat */}
            <button
              type="button"
              onClick={() => {
                setMobileMessagesPane('threads');
                void handleSwitchSpace('messages');
              }}
              aria-label="Messages and World Chat"
              aria-current={spaceMode === 'messages' ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                spaceMode === 'messages'
                  ? 'text-[#881337] dark:text-rose-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <MessageCircle
                  className="w-[21px] h-[21px]"
                  strokeWidth={spaceMode === 'messages' ? 2.4 : 1.9}
                  aria-hidden="true"
                />
                {totalUnreadMessagesCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-[15px] rounded-full bg-[#881337] text-white text-[9px] font-mono font-bold inline-flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-zinc-900">
                    {totalUnreadMessagesCount > 99 ? '99+' : totalUnreadMessagesCount}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                Chat
              </span>
            </button>

            {/* 5. Profile */}
            <button
              type="button"
              onClick={() => handleOpenProfile(user.id)}
              aria-label="My Profile"
              aria-current={isViewingOwnProfile ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                isViewingOwnProfile
                  ? 'text-[#881337] dark:text-rose-400 font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                {avatarUrl && !avatarFailed ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className={`w-[22px] h-[22px] rounded-full object-cover transition-all ${
                      isViewingOwnProfile
                        ? 'ring-2 ring-[#881337] dark:ring-rose-400 ring-offset-1 dark:ring-offset-zinc-900'
                        : 'border border-zinc-400/50 dark:border-zinc-500/50'
                    }`}
                  />
                ) : (
                  <UserIcon
                    className="w-[21px] h-[21px]"
                    strokeWidth={isViewingOwnProfile ? 2.4 : 1.9}
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="text-[11px] leading-none whitespace-nowrap">
                Profile
              </span>
            </button>
          </div>
        </nav>
      )}

      {/* Floating Chat AI Button intentionally hidden */}

      {/* Telegram-style 5-second Undo Toast Bar for local chat deletion / history clearing */}
      <AnimatePresence>
        {pendingDeleteUndo && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className={`fixed ${
              isMobileFullscreenChat
                ? 'bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))]'
                : 'bottom-[max(4.25rem,calc(env(safe-area-inset-bottom)+3.75rem))]'
            } md:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,380px)] px-4 py-2.5 rounded-2xl bg-[#1C1014]/95 dark:bg-zinc-900/95 backdrop-blur-md text-white border border-white/15 shadow-2xl flex items-center justify-between gap-3`}
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-6 h-6 shrink-0 flex items-center justify-center">
                <svg className="w-6 h-6 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="9.5"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="2.2"
                  />
                  <circle
                    cx="12"
                    cy="12"
                    r="9.5"
                    fill="none"
                    stroke="#FDA4AF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 9.5}
                    strokeDashoffset={
                      2 * Math.PI * 9.5 * (1 - pendingDeleteUndo.secondsLeft / 5)
                    }
                    className="transition-[stroke-dashoffset] duration-700 ease-linear"
                  />
                </svg>
                <span className="absolute text-[10px] font-bold tabular-nums">
                  {pendingDeleteUndo.secondsLeft}
                </span>
              </div>
              <span className="text-[13px] font-medium truncate">
                {pendingDeleteUndo.mode === 'clear'
                  ? `History with ${pendingDeleteUndo.partnerName} cleared`
                  : `Chat with ${pendingDeleteUndo.partnerName} deleted`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const currentUndo = pendingDeleteUndoRef.current;
                if (!currentUndo) return;
                setPendingDeleteUndo(null);
                const restored = restoreLocalDeletedChat({
                  userId: user.id,
                  partnerId: currentUndo.partnerId,
                  previousEntry: currentUndo.previousEntry,
                  currentDeletedChats: deletedChatsRef.current,
                });
                setDeletedChats(restored);
                if (currentUndo.wasSelectedPartner) {
                  setDmChannel('private');
                  setSelectedDmPartnerId(currentUndo.partnerId);
                  setMobileMessagesPane('conversation');
                }
              }}
              className="px-2.5 py-1 rounded-lg text-[13px] font-bold text-rose-300 hover:text-rose-200 hover:bg-white/10 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <DeleteChatModal
        isOpen={Boolean(deleteChatTarget)}
        mode={deleteChatTarget?.mode ?? 'delete'}
        partnerName={
          (deleteChatTarget && membersMap[deleteChatTarget.partnerId]?.display_name) ||
          'ONEWALL Member'
        }
        partnerAvatar={
          (deleteChatTarget && membersMap[deleteChatTarget.partnerId]?.avatar_url) || null
        }
        ownSentCount={
          deleteChatTarget
            ? visibleDirectMessages.filter(
                (m) => m.sender_id === user.id && m.recipient_id === deleteChatTarget.partnerId,
              ).length
            : 0
        }
        isDeleting={isDeletingChat}
        onCancel={() => {
          if (!isDeletingChat) setDeleteChatTarget(null);
        }}
        onConfirm={(alsoDeleteForPartner) => {
          if (!deleteChatTarget || isDeletingChat) return;
          const { partnerId: targetId, mode: targetMode } = deleteChatTarget;
          const targetName = membersMap[targetId]?.display_name || 'ONEWALL Member';
          const threadMsgs = visibleDirectMessages.filter(
            (m) =>
              (m.sender_id === user.id && m.recipient_id === targetId) ||
              (m.sender_id === targetId && m.recipient_id === user.id),
          );

          if (pendingDeleteUndoRef.current) {
            commitPendingUndoNow(pendingDeleteUndoRef.current);
            setPendingDeleteUndo(null);
          }

          if (!alsoDeleteForPartner) {
            const wasSelectedPartner = selectedDmPartnerId === targetId;
            const { nextDeletedChats, previousEntry } = stageLocalDeletedChat({
              user,
              partnerId: targetId,
              threadMessages: threadMsgs,
              currentDeletedChats: deletedChatsRef.current,
            });
            setDeletedChats(nextDeletedChats);
            const readNow = new Date().toISOString();
            setDirectMessages((prev) =>
              prev.map((m) =>
                m.sender_id === targetId && m.recipient_id === user.id && !m.read_at
                  ? { ...m, read_at: readNow }
                  : m,
              ),
            );
            setNotifications((prev) =>
              prev.map((n) =>
                n.type === 'dm' && n.actor_id === targetId && !n.is_read
                  ? { ...n, is_read: true }
                  : n,
              ),
            );
            if (targetMode === 'delete' && selectedDmPartnerId === targetId) {
              setSelectedDmPartnerId(null);
              setMobileMessagesPane('threads');
            }
            setDeleteChatTarget(null);
            setPendingDeleteUndo({
              partnerId: targetId,
              partnerName: targetName,
              mode: targetMode,
              previousEntry,
              wasSelectedPartner,
              secondsLeft: 5,
            });
            return;
          }

          setIsDeletingChat(true);
          void deleteDirectConversation({
            user,
            partnerId: targetId,
            threadMessages: threadMsgs,
            alsoDeleteSentMessages: true,
          })
            .then(({ nextDeletedChats, deletedSentIds, updatedUser }) => {
              setDeletedChats((prev) => mergeDeletedChatsMaps(prev, nextDeletedChats));
              const readNow = new Date().toISOString();
              setDirectMessages((prev) =>
                prev
                  .filter((m) => !deletedSentIds.includes(m.id))
                  .map((m) =>
                    m.sender_id === targetId && m.recipient_id === user.id && !m.read_at
                      ? { ...m, read_at: readNow }
                      : m,
                  ),
              );
              setNotifications((prev) =>
                prev.map((n) =>
                  n.type === 'dm' && n.actor_id === targetId && !n.is_read
                    ? { ...n, is_read: true }
                    : n,
                ),
              );
              if (targetMode === 'delete' && selectedDmPartnerId === targetId) {
                setSelectedDmPartnerId(null);
                setMobileMessagesPane('threads');
              }
              if (updatedUser) {
                onUserRefreshed?.(updatedUser);
              }
              setDeleteChatTarget(null);
              showToast({
                type: 'info',
                title: targetMode === 'clear' ? 'History cleared' : 'Chat deleted',
                message:
                  targetMode === 'clear'
                    ? `History with ${targetName} cleared and your sent messages deleted for both sides.`
                    : `Chat with ${targetName} deleted for you and your sent messages removed for both sides.`,
              });
            })
            .catch((err) => {
              const msg = err instanceof Error ? err.message : 'Could not delete conversation.';
              showToast({ type: 'error', title: 'Delete failed', message: msg });
            })
            .finally(() => {
              setIsDeletingChat(false);
            });
        }}
      />

      <VerifyAccountModal
        isOpen={isVerifyModalOpen}
        user={user}
        isAlreadyVerified={isVerified}
        onClose={() => setIsVerifyModalOpen(false)}
        onVerified={() => setIsVerifiedLocal(true)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        user={user}
        displayName={displayName}
        avatarUrl={avatarUrl}
        isOwner={isOwner}
        isDeveloper={isDeveloper}
        isVerified={isVerified}
        soundMuted={notificationSoundMuted}
        isSigningOut={isSigningOut}
        membersMap={membersMap}
        onToggleSound={() => {
          const next = !notificationSoundMuted;
          setNotificationSoundMuted(next);
          setNotificationSoundMutedState(next);
          if (!next) {
            playFacebookNotificationSound(true);
          }
        }}
        onOpenProfile={() => handleOpenProfile(user.id)}
        onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        onClose={() => setIsSettingsModalOpen(false)}
      />

      <LegalPagesModal
        isOpen={isAboutModalOpen}
        initialTab="about"
        onClose={() => setIsAboutModalOpen(false)}
      />

      {isOwner && (
        <AdminControlModal
          isOpen={isAdminModalOpen}
          user={user}
          displayName={displayName}
          avatarUrl={avatarUrl}
          membersMap={membersMap}
          verificationMap={verificationMap}
          feedPosts={feedPosts}
          feedReactions={feedReactions}
          feedComments={feedComments}
          stories={stories}
          confessions={confessions}
          polls={polls}
          marketplaceItems={marketplaceItems}
          suggestions={suggestions}
          lostFoundItems={lostFoundItems}
          chatMessages={chatMessages}
          pinnedAnnouncement={pinnedAnnouncement}
          onClose={() => {
            setIsAdminModalOpen(false);
          }}
          onOpenProfile={handleOpenProfile}
          onFeedPostCreated={(created) => {
            setFeedPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
            setSelectedFeedPostId(created.id);
          }}
          onChatMessageCreated={(created) => {
            setChatMessages((prev) => [...prev.filter((m) => m.id !== created.id), created]);
            setSelectedChatMessageId(created.id);
          }}
          onSetPinnedAnnouncement={updatePinnedAnnouncement}
          onVerificationUpdated={(targetUserId, nextVerified, isTargetOwner) => {
            setVerificationMap((prev) => ({
              ...prev,
              [targetUserId]: {
                user_id: targetUserId,
                is_verified: nextVerified,
                is_owner: isTargetOwner,
                is_developer: prev[targetUserId]?.is_developer ?? false,
                verified_at: prev[targetUserId]?.verified_at ?? new Date().toISOString(),
              },
            }));
            setProfiles((prev) =>
              prev.map((p) =>
                p.user_id === targetUserId ? { ...p, is_verified: nextVerified } : p,
              ),
            );
            if (targetUserId === user.id) {
              setIsVerifiedLocal(nextVerified);
            }
          }}
          onDeveloperUpdated={(targetUserId, nextDeveloper) => {
            setVerificationMap((prev) => ({
              ...prev,
              [targetUserId]: {
                user_id: targetUserId,
                is_verified: prev[targetUserId]?.is_verified ?? false,
                is_owner: prev[targetUserId]?.is_owner ?? false,
                is_developer: nextDeveloper,
                verified_at: prev[targetUserId]?.verified_at,
              },
            }));
            setProfiles((prev) =>
              prev.map((p) =>
                p.user_id === targetUserId ? { ...p, is_developer: nextDeveloper } : p,
              ),
            );
          }}
          onMemberProfileCleared={(targetUserId) => {
            setProfiles((prev) =>
              prev.map((p) =>
                p.user_id === targetUserId
                  ? { ...p, bio: '', avatar_url: '', cover_url: '' }
                  : p,
              ),
            );
          }}
          onOpenDirectMessage={handleStartPrivateMessage}
          onDeleteFeedPost={(postId) => {
            setFeedPosts((prev) => prev.filter((p) => p.id !== postId));
            if (selectedFeedPostId === postId) {
              setSelectedFeedPostId(null);
            }
          }}
          onDeleteFeedComment={(commentId) => {
            setFeedComments((prev) => prev.filter((c) => c.id !== commentId));
          }}
          onDeleteStory={(storyId) => {
            setStories((prev) => prev.filter((s) => s.id !== storyId));
          }}
          onDeleteConfession={(id) => {
            setConfessions((prev) => prev.filter((c) => c.id !== id));
            if (selectedConfessionId === id) {
              setSelectedConfessionId(null);
            }
          }}
          onDeletePoll={(pollId) => {
            setPolls((prev) => prev.filter((p) => p.id !== pollId));
            setPollVotes((prev) => prev.filter((v) => v.poll_id !== pollId));
            if (selectedPollId === pollId) {
              setSelectedPollId(null);
            }
          }}
          onTogglePollClosed={(pollId, nextClosed) => {
            setPolls((prev) =>
              prev.map((p) => (p.id === pollId ? { ...p, is_closed: nextClosed } : p)),
            );
          }}
          onDeleteMarketplaceItem={(id) => {
            setMarketplaceItems((prev) => prev.filter((i) => i.id !== id));
            if (selectedMarketplaceItemId === id) {
              setSelectedMarketplaceItemId(null);
            }
          }}
          onUpdateMarketplaceStatus={(id, nextStatus) => {
            setMarketplaceItems((prev) =>
              prev.map((i) => (i.id === id ? { ...i, status: nextStatus } : i)),
            );
          }}
          onDeleteSuggestion={(id) => {
            setSuggestions((prev) => prev.filter((s) => s.id !== id));
            if (selectedSuggestionId === id) {
              setSelectedSuggestionId(null);
            }
          }}
          onUpdateSuggestionStatus={(id, nextStatus) => {
            setSuggestions((prev) =>
              prev.map((s) => (s.id === id ? { ...s, status: nextStatus } : s)),
            );
          }}
          onDeleteLostFound={(id) => {
            setLostFoundItems((prev) => prev.filter((i) => i.id !== id));
            if (selectedLostFoundId === id) {
              setSelectedLostFoundId(null);
            }
          }}
          onUpdateLostFoundStatus={(id, nextStatus) => {
            setLostFoundItems((prev) =>
              prev.map((i) => (i.id === id ? { ...i, status: nextStatus } : i)),
            );
          }}
          onDeleteChatMessage={(id) => {
            setChatMessages((prev) => prev.filter((m) => m.id !== id));
            if (selectedChatMessageId === id) {
              setSelectedChatMessageId(null);
            }
          }}
          onClearWorldChat={() => {
            setChatMessages([]);
            setSelectedChatMessageId(null);
          }}
        />
      )}

      <NotificationsPopover
        isOpen={isNotificationsOpen}
        isOwner={isOwner}
        notifications={activityNotifications}
        setupReason={socialSetupReason}
        soundMuted={notificationSoundMuted}
        onToggleSound={() => {
          const next = !notificationSoundMuted;
          setNotificationSoundMuted(next);
          setNotificationSoundMutedState(next);
          if (!next) {
            playFacebookNotificationSound(true);
          }
        }}
        onClose={() => setIsNotificationsOpen(false)}
        onMarkRead={(id) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
          );
          void markNotificationRead(id, user.id);
        }}
        onMarkAllRead={() => {
          setNotifications((prev) =>
            prev.map((n) => (n.type !== 'dm' ? { ...n, is_read: true } : n)),
          );
          void markAllNotificationsRead(user.id);
        }}
        onDelete={(id) => {
          setNotifications((prev) => prev.filter((n) => n.id !== id));
          void deleteNotification(id, user.id);
        }}
        onSelectNotification={handleSelectNotification}
        onRetrySetup={handleRetrySocialSetup}
      />

      {/* Right-Side Slide-In Sidebar Drawer */}
      <AnimatePresence>
        {isRightDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Workspace navigation drawer">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsRightDrawerOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
              className="relative z-10 w-[min(86vw,340px)] h-full glass-modal flex flex-col overflow-hidden"
            >
              {/* Drawer Header */}
              <div className="px-4 py-3 border-b border-black/[0.08] dark:border-white/[0.10] glass-bar flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <OnewallLogo size="sm" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="min-h-[40px] px-2.5 rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1C1014] dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                        <span>Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5 text-[#881337]" aria-hidden="true" />
                        <span>Dark</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRightDrawerOpen(false)}
                    aria-label="Close drawer"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Drawer Scroll Body */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                {/* Profile Summary Card */}
                <button
                  type="button"
                  onClick={() => handleOpenProfile(user.id)}
                  className="w-full p-3 rounded-2xl glass-subtle hover:border-[#881337]/30 dark:hover:border-white/20 flex items-center gap-3 text-left cursor-pointer transition-colors"
                >
                  {avatarUrl && !avatarFailed ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-11 h-11 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <span className="w-11 h-11 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-sm font-bold flex items-center justify-center shrink-0">
                      {getUserInitials(user)}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                        {displayName}
                      </span>
                      <UserBadges
                        isOwner={isOwner}
                        isDeveloper={isDeveloper}
                        isVerified={isVerified}
                        compact
                      />
                    </div>
                    <p className="text-xs text-[#5C434B] dark:text-zinc-400 truncate">
                      {membersMap[user.id]?.username
                        ? `@${membersMap[user.id].username}`
                        : 'View your profile'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#8B6F78] dark:text-zinc-500 shrink-0" aria-hidden="true" />
                </button>

                {/* Primary Spaces */}
                <div className="space-y-1">
                  <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#5C434B] dark:text-zinc-400">
                    Explore ONEWALL
                  </p>
                  <div className="space-y-0.5">
                    {(
                      [
                        { id: 'messages', label: 'Direct Messages', dest: 'messages' as MobileMenuDestination, icon: MessageCircle, badge: unreadDmCount > 0 ? unreadDmCount : null },
                        { id: 'world-chat', label: 'World', dest: 'world-chat' as MobileMenuDestination, icon: Globe, badge: unreadChatCount > 0 ? unreadChatCount : null },
                        { id: 'live', label: 'Livestreams', dest: 'live' as MobileMenuDestination, icon: Radio, badge: null },
                        { id: 'saved', label: 'Saved Posts', dest: 'saved' as MobileMenuDestination, icon: Bookmark, badge: savedItems.length > 0 ? savedItems.length : null },
                        { id: 'online', label: 'Online', dest: 'online' as MobileMenuDestination, icon: Users, badge: onlineUsers.length > 0 ? onlineUsers.length : null },
                        { id: 'suggestions', label: 'Ideas & Suggestions', dest: 'suggestions' as MobileMenuDestination, icon: MessageSquarePlus, badge: null },
                        { id: 'lost-found', label: 'Lost & Found', dest: 'lost-found' as MobileMenuDestination, icon: PackageSearch, badge: null },
                      ] as const
                    )
                      .filter((entry) => {
                        if (entry.id === 'world-chat') return true;
                        return isFeatureEnabledForViewer(entry.id as SpaceMode);
                      })
                      .map((entry) => {
                        const IconComp = entry.icon;
                        const active =
                          entry.id === 'world-chat'
                            ? spaceMode === 'messages' && dmChannel === 'world'
                            : entry.id === 'messages'
                              ? spaceMode === 'messages' && dmChannel === 'private'
                              : spaceMode === entry.id;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setIsRightDrawerOpen(false);
                              handleMobileMenuNavigate(entry.dest);
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 font-semibold'
                                : 'text-[#1C1014] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              {entry.id === 'world-chat' ? (
                                <img
                                  src="/world-chat-logo.png?v=1"
                                  alt=""
                                  aria-hidden="true"
                                  className="w-[18px] h-[18px] rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <IconComp className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                              )}
                              <span className="text-[15px] truncate">{entry.label}</span>
                            </span>
                            {entry.badge !== null && (
                              <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded-full bg-[#881337] text-white tabular-nums shrink-0">
                                {entry.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Account & Community Actions */}
                <div className="pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10] space-y-1">
                  <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#5C434B] dark:text-zinc-400">
                    Account & Controls
                  </p>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRightDrawerOpen(false);
                        setIsAdminModalOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#4C0519]/90 hover:bg-[#6B0B24] dark:bg-amber-500/16 dark:hover:bg-amber-500/24 text-amber-200 dark:text-amber-300 border border-[#881337]/40 dark:border-amber-400/35 backdrop-blur-md flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
                        <span>Admin Control Suite</span>
                      </span>
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  {!isVerified && !isOwner && governance.featureFlags.verificationRequests !== false && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRightDrawerOpen(false);
                        setIsVerifyModalOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <BadgeCheck className="w-[18px] h-[18px] fill-sky-500 text-white" aria-hidden="true" />
                        <span>Verify Account</span>
                      </span>
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsRightDrawerOpen(false);
                      setIsAboutModalOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-[#1C1014] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-between gap-2 text-sm font-medium cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Info className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>About OneWall</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#8B6F78] dark:text-zinc-500" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsRightDrawerOpen(false);
                      setIsSettingsModalOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-[#1C1014] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-between gap-2 text-sm font-medium cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>Settings & Privacy</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#8B6F78] dark:text-zinc-500" aria-hidden="true" />
                  </button>

                  <a
                    href={DISCORD_SERVER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsRightDrawerOpen(false)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-[#5865F2] hover:bg-[#5865F2]/10 flex items-center justify-between gap-2 text-sm font-medium transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <DiscordIcon className="w-[18px] h-[18px]" />
                      <span>Join Discord Server</span>
                    </span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      setIsRightDrawerOpen(false);
                      void handleSignOut();
                    }}
                    disabled={isSigningOut}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {isSigningOut ? (
                      <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                    <span>{isSigningOut ? 'Signing out...' : 'Sign out'}</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile-Phone Style Top Heads-Up Notification Banner */}
      <AnimatePresence>
        {toastNotification && (
          <motion.div
            key={toastNotification.id}
            initial={{ opacity: 0, y: -32, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -26, scale: 0.96 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            drag="y"
            dragConstraints={{ top: -90, bottom: 0 }}
            dragElastic={{ top: 0.4, bottom: 0.05 }}
            onDragEnd={(_event, info) => {
              if (info.offset.y < -28 || info.velocity.y < -300) {
                setToastNotification(null);
                if (toastTimerRef.current) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
              }
            }}
            className="fixed top-[calc(0.65rem+env(safe-area-inset-top))] left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-[400px] z-[75] touch-pan-x"
          >
            <div className="glass-modal rounded-[20px] px-3.5 pt-3 pb-2 shadow-[0_14px_38px_-10px_rgba(0,0,0,0.35)]">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const target = toastNotification;
                    setToastNotification(null);
                    if (toastTimerRef.current) {
                      window.clearTimeout(toastTimerRef.current);
                      toastTimerRef.current = null;
                    }
                    handleSelectNotification(target);
                  }}
                  className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
                >
                  <div className="relative shrink-0 mt-0.5">
                    <UserAvatar
                      src={toastNotification.actor_avatar}
                      name={toastNotification.actor_name}
                      ariaHidden
                      className="w-10 h-10 border border-black/[0.08] dark:border-white/[0.12]"
                      initialsClassName="text-sm font-bold"
                    />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full text-white border-[1.5px] border-white dark:border-zinc-900 flex items-center justify-center ${
                        toastNotification.type === 'dm' ? 'bg-[#4C0519]' : 'bg-[#881337]'
                      }`}
                    >
                      {toastNotification.type === 'dm' ? (
                        <MessageCircle className="w-2.5 h-2.5" aria-hidden="true" />
                      ) : (
                        <Bell className="w-2.5 h-2.5" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold tracking-wide text-[#881337] dark:text-rose-400 truncate">
                        ONEWALL · {toastNotification.type === 'dm' ? 'Message' : 'Notification'}
                      </span>
                      <span className="text-[#7A626A] dark:text-zinc-400 shrink-0">now</span>
                    </div>
                    <p className="text-[13px] font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug mt-0.5 truncate">
                      {toastNotification.title}
                    </p>
                    {toastNotification.body && (
                      <p className="text-xs text-[#5A3F47] dark:text-zinc-300 leading-snug mt-0.5 line-clamp-2">
                        {toastNotification.body}
                      </p>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToastNotification(null);
                    if (toastTimerRef.current) {
                      window.clearTimeout(toastTimerRef.current);
                      toastTimerRef.current = null;
                    }
                  }}
                  className="p-1 rounded-full text-[#8B6F78] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-100 hover:bg-[#FAF3F5] dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div
                aria-hidden="true"
                className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Facebook Messenger-style Live Incoming Private Call Overlay */}
      <AnimatePresence>
        {incomingCall && (
          <motion.div
            key={incomingCall.call_id}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 sm:inset-auto sm:top-5 sm:right-5 sm:w-[360px] z-[60] flex items-center justify-center sm:block bg-black/80 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none p-4 sm:p-0"
            role="alertdialog"
            aria-label="Incoming private call"
          >
            <div className="relative w-full max-w-sm rounded-3xl overflow-hidden bg-[#12131A] text-white border border-white/15 shadow-2xl p-6 flex flex-col items-center text-center">
              {incomingCall.caller_avatar && (
                <img
                  src={incomingCall.caller_avatar}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-25 pointer-events-none"
                />
              )}
              <div className="relative z-10 w-full flex flex-col items-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  {incomingCall.with_video ? (
                    <>
                      <Video className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Incoming Video Call</span>
                    </>
                  ) : (
                    <>
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Incoming Voice Call</span>
                    </>
                  )}
                </p>

                <div className="relative mt-5">
                  <span className="absolute -inset-3 rounded-full border-2 border-emerald-400/50 animate-ping" />
                  <span className="absolute -inset-5 rounded-full border border-emerald-400/25" />
                  <UserAvatar
                    src={incomingCall.caller_avatar}
                    name={incomingCall.caller_name}
                    className="relative w-24 h-24 border-2 border-white/30 shadow-2xl"
                    initialsClassName="text-2xl font-bold"
                  />
                </div>

                <div className="mt-4 flex items-center gap-1.5 justify-center flex-wrap">
                  <p className="text-xl font-bold text-white truncate max-w-[260px]">
                    {incomingCall.caller_name}
                  </p>
                  <UserBadges
                    isOwner={incomingCall.caller_is_owner}
                    isDeveloper={Boolean(
                      incomingCall.caller_is_developer ||
                        membersMap[incomingCall.caller_id]?.is_developer ||
                        verificationMap[incomingCall.caller_id]?.is_developer ||
                        governance.developerUserIds.includes(incomingCall.caller_id),
                    )}
                    isVerified={incomingCall.caller_is_verified}
                    compact
                  />
                </div>
                <p className="text-xs text-white/65 mt-1">is calling you on ONEWALL...</p>

                <div className="mt-6 flex items-center justify-center gap-6 w-full">
                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDeclineIncomingCall}
                      aria-label="Decline call"
                      className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer transition-transform hover:scale-105 shadow-lg shadow-red-600/30"
                    >
                      <PhoneOff className="w-6 h-6" aria-hidden="true" />
                    </button>
                    <span className="text-xs font-medium text-white/75">Decline</span>
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAcceptIncomingCall()}
                      aria-label="Accept call"
                      className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center cursor-pointer transition-transform hover:scale-105 shadow-lg shadow-emerald-500/30"
                    >
                      {incomingCall.with_video ? (
                        <Video className="w-6 h-6" aria-hidden="true" />
                      ) : (
                        <PhoneCall className="w-6 h-6" aria-hidden="true" />
                      )}
                    </button>
                    <span className="text-xs font-medium text-white/75">Accept</span>
                  </div>
                </div>

                {incomingCall.with_video && (
                  <button
                    type="button"
                    onClick={() => handleAcceptIncomingCall(false)}
                    className="mt-4 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Answer with Audio Only</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* First-Time Login Profile Setup Popup */}
      <FirstTimeProfileSetupModal
        isOpen={shouldShowFirstTimeSetup}
        user={user}
        initialDisplayName={displayName}
        initialUsername={ownProfile?.username || ''}
        initialBio={ownProfile?.bio || ''}
        isOwner={isOwner}
        isVerified={isVerified}
        onCompleted={(savedProfile, updatedUser) => {
          applyOwnPublicIdentityToState(savedProfile);
          if (updatedUser) {
            onUserRefreshed?.(updatedUser);
          }
          setOnboardingDismissedForSession(true);
        }}
        onSkipped={(updatedUser) => {
          if (updatedUser) {
            onUserRefreshed?.(updatedUser);
          }
          setOnboardingDismissedForSession(true);
        }}
      />

      {/* Smooth Sign-Out Overlay */}
      <AnimatePresence>
        {isSigningOut && (
          <motion.div
            key="signout-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 z-50 glass-canvas/85 backdrop-blur-md flex items-center justify-center"
            aria-live="polite"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="inline-flex items-center gap-2.5 px-5 py-3 glass-modal rounded-xl text-sm font-medium text-[#1C1014] dark:text-zinc-100"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span>Signing out...</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
